# Credenciales y datos de infraestructura — EduAsist IA

> **⚠️ Confidencial.** Este archivo contiene secretos en texto plano. Mantén
> el repositorio **privado**, no lo publiques, no lo compartas por canales
> no cifrados y no pegues su contenido en servicios externos (pastebins,
> chats públicos, issues de GitHub).
>
> A futuro conviene reemplazar este archivo por un vault (1Password,
> Bitwarden) o cifrarlo en el repo con [`git-crypt`](https://github.com/AGWA/git-crypt)
> o [`sops`](https://github.com/getsops/sops).

Última actualización: 2026-11-21.

---

## 1. Entorno de producción (Cloudflare)

### URLs y recursos

| Recurso | Valor |
|---|---|
| Frontend (Pages) | https://eduasist-web.pages.dev |
| API (Worker) | https://eduasist-api.business-alejandrolopezmurillo.workers.dev |
| Cuenta Cloudflare | `business.alejandrolopezmurillo@gmail.com` |
| Account ID | `0a752097fea8d3d143836ffcb796bdc1` |
| D1 database | `eduasist_db` · id `27206b97-7c57-4dce-a2c1-ce65ad2ebc16` |
| KV namespace `SESSIONS` | id `61a1c5bc85234c30b08f3283a63fd408` |
| R2 bucket | `eduasist-materials` |
| Workers AI | binding `AI`, modelo `@cf/meta/llama-3.1-8b-instruct-fast` |

### Secretos del Worker

Estos valores **no están aquí**, viven como Cloudflare Worker Secrets y se rotan con `wrangler secret put`:

| Nombre | Dónde está | Cómo rotarlo |
|---|---|---|
| `JWT_SECRET` | Worker secret en `eduasist-api` | `cd apps/api && pnpm exec wrangler secret put JWT_SECRET` |

Al rotar `JWT_SECRET`, todos los JWT existentes dejan de ser válidos y los usuarios deben volver a iniciar sesión.

### Administrador (producción)

| Campo | Valor |
|---|---|
| Nombre | Alejandro López Murillo |
| Email | `negocios.alejandrolopezmurillo@gmail.com` |
| Password | `UgNwczAVecc1dZrw` |
| Rol | `admin` |

### Docentes (producción)

| Nombre | Email | Password | Materia |
|---|---|---|---|
| María Fernanda Ortiz | `docente.matematicas@inem.edu.co` | `e1jprP3CwEO1biYs` | Matemáticas |
| Carlos Andrés Jiménez | `docente.lengua@inem.edu.co` | `TtvfU7ULIR1Tvggn` | Lengua Castellana |
| Luisa Gómez Torres | `docente.ciencias@inem.edu.co` | `337wNmlg9tb0cXZ` | Ciencias Naturales |

### Estudiantes de demostración (producción)

| Nombre | Email | Password | Grupo | Grado |
|---|---|---|---|---|
| Laura Valentina Rodríguez | `laura.rodriguez@estudiante.inem.edu.co` | `8qUP0rMevtBSEvDF` | 10-A Matemáticas | 10 |
| Diego Alejandro Peña | `diego.pena@estudiante.inem.edu.co` | `GZMpirgQiBx7Xl4r` | 10-B Lengua Castellana | 10 |
| Camila Torres Ríos | `camila.torres@estudiante.inem.edu.co` | `tJlRc4Ea37ftwYB` | 11-A Ciencias | 11 |

---

## 2. Entorno local (desarrollo)

La base D1 local vive en `apps/api/.wrangler/state/v3/d1/` y es completamente separada de la producción.

### `apps/api/.dev.vars` (no versionado)

Crear el archivo con:

```
JWT_SECRET=dev-local-secret-do-not-use-in-prod-32-bytes-at-least-ok-abc123
ENVIRONMENT=development
```

### Administrador local

| Campo | Valor |
|---|---|
| Email | `admin@local.test` |
| Password | `AdminLocal123!` |
| Rol | `admin` |

Se genera y aplica con:

```bash
cd apps/api
node scripts/seed-admin.mjs admin@local.test "Admin Local" AdminLocal123!
pnpm exec wrangler d1 execute eduasist_db --local --file=./.admin-seed.sql
rm .admin-seed.sql
```

### Usuarios demo locales (opcionales)

| Rol | Email | Password | Observaciones |
|---|---|---|---|
| Estudiante | `laura@demo.local` | `DemoPass123!` | Se registra por `POST /auth/register` |
| Docente | `carlos@demo.local` | `DemoDoc123!` | Lo crea el admin local vía `POST /admin/users` |

El script `scratchpad/manual/seed-local.mjs` los crea en bloque más la materia "Matemáticas", el tema "Funciones cuadráticas", 2 ejercicios y el grupo "10-A Matemáticas".

---

## 3. GitHub

| Recurso | Valor |
|---|---|
| Repositorio | https://github.com/hamstersoftwarecol/eduasist-ia |
| Cuenta GitHub | `hamstersoftwarecol` |
| Rama default | `main` |
| Visibilidad | **private** |

### Secrets del repo (para GitHub Actions)

| Nombre | Dónde se usa | Valor |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | `.github/workflows/deploy-*.yml` | Generado en Cloudflare dashboard, permisos `Workers Scripts:Edit`, `D1:Edit`, `Cloudflare Pages:Edit`. **No se almacena aquí.** |
| `CLOUDFLARE_ACCOUNT_ID` | `.github/workflows/deploy-*.yml` | `0a752097fea8d3d143836ffcb796bdc1` |
| `VITE_API_BASE` (variable, no secret) | `deploy-web.yml` | `https://eduasist-api.business-alejandrolopezmurillo.workers.dev` |

---

## 4. Rotación de contraseñas

### Admin, docente o estudiante

Via API (requiere login previo):

```bash
TOKEN=$(curl -s -X POST \
  https://eduasist-api.business-alejandrolopezmurillo.workers.dev/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"...","password":"ANTIGUA"}' | jq -r .token)

curl -X PUT \
  https://eduasist-api.business-alejandrolopezmurillo.workers.dev/me/password \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"current_password":"ANTIGUA","new_password":"NUEVA_LARGA_Y_SEGURA"}'
```

Después, **actualizar este archivo** y commitearlo (con el repo todavía privado).

### Reset de password olvidada

Hoy no hay flujo de "forgot password" implementado. En caso de pérdida:

1. Entrar como admin.
2. Borrar el usuario: `DELETE FROM users WHERE email = '...'` con `wrangler d1 execute eduasist_db --remote --command=...`.
3. Re-crear con `POST /admin/users` (si es docente/admin) o re-registro por la app (si es estudiante).

---

## 5. Buenas prácticas pendientes

- Migrar este archivo a un vault cifrado o a `git-crypt` antes de abrir el repo.
- Implementar flujo de reseteo de contraseña por email (actualmente pospuesto; la columna `is_verified` ya está en el schema esperándolo).
- Rotar todas las contraseñas mostradas aquí después de la sustentación del trabajo de grado.
