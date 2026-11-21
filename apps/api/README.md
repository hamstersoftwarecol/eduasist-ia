# @eduasist/api

Worker de Cloudflare (Hono) para EduAsist IA.

## Puesta en marcha (una vez)

```bash
# 1. Instalar dependencias desde la raíz del monorepo
pnpm install

# 2. Crear recursos de Cloudflare (desde apps/api/)
cd apps/api
npx wrangler login
npx wrangler d1 create eduasist_db
npx wrangler kv namespace create SESSIONS
npx wrangler r2 bucket create eduasist-materials

# 3. Pegar los IDs devueltos en wrangler.toml (campos REEMPLAZAR_CON_ID_REAL)

# 4. Configurar el secreto JWT para producción
npx wrangler secret put JWT_SECRET

# 5. Para desarrollo local, copiar .dev.vars.example a .dev.vars
cp .dev.vars.example .dev.vars
# y editar el valor

# 6. Aplicar migraciones (local)
pnpm db:migrate:local

# 7. Ejecutar en desarrollo
pnpm dev
```

## Endpoints disponibles

### Público
| Método | Ruta             | Descripción                                 |
|--------|------------------|---------------------------------------------|
| GET    | `/`              | Health check                                |
| POST   | `/auth/register` | Registro de estudiante                      |
| POST   | `/auth/login`    | Login (cualquier rol). Rate limit: 10/15min |

### Autenticado (Authorization: Bearer <token>)

| Método | Ruta                                       | Rol                 | Descripción                       |
|--------|--------------------------------------------|---------------------|-----------------------------------|
| GET    | `/me`                                      | cualquiera          | Perfil completo                   |
| PATCH  | `/me`                                      | cualquiera          | Actualiza nombre/grado/id inst.   |
| PUT    | `/me/password`                             | cualquiera          | Cambia contraseña                 |
| POST   | `/admin/users`                             | admin               | Crea docente o admin              |
| POST   | `/ai/chat`                                 | student             | Chat con IA (30/h)                |
| POST   | `/ai/chat/stream`                          | student             | Chat con IA, SSE                  |
| GET    | `/ai/history`                              | student             | Historial de interacciones        |
| GET    | `/subjects`                                | cualquiera          | Lista materias                    |
| POST   | `/subjects`                                | admin               | Crea materia                      |
| PATCH  | `/subjects/:id`                            | admin               | Edita materia                     |
| DELETE | `/subjects/:id`                            | admin               | Elimina materia (CASCADE)         |
| GET    | `/topics?subject_id=…`                     | cualquiera          | Lista temas                       |
| POST   | `/topics`                                  | admin               | Crea tema                         |
| PATCH  | `/topics/:id`                              | admin               | Edita tema                        |
| DELETE | `/topics/:id`                              | admin               | Elimina tema                      |
| GET    | `/groups`                                  | admin, teacher      | Lista grupos (admin: todos)       |
| POST   | `/groups`                                  | admin               | Crea grupo                        |
| POST   | `/groups/:id/members`                      | admin, docente dueño | Inscribe estudiantes              |
| DELETE | `/groups/:id/members/:studentId`           | admin, docente dueño | Retira estudiante                 |
| GET    | `/teacher/overview`                        | teacher, admin      | Resumen de grupos del docente     |
| GET    | `/teacher/groups/:id/students`             | teacher, admin      | Estudiantes del grupo + métricas  |
| GET    | `/teacher/groups/:id/difficulties`         | teacher, admin      | Temas con más dudas (30 días)     |
| GET    | `/teacher/groups/:id/export.csv`           | teacher, admin      | CSV de estudiantes del grupo      |
| GET    | `/exercises?topic_id=…`                    | cualquiera          | Lista ejercicios del tema         |
| GET    | `/exercises/random?topic_id=…`             | student             | Trae ejercicio aleatorio          |
| POST   | `/exercises`                               | admin               | Crea ejercicio                    |
| PATCH  | `/exercises/:id`                           | admin               | Edita ejercicio                   |
| DELETE | `/exercises/:id`                           | admin               | Elimina ejercicio                 |
| POST   | `/exercises/:id/attempt`                   | student             | Envía respuesta; evalúa y guarda  |

### Seed del admin inicial

```bash
# genera un .admin-seed.sql
node scripts/seed-admin.mjs admin@inem.edu.co "Admin INEM" MiPass123!

# aplicarlo
npx wrangler d1 execute eduasist_db --local  --file=./.admin-seed.sql
npx wrangler d1 execute eduasist_db --remote --file=./.admin-seed.sql
rm .admin-seed.sql   # no comitear
```

### Ejemplos

```bash
# Registrar
curl -X POST http://localhost:8787/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"ana@inem.edu.co","password":"Contrasena123!","full_name":"Ana Pérez","grade":10}'

# Login
curl -X POST http://localhost:8787/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ana@inem.edu.co","password":"Contrasena123!"}'

# Ruta protegida
curl http://localhost:8787/me -H "Authorization: Bearer <token>"
```
