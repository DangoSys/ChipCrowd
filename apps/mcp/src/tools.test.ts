import { describe, expect, test, mock, beforeEach, afterEach } from "bun:test";
import { ApiClient } from "./client";
import { handleCatalog, handleTeams, handleSubmit, handleSubmission, handleMe } from "./tools";

const BASE = "http://api.test";
const TOKEN = "tok";

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("tools validation", () => {
  let fetchMock: ReturnType<typeof mock>;
  let client: ApiClient;

  beforeEach(() => {
    fetchMock = mock(() => Promise.resolve(jsonRes({})));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    client = new ApiClient(BASE, TOKEN);
  });

  afterEach(() => {
    fetchMock.mockRestore?.();
  });

  test("catalog throws on unknown kind", async () => {
    await expect(handleCatalog(client, { kind: "nope" as "tasks" })).rejects.toThrow(
      /unknown catalog kind/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("catalog model requires slug", async () => {
    await expect(handleCatalog(client, { kind: "model" })).rejects.toThrow(/slug/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("teams throws on unknown action", async () => {
    await expect(handleTeams(client, { action: "join" as "list" })).rejects.toThrow(
      /unknown teams action/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("teams create requires name", async () => {
    await expect(handleTeams(client, { action: "create" })).rejects.toThrow(/name/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("teams update requires teamId and name", async () => {
    await expect(handleTeams(client, { action: "update", name: "x" })).rejects.toThrow(
      /teamId/i,
    );
    await expect(handleTeams(client, { action: "update", teamId: "t1" })).rejects.toThrow(
      /name/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("teams disband requires teamId", async () => {
    await expect(handleTeams(client, { action: "disband" })).rejects.toThrow(/teamId/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("submit requires task, teamId, branch", async () => {
    await expect(
      handleSubmit(client, { task: "", teamId: "t", branch: "b" }),
    ).rejects.toThrow(/task/i);
    await expect(
      handleSubmit(client, { task: "c", teamId: "", branch: "b" }),
    ).rejects.toThrow(/teamId/i);
    await expect(
      handleSubmit(client, { task: "c", teamId: "t", branch: "" }),
    ).rejects.toThrow(/branch/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("submission throws on unknown action", async () => {
    await expect(
      handleSubmission(client, { action: "delete" as "get" }),
    ).rejects.toThrow(/unknown submission action/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("submission get requires id", async () => {
    await expect(handleSubmission(client, { action: "get" })).rejects.toThrow(/id/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("submission list requires task", async () => {
    await expect(handleSubmission(client, { action: "list" })).rejects.toThrow(/task/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("tools REST mapping", () => {
  let fetchMock: ReturnType<typeof mock>;
  let client: ApiClient;

  beforeEach(() => {
    fetchMock = mock(() => Promise.resolve(jsonRes({ ok: true })));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    client = new ApiClient(BASE, TOKEN);
  });

  function lastCall() {
    expect(fetchMock).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    return { url, init };
  }

  test("catalog tasks -> GET /challenges", async () => {
    await handleCatalog(client, { kind: "tasks" });
    const { url, init } = lastCall();
    expect(url).toBe(`${BASE}/challenges`);
    expect(init.method ?? "GET").toBe("GET");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
  });

  test("catalog models -> GET /models", async () => {
    await handleCatalog(client, { kind: "models" });
    expect(lastCall().url).toBe(`${BASE}/models`);
  });

  test("catalog model -> GET /models/:slug", async () => {
    await handleCatalog(client, { kind: "model", slug: "adder" });
    expect(lastCall().url).toBe(`${BASE}/models/adder`);
  });

  test("teams list -> GET /teams/mine", async () => {
    await handleTeams(client, { action: "list" });
    expect(lastCall().url).toBe(`${BASE}/teams/mine`);
  });

  test("teams create -> POST /teams", async () => {
    await handleTeams(client, { action: "create", name: "bots" });
    const { url, init } = lastCall();
    expect(url).toBe(`${BASE}/teams`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ name: "bots" });
  });

  test("teams update -> PATCH /teams/:id", async () => {
    await handleTeams(client, { action: "update", teamId: "t1", name: "n" });
    const { url, init } = lastCall();
    expect(url).toBe(`${BASE}/teams/t1`);
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ name: "n" });
  });

  test("teams disband -> DELETE /teams/:id", async () => {
    await handleTeams(client, { action: "disband", teamId: "t1" });
    const { url, init } = lastCall();
    expect(url).toBe(`${BASE}/teams/t1`);
    expect(init.method).toBe("DELETE");
  });

  test("submit -> POST /challenges/:task/submissions", async () => {
    await handleSubmit(client, { task: "pebble", teamId: "t1", branch: "feat" });
    const { url, init } = lastCall();
    expect(url).toBe(`${BASE}/challenges/pebble/submissions`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ branch: "feat", teamId: "t1" });
  });

  test("submission get -> GET /submissions/:id", async () => {
    await handleSubmission(client, { action: "get", id: "s1" });
    expect(lastCall().url).toBe(`${BASE}/submissions/s1`);
  });

  test("submission list -> GET /challenges/:task/submissions?mine=1", async () => {
    await handleSubmission(client, { action: "list", task: "pebble" });
    expect(lastCall().url).toBe(`${BASE}/challenges/pebble/submissions?mine=1`);
  });

  test("submission list always uses mine=1 (no mineOnly param)", async () => {
    await handleSubmission(client, { action: "list", task: "pebble" });
    const { url } = lastCall();
    expect(url).toContain("mine=1");
    expect(url).not.toContain("mineOnly");
  });

  test("me -> GET /me", async () => {
    await handleMe(client);
    expect(lastCall().url).toBe(`${BASE}/me`);
  });

  test("API error body is thrown", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(jsonRes({ error: "team has submissions" }, 409)),
    );
    await expect(
      handleTeams(client, { action: "disband", teamId: "t1" }),
    ).rejects.toThrow("team has submissions");
  });
});
