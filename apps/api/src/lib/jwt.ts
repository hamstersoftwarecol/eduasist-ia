import { sign, verify } from "hono/jwt";
import type { JwtPayload } from "../types";

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 días

export interface IssueTokenInput {
  userId: string;
  email: string;
  role: "student" | "teacher" | "admin";
  secret: string;
  issuer: string;
}

export async function issueToken(input: IssueTokenInput): Promise<{ token: string; expiresAt: number }> {
  const now = Math.floor(Date.now() / 1000);
  const payload: JwtPayload = {
    sub: input.userId,
    email: input.email,
    role: input.role,
    iss: input.issuer,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const token = await sign(payload, input.secret);
  return { token, expiresAt: payload.exp };
}

export async function verifyToken(token: string, secret: string): Promise<JwtPayload | null> {
  try {
    const payload = (await verify(token, secret, "HS256")) as unknown as JwtPayload;
    return payload;
  } catch {
    return null;
  }
}
