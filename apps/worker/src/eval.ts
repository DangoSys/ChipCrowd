import type { EvalMode } from "@chipcrowd/shared";
import { spawn as defaultSpawn, type SpawnResult, type SpawnFn } from "./spawn";

export async function runRegression(
  dir: string,
  mode: EvalMode,
  spawn: SpawnFn = defaultSpawn,
): Promise<{ log: string; result: SpawnResult }> {
  const res = await spawn(["bbdev", "regression", `--${mode}`], { cwd: dir });
  const log = res.combined;
  if (res.exitCode !== 0) {
    throw new Error(`bbdev regression --${mode} failed (exit ${res.exitCode}): ${log}`);
  }
  return { log, result: res };
}
