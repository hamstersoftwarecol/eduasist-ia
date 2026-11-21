import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { checkRateLimit } from "../lib/rate-limit";
import { requireAuth } from "../middleware/auth";
import type { AppVariables, Bindings } from "../types";

const ai = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

// Modelo por defecto: Llama 3.1 8B instruct (variante "fast", reemplaza a la original
// deprecada en 2026-05). Económico y suficiente para refuerzo académico.
// Fallback a un modelo externo (OpenAI/Anthropic) se añadirá en Sprint 7 si se necesita.
const DEFAULT_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";

// Rate limit: 30 mensajes por hora por estudiante.
const CHAT_LIMIT = 30;
const CHAT_WINDOW_SECONDS = 60 * 60;

const SYSTEM_PROMPT = `Eres EduAsist, un tutor virtual para estudiantes de educación media
del INEM Francisco José de Caldas. Tu rol es acompañar al estudiante con explicaciones
claras, pasos concretos y ejemplos adaptados a su grado.

Reglas:
- Responde SIEMPRE en español, con tono cercano y respetuoso.
- Si el estudiante pregunta algo fuera del ámbito académico, redirígelo con amabilidad.
- NUNCA entregues directamente la respuesta final de un ejercicio: guía con preguntas
  socráticas y pistas progresivas; solo revela la respuesta si el estudiante ya mostró
  su intento.
- Si detectas un error conceptual, señálalo con empatía y ofrece un ejemplo corregido.
- Sé breve: máximo 6 frases por respuesta salvo que el estudiante pida más detalle.`;

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
  topic_id: z.string().uuid().optional(),
  // Historial previo opcional (lo mantiene el cliente; en Sprint 4 se migra a sesiones en DB).
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      }),
    )
    .max(20)
    .optional(),
});

interface AiRunResult {
  response?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

// ---------------------------------------------------------------
// POST /ai/chat  — chat con la IA (solo estudiantes)
// ---------------------------------------------------------------
ai.post("/chat", requireAuth("student"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const payload = c.get("user")!;

  const rl = await checkRateLimit(c.env.SESSIONS, `chat:${payload.sub}`, CHAT_LIMIT, CHAT_WINDOW_SECONDS);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSeconds));
    return c.json({ error: "chat_limit_reached", retry_after_seconds: rl.retryAfterSeconds }, 429);
  }

  const { message, topic_id, history = [] } = parsed.data;

  const messages = [
    { role: "system" as const, content: SYSTEM_PROMPT },
    ...history,
    { role: "user" as const, content: message },
  ];

  let responseText: string;
  let tokensIn: number | null = null;
  let tokensOut: number | null = null;

  try {
    const result = (await c.env.AI.run(DEFAULT_MODEL, { messages, max_tokens: 512 })) as AiRunResult;
    responseText = result.response?.trim() ?? "";
    tokensIn = result.usage?.prompt_tokens ?? null;
    tokensOut = result.usage?.completion_tokens ?? null;
  } catch (err) {
    console.error("Workers AI error:", err);
    return c.json({ error: "ai_provider_failed" }, 502);
  }

  if (!responseText) {
    return c.json({ error: "empty_ai_response" }, 502);
  }

  // Registro de la interacción (base del panel docente).
  const interactionId = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO interactions
       (id, student_id, topic_id, interaction_type, prompt, response, model, tokens_in, tokens_out)
     VALUES (?, ?, ?, 'chat', ?, ?, ?, ?, ?)`,
  )
    .bind(interactionId, payload.sub, topic_id ?? null, message, responseText, DEFAULT_MODEL, tokensIn, tokensOut)
    .run();

  return c.json({
    interaction_id: interactionId,
    response: responseText,
    model: DEFAULT_MODEL,
    remaining_quota: rl.remaining,
  });
});

// ---------------------------------------------------------------
// POST /ai/chat/stream  — igual que /chat pero con SSE (token a token)
// ---------------------------------------------------------------
ai.post("/chat/stream", requireAuth("student"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "validation_error", details: parsed.error.flatten() }, 400);
  }
  const payload = c.get("user")!;

  const rl = await checkRateLimit(c.env.SESSIONS, `chat:${payload.sub}`, CHAT_LIMIT, CHAT_WINDOW_SECONDS);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSeconds));
    return c.json({ error: "chat_limit_reached", retry_after_seconds: rl.retryAfterSeconds }, 429);
  }

  const { message, topic_id, history = [] } = parsed.data;
  const messages = [
    { role: "system" as const, content: SYSTEM_PROMPT },
    ...history,
    { role: "user" as const, content: message },
  ];

  const stream = (await c.env.AI.run(DEFAULT_MODEL, {
    messages,
    max_tokens: 512,
    stream: true,
  })) as unknown as ReadableStream<Uint8Array>;

  return streamSSE(c, async (sse) => {
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
    let full = "";
    let buffer = "";
    const interactionId = crypto.randomUUID();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;

        // Workers AI emite SSE: eventos separados por "\n\n"; cada evento
        // puede tener una o más líneas "data: ...". Bufferamos entre chunks
        // y procesamos solo eventos completos.
        let sep: number;
        while ((sep = buffer.indexOf("\n\n")) !== -1) {
          const event = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          for (const line of event.split("\n")) {
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            try {
              const parsedChunk = JSON.parse(data) as { response?: string };
              if (parsedChunk.response) {
                full += parsedChunk.response;
                // Encapsulamos el token en JSON para no perder espacios en el
                // parser SSE del cliente (el espacio opcional después de "data:"
                // podría confundirse con un espacio significativo del token).
                await sse.writeSSE({
                  event: "token",
                  data: JSON.stringify(parsedChunk.response),
                });
              }
            } catch {
              // fragmento mal formado — ignoramos
            }
          }
        }
      }

      await c.env.DB.prepare(
        `INSERT INTO interactions
           (id, student_id, topic_id, interaction_type, prompt, response, model)
         VALUES (?, ?, ?, 'chat', ?, ?, ?)`,
      )
        .bind(interactionId, payload.sub, topic_id ?? null, message, full, DEFAULT_MODEL)
        .run();

      await sse.writeSSE({
        event: "done",
        data: JSON.stringify({ interaction_id: interactionId, remaining_quota: rl.remaining }),
      });
    } catch (err) {
      console.error("stream error:", err);
      await sse.writeSSE({ event: "error", data: "ai_provider_failed" });
    }
  });
});

// ---------------------------------------------------------------
// GET /ai/history  — historial reciente del estudiante
// ---------------------------------------------------------------
ai.get("/history", requireAuth("student"), async (c) => {
  const payload = c.get("user")!;
  const limit = Math.min(Number.parseInt(c.req.query("limit") ?? "20", 10) || 20, 100);

  const rows = await c.env.DB.prepare(
    `SELECT id, topic_id, interaction_type, prompt, response, created_at
     FROM interactions
     WHERE student_id = ?
     ORDER BY created_at DESC
     LIMIT ?`,
  )
    .bind(payload.sub, limit)
    .all();

  return c.json({ items: rows.results ?? [] });
});

export default ai;
