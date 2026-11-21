import { Hono } from "hono";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import type { AppVariables, Bindings } from "../types";

const content = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

// ================================================================
// SUBJECTS (materias)
// ================================================================
interface SubjectRow {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

const subjectSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  description: z.string().max(1000).trim().nullable().optional(),
});

// GET /subjects  — cualquier rol autenticado
content.get("/subjects", requireAuth(), async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT id, name, description, created_at FROM subjects ORDER BY name ASC",
  ).all<SubjectRow>();
  return c.json({ items: rows.results ?? [] });
});

// POST /subjects  — solo admin
content.post("/subjects", requireAuth("admin"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = subjectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const id = crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO subjects (id, name, description) VALUES (?, ?, ?)")
    .bind(id, parsed.data.name, parsed.data.description ?? null)
    .run();
  return c.json({ id, ...parsed.data }, 201);
});

// PATCH /subjects/:id  — solo admin
content.patch("/subjects/:id", requireAuth("admin"), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = subjectSchema.partial().safeParse(body);
  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return c.json({ error: "validation_error" }, 400);
  }
  const sets: string[] = [];
  const binds: unknown[] = [];
  if (parsed.data.name !== undefined) {
    sets.push("name = ?");
    binds.push(parsed.data.name);
  }
  if (parsed.data.description !== undefined) {
    sets.push("description = ?");
    binds.push(parsed.data.description);
  }
  binds.push(id);
  const { meta } = await c.env.DB.prepare(`UPDATE subjects SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...binds)
    .run();
  if (meta.changes === 0) return c.json({ error: "subject_not_found" }, 404);
  return c.json({ ok: true });
});

// DELETE /subjects/:id  — solo admin  (CASCADE elimina topics y por efecto exercises)
content.delete("/subjects/:id", requireAuth("admin"), async (c) => {
  const { meta } = await c.env.DB.prepare("DELETE FROM subjects WHERE id = ?")
    .bind(c.req.param("id"))
    .run();
  if (meta.changes === 0) return c.json({ error: "subject_not_found" }, 404);
  return c.json({ ok: true });
});

// ================================================================
// TOPICS (temas, anidados por materia)
// ================================================================
interface TopicRow {
  id: string;
  subject_id: string;
  name: string;
  description: string | null;
  order_index: number;
  created_at: string;
}

const topicSchema = z.object({
  subject_id: z.string().uuid(),
  name: z.string().min(2).max(120).trim(),
  description: z.string().max(1000).trim().nullable().optional(),
  order_index: z.number().int().min(0).max(999).optional(),
});

// GET /topics?subject_id=...  — cualquier rol autenticado
content.get("/topics", requireAuth(), async (c) => {
  const subjectId = c.req.query("subject_id");
  const query = subjectId
    ? c.env.DB.prepare(
        "SELECT id, subject_id, name, description, order_index, created_at FROM topics WHERE subject_id = ? ORDER BY order_index ASC, name ASC",
      ).bind(subjectId)
    : c.env.DB.prepare(
        "SELECT id, subject_id, name, description, order_index, created_at FROM topics ORDER BY subject_id, order_index, name",
      );
  const rows = await query.all<TopicRow>();
  return c.json({ items: rows.results ?? [] });
});

// POST /topics  — solo admin
content.post("/topics", requireAuth("admin"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = topicSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const id = crypto.randomUUID();
  try {
    await c.env.DB.prepare(
      "INSERT INTO topics (id, subject_id, name, description, order_index) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(id, parsed.data.subject_id, parsed.data.name, parsed.data.description ?? null, parsed.data.order_index ?? 0)
      .run();
  } catch (err) {
    if (err instanceof Error && err.message.includes("FOREIGN KEY")) {
      return c.json({ error: "subject_not_found" }, 404);
    }
    throw err;
  }
  return c.json({ id, ...parsed.data }, 201);
});

// PATCH /topics/:id  — solo admin
content.patch("/topics/:id", requireAuth("admin"), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = topicSchema.partial().omit({ subject_id: true }).safeParse(body);
  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return c.json({ error: "validation_error" }, 400);
  }
  const sets: string[] = [];
  const binds: unknown[] = [];
  for (const [k, v] of Object.entries(parsed.data)) {
    sets.push(`${k} = ?`);
    binds.push(v);
  }
  binds.push(id);
  const { meta } = await c.env.DB.prepare(`UPDATE topics SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...binds)
    .run();
  if (meta.changes === 0) return c.json({ error: "topic_not_found" }, 404);
  return c.json({ ok: true });
});

// DELETE /topics/:id  — solo admin
content.delete("/topics/:id", requireAuth("admin"), async (c) => {
  const { meta } = await c.env.DB.prepare("DELETE FROM topics WHERE id = ?")
    .bind(c.req.param("id"))
    .run();
  if (meta.changes === 0) return c.json({ error: "topic_not_found" }, 404);
  return c.json({ ok: true });
});

export default content;
