export function parseJsonObject(raw: string, field: string): Record<string, unknown> {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch (e) {
    throw new Error(`${field}: invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  return assertSpecsObject(v, field);
}

export function assertSpecsObject(v: unknown, field = "specs"): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) {
    throw new Error(`${field} must be a JSON object`);
  }
  return v as Record<string, unknown>;
}
