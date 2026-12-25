export const apiURL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
const defaultTimeout = 12_000;

// Release builds only talk to an HTTPS API; development builds may use a local HTTP server.
export const hasAPI = Boolean(apiURL && (__DEV__ || apiURL.startsWith('https://')));

export class ApiError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super(`API request failed (${status}${code ? ` ${code}` : ''})`);
  }
}

// No answer arrived: there is no connection, the server is too slow, or the caller cancelled.
export class ConnectionError extends Error {}

function connectionLost(cause: unknown): never {
  throw new ConnectionError('The API could not be reached', { cause });
}

// The signed-in session. AuthProvider connects it, so callers never handle access tokens.
type SessionSource = {
  current: () => { userID: string; accessToken: string; expiresAt: number } | null;
  refresh: () => Promise<void>;
};

let session: SessionSource | null = null;

export function connectSession(source: SessionSource) {
  session = source;
  return () => { if (session === source) session = null; };
}

// Refresh this long before the access token expires.
export const refreshEarly = 60_000;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
// A fixed path, or segments such as ['vouchers', id]. The client encodes each segment.
type Path = string | string[];
type Send = <Res>(method: Method, url: string, body?: unknown, signal?: AbortSignal, timeout?: number) => Promise<Res>;

// One function per kind of call. Name the response DTO first and the request DTO second:
//   api.get<VoucherPage, VoucherQuery>('vouchers', signal, query)
//   api.post<Redemption, RedemptionRequest>('redemptions', body)
function createCalls(send: Send) {
  return {
    // Reads a resource or a list. Null and undefined query values are left out.
    get: <Res, Query extends object = never>(path: Path, signal?: AbortSignal, query?: Query) =>
      send<Res>('GET', buildURL(path, query), undefined, signal),
    // Creates a resource or runs an action. A large body can get more time than usual.
    post: <Res, Req>(path: Path, body: Req, signal?: AbortSignal, timeout?: number) =>
      send<Res>('POST', buildURL(path), body, signal, timeout),
    // Updates a resource.
    put: <Res, Req>(path: Path, body: Req, signal?: AbortSignal) =>
      send<Res>('PUT', buildURL(path), body, signal),
    // Deletes a resource.
    delete: <Res = void>(path: Path, signal?: AbortSignal) =>
      send<Res>('DELETE', buildURL(path), undefined, signal),
  };
}

// Calls as the signed-in user.
export const api = createCalls(sendSignedIn);
// Calls that work without a session, such as signing in.
export const publicAPI = createCalls((method, url, body, signal, timeout) => send(method, url, { body, signal, timeout }));

function buildURL(path: Path, query: object = {}) {
  const url = typeof path === 'string' ? path : path.map(encodeURIComponent).join('/');
  const pairs = Object.entries(query).flatMap(([name, value]) => (
    value === null || value === undefined ? [] : [`${name}=${encodeURIComponent(value)}`]
  ));
  return pairs.length > 0 ? `${url}?${pairs.join('&')}` : url;
}

// Refreshes a session that is about to expire. A 401 response refreshes it once and
// retries, so callers only see the error if the session cannot be restored.
async function sendSignedIn<Res>(method: Method, url: string, body?: unknown, signal?: AbortSignal, timeout?: number): Promise<Res> {
  const expiring = session?.current();
  if (expiring && Date.now() + refreshEarly >= expiring.expiresAt) await session?.refresh();
  const active = session?.current();
  if (!active) throw new ApiError(401);
  // The session could not be refreshed, so callers handle this like any lost connection.
  if (Date.now() >= active.expiresAt) throw new ConnectionError('The session could not be confirmed');
  try {
    return await send<Res>(method, url, { body, signal, timeout, accessToken: active.accessToken });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
    // Another call may have refreshed the session already.
    if (session?.current()?.accessToken === active.accessToken) await session?.refresh();
    const restored = session?.current();
    // Never repeat a call as a different user.
    if (!restored || restored.accessToken === active.accessToken || restored.userID !== active.userID) throw error;
    return send<Res>(method, url, { body, signal, timeout, accessToken: restored.accessToken });
  }
}

// Sends one request to `/api/v1/<url>` and returns the decoded JSON response.
// Failed responses throw ApiError with the API's machine-readable `code` when it has one.
async function send<Res>(
  method: Method,
  url: string,
  { body, signal, timeout = defaultTimeout, accessToken }: { body?: unknown; signal?: AbortSignal; timeout?: number; accessToken?: string },
): Promise<Res> {
  if (!hasAPI) throw new Error('Missing or insecure EXPO_PUBLIC_API_URL');

  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeout);
  try {
    const response = await fetch(`${apiURL}/api/v1/${url}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    }).catch(connectionLost);
    if (!response.ok) {
      const error = await response.json().catch(() => null) as { code?: unknown } | null;
      throw new ApiError(response.status, typeof error?.code === 'string' ? error.code : undefined);
    }
    if (response.status === 204) return undefined as Res;
    // Only an answer that is not JSON is a mistake of the server.
    return (await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) throw error;
      return connectionLost(error);
    })) as Res;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
