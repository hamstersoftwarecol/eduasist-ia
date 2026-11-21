-- ================================================================
-- EduAsist IA - Esquema inicial
-- Migración 0001: estructura base para usuarios, contenido académico,
-- interacciones con IA y seguimiento docente.
-- ================================================================

-- ---------------------------------------------------------------
-- Usuarios: estudiantes, docentes y administradores
-- ---------------------------------------------------------------
CREATE TABLE users (
    id              TEXT PRIMARY KEY,                  -- UUID v4
    email           TEXT NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,                     -- PBKDF2(SHA-256) en formato "iter$salt_b64$hash_b64"
    full_name       TEXT NOT NULL,
    role            TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
    grade           INTEGER CHECK (grade BETWEEN 6 AND 11),  -- grado escolar (solo estudiantes)
    is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_email ON users(email);

-- ---------------------------------------------------------------
-- Materias y temas (contenido académico)
-- ---------------------------------------------------------------
CREATE TABLE subjects (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    description     TEXT,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE topics (
    id              TEXT PRIMARY KEY,
    subject_id      TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    description     TEXT,
    order_index     INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_topics_subject ON topics(subject_id);

-- ---------------------------------------------------------------
-- Grupos / cursos (relación docente ↔ estudiantes)
-- ---------------------------------------------------------------
CREATE TABLE groups (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,                     -- p.ej. "10-A Matemáticas"
    teacher_id      TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    subject_id      TEXT NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    grade           INTEGER NOT NULL CHECK (grade BETWEEN 6 AND 11),
    academic_year   INTEGER NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE group_members (
    group_id        TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    student_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (group_id, student_id)
);

CREATE INDEX idx_group_members_student ON group_members(student_id);

-- ---------------------------------------------------------------
-- Ejercicios (banco por tema)
-- ---------------------------------------------------------------
CREATE TABLE exercises (
    id              TEXT PRIMARY KEY,
    topic_id        TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    question        TEXT NOT NULL,
    expected_answer TEXT,                              -- NULL si es pregunta abierta evaluada por IA
    difficulty      INTEGER NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
    metadata_json   TEXT,                              -- {type: 'multiple_choice'|'open'|'numeric', options: [...]}
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_exercises_topic ON exercises(topic_id);

-- ---------------------------------------------------------------
-- Intentos de ejercicio (resultado concreto por estudiante)
-- ---------------------------------------------------------------
CREATE TABLE exercise_attempts (
    id              TEXT PRIMARY KEY,
    student_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id     TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    user_answer     TEXT NOT NULL,
    is_correct      INTEGER CHECK (is_correct IN (0, 1)),   -- NULL mientras IA no evalúa
    score           REAL,                              -- 0.0 - 1.0 para evaluaciones parciales
    feedback        TEXT,                              -- retroalimentación generada por IA
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_attempts_student ON exercise_attempts(student_id);
CREATE INDEX idx_attempts_exercise ON exercise_attempts(exercise_id);
CREATE INDEX idx_attempts_student_created ON exercise_attempts(student_id, created_at);

-- ---------------------------------------------------------------
-- Interacciones con la IA (chat / dudas resueltas)
-- Base de la analítica del panel docente.
-- ---------------------------------------------------------------
CREATE TABLE interactions (
    id              TEXT PRIMARY KEY,
    student_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic_id        TEXT REFERENCES topics(id) ON DELETE SET NULL,   -- puede ser NULL si no se logró clasificar
    interaction_type TEXT NOT NULL CHECK (interaction_type IN ('chat', 'exercise_hint', 'exercise_feedback')),
    prompt          TEXT NOT NULL,
    response        TEXT NOT NULL,
    model           TEXT NOT NULL,                     -- p.ej. "@cf/meta/llama-3.1-8b-instruct"
    tokens_in       INTEGER,
    tokens_out      INTEGER,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_interactions_student ON interactions(student_id);
CREATE INDEX idx_interactions_topic ON interactions(topic_id);
CREATE INDEX idx_interactions_created ON interactions(created_at);

-- ---------------------------------------------------------------
-- Material de apoyo (metadatos; los archivos viven en R2)
-- ---------------------------------------------------------------
CREATE TABLE materials (
    id              TEXT PRIMARY KEY,
    topic_id        TEXT REFERENCES topics(id) ON DELETE SET NULL,
    title           TEXT NOT NULL,
    r2_key          TEXT NOT NULL UNIQUE,              -- ruta/clave dentro del bucket MATERIALS
    mime_type       TEXT NOT NULL,
    size_bytes      INTEGER NOT NULL,
    uploaded_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_materials_topic ON materials(topic_id);

-- ---------------------------------------------------------------
-- Retroalimentación de talleres (Epica 6)
-- ---------------------------------------------------------------
CREATE TABLE workshop_feedback (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workshop_name   TEXT NOT NULL,
    rating          INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comments        TEXT,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_workshop_user ON workshop_feedback(user_id);
