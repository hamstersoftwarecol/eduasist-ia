import { Hono } from "hono";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../lib/password";
import { issueToken } from "../lib/jwt";
import { checkRateLimit } from "../lib/rate-limit";
import type { AppVariables, Bindings } from "../types";

// Fuerza bruta: 10 intentos por 15 min por (email + IP) en producción.
// En desarrollo se relaja para no bloquear tests de UI / Playwright.
function loginLimit(env: string): number {
  return env === "development" ? 200 : 10;
}
const LOGIN_WINDOW_SECONDS = 15 * 60;

const auth = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

// ---------------------------------------------------------------
// Schemas de validación
// ---------------------------------------------------------------
const registerSchema = z.object({
  email: z.string().email().max(254).toLowerCase().trim(),
  password: z.string().min(8).max(128),
  full_name: z.string().min(2).max(120).trim(),
  grade: z.number().int().min(6).max(11),
});

const loginSchema = z.object({
  email: z.string().email().max(254).toLowerCase().trim(),
  password: z.string().min(1).max(128),
});

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------
function newUserId(): string {
  return crypto.randomUUID();
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: "student" | "teacher" | "admin";
  grade: number | null;
  is_active: number;
  created_at: string;
}

// ---------------------------------------------------------------
// POST /auth/register  — registro de estudiante
// ---------------------------------------------------------------
auth.post("/register", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const { email, password, full_name, grade } = parsed.data;

  // ¿Email ya registrado?
  const existing = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string }>();
  if (existing) {
    return c.json({ error: "email_already_registered" }, 409);
  }

  const id = newUserId();
  const password_hash = await hashPassword(password);

  await c.env.DB.prepare(
    `INSERT INTO users (id, email, password_hash, full_name, role, grade)
     VALUES (?, ?, ?, ?, 'student', ?)`,
  )
    .bind(id, email, password_hash, full_name, grade)
    .run();

  const { token, expiresAt } = await issueToken({
    userId: id,
    email,
    role: "student",
    secret: c.env.JWT_SECRET,
    issuer: c.env.JWT_ISSUER,
  });

  return c.json(
    {
      token,
      expires_at: expiresAt,
      user: { id, email, full_name, role: "student", grade },
    },
    201,
  );
});

// ---------------------------------------------------------------
// POST /auth/login  — inicio de sesión (cualquier rol)
// ---------------------------------------------------------------
auth.post("/login", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const { email, password } = parsed.data;

  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  const rl = await checkRateLimit(
    c.env.SESSIONS,
    `login:${email}:${ip}`,
    loginLimit(c.env.ENVIRONMENT),
    LOGIN_WINDOW_SECONDS,
  );
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSeconds));
    return c.json({ error: "too_many_attempts", retry_after_seconds: rl.retryAfterSeconds }, 429);
  }

  const user = await c.env.DB.prepare(
    `SELECT id, email, password_hash, full_name, role, grade, is_active, created_at
     FROM users WHERE email = ?`,
  )
    .bind(email)
    .first<UserRow>();

  // Mismo mensaje y tiempo de respuesta aproximado para email inexistente o password inválido.
  if (!user || !user.is_active) {
    // Ejecuta un hash dummy para no filtrar por timing si el usuario no existe.
    await verifyPassword(password, "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
    return c.json({ error: "invalid_credentials" }, 401);
  }

  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) {
    return c.json({ error: "invalid_credentials" }, 401);
  }

  const { token, expiresAt } = await issueToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    secret: c.env.JWT_SECRET,
    issuer: c.env.JWT_ISSUER,
  });

  return c.json({
    token,
    expires_at: expiresAt,
    user: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      grade: user.grade,
    },
  });
});

export default auth;
