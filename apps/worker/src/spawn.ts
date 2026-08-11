export type SpawnResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  combined: string;
};

export type SpawnFn = (
  args: string[],
  opts: { cwd: string },
) => Promise<SpawnResult>;

export async function spawn(
  args: string[],
  opts: { cwd: string },
): Promise<SpawnResult> {
  const proc = Bun.spawn({
    cmd: args,
    cwd: opts.cwd,
    stdout: "pipe",
    stderr: "pipe",
  });

  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  const exitCode = await proc.exited;

  return {
    exitCode,
    stdout,
    stderr,
    combined: `${stdout}${stderr ? (stdout ? "\n" : "") + stderr : ""}`,
  };
}
