export class ApiError extends Error {
  status: number;
  isJson: boolean;

  constructor(message: string, status: number, isJson: boolean) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isJson = isJson;
  }
}

export function isBackendUnavailable(err: unknown): boolean {
  if (err instanceof ApiError) {
    if (!err.isJson) return true;
    return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
  }
  return err instanceof TypeError;
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      isJson && data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : res.status === 413
        ? 'Your attachments are too large for a single upload. Please keep combined files under 3 MB and try again.'
        : res.status === 429
        ? 'Too many requests. Please wait a moment and try again.'
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, isJson);
  }

  if (url.startsWith('/api/') && !isJson) {
    throw new ApiError('Unexpected non-JSON response from API.', res.status, false);
  }

  return data as T;
}

export function safeExternalHref(url: string | undefined): string {
  if (!url) return '#';
  const trimmed = url.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)) {
      return trimmed;
    }
  } catch {
    return '#';
  }
  return '#';
}
