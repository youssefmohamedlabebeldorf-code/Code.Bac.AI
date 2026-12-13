import { handleSupabaseApi } from './supabaseApi.ts';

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
    // ignore storage issues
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
  if (path.startsWith('/api/')) {
    return handleSupabaseApi<T>(path, options);
  }
  const response = await fetch(path, options);
  return (await response.json()) as T;
}
