import { describe, expect, test } from "bun:test";
import { parseEvalResultJson } from "./evalResult";

describe("parseEvalResultJson", () => {
  test("parses valid metrics", () => {
    expect(parseEvalResultJson('{"area":1,"freq":2,"accuracy":0.5,"latency":3}')).toEqual({
      area: 1, freq: 2, accuracy: 0.5, latency: 3,
    });
  });
  test("throws when key missing", () => {
    expect(() => parseEvalResultJson('{"area":1,"freq":2,"accuracy":0.5}')).toThrow();
  });
  test("throws when not finite number", () => {
    expect(() => parseEvalResultJson('{"area":1,"freq":2,"accuracy":0.5,"latency":"x"}')).toThrow();
  });
});
