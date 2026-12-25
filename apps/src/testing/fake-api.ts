import { apiURL } from '@/api/client';

export type FakeRequest = {
  // For example "POST redemptions".
  route: string;
  query: Record<string, string>;
  body: unknown;
  token: string | null;
};

type Answer = (request: FakeRequest) => unknown;
type Routes = Record<string, unknown>;

class Failure {
  constructor(readonly status: number, readonly code?: string) {}
}

// Answers with an error status, like the API does.
export function failure(status: number, code?: string): Answer {
  return () => new Failure(status, code);
}

// The phone has no connection.
export const offline: Answer = () => { throw new TypeError('Network request failed'); };

// No answer arrives until the app gives up.
export const silent: Answer = () => new Promise(() => undefined);

let routes: Routes = {};
export let requests: FakeRequest[] = [];

// Sets what the API answers per route, on top of the earlier ones. A value is a JSON body.
export function answer(next: Routes) {
  routes = { ...routes, ...next };
}

export function requestsTo(route: string) {
  return requests.filter((request) => request.route === route);
}

export function resetAPI() {
  routes = {};
  requests = [];
}

async function respond(url: string, { method, headers, body }: RequestInit): Promise<Response> {
  const { pathname, searchParams } = new URL(url);
  const request: FakeRequest = {
    route: `${method} ${pathname.replace('/api/v1/', '')}`,
    query: Object.fromEntries(searchParams),
    body: typeof body === 'string' ? JSON.parse(body) : undefined,
    token: (headers as Record<string, string>).Authorization?.replace('Bearer ', '') ?? null,
  };
  requests.push(request);
  if (!(request.route in routes)) throw new Error(`No fake answer for ${request.route}`);
  const route = routes[request.route];
  const result: unknown = await (typeof route === 'function' ? (route as Answer)(request) : route);
  const failed = result instanceof Failure;
  const status = failed ? result.status : result === undefined ? 204 : 200;
  return { ok: !failed, status, json: async () => failed ? { code: result.code } : result } as Response;
}

export async function fakeFetch(url: string, options: RequestInit) {
  if (!url.startsWith(`${apiURL}/`)) throw new Error(`Unexpected request to ${url}`);
  const { signal } = options;
  return new Promise<Response>((resolve, reject) => {
    const abort = () => reject(new Error('Aborted'));
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort);
    respond(url, options).then(resolve, reject);
  });
}
