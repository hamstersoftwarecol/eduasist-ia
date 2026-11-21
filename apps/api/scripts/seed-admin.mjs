#!/usr/bin/env node
/**
 * Genera un INSERT SQL para crear el usuario admin inicial.
 * Uso:
 *   node scripts/seed-admin.mjs admin@inem.edu.co "Admin INEM" MiPass123!
 *
 * Luego, aplicar en D1:
 *   wrangler d1 execute eduasist_db --local --file=./.admin-seed.sql
 *   wrangler d1 execute eduasist_db --remote --file=./.admin-seed.sql
 *
 * Nota: usa el mismo formato PBKDF2 que src/lib/password.ts.
 */
import { webcrypto } from "node:crypto";
import { writeFileSync } from "node:fs";

const [email, fullName, password] = process.argv.slice(2);
if (!email || !fullName || !password) {
  console.error("Uso: node scripts/seed-admin.mjs <email> <full_name> <password>");
  process.exit(1);
}
if (password.length < 8) {
  console.error("La contraseña debe tener al menos 8 caracteres.");
  process.exit(1);
}

const ITERATIONS = 100_000;
const subtle = webcrypto.subtle;

const salt = webcrypto.getRandomValues(new Uint8Array(16));
const keyMaterial = await subtle.importKey(
  "raw",
  new TextEncoder().encode(password),
  { name: "PBKDF2" },
  false,
  ["deriveBits"],
);
const bits = await subtle.deriveBits(
  { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
  keyMaterial,
  32 * 8,
);
const toB64 = (u8) => Buffer.from(u8).toString("base64");
const hash = `pbkdf2$${ITERATIONS}$${toB64(salt)}$${toB64(new Uint8Array(bits))}`;

const id = webcrypto.randomUUID();
const safeEmail = email.replace(/'/g, "''");
const safeName = fullName.replace(/'/g, "''");
const sql = `INSERT INTO users (id, email, password_hash, full_name, role, is_verified)
VALUES ('${id}', '${safeEmail}', '${hash}', '${safeName}', 'admin', 1);\n`;

writeFileSync(".admin-seed.sql", sql);
console.log("Archivo generado: .admin-seed.sql");
console.log("Aplicar con: wrangler d1 execute eduasist_db --local --file=./.admin-seed.sql");
