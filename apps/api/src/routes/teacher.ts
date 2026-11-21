import { Hono, type Context } from "hono";
import { requireAuth } from "../middleware/auth";
import type { AppVariables, Bindings } from "../types";

type AppContext = Context<{ Bindings: Bindings; Variables: AppVariables }>;

const teacher = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

// ---------------------------------------------------------------
// Helper: confirma que `payload.sub` es dueño del grupo (o admin).
// ---------------------------------------------------------------
async function assertGroupAccess(
  c: AppContext,
  groupId: string,
): Promise<{ ok: true } | { ok: false; status: 404 | 403; code: string }> {
  const payload = c.get("user")!;
  const row = await c.env.DB.prepare("SELECT teacher_id FROM groups WHERE id = ?")
    .bind(groupId)
    .first<{ teacher_id: string }>();
  if (!row) return { ok: false, status: 404, code: "group_not_found" };
  if (payload.role !== "admin" && row.teacher_id !== payload.sub) {
    return { ok: false, status: 403, code: "forbidden" };
  }
  return { ok: true };
}

// ================================================================
// GET /teacher/overview
// Resumen de los grupos del docente:
// cantidad de estudiantes, interacciones en los últimos 30 días.
// ================================================================
teacher.get("/overview", requireAuth("teacher", "admin"), async (c) => {
  const payload = c.get("user")!;
  const scopeClause = payload.role === "admin" ? "" : "WHERE g.teacher_id = ?";
  const binds = payload.role === "admin" ? [] : [payload.sub];

  const rows = await c.env.DB.prepare(
    `
    SELECT
      g.id               AS group_id,
      g.name             AS group_name,
      g.grade            AS grade,
      g.academic_year    AS academic_year,
      s.name             AS subject_name,
      COUNT(DISTINCT gm.student_id)      AS student_count,
      COUNT(DISTINCT i.id)               AS interactions_30d
    FROM groups g
    LEFT JOIN subjects s      ON s.id = g.subject_id
    LEFT JOIN group_members gm ON gm.group_id = g.id
    LEFT JOIN interactions i   ON i.student_id = gm.student_id
                               AND i.created_at >= datetime('now', '-30 days')
    ${scopeClause}
    GROUP BY g.id
    ORDER BY g.academic_year DESC, g.name ASC
    `,
  )
    .bind(...binds)
    .all();

  return c.json({ items: rows.results ?? [] });
});

// ================================================================
// GET /teacher/groups/:id/students
// Estudiantes del grupo con sus métricas (intentos y chats).
// ================================================================
teacher.get("/groups/:id/students", requireAuth("teacher", "admin"), async (c) => {
  const groupId = c.req.param("id");
  const access = await assertGroupAccess(c, groupId);
  if (!access.ok) return c.json({ error: access.code }, access.status);

  const rows = await c.env.DB.prepare(
    `
    SELECT
      u.id                                               AS student_id,
      u.full_name                                        AS full_name,
      u.email                                            AS email,
      u.grade                                            AS grade,
      COUNT(DISTINCT i.id)                               AS chats_count,
      COUNT(DISTINCT ea.id)                              AS attempts_count,
      AVG(CASE WHEN ea.is_correct = 1 THEN 1.0
               WHEN ea.is_correct = 0 THEN 0.0
               ELSE NULL END)                            AS accuracy,
      MAX(COALESCE(i.created_at, ea.created_at))         AS last_active_at
    FROM group_members gm
    JOIN users u            ON u.id = gm.student_id
    LEFT JOIN interactions i       ON i.student_id = u.id
    LEFT JOIN exercise_attempts ea ON ea.student_id = u.id
    WHERE gm.group_id = ?
    GROUP BY u.id
    ORDER BY u.full_name ASC
    `,
  )
    .bind(groupId)
    .all();

  return c.json({ items: rows.results ?? [] });
});

// ================================================================
// GET /teacher/groups/:id/difficulties
// Temas con más interacciones en los últimos 30 días para el grupo.
// Heurística de "dificultad": un tema con muchas preguntas repetidas
// y poca precisión en ejercicios. Se devuelven ambos para que el
// cliente decida cómo presentarlo.
// ================================================================
teacher.get("/groups/:id/difficulties", requireAuth("teacher", "admin"), async (c) => {
  const groupId = c.req.param("id");
  const access = await assertGroupAccess(c, groupId);
  if (!access.ok) return c.json({ error: access.code }, access.status);

  const rows = await c.env.DB.prepare(
    `
    SELECT
      t.id                            AS topic_id,
      t.name                          AS topic_name,
      s.name                          AS subject_name,
      COUNT(DISTINCT i.id)            AS interactions_30d,
      COUNT(DISTINCT ea.id)           AS attempts_30d,
      AVG(CASE WHEN ea.is_correct = 1 THEN 1.0
               WHEN ea.is_correct = 0 THEN 0.0
               ELSE NULL END)         AS accuracy
    FROM topics t
    JOIN subjects s ON s.id = t.subject_id
    LEFT JOIN interactions i
      ON i.topic_id = t.id
     AND i.created_at >= datetime('now', '-30 days')
     AND i.student_id IN (SELECT student_id FROM group_members WHERE group_id = ?1)
    LEFT JOIN exercises ex ON ex.topic_id = t.id
    LEFT JOIN exercise_attempts ea
      ON ea.exercise_id = ex.id
     AND ea.created_at >= datetime('now', '-30 days')
     AND ea.student_id IN (SELECT student_id FROM group_members WHERE group_id = ?1)
    GROUP BY t.id
    HAVING interactions_30d > 0 OR attempts_30d > 0
    ORDER BY interactions_30d DESC, accuracy ASC NULLS LAST
    LIMIT 20
    `,
  )
    .bind(groupId)
    .all();

  return c.json({ items: rows.results ?? [] });
});

// ================================================================
// GET /teacher/groups/:id/export.csv
// Exporta un CSV con los estudiantes del grupo y sus métricas.
// ================================================================
teacher.get("/groups/:id/export.csv", requireAuth("teacher", "admin"), async (c) => {
  const groupId = c.req.param("id");
  const access = await assertGroupAccess(c, groupId);
  if (!access.ok) return c.json({ error: access.code }, access.status);

  const rows = await c.env.DB.prepare(
    `
    SELECT
      u.full_name,
      u.email,
      u.grade,
      COUNT(DISTINCT i.id)                               AS chats,
      COUNT(DISTINCT ea.id)                              AS attempts,
      ROUND(AVG(CASE WHEN ea.is_correct = 1 THEN 1.0
                     WHEN ea.is_correct = 0 THEN 0.0
                     ELSE NULL END), 3)                  AS accuracy
    FROM group_members gm
    JOIN users u            ON u.id = gm.student_id
    LEFT JOIN interactions i       ON i.student_id = u.id
    LEFT JOIN exercise_attempts ea ON ea.student_id = u.id
    WHERE gm.group_id = ?
    GROUP BY u.id
    ORDER BY u.full_name ASC
    `,
  )
    .bind(groupId)
    .all<Record<string, string | number | null>>();

  const escape = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["full_name", "email", "grade", "chats", "attempts", "accuracy"];
  const lines = [
    header.join(","),
    ...(rows.results ?? []).map((r) => header.map((h) => escape(r[h])).join(",")),
  ];
  const csv = lines.join("\n") + "\n";

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="grupo-${groupId}.csv"`,
    },
  });
});

export default teacher;
