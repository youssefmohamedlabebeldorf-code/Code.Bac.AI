import { createClient } from '@supabase/supabase-js';

const RAW_URL =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_SUPABASE_URL) ||
  'https://woxwpxwtftpelbskmuug.supabase.co/rest/v1/';

const RAW_KEY =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_SUPABASE_ANON_KEY) ||
  'sb_publishable_R7IOk-rl5pYJlhXwyqK-Gw_IzekhR4V';

function normalizeProjectUrl(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://woxwpxwtftpelbskmuug.supabase.co';
  return trimmed.replace(/\/rest\/v1$/i, '');
}

function normalizeRestBaseUrl(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://woxwpxwtftpelbskmuug.supabase.co/rest/v1';
  if (trimmed.endsWith('/rest/v1')) return trimmed;
  return `${trimmed}/rest/v1`;
}



export const SUPABASE_URL = normalizeProjectUrl(RAW_URL);
export const SUPABASE_REST_URL = normalizeRestBaseUrl(RAW_URL);
export const SUPABASE_ANON_KEY = String(RAW_KEY || '').trim();

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});

export class SupabaseSchemaMissingError extends Error {
  code = 'PGRST205';
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseSchemaMissingError';
  }
}

export function isSchemaMissingError(err: unknown): boolean {
  return err instanceof SupabaseSchemaMissingError || (err as any)?.code === 'PGRST205';
}

function buildUrl(table: string, params?: Record<string, string>): string {
  const url = new URL(`${SUPABASE_REST_URL}/${encodeURIComponent(table)}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, v);
      }
    }
  }
  return url.toString();
}

async function sbFetch<T = any>(
  table: string,
  init: RequestInit & { params?: Record<string, string>; prefer?: string } = {}
): Promise<T> {
  const { params, prefer, headers: extraHeaders, ...rest } = init;
  const url = buildUrl(table, params);
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
    ...((extraHeaders as Record<string, string>) || {}),
  };
  if (prefer) {
    headers['Prefer'] = prefer;
  }

  const res = await fetch(url, { ...rest, headers });
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const code = data?.code || '';
    const msg = data?.message || data?.error || (typeof data === 'string' && data) || `Supabase error (${res.status})`;
    if (code === 'PGRST205' || String(msg).includes('Could not find the table')) {
      throw new SupabaseSchemaMissingError(
        'جداول قاعدة البيانات غير منشأة في Supabase بعد — يرجى تنفيذ كود SQL في Supabase SQL Editor أولاً'
      );
    }
    const err: any = new Error(msg);
    if (code) err.code = code;
    throw err;
  }

  return data as T;
}

export async function sbSelect<T = any>(table: string, params: Record<string, string> = {}): Promise<T[]> {
  const rows = await sbFetch<T[]>(table, {
    method: 'GET',
    params: { select: '*', ...params },
  });
  return Array.isArray(rows) ? rows : [];
}

export async function sbInsert<T = any>(table: string, payload: Record<string, any> | Record<string, any>[]): Promise<T[]> {
  const rows = await sbFetch<T[]>(table, {
    method: 'POST',
    prefer: 'return=representation',
    body: JSON.stringify(payload),
  });
  return Array.isArray(rows) ? rows : rows ? [rows] : [];
}

export async function sbUpsert<T = any>(
  table: string,
  payload: Record<string, any> | Record<string, any>[],
  onConflict: string
): Promise<T[]> {
  const rows = await sbFetch<T[]>(table, {
    method: 'POST',
    params: { on_conflict: onConflict },
    prefer: 'resolution=merge-duplicates,return=representation',
    body: JSON.stringify(payload),
  });
  return Array.isArray(rows) ? rows : rows ? [rows] : [];
}

export async function sbUpdate<T = any>(
  table: string,
  params: Record<string, string>,
  patch: Record<string, any>
): Promise<T[]> {
  const rows = await sbFetch<T[]>(table, {
    method: 'PATCH',
    params,
    prefer: 'return=representation',
    body: JSON.stringify(patch),
  });
  return Array.isArray(rows) ? rows : rows ? [rows] : [];
}

export async function sbDelete(table: string, params: Record<string, string>): Promise<void> {
  await sbFetch(table, {
    method: 'DELETE',
    params,
    prefer: 'return=minimal',
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPassword(password: string): Promise<string> {
  const randBytes = new Uint8Array(12);
  crypto.getRandomValues(randBytes);
  const salt = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hash = await sha256Hex(`${salt}:${password}`);
  return `${salt}:${hash}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  const idx = storedHash.indexOf(':');
  if (idx <= 0) return false;
  const salt = storedHash.slice(0, idx);
  const expected = storedHash.slice(idx + 1);
  const actual = await sha256Hex(`${salt}:${password}`);
  return actual === expected;
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
