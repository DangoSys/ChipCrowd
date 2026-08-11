const KEYS = [
  "DATABASE_URL",
  "REDIS_URL",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GITHUB_CALLBACK_URL",
  "SESSION_SECRET",
  "WEB_ORIGIN",
  "API_PORT",
] as const;

export type ApiEnv = Record<(typeof KEYS)[number], string>;

function req(name: string): string {
  const v = process.env[name];
  if (v === undefined || v === "") throw new Error(`missing env: ${name}`);
  return v;
}

export function loadApiEnv(): ApiEnv {
  const env = {} as ApiEnv;
  for (const k of KEYS) env[k] = req(k);
  return env;
}
