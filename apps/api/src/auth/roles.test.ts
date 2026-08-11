import { describe, expect, test } from "bun:test";
import { HTTPException } from "hono/http-exception";
import { deriveRole, requireAdmin } from "./roles";

describe("deriveRole", () => {
  test("admin stored role", () => {
    expect(deriveRole("admin", 0)).toBe("admin");
    expect(deriveRole("admin", 2)).toBe("admin");
  });

  test("member when in teams", () => {
    expect(deriveRole("user", 1)).toBe("member");
    expect(deriveRole("user", 3)).toBe("member");
  });

  test("visitor when no teams", () => {
    expect(deriveRole("user", 0)).toBe("visitor");
  });

  test("bot stored role", () => {
    expect(deriveRole("bot", 0)).toBe("bot");
    expect(deriveRole("bot", 2)).toBe("bot");
  });
});

describe("requireAdmin", () => {
  test("rejects bot role", () => {
    expect(() => requireAdmin({ role: "bot" })).toThrow(HTTPException);
  });
});
