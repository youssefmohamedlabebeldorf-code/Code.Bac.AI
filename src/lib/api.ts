import { handleLocalApiFallback } from './localApiFallback.ts';

let memoryToken: string | null = (() => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('codepack_auth_token') : null;
  } catch {
    return null;
  }
})();

let staticHostFallbackActive = false;

export function setAuthToken(token: string | null) {
  memoryToken = token;
  try {
    if (!token) {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('codepack_auth_user_id');
        localStorage.removeItem('codepack_auth_user');
        localStorage.removeItem('codepack_auth_token');
      }
    } else {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('codepack_auth_token', token);
      }
    }
  } catch {
    // ignore quota/storage issues
  }
}

export function getAuthToken(): string | null {
  if (!memoryToken && typeof localStorage !== 'undefined') {
    try {
      memoryToken = localStorage.getItem('codepack_auth_token');
    } catch {
      // ignore
    }
  }
  return memoryToken;
}

function buildApiError(parsed: any, fallbackMessage: string): Error {
  const err: any = new Error((parsed && typeof parsed.error === 'string' && parsed.error) || fallbackMessage);
  if (parsed && typeof parsed === 'object') {
    if (parsed.code) err.code = parsed.code;
    if (parsed.purge_at) err.purge_at = parsed.purge_at;
    if (parsed.deletion_note) err.deletion_note = parsed.deletion_note;
  }
  return err;
}

function looksLikeHtml(contentType: string, rawText: string): boolean {
  if (contentType.includes('text/html')) return true;
  const trimmed = rawText.trim().toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  if (staticHostFallbackActive && path.startsWith('/api/')) {
    return handleLocalApiFallback<T>(path, options);
  }

  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token && !token.startsWith('local-token-')) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch (networkErr) {
    if (staticHostFallbackActive && path.startsWith('/api/')) {
      return handleLocalApiFallback<T>(path, options);
    }
    throw networkErr;
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isJsonHeader = contentType.includes('application/json');

  if (isJsonHeader) {
    const data = await response.json();
    if (!response.ok) {
      throw buildApiError(data, `Request failed with status ${response.status}`);
    }
    return data as T;
  }

  const rawText = await response.text();
  const trimmed = rawText.trim();

  // If proxy returned valid JSON without application/json content-type header, parse it
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (!response.ok) {
        throw buildApiError(parsed, `Request failed with status ${response.status}`);
      }
      return parsed as T;
    } catch (e: any) {
      if (e instanceof SyntaxError) {
        // fall through to HTML/error handling
      } else {
        throw e;
      }
    }
  }

  // Static-host SPA fallback or proxy non-JSON response (2xx / 404 / opaque redirect) on /api/*
  if (
    path.startsWith('/api/') &&
    (response.ok || response.status === 404 || response.type === 'opaque' || response.type === 'opaqueredirect')
  ) {
    staticHostFallbackActive = true;
    return handleLocalApiFallback<T>(path, options);
  }

  if (!response.ok) {
    const errMsg = !looksLikeHtml(contentType, rawText) && trimmed ? trimmed : `Request failed with status ${response.status}`;
    throw new Error(errMsg);
  }

  return (trimmed ? { ok: true, raw: trimmed } : { ok: true }) as T;
}
