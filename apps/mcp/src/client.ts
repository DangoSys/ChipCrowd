export class ApiClient {
  constructor(
    readonly base: string,
    readonly token: string,
  ) {
    if (!base) throw new Error("CHIPCROWD_API_BASE is required");
    if (!token) throw new Error("CHIPCROWD_API_TOKEN is required");
  }

  async request(path: string, init?: RequestInit): Promise<unknown> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
      ...(init?.headers as Record<string, string> | undefined),
    };
    const res = await fetch(`${this.base}${path}`, { ...init, headers });
    const text = await res.text();
    if (!res.ok) {
      let message = text || `${res.status} ${res.statusText}`;
      if (text) {
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          throw new Error(message);
        }
        if (
          typeof body === "object" &&
          body !== null &&
          "error" in body &&
          typeof (body as { error: unknown }).error === "string"
        ) {
          message = (body as { error: string }).error;
        }
      }
      throw new Error(message);
    }
    if (text === "") return undefined;
    return JSON.parse(text) as unknown;
  }

  get(path: string) {
    return this.request(path);
  }

  post(path: string, body: unknown) {
    return this.request(path, { method: "POST", body: JSON.stringify(body) });
  }

  patch(path: string, body: unknown) {
    return this.request(path, { method: "PATCH", body: JSON.stringify(body) });
  }

  delete(path: string) {
    return this.request(path, { method: "DELETE" });
  }
}
