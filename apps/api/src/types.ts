import type { D1Database, KVNamespace, R2Bucket, Ai } from "@cloudflare/workers-types";

export interface Bindings {
  DB: D1Database;
  SESSIONS: KVNamespace;
  MATERIALS: R2Bucket;
  AI: Ai;
  ENVIRONMENT: string;
  JWT_SECRET: string;
  JWT_ISSUER: string;
}

export interface JwtPayload {
  [key: string]: unknown;
  sub: string;      // user id
  email: string;
  role: "student" | "teacher" | "admin";
  iss: string;
  iat: number;
  exp: number;
}

export type AppVariables = {
  user?: JwtPayload;
};
