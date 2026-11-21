import { useState, type FormEvent } from "react";
import type { AttemptResult, ExercisePublic } from "@eduasist/shared";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useTopicPicker } from "../lib/useTopicPicker";

export function Practice() {
  const { token } = useAuth();
  const picker = useTopicPicker(token);
  const [exercise, setExercise] = useState<ExercisePublic | null>(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "submitting">("idle");
  const [error, setError] = useState<string | null>(null);

  async function loadExercise() {
    if (!token || !picker.topicId) return;
    setError(null);
    setResult(null);
    setAnswer("");
    setStatus("loading");
    try {
      const ex = await api.randomExercise(picker.topicId, token);
      setExercise(ex);
    } catch (err) {
      if (err instanceof ApiError && err.code === "no_exercises_for_topic") {
        setError("Este tema aún no tiene ejercicios. Prueba con otro.");
        setExercise(null);
      } else {
        setError("No se pudo cargar un ejercicio.");
      }
    } finally {
      setStatus("idle");
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!token || !exercise || !answer.trim()) return;
    setStatus("submitting");
    setError(null);
    try {
      const res = await api.submitAttempt(exercise.id, answer, token);
      setResult(res);
    } catch {
      setError("No se pudo registrar la respuesta. Intenta de nuevo.");
    } finally {
      setStatus("idle");
    }
  }

  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold">Practicar</h1>
        <p className="text-sm text-slate-500">Elige un tema y resuelve un ejercicio aleatorio.</p>
      </header>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4 shadow-sm">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Materia</span>
          <select
            className="input w-56"
            value={picker.subjectId}
            onChange={(e) => picker.setSubjectId(e.target.value)}
          >
            <option value="">— Selecciona —</option>
            {picker.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Tema</span>
          <select
            className="input w-56"
            value={picker.topicId}
            onChange={(e) => picker.setTopicId(e.target.value)}
            disabled={!picker.subjectId}
          >
            <option value="">— Selecciona —</option>
            {picker.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={loadExercise}
          disabled={!picker.topicId || status === "loading"}
          className="btn-primary"
        >
          {status === "loading" ? "Cargando…" : exercise ? "Otro ejercicio" : "Empezar"}
        </button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {exercise && (
        <div className="rounded-lg border bg-white p-5 shadow-sm">
          <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
            <span className="rounded-full bg-slate-100 px-2 py-0.5">
              Dificultad {exercise.difficulty}/5
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5">
              {exercise.metadata?.type ?? "abierta"}
            </span>
          </div>
          <p className="mb-4 whitespace-pre-wrap font-medium">{exercise.question}</p>

          {!result ? (
            <form onSubmit={submit} className="space-y-3">
              {exercise.metadata?.type === "multiple_choice" && exercise.metadata.options ? (
                <div className="space-y-2">
                  {exercise.metadata.options.map((opt) => (
                    <label key={opt} className="flex items-center gap-2 rounded border p-2 hover:bg-slate-50">
                      <input
                        type="radio"
                        name="opt"
                        value={opt}
                        checked={answer === opt}
                        onChange={(e) => setAnswer(e.target.value)}
                      />
                      <span className="text-sm">{opt}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <textarea
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Escribe tu respuesta…"
                  className="input h-28 resize-y"
                  required
                />
              )}
              <button
                type="submit"
                disabled={!answer.trim() || status === "submitting"}
                className="btn-primary"
              >
                {status === "submitting" ? "Evaluando…" : "Enviar respuesta"}
              </button>
            </form>
          ) : (
            <FeedbackCard result={result} onNext={loadExercise} />
          )}
        </div>
      )}
    </section>
  );
}

function FeedbackCard({ result, onNext }: { result: AttemptResult; onNext: () => void }) {
  const tone = result.is_correct
    ? "border-green-300 bg-green-50 text-green-900"
    : "border-amber-300 bg-amber-50 text-amber-900";
  return (
    <div className={`rounded-lg border p-4 ${tone}`}>
      <p className="mb-1 text-sm font-semibold">
        {result.is_correct ? "¡Correcto!" : "Aún no es correcto"}{" "}
        <span className="font-normal text-slate-600">· puntaje {Math.round(result.score * 100)}%</span>
      </p>
      <p className="mb-3 whitespace-pre-wrap text-sm">{result.feedback}</p>
      <button onClick={onNext} className="btn-primary">
        Siguiente
      </button>
    </div>
  );
}
