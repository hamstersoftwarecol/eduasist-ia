import { describe, it, expect } from "vitest";
import { issueToken, verifyToken } from "./jwt";

const SECRET = "test-secret-no-usar-en-produccion-super-largo";

describe("jwt", () => {
  it("emite y verifica un token con el payload esperado", async () => {
    const { token, expiresAt } = await issueToken({
      userId: "u-1",
      email: "ana@inem.edu.co",
      role: "student",
      secret: SECRET,
      issuer: "eduasist-ia",
    });
    expect(typeof token).toBe("string");
    const payload = await verifyToken(token, SECRET);
    expect(payload).not.toBeNull();
    expect(payload!.sub).toBe("u-1");
    expect(payload!.email).toBe("ana@inem.edu.co");
    expect(payload!.role).toBe("student");
    expect(payload!.iss).toBe("eduasist-ia");
    expect(payload!.exp).toBe(expiresAt);
  });

  it("rechaza un token firmado con otro secreto", async () => {
    const { token } = await issueToken({
      userId: "u-1",
      email: "a@b.com",
      role: "student",
      secret: SECRET,
      issuer: "eduasist-ia",
    });
    const payload = await verifyToken(token, "otro-secreto-cualquiera-largo-para-pasar");
    expect(payload).toBeNull();
  });

  it("rechaza un token basura", async () => {
    expect(await verifyToken("no.es.jwt", SECRET)).toBeNull();
    expect(await verifyToken("", SECRET)).toBeNull();
  });
});
