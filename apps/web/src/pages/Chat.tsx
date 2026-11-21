import { useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useTopicPicker } from "../lib/useTopicPicker";

interface Message {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}

export function Chat() {
  const { token, user } = useAuth();
  const picker = useTopicPicker(token);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !token || busy) return;

    setError(null);
    setBusy(true);
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    const userMsg: Message = { role: "user", content: trimmed };
    const assistantMsg: Message = { role: "assistant", content: "", streaming: true };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await api.chatStream(
        { message: trimmed, history, topic_id: picker.topicId || undefined },
        token,
        (chunk) => {
          setMessages((prev) => {
            const next = prev.slice();
            const last = next[next.length - 1]!;
            next[next.length - 1] = { ...last, content: last.content + chunk };
            return next;
          });
        },
        controller.signal,
      );
      setMessages((prev) => {
        const next = prev.slice();
        const last = next[next.length - 1]!;
        next[next.length - 1] = { ...last, streaming: false };
        return next;
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === "chat_limit_reached") {
        setError(`Alcanzaste el límite por hora. Intenta en ~${err.retryAfterSeconds ?? 0}s.`);
      } else {
        setError("Hubo un problema al generar la respuesta. Intenta de nuevo.");
      }
      // Quita la burbuja del asistente vacía si falló antes del primer token.
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === "assistant" && last.content === "") return prev.slice(0, -1);
        return prev;
      });
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  return (
    <div className="flex h-[calc(100vh-10rem)] flex-col rounded-lg border bg-white shadow-sm">
      <div className="border-b px-4 py-3">
        <h1 className="font-semibold">Chat con EduAsist</h1>
        <p className="text-xs text-slate-500">
          Hola {user?.full_name?.split(" ")[0]}, pregunta lo que necesites repasar.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            className="input max-w-[220px]"
            value={picker.subjectId}
            onChange={(e) => picker.setSubjectId(e.target.value)}
            disabled={busy}
          >
            <option value="">Materia (opcional)</option>
            {picker.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            className="input max-w-[220px]"
            value={picker.topicId}
            onChange={(e) => picker.setTopicId(e.target.value)}
            disabled={busy || !picker.subjectId}
          >
            <option value="">Tema (opcional)</option>
            {picker.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-500">
            Clasifica tu duda para que tu docente vea en qué temas tienes más preguntas.
          </p>
        </div>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="rounded-md bg-brand-50 p-4 text-sm text-brand-700">
            Prueba con: <em>"¿Puedes ayudarme a entender las funciones cuadráticas?"</em>
          </div>
        )}
        {messages.map((m, i) => (
          <Bubble key={i} message={m} />
        ))}
      </div>
      {error && <p className="px-4 py-2 text-sm text-red-600">{error}</p>}
      <form onSubmit={onSubmit} className="flex gap-2 border-t p-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Escribe tu duda…"
          className="input flex-1"
          disabled={busy}
        />
        <button type="submit" disabled={busy || !input.trim()} className="btn-primary">
          {busy ? "…" : "Enviar"}
        </button>
      </form>
    </div>
  );
}

function Bubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[75%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-sm ${
          isUser ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-900"
        }`}
      >
        {message.content}
        {message.streaming && <span className="ml-1 animate-pulse text-slate-400">▍</span>}
      </div>
    </div>
  );
}
