import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import authRoutes from "./routes/auth";
import usersRoutes from "./routes/users";
import aiRoutes from "./routes/ai";
import contentRoutes from "./routes/content";
import exercisesRoutes from "./routes/exercises";
import groupsRoutes from "./routes/groups";
import teacherRoutes from "./routes/teacher";
import type { AppVariables, Bindings } from "./types";

const app = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

app.use("*", logger());
app.use(
  "*",
  cors({
    origin: (origin) => origin, // en producción: restringir al dominio de Pages
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
  }),
);

// Health check
app.get("/", (c) => c.json({ ok: true, service: "eduasist-api", env: c.env.ENVIRONMENT }));

// Auth (público)
app.route("/auth", authRoutes);

// Perfil y administración de usuarios (requieren JWT en cada ruta)
app.route("/", usersRoutes);

// Módulo de IA (Sprint 3+)
app.route("/ai", aiRoutes);

// Contenido académico (materias y temas — Épica 5)
app.route("/", contentRoutes);

// Banco de ejercicios y práctica (Épica 5 + Épica 3)
app.route("/exercises", exercisesRoutes);

// Grupos y membresía (Épica 4 base)
app.route("/", groupsRoutes);

// Panel docente (Épica 4)
app.route("/teacher", teacherRoutes);

// Fallback
app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error("Unhandled error:", err);
  return c.json({ error: "internal_server_error" }, 500);
});

export default app;
