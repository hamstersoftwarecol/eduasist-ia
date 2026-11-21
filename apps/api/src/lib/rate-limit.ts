import type { KVNamespace } from "@cloudflare/workers-types";

/**
 * Rate limiter con ventana fija, apoyado en KV.
 *
 * - `key`: identificador único (p.ej. "login:ana@x.com" o "chat:<userId>").
 * - `limit`: máximo de hits permitidos en la ventana.
 * - `windowSeconds`: duración de la ventana.
 *
 * KV es eventually consistent. Para auth está bien (el objetivo es
 * frenar fuerza bruta, no contar con precisión transaccional).
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export async function checkRateLimit(
  kv: KVNamespace,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSeconds);
  const bucketKey = `rl:${key}:${windowStart}`;

  const current = await kv.get(bucketKey);
  const count = current ? Number.parseInt(current, 10) : 0;

  if (count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: windowStart + windowSeconds - now,
    };
  }

  // TTL = lo que queda de la ventana + 60s de margen
  const ttl = windowStart + windowSeconds - now + 60;
  await kv.put(bucketKey, String(count + 1), { expirationTtl: ttl });

  return {
    allowed: true,
    remaining: limit - count - 1,
    retryAfterSeconds: 0,
  };
}
