import type { ApiClient } from "./client";

export type CatalogArgs = {
  kind: "tasks" | "models" | "model";
  slug?: string;
};

export type TeamsArgs = {
  action: "list" | "create" | "update" | "disband";
  name?: string;
  teamId?: string;
};

export type SubmitArgs = {
  task: string;
  teamId: string;
  branch: string;
};

export type SubmissionArgs = {
  action: "get" | "list";
  id?: string;
  task?: string;
};

function requireStr(v: string | undefined, label: string): string {
  if (typeof v !== "string" || v === "") {
    throw new Error(`${label} is required`);
  }
  return v;
}

export async function handleCatalog(client: ApiClient, args: CatalogArgs) {
  switch (args.kind) {
    case "tasks":
      return client.get("/challenges");
    case "models":
      return client.get("/models");
    case "model": {
      const slug = requireStr(args.slug, "slug");
      return client.get(`/models/${encodeURIComponent(slug)}`);
    }
    default:
      throw new Error(`unknown catalog kind: ${String((args as CatalogArgs).kind)}`);
  }
}

export async function handleTeams(client: ApiClient, args: TeamsArgs) {
  switch (args.action) {
    case "list":
      return client.get("/teams/mine");
    case "create": {
      const name = requireStr(args.name, "name");
      return client.post("/teams", { name });
    }
    case "update": {
      const teamId = requireStr(args.teamId, "teamId");
      const name = requireStr(args.name, "name");
      return client.patch(`/teams/${encodeURIComponent(teamId)}`, { name });
    }
    case "disband": {
      const teamId = requireStr(args.teamId, "teamId");
      return client.delete(`/teams/${encodeURIComponent(teamId)}`);
    }
    default:
      throw new Error(`unknown teams action: ${String((args as TeamsArgs).action)}`);
  }
}

export async function handleSubmit(client: ApiClient, args: SubmitArgs) {
  const task = requireStr(args.task, "task");
  const teamId = requireStr(args.teamId, "teamId");
  const branch = requireStr(args.branch, "branch");
  return client.post(`/challenges/${encodeURIComponent(task)}/submissions`, {
    branch,
    teamId,
  });
}

export async function handleSubmission(client: ApiClient, args: SubmissionArgs) {
  switch (args.action) {
    case "get": {
      const id = requireStr(args.id, "id");
      return client.get(`/submissions/${encodeURIComponent(id)}`);
    }
    case "list": {
      const task = requireStr(args.task, "task");
      return client.get(`/challenges/${encodeURIComponent(task)}/submissions?mine=1`);
    }
    default:
      throw new Error(
        `unknown submission action: ${String((args as SubmissionArgs).action)}`,
      );
  }
}

export async function handleMe(client: ApiClient) {
  return client.get("/me");
}
