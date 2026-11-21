import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("una contraseña válida verifica correctamente", async () => {
    const hash = await hashPassword("S3creto!_Correcto");
    expect(hash).toMatch(/^pbkdf2\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(await verifyPassword("S3creto!_Correcto", hash)).toBe(true);
  });

  it("una contraseña distinta no verifica", async () => {
    const hash = await hashPassword("S3creto!_Correcto");
    expect(await verifyPassword("otra", hash)).toBe(false);
  });

  it("dos hashes del mismo input producen salts distintos", async () => {
    const a = await hashPassword("misma");
    const b = await hashPassword("misma");
    expect(a).not.toBe(b);
    expect(await verifyPassword("misma", a)).toBe(true);
    expect(await verifyPassword("misma", b)).toBe(true);
  });

  it("un hash corrupto devuelve false sin lanzar", async () => {
    expect(await verifyPassword("x", "no-es-un-hash")).toBe(false);
    expect(await verifyPassword("x", "pbkdf2$200000$abc")).toBe(false);
  });
});
