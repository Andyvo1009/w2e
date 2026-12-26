const TIMEOUT_MS = 30_000;

/** An answer other than success. The code is `network` when no answer arrived. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** The rest of the answer, such as the fields to fix. */
    readonly details: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

interface Options {
  /** Sent as JSON, except a form with a file, which is sent as it is. */
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * Calls an operator endpoint. The browser adds the session cookie, which scripts
 * cannot read.
 */
export async function request<T = void>(method: string, path: string, { body, signal }: Options = {}): Promise<T> {
  const isForm = body instanceof FormData;
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch(`/api/v1/admin${path}`, {
      method,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: body === undefined || isForm ? {} : { 'Content-Type': 'application/json' },
      body: isForm ? body : JSON.stringify(body),
    });
    if (!response.ok) {
      const details = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      throw new ApiError(response.status, typeof details.code === 'string' ? details.code : 'internal_error', details);
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError || signal?.aborted) throw error;
    throw new ApiError(0, 'network');
  }
}

/** Says what went wrong when a page has no better words for it. */
export function errorText(error: unknown): string {
  switch (error instanceof ApiError ? error.code : '') {
    case 'network':
      return 'Không kết nối được. Hãy kiểm tra mạng rồi thử lại.';
    case 'cross_site_request':
      return 'Yêu cầu bị từ chối. Hãy tải lại trang rồi thử lại.';
    case 'invalid_request':
      return 'Biểu mẫu không hợp lệ hoặc quá lớn.';
    case 'partner_not_found':
    case 'campaign_not_found':
    case 'challenge_not_found':
    case 'user_not_found':
    case 'flag_not_found':
    case 'hold_not_found':
      return 'Mục này không còn nữa. Hãy tải lại trang.';
    default:
      return 'Có lỗi xảy ra. Hãy thử lại.';
  }
}
