-- Migración 0002: campos de perfil preparados para flujos futuros
-- (verificación de email y código institucional INEM).

ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1));
ALTER TABLE users ADD COLUMN institutional_id TEXT;

CREATE UNIQUE INDEX idx_users_institutional_id
    ON users(institutional_id)
    WHERE institutional_id IS NOT NULL;
