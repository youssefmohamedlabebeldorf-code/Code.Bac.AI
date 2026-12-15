declare global {
  interface D1Database {
    prepare(query: string): D1PreparedStatement;
    dump(): Promise<ArrayBuffer>;
    batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
    exec<T = unknown>(query: string): Promise<D1Result<T>>;
  }
  interface D1PreparedStatement {
    bind(...values: any[]): D1PreparedStatement;
    first<T = unknown>(colName?: string): Promise<T | null>;
    run<T = unknown>(): Promise<D1Result<T>>;
    all<T = unknown>(): Promise<D1Result<T>>;
    raw<T = unknown>(): Promise<T[]>;
  }
  interface D1Result<T = unknown> {
    results?: T[];
    success: boolean;
    error?: string;
    meta: { last_row_id?: number; changes?: number; duration?: number };
  }
  interface R2Bucket {
    get(key: string, options?: any): Promise<R2ObjectBody | null>;
    put(key: string, value: ReadableStream | ArrayBuffer | string, options?: any): Promise<R2Object>;
    delete(keys: string | string[]): Promise<void>;
  }
  interface R2ObjectBody {
    body: ReadableStream;
    bodyUsed: boolean;
    size: number;
    etag: string;
    httpEtag: string;
    uploaded: Date;
    writeHttpMetadata(headers: Headers): void;
  }
  interface R2Object {
    key: string;
    size: number;
    etag: string;
    uploaded: Date;
  }
}

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  JWT_SECRET: string;
  WHATSAPP_API_URL?: string;
  WHATSAPP_API_TOKEN?: string;
}

export interface JWTPayload {
  userId: number;
  username: string;
  role: 'student' | 'teacher' | 'admin' | 'super_admin' | 'supervisor';
  exp: number;
}

// ----------------------------------------------------
// 1. SECURITY & CRYPTO (Web Crypto API PBKDF2 & JWT)
// ----------------------------------------------------

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const exportedKey = (await crypto.subtle.exportKey('raw', key)) as ArrayBuffer;
  const hashBytes = new Uint8Array(exportedKey);

  const saltHex = Array.from(salt).map((b) => b.toString(16).padStart(2, '0')).join('');
  const hashHex = Array.from(hashBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${saltHex}:${hashHex}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  try {
    const [saltHex, expectedHashHex] = storedHash.split(':');
    if (!saltHex || !expectedHashHex) return false;

    const salt = new Uint8Array(saltHex.match(/.{1,2}/g)!.map((byte) => parseInt(byte, 16)));
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits', 'deriveKey']
    );
    const key = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    const exportedKey = (await crypto.subtle.exportKey('raw', key)) as ArrayBuffer;
    const hashBytes = new Uint8Array(exportedKey);
    const actualHashHex = Array.from(hashBytes).map((b) => b.toString(16).padStart(2, '0')).join('');

    return actualHashHex === expectedHashHex;
  } catch {
    return false;
  }
}

