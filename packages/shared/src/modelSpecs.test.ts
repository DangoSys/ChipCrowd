import { describe, expect, test } from "bun:test";
import { assertSpecsObject, parseJsonObject } from "./modelSpecs";

test("rejects non-object specs", () => {
  expect(() => assertSpecsObject([])).toThrow(/object/);
  expect(() => parseJsonObject("null", "specs")).toThrow();
});

test("accepts object", () => {
  expect(assertSpecsObject({ model_family: "lenet" })).toEqual({ model_family: "lenet" });
});
