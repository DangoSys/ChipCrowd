import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { GitHubApiError, getBranchTip, listBranches } from "../github/branches";

export function branchRoutes() {
  const app = new Hono();

  app.get("/repos/buckyball/branches", async (c) => {
    const q = c.req.query("q") ?? "";
    try {
      return c.json(await listBranches(q));
    } catch (err) {
      if (err instanceof GitHubApiError) {
        throw new HTTPException(502, { message: err.message });
      }
      throw err;
    }
  });

  app.get("/repos/buckyball/branches/:name", async (c) => {
    const name = c.req.param("name");
    try {
      return c.json(await getBranchTip(name));
    } catch (err) {
      if (err instanceof GitHubApiError) {
        throw new HTTPException(err.status === 404 ? 404 : 502, { message: err.message });
      }
      throw err;
    }
  });

  return app;
}
