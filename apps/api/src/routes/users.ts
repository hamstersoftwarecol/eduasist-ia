import { Hono } from "hono";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../lib/password";
import { requireAuth } from "../middleware/auth";
import type { AppVariables, Bindings } from "../types";

const users = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  role: "student" | "teacher" | "admin";
  grade: number | null;
  institutional_id: string | null;
  is_active: number;
  is_verified: number;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------
// GET /me  — perfil completo del usuario autenticado
// ---------------------------------------------------------------
users.get("/me", requireAuth(), async (c) => {
  const payload = c.get("user")!;
  const row = await c.env.DB.prepare(
    `SELECT id, email, full_name, role, grade, institutional_id,
            is_active, is_verified, created_at, updated_at
     FROM users WHERE id = ?`,
  )
    .bind(payload.sub)
    .first<UserRow>();

  if (!row) return c.json({ error: "user_not_found" }, 404);
  return c.json({
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    grade: row.grade,
    institutional_id: row.institutional_id,
    is_verified: row.is_verified === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  });
});

// ---------------------------------------------------------------
// PATCH /me  — actualización parcial del perfil propio
// ---------------------------------------------------------------
const patchMeSchema = z
  .object({
    full_name: z.string().min(2).max(120).trim().optional(),
    grade: z.number().int().min(6).max(11).optional(),
    institutional_id: z.string().min(3).max(32).trim().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "empty_update" });

users.patch("/me", requireAuth(), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = patchMeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const payload = c.get("user")!;
  const data = parsed.data;

  const sets: string[] = [];
  const binds: unknown[] = [];
  if (data.full_name !== undefined) {
    sets.push("full_name = ?");
    binds.push(data.full_name);
  }
  if (data.grade !== undefined) {
    sets.push("grade = ?");
    binds.push(data.grade);
  }
  if (data.institutional_id !== undefined) {
    sets.push("institutional_id = ?");
    binds.push(data.institutional_id);
  }
  sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')");
  binds.push(payload.sub);

  try {
    await c.env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`)
      .bind(...binds)
      .run();
  } catch (err) {
    // UNIQUE constraint en institutional_id
    if (err instanceof Error && err.message.includes("UNIQUE")) {
      return c.json({ error: "institutional_id_in_use" }, 409);
    }
    throw err;
  }

  return c.json({ ok: true });
});

// ---------------------------------------------------------------
// PUT /me/password  — cambio de contraseña (exige la actual)
// ---------------------------------------------------------------
const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(128),
  new_password: z.string().min(8).max(128),
});

users.put("/me/password", requireAuth(), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const payload = c.get("user")!;
  const row = await c.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?")
    .bind(payload.sub)
    .first<{ password_hash: string }>();
  if (!row) return c.json({ error: "user_not_found" }, 404);

  const ok = await verifyPassword(parsed.data.current_password, row.password_hash);
  if (!ok) return c.json({ error: "invalid_current_password" }, 401);

  const new_hash = await hashPassword(parsed.data.new_password);
  await c.env.DB.prepare(
    `UPDATE users SET password_hash = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
  )
    .bind(new_hash, payload.sub)
    .run();

  return c.json({ ok: true });
});

// ---------------------------------------------------------------
// POST /admin/users  — crear docente / admin (solo admin)
// ---------------------------------------------------------------
const createUserSchema = z.object({
  email: z.string().email().max(254).toLowerCase().trim(),
  password: z.string().min(8).max(128),
  full_name: z.string().min(2).max(120).trim(),
  role: z.enum(["teacher", "admin"]),
  institutional_id: z.string().min(3).max(32).trim().optional(),
});

users.post("/admin/users", requireAuth("admin"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const { email, password, full_name, role, institutional_id } = parsed.data;

  const existing = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string }>();
  if (existing) return c.json({ error: "email_already_registered" }, 409);

  const id = crypto.randomUUID();
  const password_hash = await hashPassword(password);

  await c.env.DB.prepare(
    `INSERT INTO users (id, email, password_hash, full_name, role, institutional_id, is_verified)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
  )
    .bind(id, email, password_hash, full_name, role, institutional_id ?? null)
    .run();

  return c.json({ id, email, full_name, role, institutional_id: institutional_id ?? null }, 201);
});

export default users;
