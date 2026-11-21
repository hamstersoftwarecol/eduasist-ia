import type {
  AttemptResult,
  AuthResponse,
  ChatRequest,
  ChatResponse,
  ExercisePublic,
  Interaction,
  Subject,
  TeacherGroupOverview,
  TeacherStudent,
  Topic,
  TopicDifficulty,
  User,
} from "@eduasist/shared";

// Prefijo configurable: en dev usa el proxy de Vite ("/api"), en prod la URL absoluta del Worker.
const BASE = import.meta.env.VITE_API_BASE ?? "/api";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public details?: unknown,
    public retryAfterSeconds?: number,
  ) {
    super(code);
  }
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const body = isJson ? await res.json() : null;

  if (!res.ok) {
    throw new ApiError(res.status, body?.error ?? "unknown_error", body?.details, body?.retry_after_seconds);
  }
  return body as T;
}

export const api = {
  register: (data: { email: string; password: string; full_name: string; grade: number }) =>
    request<AuthResponse>("/auth/register", { method: "POST", body: JSON.stringify(data) }),

  login: (data: { email: string; password: string }) =>
    request<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(data) }),

  me: (token: string) => request<User>("/me", {}, token),

  chat: (data: ChatRequest, token: string) =>
    request<ChatResponse>("/ai/chat", { method: "POST", body: JSON.stringify(data) }, token),

  history: (token: string) => request<{ items: Interaction[] }>("/ai/history?limit=50", {}, token),

  // Panel docente
  teacherOverview: (token: string) =>
    request<{ items: TeacherGroupOverview[] }>("/teacher/overview", {}, token),
  teacherStudents: (groupId: string, token: string) =>
    request<{ items: TeacherStudent[] }>(`/teacher/groups/${groupId}/students`, {}, token),
  teacherDifficulties: (groupId: string, token: string) =>
    request<{ items: TopicDifficulty[] }>(`/teacher/groups/${groupId}/difficulties`, {}, token),
  teacherExportCsvUrl: (groupId: string) => `${BASE}/teacher/groups/${groupId}/export.csv`,

  // Contenido académico
  listSubjects: (token: string) => request<{ items: Subject[] }>("/subjects", {}, token),
  listTopics: (subjectId: string, token: string) =>
    request<{ items: Topic[] }>(`/topics?subject_id=${encodeURIComponent(subjectId)}`, {}, token),

  // Ejercicios
  randomExercise: (topicId: string, token: string) =>
    request<ExercisePublic>(`/exercises/random?topic_id=${encodeURIComponent(topicId)}`, {}, token),
  submitAttempt: (exerciseId: string, user_answer: string, token: string) =>
    request<AttemptResult>(
      `/exercises/${exerciseId}/attempt`,
      { method: "POST", body: JSON.stringify({ user_answer }) },
      token,
    ),

  /**
   * Chat con streaming SSE. Llama a `onToken` por cada fragmento y resuelve con el id de la interacción.
   */
  chatStream: async (
    data: ChatRequest,
    token: string,
    onToken: (chunk: string) => void,
    signal?: AbortSignal,
  ): Promise<{ interaction_id: string; remaining_quota: number }> => {
    const res = await fetch(`${BASE}/ai/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
      signal,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "unknown_error" }));
      throw new ApiError(res.status, body.error, body.details, body.retry_after_seconds);
    }
    if (!res.body) throw new ApiError(500, "no_response_body");

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let meta: { interaction_id: string; remaining_quota: number } | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const events = buffer.split("\n\n");
      buffer = events.pop() ?? "";
      for (const block of events) {
        const lines = block.split("\n");
        const eventLine = lines.find((l) => l.startsWith("event:"));
        const dataLine = lines.find((l) => l.startsWith("data:"));
        if (!eventLine || !dataLine) continue;
        const evt = eventLine.slice(6).trim();
        const d = dataLine.slice(5).trim();
        if (evt === "token") onToken(JSON.parse(d) as string);
        else if (evt === "done") meta = JSON.parse(d);
        else if (evt === "error") throw new ApiError(502, d);
      }
    }
    if (!meta) throw new ApiError(502, "stream_incomplete");
    return meta;
  },
};
