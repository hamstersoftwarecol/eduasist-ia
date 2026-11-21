import { Hono } from "hono";
import { z } from "zod";
import { evaluateAttempt, type Exercise } from "../lib/evaluation";
import { requireAuth } from "../middleware/auth";
import type { AppVariables, Bindings } from "../types";

const exercises = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

interface ExerciseRow {
  id: string;
  topic_id: string;
  question: string;
  expected_answer: string | null;
  difficulty: number;
  metadata_json: string | null;
  created_by: string | null;
  created_at: string;
}

// ---------------------------------------------------------------
// GET /exercises?topic_id=…  — estudiantes y staff
// ---------------------------------------------------------------
exercises.get("/", requireAuth(), async (c) => {
  const topicId = c.req.query("topic_id");
  if (!topicId) return c.json({ error: "topic_id_required" }, 400);

  const rows = await c.env.DB.prepare(
    `SELECT id, topic_id, question, expected_answer, difficulty, metadata_json, created_by, created_at
     FROM exercises WHERE topic_id = ? ORDER BY difficulty ASC, created_at DESC`,
  )
    .bind(topicId)
    .all<ExerciseRow>();
  return c.json({ items: (rows.results ?? []).map(serialize) });
});

// ---------------------------------------------------------------
// GET /exercises/random?topic_id=…  — estudiante practicando
// ---------------------------------------------------------------
exercises.get("/random", requireAuth("student"), async (c) => {
  const topicId = c.req.query("topic_id");
  if (!topicId) return c.json({ error: "topic_id_required" }, 400);

  const row = await c.env.DB.prepare(
    `SELECT id, topic_id, question, expected_answer, difficulty, metadata_json, created_by, created_at
     FROM exercises WHERE topic_id = ? ORDER BY RANDOM() LIMIT 1`,
  )
    .bind(topicId)
    .first<ExerciseRow>();
  if (!row) return c.json({ error: "no_exercises_for_topic" }, 404);

  // Al estudiante no le devolvemos expected_answer.
  const { expected_answer: _hide, ...pub } = serialize(row);
  void _hide;
  return c.json(pub);
});

// ---------------------------------------------------------------
// POST /exercises  — admin crea ejercicio
// ---------------------------------------------------------------
const createExerciseSchema = z.object({
  topic_id: z.string().uuid(),
  question: z.string().min(5).max(2000),
  expected_answer: z.string().max(2000).nullable().optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  metadata: z
    .object({
      type: z.enum(["open", "multiple_choice", "numeric"]).default("open"),
      options: z.array(z.string().max(500)).max(10).optional(),
    })
    .optional(),
});

exercises.post("/", requireAuth("admin"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createExerciseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const payload = c.get("user")!;
  const id = crypto.randomUUID();
  try {
    await c.env.DB.prepare(
      `INSERT INTO exercises (id, topic_id, question, expected_answer, difficulty, metadata_json, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        parsed.data.topic_id,
        parsed.data.question,
        parsed.data.expected_answer ?? null,
        parsed.data.difficulty ?? 1,
        parsed.data.metadata ? JSON.stringify(parsed.data.metadata) : null,
        payload.sub,
      )
      .run();
  } catch (err) {
    if (err instanceof Error && err.message.includes("FOREIGN KEY")) {
      return c.json({ error: "topic_not_found" }, 404);
    }
    throw err;
  }
  return c.json({ id, ...parsed.data }, 201);
});

// ---------------------------------------------------------------
// PATCH /exercises/:id  — admin edita
// ---------------------------------------------------------------
exercises.patch("/:id", requireAuth("admin"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createExerciseSchema.partial().omit({ topic_id: true }).safeParse(body);
  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return c.json({ error: "validation_error" }, 400);
  }
  const sets: string[] = [];
  const binds: unknown[] = [];
  for (const [k, v] of Object.entries(parsed.data)) {
    if (k === "metadata") {
      sets.push("metadata_json = ?");
      binds.push(v ? JSON.stringify(v) : null);
    } else {
      sets.push(`${k} = ?`);
      binds.push(v);
    }
  }
  binds.push(c.req.param("id"));
  const { meta } = await c.env.DB.prepare(`UPDATE exercises SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...binds)
    .run();
  if (meta.changes === 0) return c.json({ error: "exercise_not_found" }, 404);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------
// DELETE /exercises/:id  — admin elimina
// ---------------------------------------------------------------
exercises.delete("/:id", requireAuth("admin"), async (c) => {
  const { meta } = await c.env.DB.prepare("DELETE FROM exercises WHERE id = ?")
    .bind(c.req.param("id"))
    .run();
  if (meta.changes === 0) return c.json({ error: "exercise_not_found" }, 404);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------
// POST /exercises/:id/attempt  — estudiante responde, se evalúa, se guarda
// ---------------------------------------------------------------
const attemptSchema = z.object({
  user_answer: z.string().min(1).max(4000),
});

exercises.post("/:id/attempt", requireAuth("student"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = attemptSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const exerciseId = c.req.param("id");
  const payload = c.get("user")!;

  const row = await c.env.DB.prepare(
    "SELECT id, question, expected_answer, metadata_json, topic_id FROM exercises WHERE id = ?",
  )
    .bind(exerciseId)
    .first<Exercise & { topic_id: string }>();
  if (!row) return c.json({ error: "exercise_not_found" }, 404);

  const evalResult = await evaluateAttempt(row, parsed.data.user_answer, c.env.AI);

  const attemptId = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO exercise_attempts
       (id, student_id, exercise_id, user_answer, is_correct, score, feedback)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      attemptId,
      payload.sub,
      exerciseId,
      parsed.data.user_answer,
      evalResult.is_correct ? 1 : 0,
      evalResult.score,
      evalResult.feedback,
    )
    .run();

  // Registro adicional en interactions para que el panel docente lo cuente.
  await c.env.DB.prepare(
    `INSERT INTO interactions
       (id, student_id, topic_id, interaction_type, prompt, response, model)
     VALUES (?, ?, ?, 'exercise_feedback', ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      payload.sub,
      row.topic_id,
      `[ejercicio ${exerciseId}] ${parsed.data.user_answer}`,
      evalResult.feedback,
      "evaluator",
    )
    .run();

  return c.json({ attempt_id: attemptId, ...evalResult });
});

function serialize(row: ExerciseRow) {
  return {
    id: row.id,
    topic_id: row.topic_id,
    question: row.question,
    expected_answer: row.expected_answer,
    difficulty: row.difficulty,
    metadata: row.metadata_json ? JSON.parse(row.metadata_json) : null,
    created_at: row.created_at,
  };
}

export default exercises;
