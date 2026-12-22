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
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  accessToken?: string;
  signal?: AbortSignal;
};

// Sends one request to `/api/v1/<path>` and returns the decoded JSON response.
// Failed responses throw ApiError with the API's machine-readable `code` when it has one.
export async function apiRequest<T>(path: string, { method = 'GET', body, accessToken, signal }: RequestOptions = {}): Promise<T> {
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
