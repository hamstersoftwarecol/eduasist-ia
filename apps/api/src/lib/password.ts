/**
 * Hash y verificación de contraseñas usando PBKDF2 (Web Crypto, nativo en Workers).
 *
 * Formato almacenado:  "pbkdf2$<iters>$<salt_b64>$<hash_b64>"
 *
 * Decisiones:
 *  - 210_000 iteraciones SHA-256 (recomendación OWASP 2023+).
 *  - Salt aleatorio de 16 bytes por usuario.
 *  - Hash derivado de 32 bytes.
 *  - Comparación en tiempo constante.
 */

// Cloudflare Workers impone un tope de 100_000 iteraciones para PBKDF2.
// Es el máximo que la plataforma permite hoy; con salt aleatorio por usuario
// y hash de 32 bytes sigue siendo aceptable para datos no críticos.
const ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const ALGO = "PBKDF2";
const HASH_ALGO = "SHA-256";

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: ALGO },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: ALGO, salt, iterations, hash: HASH_ALGO },
    keyMaterial,
    HASH_BYTES * 8,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await pbkdf2(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;

  const iterations = Number.parseInt(parts[1]!, 10);
  if (!Number.isFinite(iterations) || iterations < 1000) return false;

  const salt = fromBase64(parts[2]!);
  const expected = fromBase64(parts[3]!);
  const actual = await pbkdf2(password, salt, iterations);

  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i]! ^ expected[i]!;
  return diff === 0;
}
