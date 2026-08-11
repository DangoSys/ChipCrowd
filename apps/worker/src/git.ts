import { spawn } from "./spawn";

export async function checkoutSha(dir: string, sha: string): Promise<void> {
  if (!sha) throw new Error("checkoutSha: sha required");

  const fetch = await spawn(["git", "fetch", "origin"], { cwd: dir });
  if (fetch.exitCode !== 0) {
    throw new Error(`git fetch origin failed (exit ${fetch.exitCode}): ${fetch.combined}`);
  }

  const co = await spawn(["git", "checkout", "--force", sha], { cwd: dir });
  if (co.exitCode !== 0) {
    throw new Error(`git checkout ${sha} failed (exit ${co.exitCode}): ${co.combined}`);
  }
}