async function signJwt(payload: Omit<JWTPayload, 'exp'>, secret: string, expiresInSeconds = 86400 * 7): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const fullPayload: JWTPayload = { ...payload, exp };

  const enc = new TextEncoder();
  const encodedHeader = btoa(JSON.stringify(header)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const encodedPayload = btoa(JSON.stringify(fullPayload)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const dataToSign = `${encodedHeader}.${encodedPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(dataToSign));
  const encodedSignature = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  return `${dataToSign}.${encodedSignature}`;
}

export async function verifyJwt(token: string, secret: string): Promise<JWTPayload | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [encodedHeader, encodedPayload, encodedSignature] = parts;

    const dataToSign = `${encodedHeader}.${encodedPayload}`;
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const sigString = atob(encodedSignature.replace(/-/g, '+').replace(/_/g, '/'));
    const sigBytes = new Uint8Array(sigString.length);
    for (let i = 0; i < sigString.length; i++) sigBytes[i] = sigString.charCodeAt(i);

    const isValid = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(dataToSign));
    if (!isValid) return null;

    const payloadJson = atob(encodedPayload.replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(payloadJson) as JWTPayload;

    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// ----------------------------------------------------
// 2. WHATSAPP OTP INTEGRATION
// ----------------------------------------------------

export async function sendWhatsAppOtp(phone: string, otp: string, env: Env): Promise<boolean> {
  if (!env.WHATSAPP_API_URL || !env.WHATSAPP_API_TOKEN) {
    console.log(`[WhatsApp OTP] Mock sent to ${phone}: Your Code Pack AI code is ${otp}`);
    return true;
  }
  try {
    const res = await fetch(env.WHATSAPP_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.WHATSAPP_API_TOKEN}`,
      },
      body: JSON.stringify({
        phone,
        message: `رمز التحقق الخاص بك في منصة Code Pack AI هو: ${otp}. صالح لمدة 5 دقائق فقط.`,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ----------------------------------------------------
// 3. MAIN WORKER ROUTER (Cloudflare Pages Functions)
// ----------------------------------------------------

export async function onRequest(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  if (method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const jsonResponse = (data: any, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
    });

  const getAuthUser = async (): Promise<JWTPayload | null> => {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.substring(7);
    return verifyJwt(token, env.JWT_SECRET);
  };

  try {
    // --- AUTH: REGISTER ---
    if (path === '/api/auth/register' && method === 'POST') {
      const body = (await request.json()) as any;
      const username = String(body.username || '').trim().toLowerCase();
      const fullName = String(body.full_name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const phone = String(body.phone || '').trim();
      const password = String(body.password || '');

      if (!username || !email || !password || !fullName) {
        return jsonResponse({ error: 'جميع الحقول الأساسية مطلوبة' }, 400);
      }

      const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ? OR username = ?')
        .bind(email, username)
        .first();
      if (existing) {
        return jsonResponse({ error: 'اسم المستخدم أو البريد الإلكتروني مستخدم بالفعل' }, 400);
      }

      const passwordHash = await hashPassword(password);
      const insertRes = await env.DB.prepare(
        'INSERT INTO users (username, full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)'
      )
        .bind(username, fullName, email, phone, passwordHash, 'student')
        .run();

      const userId = Number(insertRes.meta?.last_row_id || 1);
      const token = await signJwt({ userId, username, role: 'student' }, env.JWT_SECRET);

      return jsonResponse({
        ok: true,
        token,
        user: { id: userId, username, full_name: fullName, email, role: 'student' },
      });
    }

    // --- AUTH: LOGIN ---
    if (path === '/api/auth/login' && method === 'POST') {
      const body = (await request.json()) as any;
      const identity = String(body.identity || '').trim().toLowerCase();
      const password = String(body.password || '');

      if (!identity || !password) {
        return jsonResponse({ error: 'يرجى إدخال اسم المستخدم/البريد وكلمة المرور' }, 400);
      }

      const user = await env.DB.prepare('SELECT * FROM users WHERE email = ? OR username = ?')
        .bind(identity, identity)
        .first<any>();
      if (!user) {
        return jsonResponse({ error: 'بيانات الدخول غير صحيحة' }, 401);
      }

      const isValid = await verifyPassword(password, user.password_hash);
      if (!isValid) {
        return jsonResponse({ error: 'كلمة المرور غير صحيحة' }, 401);
      }

      const token = await signJwt({ userId: user.id, username: user.username, role: user.role }, env.JWT_SECRET);
      return jsonResponse({
        ok: true,
        token,
        user: {
          id: user.id,
          username: user.username,
          full_name: user.full_name,
          email: user.email,
          role: user.role,
        },
      });
    }

    // --- AUTH: FORGOT PASSWORD (WHATSAPP OTP) ---
    if (path === '/api/auth/forgot-password' && method === 'POST') {
      const body = (await request.json()) as any;
      const phone = String(body.phone || '').trim();
      if (!phone) {
        return jsonResponse({ error: 'رقم الهاتف مطلوب' }, 400);
      }

      const user = await env.DB.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first<any>();
      if (!user) {
        return jsonResponse({ ok: true, message: 'إذا كان الرقم مسجلاً، سيتم إرسال رمز التحقق عبر واتساب' });
      }

      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

      await env.DB.prepare('INSERT INTO password_otps (user_id, otp_code, expires_at) VALUES (?, ?, ?)')
        .bind(user.id, otp, expiresAt)
        .run();

      await sendWhatsAppOtp(phone, otp, env);

      return jsonResponse({ ok: true, message: 'تم إرسال رمز التحقق بنجاح عبر واتساب' });
    }

    // --- AUTH: VERIFY OTP & RESET PASSWORD ---
    if (path === '/api/auth/reset-password' && method === 'POST') {
      const body = (await request.json()) as any;
      const phone = String(body.phone || '').trim();
      const otpCode = String(body.otp_code || '').trim();
      const newPassword = String(body.new_password || '');

      if (!phone || !otpCode || !newPassword) {
        return jsonResponse({ error: 'جميع الحقول مطلوبة' }, 400);
      }

      const user = await env.DB.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first<any>();
      if (!user) {
        return jsonResponse({ error: 'رقم الهاتف غير مسجل' }, 404);
      }

      const record = await env.DB.prepare(
        'SELECT * FROM password_otps WHERE user_id = ? AND otp_code = ? AND used = 0 ORDER BY id DESC LIMIT 1'
      )
        .bind(user.id, otpCode)
        .first<any>();

      if (!record || new Date(record.expires_at).getTime() < Date.now()) {
        return jsonResponse({ error: 'رمز التحقق غير صحيح أو منتهي الصلاحية' }, 400);
      }

      await env.DB.prepare('UPDATE password_otps SET used = 1 WHERE id = ?').bind(record.id).run();
      const newHash = await hashPassword(newPassword);
      await env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(newHash, user.id).run();

      return jsonResponse({ ok: true, message: 'تم تحديث كلمة المرور بنجاح' });
    }

    // --- STRICT SERVER-SIDE ADMIN / TEACHER API PROTECTION ---
    if (path.startsWith('/api/admin/')) {
      const authUser = await getAuthUser();
      if (!authUser || (authUser.role !== 'teacher' && authUser.role !== 'admin' && authUser.role !== 'super_admin' && authUser.role !== 'supervisor')) {
        return jsonResponse({ error: 'وصول مرفوض: يتطلب صلاحيات المشرف أو المعلم من السيرفر' }, 403);
      }
    }

    // --- COURSES: LIST (WITH CLOUDFLARE CACHE) ---
    if (path === '/api/courses' && method === 'GET') {
      const { results } = await env.DB.prepare('SELECT * FROM courses WHERE is_published = 1 ORDER BY id DESC').all();
      const res = jsonResponse({ courses: results });
      res.headers.set('Cache-Control', 'public, max-age=60, s-maxage=300');
      return res;
    }

    // --- R2 MEDIA: PRESIGNED UPLOAD URL FOR ADMIN/TEACHER ---
    if (path === '/api/r2/presign-upload' && method === 'POST') {
      const user = await getAuthUser();
      if (!user || user.role === 'student') {
        return jsonResponse({ error: 'غير مأذون لك برفع الملفات' }, 403);
      }
      const body = (await request.json()) as any;
      const filename = String(body.filename || '').trim();
      const cleanKey = `media/${Date.now()}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

      return jsonResponse({ ok: true, key: cleanKey, upload_url: `/api/r2/upload/${cleanKey}` });
    }

    // --- R2 MEDIA: STREAM / SIGNED URL FOR ENROLLED STUDENTS ---
    if (path.startsWith('/api/r2/stream/') && method === 'GET') {
      const user = await getAuthUser();
      if (!user) return jsonResponse({ error: 'يجب تسجيل الدخول' }, 401);

      const key = path.replace('/api/r2/stream/', '');
      const object = await env.BUCKET.get(key);
      if (!object) return jsonResponse({ error: 'الملف غير موجود' }, 404);

      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set('etag', object.httpEtag);
      headers.set('Cache-Control', 'private, max-age=3600');

      return new Response(object.body, { headers });
    }

    return jsonResponse({ error: 'Endpoint not found' }, 404);
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Internal server error' }, 500);
  }
}
