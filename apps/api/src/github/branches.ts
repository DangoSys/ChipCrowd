const OWNER = "DangoSys";
const REPO = "buckyball";

export class GitHubApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function headers(): Record<string, string> {
  const h: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "chipcrowd-api",
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function ghFetch(url: string): Promise<Response> {
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new GitHubApiError(res.status, `github api failed: ${res.status} ${url}`);
  return res;
}

export async function listBranches(q: string): Promise<{ name: string }[]> {
  const url = `https://api.github.com/repos/${OWNER}/${REPO}/branches?per_page=100`;
  const res = await ghFetch(url);
  const data = (await res.json()) as { name: string }[];
  const names = q ? data.filter((b) => b.name.includes(q)) : data;
  return names.map((b) => ({ name: b.name }));
}

export async function getBranchTip(name: string): Promise<{ sha: string; message: string }> {
  const url = `https://api.github.com/repos/${OWNER}/${REPO}/branches/${encodeURIComponent(name)}`;
  const res = await fetch(url, { headers: headers() });
  if (res.status === 404) throw new GitHubApiError(404, `branch not found: ${name}`);
  if (!res.ok) throw new GitHubApiError(res.status, `github api failed: ${res.status} ${url}`);
  const data = (await res.json()) as {
    commit: { sha: string; commit: { message: string } };
  };
  return { sha: data.commit.sha, message: data.commit.commit.message };
}
