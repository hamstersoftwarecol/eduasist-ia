import type { MiddlewareHandler } from "hono";
import { verifyToken } from "../lib/jwt";
import type { AppVariables, Bindings, JwtPayload } from "../types";

/**
 * Middleware que exige un JWT válido en el header Authorization: Bearer <token>.
 * Pone el payload en c.var.user para rutas protegidas.
 */
export const requireAuth = (
  ...allowedRoles: Array<JwtPayload["role"]>
): MiddlewareHandler<{ Bindings: Bindings; Variables: AppVariables }> => {
  return async (c, next) => {
    const header = c.req.header("Authorization");
    if (!header?.startsWith("Bearer ")) {
      return c.json({ error: "missing_token" }, 401);
    }
    const token = header.slice(7).trim();
    const payload = await verifyToken(token, c.env.JWT_SECRET);
    if (!payload) {
      return c.json({ error: "invalid_token" }, 401);
    }
    if (allowedRoles.length > 0 && !allowedRoles.includes(payload.role)) {
      return c.json({ error: "forbidden" }, 403);
    }
    c.set("user", payload);
    await next();
  };
};
