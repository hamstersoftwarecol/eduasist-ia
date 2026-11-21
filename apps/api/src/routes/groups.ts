import { Hono } from "hono";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import type { AppVariables, Bindings } from "../types";

const groups = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

interface GroupRow {
  id: string;
  name: string;
  teacher_id: string;
  subject_id: string;
  grade: number;
  academic_year: number;
  created_at: string;
}

const createGroupSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  teacher_id: z.string().uuid(),
  subject_id: z.string().uuid(),
  grade: z.number().int().min(6).max(11),
  academic_year: z
    .number()
    .int()
    .min(2024)
    .max(2100),
});

// ---------------------------------------------------------------
// GET /groups  — admin ve todos; docente ve los suyos
// ---------------------------------------------------------------
groups.get("/groups", requireAuth("admin", "teacher"), async (c) => {
  const payload = c.get("user")!;
  const query =
    payload.role === "admin"
      ? c.env.DB.prepare("SELECT * FROM groups ORDER BY academic_year DESC, name ASC")
      : c.env.DB.prepare(
          "SELECT * FROM groups WHERE teacher_id = ? ORDER BY academic_year DESC, name ASC",
        ).bind(payload.sub);

  const rows = await query.all<GroupRow>();
  return c.json({ items: rows.results ?? [] });
});

// ---------------------------------------------------------------
// POST /groups  — solo admin
// ---------------------------------------------------------------
groups.post("/groups", requireAuth("admin"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createGroupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }

  // Validar que el teacher_id efectivamente sea docente
  const teacher = await c.env.DB.prepare("SELECT role FROM users WHERE id = ? AND is_active = 1")
    .bind(parsed.data.teacher_id)
    .first<{ role: string }>();
  if (!teacher || teacher.role !== "teacher") {
    return c.json({ error: "invalid_teacher" }, 400);
  }

  const id = crypto.randomUUID();
  try {
    await c.env.DB.prepare(
      "INSERT INTO groups (id, name, teacher_id, subject_id, grade, academic_year) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(
        id,
        parsed.data.name,
        parsed.data.teacher_id,
        parsed.data.subject_id,
        parsed.data.grade,
        parsed.data.academic_year,
      )
      .run();
  } catch (err) {
    if (err instanceof Error && err.message.includes("FOREIGN KEY")) {
      return c.json({ error: "invalid_subject" }, 400);
    }
    throw err;
  }

  return c.json({ id, ...parsed.data }, 201);
});

// ---------------------------------------------------------------
// POST /groups/:id/members  — admin o docente dueño del grupo
// ---------------------------------------------------------------
const addMembersSchema = z.object({
  student_ids: z.array(z.string().uuid()).min(1).max(100),
});

groups.post("/groups/:id/members", requireAuth("admin", "teacher"), async (c) => {
  const groupId = c.req.param("id");
  const payload = c.get("user")!;

  const group = await c.env.DB.prepare("SELECT teacher_id FROM groups WHERE id = ?")
    .bind(groupId)
    .first<{ teacher_id: string }>();
  if (!group) return c.json({ error: "group_not_found" }, 404);
  if (payload.role === "teacher" && group.teacher_id !== payload.sub) {
    return c.json({ error: "forbidden" }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = addMembersSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }

  // Confirmar que todos son estudiantes
  const placeholders = parsed.data.student_ids.map(() => "?").join(",");
  const rows = await c.env.DB.prepare(
    `SELECT id FROM users WHERE id IN (${placeholders}) AND role = 'student' AND is_active = 1`,
  )
    .bind(...parsed.data.student_ids)
    .all<{ id: string }>();
  const valid = new Set((rows.results ?? []).map((r) => r.id));
  const invalid = parsed.data.student_ids.filter((id) => !valid.has(id));
  if (invalid.length > 0) {
    return c.json({ error: "invalid_students", details: { invalid } }, 400);
  }

  const stmt = c.env.DB.prepare(
    "INSERT OR IGNORE INTO group_members (group_id, student_id) VALUES (?, ?)",
  );
  await c.env.DB.batch(parsed.data.student_ids.map((sid) => stmt.bind(groupId, sid)));

  return c.json({ added: parsed.data.student_ids.length });
});

// ---------------------------------------------------------------
// DELETE /groups/:id/members/:studentId  — admin o docente dueño
// ---------------------------------------------------------------
groups.delete("/groups/:id/members/:studentId", requireAuth("admin", "teacher"), async (c) => {
  const groupId = c.req.param("id");
  const studentId = c.req.param("studentId");
  const payload = c.get("user")!;

  const group = await c.env.DB.prepare("SELECT teacher_id FROM groups WHERE id = ?")
    .bind(groupId)
    .first<{ teacher_id: string }>();
  if (!group) return c.json({ error: "group_not_found" }, 404);
  if (payload.role === "teacher" && group.teacher_id !== payload.sub) {
    return c.json({ error: "forbidden" }, 403);
  }

  await c.env.DB.prepare("DELETE FROM group_members WHERE group_id = ? AND student_id = ?")
    .bind(groupId, studentId)
    .run();
  return c.json({ ok: true });
});

export default groups;
