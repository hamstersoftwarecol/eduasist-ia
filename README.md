# EduAsist IA

Asistente virtual con IA para refuerzo académico personalizado — INEM Francisco José de Caldas.
Trabajo de grado, Ingeniería de Sistemas (UNAD).

## Estructura

```
EduAsist/
├── apps/
│   ├── api/              Cloudflare Worker (Hono) — API principal
│   │   ├── src/
│   │   │   ├── index.ts              Entry del Worker
│   │   │   ├── types.ts              Bindings y tipos de contexto
│   │   │   ├── routes/               Routers Hono por dominio
│   │   │   │   └── auth.ts
│   │   │   ├── middleware/
│   │   │   │   └── auth.ts           requireAuth(roles)
│   │   │   ├── lib/
│   │   │   │   ├── password.ts       PBKDF2 (Web Crypto)
│   │   │   │   └── jwt.ts            firma/verificación de tokens
│   │   │   └── db/
│   │   │       └── migrations/       SQL versionado para D1
│   │   ├── wrangler.toml
│   │   └── package.json
│   └── web/              Cloudflare Pages (React + Vite) — Sprint 3+
├── packages/
│   └── shared/           Tipos TS compartidos entre API y Web
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── package.json
```

## Stack

| Capa              | Tecnología                                           |
|-------------------|------------------------------------------------------|
| Frontend          | React + Vite → Cloudflare Pages                      |
| API / backend     | Hono en Cloudflare Workers (TypeScript)              |
| Base de datos     | Cloudflare D1 (SQLite)                               |
| Cache / sesiones  | Cloudflare KV                                        |
| Archivos          | Cloudflare R2                                        |
| IA                | Workers AI (Llama) — con fallback a API externa      |
| Auth estudiantes  | JWT propio (PBKDF2 + `hono/jwt`)                     |
| Auth docentes     | Cloudflare Access (Sprint 3-4)                       |

## Comandos

```bash
pnpm install                 # instala deps en todo el monorepo
pnpm dev:api                 # Worker en localhost:8787
pnpm db:migrate:local        # aplica migraciones a D1 local
pnpm deploy:api              # despliega a Cloudflare
```

Detalles de bindings y setup inicial: ver `apps/api/README.md`.

## Hoja de ruta (Scrum, 12 sprints / 6 meses)

| Sprint | Mes | Épica                                                         |
|--------|-----|---------------------------------------------------------------|
| 1-2    | 1   | Infraestructura + diseño de base de datos                     |
| 3-4    | 2   | Autenticación y gestión de usuarios                           |
| 5-6    | 3   | Módulo de interacción con IA (MVP estudiante)                 |
| 7-8    | 4   | Refinamiento IA + gestión de contenido académico              |
| 9-10   | 5   | Panel de seguimiento docente                                  |
| 11     | 5-6 | Talleres de capacitación                                      |
| 12     | 6   | Pruebas, documentación y despliegue final                     |
