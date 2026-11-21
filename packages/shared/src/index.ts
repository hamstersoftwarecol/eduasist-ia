export type UserRole = "student" | "teacher" | "admin";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  grade: number | null;
  institutional_id: string | null;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  token: string;
  expires_at: number;
  user: Pick<User, "id" | "email" | "full_name" | "role" | "grade">;
}

export interface ChatRequest {
  message: string;
  topic_id?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface ChatResponse {
  interaction_id: string;
  response: string;
  model: string;
  remaining_quota: number;
}

export interface Interaction {
  id: string;
  topic_id: string | null;
  interaction_type: "chat" | "exercise_hint" | "exercise_feedback";
  prompt: string;
  response: string;
  created_at: string;
}

export interface ApiError {
  error: string;
  details?: unknown;
  retry_after_seconds?: number;
}

// ---------------- Panel docente ----------------
export interface TeacherGroupOverview {
  group_id: string;
  group_name: string;
  grade: number;
  academic_year: number;
  subject_name: string | null;
  student_count: number;
  interactions_30d: number;
}

export interface TeacherStudent {
  student_id: string;
  full_name: string;
  email: string;
  grade: number | null;
  chats_count: number;
  attempts_count: number;
  accuracy: number | null;
  last_active_at: string | null;
}

export interface TopicDifficulty {
  topic_id: string;
  topic_name: string;
  subject_name: string;
  interactions_30d: number;
  attempts_30d: number;
  accuracy: number | null;
}

// ---------------- Contenido académico ----------------
export interface Subject {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

export interface Topic {
  id: string;
  subject_id: string;
  name: string;
  description: string | null;
  order_index: number;
  created_at: string;
}

// ---------------- Ejercicios ----------------
export type ExerciseType = "open" | "multiple_choice" | "numeric";

export interface ExerciseMetadata {
  type: ExerciseType;
  options?: string[];
}

/** Lo que la API devuelve al estudiante (sin expected_answer). */
export interface ExercisePublic {
  id: string;
  topic_id: string;
  question: string;
  difficulty: number;
  metadata: ExerciseMetadata | null;
  created_at: string;
}

export interface AttemptResult {
  attempt_id: string;
  is_correct: boolean;
  score: number;
  feedback: string;
}
