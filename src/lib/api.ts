let memoryToken: string | null = (() => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('codepack_auth_token') : null;
  } catch {
    return null;
  }
})();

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

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (token && !token.startsWith('local-token-')) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = response.headers.get('content-type');
  const isJson = contentType && contentType.includes('application/json');
  const data = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const errorMsg =
      (isJson && (data as any)?.error) ||
      (typeof data === 'string' && data) ||
      `Request failed with status ${response.status}`;
    throw new Error(errorMsg);
  }

  return data as T;
}
