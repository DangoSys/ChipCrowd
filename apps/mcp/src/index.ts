import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ApiClient } from "./client";
import {
  handleCatalog,
  handleTeams,
  handleSubmit,
  handleSubmission,
  handleMe,
} from "./tools";

function requireEnv(name: string): string {
  const v = process.env[name];
  if (v === undefined || v === "") {
    console.error(`missing env ${name}`);
    process.exit(1);
  }
  return v;
}

function textResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

async function main() {
  const base = requireEnv("CHIPCROWD_API_BASE");
  const token = requireEnv("CHIPCROWD_API_TOKEN");
  const client = new ApiClient(base, token);

  const server = new McpServer({
    name: "chipcrowd",
    version: "0.0.0",
  });

  server.registerTool(
    "catalog",
    {
      description: "List tasks/models or get one model by slug",
      inputSchema: {
        kind: z.enum(["tasks", "models", "model"]),
        slug: z.string().optional(),
      },
    },
    async (args) => textResult(await handleCatalog(client, args)),
  );

  server.registerTool(
    "teams",
    {
      description: "List, create, update, or disband teams",
      inputSchema: {
        action: z.enum(["list", "create", "update", "disband"]),
        name: z.string().optional(),
        teamId: z.string().optional(),
      },
    },
    async (args) => textResult(await handleTeams(client, args)),
  );

  server.registerTool(
    "submit",
    {
      description: "Enqueue a challenge submission",
      inputSchema: {
        task: z.string(),
        teamId: z.string(),
        branch: z.string(),
      },
    },
    async (args) => textResult(await handleSubmit(client, args)),
  );

  server.registerTool(
    "submission",
    {
      description: "Get one submission or list mine for a task",
      inputSchema: {
        action: z.enum(["get", "list"]),
        id: z.string().optional(),
        task: z.string().optional(),
      },
    },
    async (args) => textResult(await handleSubmission(client, args)),
  );

  server.registerTool(
    "me",
    {
      description: "Current token identity",
      inputSchema: {},
    },
    async () => textResult(await handleMe(client)),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main();
