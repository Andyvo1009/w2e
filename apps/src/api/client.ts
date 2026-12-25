const apiURL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
const timeout = 12_000;

// Release builds only talk to an HTTPS API; development builds may use a local HTTP server.
export const hasAPI = Boolean(apiURL && (__DEV__ || apiURL.startsWith('https://')));

export class ApiError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super(`API request failed (${status}${code ? ` ${code}` : ''})`);
  }
}

type RequestOptions = {
  accessToken?: string;
  signal?: AbortSignal;
};

type ReadOptions = RequestOptions & {
  // Null and undefined values are left out of the URL.
  query?: Record<string, string | number | null | undefined>;
};

// One function per kind of call. Name the DTOs it uses, response first:
//   api.get<VoucherPage>('vouchers', { accessToken, signal, query: { limit: 20 } })
//   api.post<Session, PasswordSignInRequest>('auth/email/password', { email, password })
// Use `void` as the response when the API returns 204.
export const api = {
  // Reads a resource or a list.
  get: <Res>(path: string, { query, ...options }: ReadOptions = {}) =>
    send<Res>('GET', path + queryString(query), undefined, options),
  // Creates a resource or runs an action.
  post: <Res, Req>(path: string, body: Req, options?: RequestOptions) =>
    send<Res>('POST', path, body, options),
  // Updates a resource.
  put: <Res, Req>(path: string, body: Req, options?: RequestOptions) =>
    send<Res>('PUT', path, body, options),
  // Deletes a resource.
  delete: <Res = void>(path: string, options?: RequestOptions) =>
    send<Res>('DELETE', path, undefined, options),
};

function queryString(query: ReadOptions['query'] = {}) {
  const pairs = Object.entries(query).flatMap(([name, value]) => (
    value === null || value === undefined ? [] : [`${name}=${encodeURIComponent(value)}`]
  ));
  return pairs.length > 0 ? `?${pairs.join('&')}` : '';
}

// Sends one request to `/api/v1/<path>` and returns the decoded JSON response.
// Failed responses throw ApiError with the API's machine-readable `code` when it has one.
async function send<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body: unknown,
  { accessToken, signal }: RequestOptions = {},
): Promise<T> {
  if (!hasAPI) throw new Error('Missing or insecure EXPO_PUBLIC_API_URL');

  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeout);
  try {
    const response = await fetch(`${apiURL}/api/v1/${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null) as { code?: unknown } | null;
      throw new ApiError(response.status, typeof error?.code === 'string' ? error.code : undefined);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
