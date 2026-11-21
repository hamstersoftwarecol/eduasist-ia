import type { Ai } from "@cloudflare/workers-types";

export interface Exercise {
  id: string;
  question: string;
  expected_answer: string | null;
  metadata_json: string | null;
}

export interface EvalResult {
  is_correct: boolean;
  score: number; // 0..1
  feedback: string;
}

const AI_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";

// --- Normalizaciones livianas para comparación textual ---
function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumeric(s: string): number | null {
  const n = Number.parseFloat(s.replace(",", ".").trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Evalúa un intento:
 *  1. Si es `multiple_choice` o `numeric`, se evalúa localmente (sin IA).
 *  2. Si hay `expected_answer` y el alumno respondió exactamente igual (normalizado), correcto directo.
 *  3. En otro caso, se pide a la IA una evaluación en JSON.
 */
export async function evaluateAttempt(
  exercise: Exercise,
  userAnswer: string,
  ai: Ai,
): Promise<EvalResult> {
  const meta = exercise.metadata_json
    ? (safeJson(exercise.metadata_json) as { type?: string; options?: string[] } | null)
    : null;
  const type = meta?.type ?? "open";

  // 1. multiple_choice: comparación directa del valor elegido.
  if (type === "multiple_choice" && exercise.expected_answer) {
    const ok = normalize(userAnswer) === normalize(exercise.expected_answer);
    return {
      is_correct: ok,
      score: ok ? 1 : 0,
      feedback: ok
        ? "¡Correcto! Buen trabajo."
        : `La opción correcta era: ${exercise.expected_answer}. Repasa este tema.`,
    };
  }

  // 2. numeric: parseo y comparación con tolerancia.
  if (type === "numeric" && exercise.expected_answer) {
    const expected = parseNumeric(exercise.expected_answer);
    const got = parseNumeric(userAnswer);
    if (expected === null || got === null) {
      return { is_correct: false, score: 0, feedback: "No pude interpretar tu respuesta como número." };
    }
    const tolerance = Math.max(1e-6, Math.abs(expected) * 1e-4);
    const ok = Math.abs(got - expected) <= tolerance;
    return {
      is_correct: ok,
      score: ok ? 1 : 0,
      feedback: ok
        ? "¡Correcto!"
        : `Tu respuesta (${got}) no coincide con la esperada (${expected}). Revisa el procedimiento.`,
    };
  }

  // 3. Coincidencia textual exacta cuando hay expected_answer → ahorra tokens.
  if (exercise.expected_answer && normalize(userAnswer) === normalize(exercise.expected_answer)) {
    return { is_correct: true, score: 1, feedback: "¡Correcto!" };
  }

  // 4. Evaluación con IA (respuesta abierta o similar).
  return await aiEvaluate(exercise, userAnswer, ai);
}

async function aiEvaluate(exercise: Exercise, userAnswer: string, ai: Ai): Promise<EvalResult> {
  const system =
    `Eres un evaluador académico. Recibes una pregunta, (opcionalmente) la respuesta esperada ` +
    `y la respuesta del estudiante. Debes decidir si el estudiante acertó y dar retroalimentación ` +
    `breve en español (máximo 4 frases). SIEMPRE respondes con JSON válido con esta forma exacta: ` +
    `{"is_correct": boolean, "score": number entre 0 y 1, "feedback": string}. No devuelvas nada más.`;

  const user =
    `Pregunta: ${exercise.question}\n` +
    (exercise.expected_answer ? `Respuesta esperada: ${exercise.expected_answer}\n` : "") +
    `Respuesta del estudiante: ${userAnswer}\n` +
    `Devuelve solo el JSON.`;

  try {
    const result = (await ai.run(AI_MODEL, {
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: 256,
    })) as { response?: string };

    const text = (result.response ?? "").trim();
    const json = extractJson(text);
    if (!json) throw new Error("no_json");
    const parsed = safeJson(json) as Partial<EvalResult> | null;
    if (!parsed || typeof parsed.is_correct !== "boolean") throw new Error("invalid_shape");

    return {
      is_correct: parsed.is_correct,
      score: clamp01(typeof parsed.score === "number" ? parsed.score : parsed.is_correct ? 1 : 0),
      feedback: typeof parsed.feedback === "string" && parsed.feedback.trim()
        ? parsed.feedback.trim()
        : "Respuesta registrada.",
    };
  } catch (err) {
    console.error("AI eval failed:", err);
    return {
      is_correct: false,
      score: 0,
      feedback: "No pude evaluar automáticamente tu respuesta. Tu intento quedó registrado para revisión.",
    };
  }
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** Extrae el primer objeto JSON de un string que pueda tener texto alrededor. */
function extractJson(text: string): string | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  return text.slice(start, end + 1);
}
