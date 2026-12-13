export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export interface ApiOptions {
  /** Empty for the web page served by the server itself; the server address for a native app. */
  baseUrl: string | (() => string);
  token: () => string | null;
  fetcher?: typeof fetch;
}

export interface Api {
  get<T = unknown>(path: string): Promise<T>;
  send<T = unknown>(path: string, method: string, body?: unknown): Promise<T>;
}

export function createApi(options: ApiOptions): Api {
  const call = async (path: string, init: RequestInit): Promise<any> => {
    const run = options.fetcher ?? fetch;
    const token = options.token();
    const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
    if (token) headers.Authorization = "Bearer " + token;
    const response = await run((typeof options.baseUrl === "function" ? options.baseUrl() : options.baseUrl) + path, { ...init, headers });
    const text = await response.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { body = null; }
    if (!response.ok) throw new ApiError(body && body.error ? body.error : "the server answered " + response.status, response.status);
    return body;
  };
  return {
    get: (path) => call(path, {}),
    send: (path, method, body) => call(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
  };
}
