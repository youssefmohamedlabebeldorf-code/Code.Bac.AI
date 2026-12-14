import {
  generateSessionToken,
  hashPassword,
  isSchemaMissingError,
  sbDelete,
  sbInsert,
  sbSelect,
  sbUpdate,
  sbUpsert,
  supabase,
  verifyPassword,
} from './supabaseClient.ts';

export async function syncResetPasswordToPublicUsers(email: string, newPassword: string): Promise<void> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !newPassword) return;
  try {
    const newHash = await hashPassword(newPassword);
    await sbUpdate('users', { email: `eq.${cleanEmail}` }, { password_hash: newHash });
  } catch {
    // Non-fatal sync fallback; login also checks Supabase Auth if needed
  }
}
import type {
  AdminStudentRecord,
  Course,
  Lesson,
  LessonExamQuestion,
  LessonExamSubmission,
  LessonFileSubmission,
  LessonSubmittedFile,
  PlatformSettings,
  SupervisorPermissions,
  UserProfile,
} from '../types.ts';

const DEFAULT_SETTINGS: PlatformSettings = {
  platform_name_ar: 'Code Pack AI',
  platform_name_en: 'Code Pack AI',
  platform_logo: '',
  vodafone_cash_number: '01012345678',
  instapay_address: 'codepack@instapay',
  instapay_name: 'Code Pack AI Academy',
  whatsapp_support: '201012345678',
  telegram_support: 'https://t.me/codepack_support',
  require_student_approval: false,
  default_support_assignee_id: '',
};

const FULL_PERMS: SupervisorPermissions = {
  manage_courses: true,
  manage_students: true,
  view_passwords: true,
  manage_payments: true,
  manage_supervisors: true,
  manage_settings: true,
};

const EMPTY_PERMS: SupervisorPermissions = {
  manage_courses: false,
  manage_students: false,
  view_passwords: false,
  manage_payments: false,
  manage_supervisors: false,
  manage_settings: false,
};

const DEFAULT_LIMITED_PERMS: SupervisorPermissions = {
  manage_courses: true,
  manage_students: true,
  view_passwords: false,
  manage_payments: false,
  manage_supervisors: false,
  manage_settings: false,
};

function parsePermissions(raw: unknown, role: string): SupervisorPermissions {
  if (role === 'super_admin') return { ...FULL_PERMS };
  if (role === 'student') return { ...EMPTY_PERMS };
  let parsed: any = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {};
    }
  }
  return {
    ...DEFAULT_LIMITED_PERMS,
    ...(parsed && typeof parsed === 'object' ? parsed : {}),
  };
}

function formatUserRow(row: any): UserProfile {
  return {
    id: Number(row.id),
    username: row.username || '',
    email: row.email || '',
    full_name: row.full_name || '',
    role: row.role || 'student',
    is_primary: Boolean(row.is_primary),
    is_blocked: Boolean(row.is_blocked),
    permissions: parsePermissions(row.permissions_json, row.role),
    birth_date: row.birth_date || null,
    phone: row.phone || null,
    guardian_phone: row.guardian_phone || null,
    education_system: row.education_system || null,
    academic_year: row.academic_year || null,
    last_active_at: row.last_active_at || null,
    deleted_at: null,
    purge_at: null,
    deletion_note: '',
    approval_status: row.approval_status || 'approved',
    created_at: row.created_at || new Date().toISOString(),
  };
}

function resolveCoursePricing(c: any): Course {
  const price = Number(c.price || 0);
  const discountPrice = Number(c.discount_price || 0);
  const mode = c.pricing_mode || (c.is_free ? 'free' : 'paid');
  let effectivePrice = price;
  if (mode === 'free' || mode === 'gift' || c.is_free) {
    effectivePrice = 0;
  } else if (mode === 'discount') {
    const expired = c.promo_expires_at ? new Date(c.promo_expires_at).getTime() <= Date.now() : false;
    effectivePrice = expired
      ? c.after_expiry_mode === 'free'
        ? 0
        : Number(c.after_expiry_price || price)
      : discountPrice;
  }
  return {
    ...c,
    id: Number(c.id),
    track_id: c.track_id !== null && c.track_id !== undefined ? Number(c.track_id) : null,
    price,
    discount_price: discountPrice,
    after_expiry_price: Number(c.after_expiry_price || 0),
    effective_price: effectivePrice,
    is_free: effectivePrice === 0,
    is_published: c.is_published !== false,
    has_certificate: c.has_certificate !== false,
    require_exam_pass: Boolean(c.require_exam_pass),
    min_exam_score_pct: Number(c.min_exam_score_pct ?? 60),
  };
}

function getTokenFromStorage(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('codepack_auth_token') : null;
  } catch {
    return null;
  }
}

function parseJsonBody(options: RequestInit): any {
  if (!options.body || typeof options.body !== 'string') return {};
  try {
    return JSON.parse(options.body);
  } catch {
    return {};
  }
}

export async function getRegisteredStaffUsers(): Promise<any[]> {
  try {
    const staff = await sbSelect('users', { role: 'in.(super_admin,supervisor)' });
    return Array.isArray(staff) ? staff : [];
  } catch {
    return [];
  }
}

export async function findStaffUser(identifier: string): Promise<any | null> {
  const clean = String(identifier || '').trim().toLowerCase();
  if (!clean) return null;
  const staff = await getRegisteredStaffUsers();
  const digits = clean.replace(/\D+/g, '');
  return (
    staff.find(
      (u: any) =>
        String(u.email || '').trim().toLowerCase() === clean ||
        String(u.username || '').trim().toLowerCase() === clean ||
        (digits.length >= 8 && String(u.phone || '').replace(/\D+/g, '') === digits)
    ) || null
  );
}

function isInPasswordRecoveryFlow(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash || '';
  return (
    pathname === '/reset-password' ||
    hash.startsWith('#/reset-password') ||
    hash.includes('type=recovery')
  );
}

async function getCurrentUserFromSupabase(): Promise<UserProfile | null> {
  try {
    if (!isInPasswordRecoveryFlow()) {
      const { data: sbSessionData } = await supabase.auth.getSession();
      const sbUser = sbSessionData?.session?.user;
      if (sbUser?.email) {
        const staff = await findStaffUser(sbUser.email);
        if (staff && !staff.is_blocked && !staff.deleted_at) {
          return formatUserRow(staff);
        }
      }
    }
  } catch {
    // ignore Supabase Auth session read errors and check app token
  }

  const token = getTokenFromStorage();
  if (!token) return null;
  try {
    const sessions = await sbSelect('sessions', {
      token: `eq.${token}`,
      limit: '1',
    });
    const session = sessions[0];
    if (!session) return null;
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      await sbDelete('sessions', { token: `eq.${token}` }).catch(() => {});
      return null;
    }
    const users = await sbSelect('users', {
      id: `eq.${session.user_id}`,
      limit: '1',
    });
    const u = users[0];
    if (!u || u.is_blocked || u.approval_status === 'pending' || u.approval_status === 'rejected') {
      return null;
    }
    return formatUserRow(u);
  } catch (err) {
    if (isSchemaMissingError(err)) return null;
    throw err;
  }
}

async function createSupabaseSession(userId: number): Promise<string> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
  await sbInsert('sessions', {
    token,
    user_id: userId,
    expires_at: expiresAt,
  });
  await sbUpdate('users', { id: `eq.${userId}` }, { last_active_at: new Date().toISOString() }).catch(() => {});
  return token;
}

async function logActivity(
  actor: UserProfile | null,
  actionType: string,
  targetType: string,
  targetId: number | null,
  summaryAr: string,
  summaryEn: string
): Promise<void> {
  if (!actor) return;
  await sbInsert('supervisor_activity_logs', {
    actor_id: actor.id,
    actor_username: actor.username,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action_type: actionType,
    target_type: targetType,
    target_id: targetId,
    summary_ar: summaryAr,
    summary_en: summaryEn,
  }).catch(() => {});
}

async function getSettingsMap(): Promise<PlatformSettings> {
  try {
    const rows = await sbSelect<{ key: string; value: string }>('settings');
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.key] = r.value;
    }
    return {
      platform_name_ar: DEFAULT_SETTINGS.platform_name_ar,
      platform_name_en: DEFAULT_SETTINGS.platform_name_en,
      platform_logo: '',
      vodafone_cash_number: map.vodafone_cash_number || DEFAULT_SETTINGS.vodafone_cash_number,
      instapay_address: map.instapay_address || DEFAULT_SETTINGS.instapay_address,
      instapay_name: map.instapay_name || DEFAULT_SETTINGS.instapay_name,
      whatsapp_support: map.whatsapp_support || DEFAULT_SETTINGS.whatsapp_support,
      telegram_support: map.telegram_support || DEFAULT_SETTINGS.telegram_support,
      require_student_approval: map.require_student_approval === 'true',
      default_support_assignee_id: map.default_support_assignee_id || '',
    };
  } catch (err) {
    if (isSchemaMissingError(err)) return { ...DEFAULT_SETTINGS };
    throw err;
  }
}

function isCourseAllowedForStudentYear(course: Course, user: UserProfile | null): boolean {
  if (!user || user.role !== 'student') return true;
  if (course.course_scope === 'general' || !course.track_id) return true;
  if (!course.target_year || course.target_year === 'all') return true;
  if (!user.academic_year) return true;
  return course.target_year === user.academic_year;
}

async function buildEnrichedCourses(user: UserProfile | null, includeUnpublished = false): Promise<Course[]> {
  const [rawCourses, lessons, enrolls, payments, progressRows] = await Promise.all([
    sbSelect('courses', {
      order: 'id.asc',
      ...(includeUnpublished ? {} : { is_published: 'eq.true' }),
    }),
    sbSelect('lessons', { select: 'id,course_id' }),
    user
      ? sbSelect('enrollments', { user_id: `eq.${user.id}`, status: 'eq.active' })
      : sbSelect('enrollments', { select: 'id,course_id', status: 'eq.active' }),
    user ? sbSelect('payments', { user_id: `eq.${user.id}`, status: 'eq.pending' }) : Promise.resolve([]),
    user ? sbSelect('lesson_progress', { user_id: `eq.${user.id}`, completed: 'eq.true' }) : Promise.resolve([]),
  ]);

  const lessonsCountMap = new Map<number, number>();
  for (const l of lessons) {
    const cid = Number(l.course_id);
    lessonsCountMap.set(cid, (lessonsCountMap.get(cid) || 0) + 1);
  }

  const enrollCountMap = new Map<number, number>();
  const userEnrollMap = new Map<number, string>();
  for (const e of enrolls) {
    const cid = Number(e.course_id);
    enrollCountMap.set(cid, (enrollCountMap.get(cid) || 0) + 1);
    if (user && Number(e.user_id) === user.id) {
      userEnrollMap.set(cid, e.granted_by || 'enrolled');
    }
  }

  const pendingSet = new Set<number>(payments.map((p: any) => Number(p.course_id)));
  const completedMap = new Map<number, number>();
  for (const p of progressRows) {
    const cid = Number(p.course_id);
    completedMap.set(cid, (completedMap.get(cid) || 0) + 1);
  }

  const isStaff = user?.role === 'super_admin' || user?.role === 'supervisor';

  return rawCourses.map((raw: any) => {
    const c = resolveCoursePricing(raw);
    const isEnrolled = isStaff || userEnrollMap.has(c.id);
    return {
      ...c,
      lessons_count: lessonsCountMap.get(c.id) || 0,
      enrollments_count: enrollCountMap.get(c.id) || 0,
      is_enrolled: isEnrolled,
      enrollment_type: userEnrollMap.get(c.id) || null,
      pending_payment: pendingSet.has(c.id),
      completed_lessons: completedMap.get(c.id) || 0,
    };
  });
}

async function computeCertificateStatus(course: Course, userId: number, totalLessons: number, completedLessons: number, isStaff: boolean) {
  const existingCerts = await sbSelect('certificates', {
    user_id: `eq.${userId}`,
    course_id: `eq.${course.id}`,
    limit: '1',
  });
  const alreadyClaimed = existingCerts.length > 0;
  const hasCertificate = course.has_certificate !== false;
  const requireExamPass = Boolean(course.require_exam_pass);
  const minExamScorePct = Number(course.min_exam_score_pct ?? 60);
  const lessonsCompleted = isStaff || (totalLessons > 0 && completedLessons >= totalLessons);

  const lessons = await sbSelect('lessons', { select: 'id', course_id: `eq.${course.id}` });
  const lessonIds = lessons.map((l: any) => Number(l.id));
  let totalPoints = 0;
  let earnedPoints = 0;
  let hasPendingEssay = false;

  if (lessonIds.length > 0) {
    const inClause = `in.(${lessonIds.join(',')})`;
    const [questions, subs] = await Promise.all([
      sbSelect('lesson_exam_questions', { lesson_id: inClause }),
      sbSelect('lesson_exam_submissions', { user_id: `eq.${userId}`, lesson_id: inClause }),
    ]);
    const subByLesson = new Map<number, any>();
    for (const s of subs) subByLesson.set(Number(s.lesson_id), s);

    for (const q of questions) {
      totalPoints += Number(q.points || 1);
    }
    for (const lid of lessonIds) {
      const sub = subByLesson.get(lid);
      if (sub) {
        earnedPoints += Number(sub.mcq_score || 0) + Number(sub.essay_score || 0);
        if (Number(sub.essay_total || 0) > 0 && (sub.essay_score === null || sub.essay_score === undefined)) {
          hasPendingEssay = true;
        }
      }
    }
  }

  const scorePct = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 100;
  let reason: 'disabled' | 'incomplete_lessons' | 'low_exam_score' | 'pending_grading' | 'eligible' | 'claimed' = 'eligible';
  let eligible = true;

  if (alreadyClaimed) {
    reason = 'claimed';
    eligible = false;
  } else if (!hasCertificate) {
    reason = 'disabled';
    eligible = false;
  } else if (!lessonsCompleted) {
    reason = 'incomplete_lessons';
    eligible = false;
  } else if (requireExamPass && totalPoints > 0) {
    if (hasPendingEssay) {
      reason = 'pending_grading';
      eligible = false;
    } else if (scorePct < minExamScorePct) {
      reason = 'low_exam_score';
      eligible = false;
    }
  }

  return {
    has_certificate: hasCertificate,
    require_exam_pass: requireExamPass,
    min_exam_score_pct: minExamScorePct,
    total_exam_points: totalPoints,
    earned_exam_points: earnedPoints,
    score_pct: scorePct,
    has_pending_essay: hasPendingEssay,
    lessons_completed: lessonsCompleted,
    eligible,
    already_claimed: alreadyClaimed,
    reason,
  };
}

function formatExamQuestion(q: any): LessonExamQuestion {
  let opts: string[] = [];
  if (Array.isArray(q.options_json)) {
    opts = q.options_json.map(String);
  } else if (typeof q.options_json === 'string') {
    try {
      const parsed = JSON.parse(q.options_json);
      if (Array.isArray(parsed)) opts = parsed.map(String);
    } catch {
      opts = [];
    }
  }
  return {
    id: Number(q.id),
    lesson_id: Number(q.lesson_id),
    order_index: Number(q.order_index || 1),
    question_type: q.question_type || 'mcq',
    prompt_ar: q.prompt_ar || '',
    prompt_en: q.prompt_en || '',
    options: opts,
    correct_option_index: Number(q.correct_option_index || 0),
    model_answer: q.model_answer || '',
    points: Number(q.points || 1),
  };
}

function formatExamSubmission(s: any, studentRow?: any): LessonExamSubmission {
  let answers: Record<string, number | string> = {};
  if (s.answers_json && typeof s.answers_json === 'object') {
    answers = s.answers_json;
  } else if (typeof s.answers_json === 'string') {
    try {
      answers = JSON.parse(s.answers_json);
    } catch {
      answers = {};
    }
  }
  return {
    id: Number(s.id),
    lesson_id: Number(s.lesson_id),
    user_id: Number(s.user_id),
    student_name: studentRow?.full_name || s.student_name || undefined,
    student_email: studentRow?.email || s.student_email || undefined,
    answers,
    mcq_score: Number(s.mcq_score || 0),
    mcq_total: Number(s.mcq_total || 0),
    essay_score: s.essay_score !== null && s.essay_score !== undefined ? Number(s.essay_score) : null,
    essay_total: Number(s.essay_total || 0),
    admin_feedback: s.admin_feedback || '',
    status: s.status || 'submitted',
    submitted_at: s.submitted_at || new Date().toISOString(),
    graded_at: s.graded_at || null,
  };
}

function requireStaffAccess(user: UserProfile | null, permission?: keyof SupervisorPermissions): UserProfile {
  if (!user) throw new Error('Authentication required');
  if (user.role === 'super_admin') return user;
  if (user.role !== 'supervisor') throw new Error('Admin or supervisor access required');
  if (permission && !user.permissions?.[permission]) {
    throw new Error(`Missing permission: ${permission}`);
  }
  return user;
}

export async function handleSupabaseApi<T = any>(rawPath: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const [pathname, search = ''] = rawPath.split('?');
  const query = new URLSearchParams(search);
  const body = parseJsonBody(options);

  // ========================
  // PUBLIC ENDPOINTS (Safe for visitors)
  // ========================
  if (pathname === '/api/public/settings' && method === 'GET') {
    const settings = await getSettingsMap();
    return settings as T;
  }

  if (pathname === '/api/public/visit' && method === 'POST') {
    try {
      await sbInsert('site_visits', {
        visitor_id: String(body.visitor_id || 'anon'),
        country_code: 'EG',
        path: String(body.path || '/'),
      });
    } catch {
      // ignore non-fatal analytics failure
    }
    return { ok: true } as T;
  }

  if (pathname === '/api/catalog' && method === 'GET') {
    try {
      const user = await getCurrentUserFromSupabase();
      const [tracks, allCourses] = await Promise.all([
        sbSelect('tracks', { order: 'sort_order.asc,id.asc' }),
        buildEnrichedCourses(user, false),
      ]);
      const isStaff = user?.role === 'super_admin' || user?.role === 'supervisor';
      const visibleCourses = (allCourses || []).filter(
        (c) => isStaff || isCourseAllowedForStudentYear(c, user) || c.is_enrolled
      );
      return { tracks: tracks || [], courses: visibleCourses || [] } as T;
    } catch (err) {
      if (isSchemaMissingError(err)) {
        return { tracks: [], courses: [] } as T;
      }
      throw err;
    }
  }

  // ========================
  // AUTH ENDPOINTS
  // ========================
  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = await getCurrentUserFromSupabase();
    return { user } as T;
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const token = getTokenFromStorage();
    if (token) {
      await sbDelete('sessions', { token: `eq.${token}` }).catch(() => {});
    }
    return { ok: true } as T;
  }

  if (pathname === '/api/auth/check-availability' && method === 'POST') {
    try {
      const email = String(body.email || '').trim().toLowerCase();
      const phoneDigits = String(body.phone || '').replace(/\D+/g, '');
      const users = await sbSelect('users', { select: 'id,email,phone' });
      const emailHit = email ? users.find((u: any) => String(u.email || '').toLowerCase() === email) : null;
      const phoneHit = phoneDigits
        ? users.find((u: any) => String(u.phone || '').replace(/\D+/g, '') === phoneDigits)
        : null;
      return {
        email_status: emailHit ? 'taken' : 'available',
        email_purge_at: null,
        phone_status: phoneHit ? 'taken' : 'available',
        phone_purge_at: null,
      } as T;
    } catch (err) {
      if (isSchemaMissingError(err)) {
        return { email_status: 'available', email_purge_at: null, phone_status: 'available', phone_purge_at: null } as T;
      }
      throw err;
    }
  }

  if (pathname === '/api/public/check-staff-email' && method === 'GET') {
    const email = String(query.get('email') || '').trim().toLowerCase();
    const staff = email ? await findStaffUser(email) : null;
    return { is_staff: Boolean(staff) } as T;
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!identifier || !password) {
      throw new Error('يرجى إدخال البريد أو الهاتف وكلمة المرور');
    }

    const staffMatch = await findStaffUser(identifier);
    if (staffMatch) {
      let staffAuthed = false;
      if (staffMatch.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(staffMatch.email))) {
        try {
          const { data: sbData, error: sbErr } = await supabase.auth.signInWithPassword({
            email: String(staffMatch.email).trim().toLowerCase(),
            password,
          });
          if (!sbErr && sbData?.user) {
            staffAuthed = true;
            const syncedHash = await hashPassword(password);
            await sbUpdate('users', { id: `eq.${staffMatch.id}` }, { password_hash: syncedHash }).catch(() => {});
          }
        } catch {
          // ignore
        }
      }
      if (!staffAuthed) {
        staffAuthed = await verifyPassword(password, staffMatch.password_hash);
        if (staffAuthed && staffMatch.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(staffMatch.email)) && password.length >= 6) {
          supabase.auth
            .signUp({
              email: String(staffMatch.email).trim().toLowerCase(),
              password,
              options: { data: { full_name: staffMatch.full_name, role: staffMatch.role } },
            })
            .catch(() => {});
        }
      }
      if (!staffAuthed) {
        throw new Error('بيانات الدخول غير صحيحة');
      }
      if (staffMatch.is_blocked) throw new Error('تم حظر هذا الحساب من قبل الإدارة');
      const token = await createSupabaseSession(Number(staffMatch.id));
      return { user: formatUserRow(staffMatch), token } as T;
    }

    const users = await sbSelect('users', { role: 'eq.student' });
    const digits = identifier.replace(/\D+/g, '');
    const match = users.find(
      (u: any) =>
        String(u.email || '').toLowerCase() === identifier ||
        String(u.username || '').toLowerCase() === identifier ||
        (digits.length >= 8 && String(u.phone || '').replace(/\D+/g, '') === digits)
    );
    let passwordValid = Boolean(match && (await verifyPassword(password, match.password_hash)));
    if (!passwordValid && match && match.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(match.email))) {
      try {
        const { data: sbAuthData, error: sbAuthErr } = await supabase.auth.signInWithPassword({
          email: String(match.email).trim().toLowerCase(),
          password,
        });
        if (!sbAuthErr && sbAuthData?.user) {
          passwordValid = true;
          const syncedHash = await hashPassword(password);
          await sbUpdate('users', { id: `eq.${match.id}` }, { password_hash: syncedHash }).catch(() => {});
          await supabase.auth.signOut().catch(() => {});
        }
      } catch {
        // ignore fallback auth error
      }
    }
    if (!match || !passwordValid) {
      throw new Error('بيانات الدخول غير صحيحة');
    }
    if (match.is_blocked) throw new Error('تم حظر هذا الحساب من قبل الإدارة');
    if (match.approval_status === 'pending') throw new Error('حسابك بانتظار موافقة الإدارة');
    if (match.approval_status === 'rejected') throw new Error('تم رفض طلب تسجيل هذا الحساب');

    const token = await createSupabaseSession(Number(match.id));
    return { user: formatUserRow(match), token } as T;
  }

  if (pathname === '/api/auth/admin-login' && method === 'POST') {
    const identifier = String(body.email || body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!identifier || !password) {
      throw new Error('يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور');
    }

    const staffMatch = await findStaffUser(identifier);
    if (!staffMatch) {
      throw new Error('بيانات الدخول غير صحيحة — هذا الحساب غير مسجل كمشرف في إعدادات المنصة');
    }
    if (staffMatch.is_blocked) {
      throw new Error('تم حظر هذا الحساب من قبل الإدارة');
    }

    let staffAuthed = false;
    if (staffMatch.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(staffMatch.email))) {
      try {
        const { data: sbData, error: sbErr } = await supabase.auth.signInWithPassword({
          email: String(staffMatch.email).trim().toLowerCase(),
          password,
        });
        if (!sbErr && sbData?.user) {
          staffAuthed = true;
          const syncedHash = await hashPassword(password);
          await sbUpdate('users', { id: `eq.${staffMatch.id}` }, { password_hash: syncedHash }).catch(() => {});
        }
      } catch {
        // ignore Supabase Auth network error
      }
    }

    if (!staffAuthed) {
      staffAuthed = await verifyPassword(password, staffMatch.password_hash);
      if (staffAuthed && staffMatch.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(staffMatch.email)) && password.length >= 6) {
        supabase.auth
          .signUp({
            email: String(staffMatch.email).trim().toLowerCase(),
            password,
            options: { data: { full_name: staffMatch.full_name, role: staffMatch.role } },
          })
          .catch(() => {});
      }
    }

    if (!staffAuthed) {
      throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
    }

    const token = await createSupabaseSession(Number(staffMatch.id));
    return { user: formatUserRow(staffMatch), token } as T;
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const fullName = String(body.full_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!fullName || !email || password.length < 4) {
      throw new Error('يرجى إدخال الاسم والبريد وكلمة مرور لا تقل عن 4 أحرف');
    }

    const isStaff = await findStaffUser(email);
    if (isStaff) {
      throw new Error('هذا البريد الإلكتروني مسجل لحساب مشرف على المنصة ولا يمكن استخدامه كحساب طالب.');
    }

    const existing = await sbSelect('users', { email: `eq.${email}`, limit: '1' });
    if (existing.length > 0) {
      throw new Error('البريد الإلكتروني مسجل مسبقاً');
    }

    const settings = await getSettingsMap();
    const needsApproval = Boolean(settings.require_student_approval);
    const passwordHash = await hashPassword(password);
    const usernameBase = email.split('@')[0].replace(/[^a-z0-9_]/gi, '') || 'student';
    const uniqueUsername = `${usernameBase}_${Date.now().toString(36).slice(-4)}`;

    const inserted = await sbInsert('users', {
      username: uniqueUsername,
      email,
      full_name: fullName,
      role: 'student',
      is_primary: false,
      is_blocked: false,
      password_hash: passwordHash,
      permission_tier: 'limited',
      permissions_json: EMPTY_PERMS,
      birth_date: body.birth_date || null,
      phone: body.phone ? String(body.phone).trim() : null,
      guardian_phone: body.guardian_phone ? String(body.guardian_phone).trim() : null,
      education_system: body.education_system || 'thanawiya',
      academic_year: body.academic_year || '1',
      approval_status: needsApproval ? 'pending' : 'approved',
    });
    const created = inserted[0];
    const user = formatUserRow(created);

    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && password.length >= 6) {
      supabase.auth
        .signUp({
          email,
          password,
          options: { data: { full_name: fullName, role: 'student' } },
        })
        .catch(() => {});
    }

    await sbInsert('admin_notifications', {
      type: needsApproval ? 'student_approval_required' : 'student_registered',
      user_id: user.id,
      title_ar: needsApproval ? `طالب جديد بانتظار الموافقة: ${fullName}` : `تسجيل طالب جديد: ${fullName}`,
      title_en: needsApproval ? `New student pending approval: ${fullName}` : `New student registered: ${fullName}`,
      body_ar: `البريد: ${email}`,
      body_en: `Email: ${email}`,
      is_read: false,
    }).catch(() => {});

    if (needsApproval) {
      return {
        pending_approval: true,
        message: 'تم إنشاء حسابك بنجاح وهو الآن بانتظار موافقة الإدارة',
      } as T;
    }

    const token = await createSupabaseSession(user.id);
    return { user, token } as T;
  }

  if (pathname === '/api/auth/supervisor-register' && method === 'POST') {
    const code = String(body.passcode || '').trim();
    const passcodes = await sbSelect('supervisor_passcodes', { code: `eq.${code}`, is_active: 'eq.true', limit: '1' });
    const pc = passcodes[0];
    if (!pc) throw new Error('كود التسجيل غير صالح أو معطل');

    const username = String(body.username || '').trim().toLowerCase();
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.full_name || '').trim();
    const password = String(body.password || '');
    if (!username || !email || !fullName || password.length < 4) {
      throw new Error('يرجى استكمال كافة بيانات المشرف');
    }

    const passwordHash = await hashPassword(password);
    const inserted = await sbInsert('users', {
      username,
      email,
      full_name: fullName,
      role: 'supervisor',
      is_primary: false,
      is_blocked: false,
      password_hash: passwordHash,
      permission_tier: pc.permission_tier || 'limited',
      permissions_json: pc.permissions_json || DEFAULT_LIMITED_PERMS,
      phone: body.phone || null,
      approval_status: 'approved',
    });
    const created = formatUserRow(inserted[0]);
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && password.length >= 6) {
      supabase.auth
        .signUp({
          email,
          password,
          options: { data: { full_name: fullName, role: 'supervisor' } },
        })
        .catch(() => {});
    }
    await sbUpdate('supervisor_passcodes', { id: `eq.${pc.id}` }, { usage_count: Number(pc.usage_count || 0) + 1 }).catch(() => {});
    const token = await createSupabaseSession(created.id);
    return { user: created, token } as T;
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const currentPassword = String(body.current_password || '');
    const newPassword = String(body.new_password || '');

    const rows = await sbSelect('users', { id: `eq.${user.id}`, limit: '1' });
    const row = rows[0];
    if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
      throw new Error('كلمة المرور الحالية غير صحيحة');
    }
    const newHash = await hashPassword(newPassword);
    await sbUpdate('users', { id: `eq.${user.id}` }, { password_hash: newHash });

    if (row.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(row.email))) {
      await supabase.auth.updateUser({ password: newPassword }).catch(() => {});
    }
    return { ok: true } as T;
  }

  if (pathname === '/api/auth/my-profile' && method === 'PUT') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const rows = await sbSelect('users', { id: `eq.${user.id}`, limit: '1' });
    const row = rows[0];
    if (!row) throw new Error('User not found');
    if (body.current_password && !(await verifyPassword(String(body.current_password), row.password_hash))) {
      throw new Error('كلمة المرور غير صحيحة');
    }
    const updated = await sbUpdate('users', { id: `eq.${user.id}` }, {
      full_name: body.full_name ? String(body.full_name).trim() : row.full_name,
      username: body.username ? String(body.username).trim() : row.username,
      email: body.email ? String(body.email).trim().toLowerCase() : row.email,
      phone: body.phone !== undefined ? body.phone : row.phone,
    });
    return { user: formatUserRow(updated[0] || row) } as T;
  }

  if (pathname === '/api/auth/forgot-password/request' && method === 'POST') {
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const role = body.role === 'supervisor' ? 'supervisor' : 'student';
    const users = await sbSelect('users', { role: role === 'supervisor' ? 'in.(supervisor,super_admin)' : 'eq.student' });
    const match = users.find(
      (u: any) =>
        String(u.email || '').toLowerCase() === identifier ||
        String(u.username || '').toLowerCase() === identifier ||
        String(u.phone || '') === identifier
    );
    if (!match) throw new Error('لم يتم العثور على حساب مطابق');
    await sbInsert('password_reset_requests', {
      user_id: Number(match.id),
      role,
      identifier,
      contact_phone: String(body.contact_phone || ''),
      note: String(body.note || ''),
      status: 'pending',
    });
    return { ok: true } as T;
  }

  if (pathname === '/api/auth/forgot-password/student/verify' && method === 'POST') {
    const identifier = String(body.identifier || body.email || '').trim().toLowerCase();
    const idDigits = identifier.replace(/\D+/g, '');
    const phoneDigits = String(body.phone || '').replace(/\D+/g, '');
    const users = await sbSelect('users', { role: 'eq.student' });
    const u = users.find(
      (x: any) =>
        String(x.email || '').toLowerCase() === identifier ||
        String(x.username || '').toLowerCase() === identifier ||
        (idDigits.length >= 8 && String(x.phone || '').replace(/\D+/g, '') === idDigits)
    );
    const phoneMatch =
      !phoneDigits ||
      String(u?.phone || '').replace(/\D+/g, '') === phoneDigits ||
      String(u?.guardian_phone || '').replace(/\D+/g, '') === phoneDigits;
    if (!u || (u.birth_date && body.birth_date && u.birth_date !== body.birth_date) || !phoneMatch) {
      throw new Error('البيانات المدخلة غير مطابقة');
    }
    const resetToken = `rst_${u.id}_${generateSessionToken().slice(0, 16)}`;
    return { reset_token: resetToken, full_name: u.full_name } as T;
  }

  if (pathname === '/api/auth/forgot-password/supervisor/send-code' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) throw new Error('يرجى إدخال البريد الإلكتروني');
    const users = await sbSelect('users', { role: 'in.(supervisor,super_admin)' });
    const u = users.find((x: any) => String(x.email || '').toLowerCase() === email);
    if (!u) throw new Error('لم يتم العثور على حساب مشرف بهذا البريد');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await sbUpsert(
      'settings',
      {
        key: `sup_otp_${u.id}`,
        value: JSON.stringify({
          user_id: Number(u.id),
          username: u.username,
          full_name: u.full_name,
          email: u.email,
          code,
          expires_at: expiresAt,
        }),
        updated_at: new Date().toISOString(),
      },
      'key'
    );
    return { ok: true, delivery: 'console' } as T;
  }

  if (pathname === '/api/auth/forgot-password/supervisor/verify-code' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const code = String(body.code || '').trim();
    const rows = await sbSelect('settings', { key: 'like.sup_otp_%' });
    let matched: any = null;
    for (const r of rows) {
      try {
        const parsed = JSON.parse(r.value);
        if (
          String(parsed.email || '').toLowerCase() === email &&
          String(parsed.code || '') === code &&
          new Date(parsed.expires_at).getTime() > Date.now()
        ) {
          matched = { ...parsed, _key: r.key };
          break;
        }
      } catch {
        // ignore invalid json
      }
    }
    if (!matched) throw new Error('كود التحقق غير صحيح أو منتهي الصلاحية');
    await sbDelete('settings', { key: `eq.${matched._key}` }).catch(() => {});
    return {
      reset_token: `rst_${matched.user_id}_${generateSessionToken().slice(0, 16)}`,
      full_name: matched.full_name || '',
    } as T;
  }

  if (pathname === '/api/auth/forgot-password/supervisor/verify' && method === 'POST') {
    const username = String(body.username || '').trim().toLowerCase();
    const code = String(body.passcode || '').trim();
    const [users, passcodes] = await Promise.all([
      sbSelect('users', { role: 'in.(supervisor,super_admin)' }),
      sbSelect('supervisor_passcodes', { code: `eq.${code}`, is_active: 'eq.true', limit: '1' }),
    ]);
    const u = users.find((x: any) => String(x.username || '').toLowerCase() === username || String(x.email || '').toLowerCase() === username);
    if (!u || passcodes.length === 0) throw new Error('بيانات التحقق غير صحيحة');
    return { reset_token: `rst_${u.id}_${generateSessionToken().slice(0, 16)}`, full_name: u.full_name } as T;
  }

  if (pathname === '/api/auth/forgot-password/reset' && method === 'POST') {
    const tok = String(body.reset_token || '');
    const parts = tok.split('_');
    const uid = Number(parts[1]);
    if (!uid || Number.isNaN(uid)) throw new Error('رمز استعادة غير صالح');
    const newHash = await hashPassword(String(body.new_password || ''));
    await sbUpdate('users', { id: `eq.${uid}` }, { password_hash: newHash });
    return { ok: true } as T;
  }

  // ========================
  // COURSE PLAYER & STUDENT ENDPOINTS
  // ========================
  const courseMatch = pathname.match(/^\/api\/courses\/(\d+)$/);
  if (courseMatch && method === 'GET') {
    const cid = Number(courseMatch[1]);
    const user = await getCurrentUserFromSupabase();
    const [rawCourses, rawLessons] = await Promise.all([
      sbSelect('courses', { id: `eq.${cid}`, limit: '1' }),
      sbSelect('lessons', { course_id: `eq.${cid}`, order: 'order_index.asc,id.asc' }),
    ]);
    if (!rawCourses[0]) throw new Error('Course not found');

    const enrichedList = await buildEnrichedCourses(user, true);
    const course = enrichedList.find((c) => c.id === cid) || resolveCoursePricing(rawCourses[0]);
    const isStaff = user?.role === 'super_admin' || user?.role === 'supervisor';
    const isEnrolled = Boolean(course.is_enrolled) || isStaff;

    const lessonIds = rawLessons.map((l: any) => Number(l.id));
    const inClause = lessonIds.length > 0 ? `in.(${lessonIds.join(',')})` : '';

    const [progressRows, examQuestions, examSubmissions, uploadSettingsMap, fileSubmissions] = await Promise.all([
      user ? sbSelect('lesson_progress', { user_id: `eq.${user.id}`, course_id: `eq.${cid}` }) : Promise.resolve([]),
      inClause ? sbSelect('lesson_exam_questions', { lesson_id: inClause, order: 'order_index.asc,id.asc' }) : Promise.resolve([]),
      user && inClause ? sbSelect('lesson_exam_submissions', { user_id: `eq.${user.id}`, lesson_id: inClause }) : Promise.resolve([]),
      readLessonUploadSettingsMap(),
      user && inClause ? loadFileSubmissionsForStudentLessons(user.id, lessonIds) : Promise.resolve([]),
    ]);

    const progMap = new Map<number, any>();
    for (const p of progressRows) progMap.set(Number(p.lesson_id), p);

    const qByLesson = new Map<number, LessonExamQuestion[]>();
    for (const q of examQuestions) {
      const lid = Number(q.lesson_id);
      const list = qByLesson.get(lid) || [];
      list.push(formatExamQuestion(q));
      qByLesson.set(lid, list);
    }

    const subByLesson = new Map<number, LessonExamSubmission>();
    for (const s of examSubmissions) subByLesson.set(Number(s.lesson_id), formatExamSubmission(s));

    const fileSubByLesson = new Map<number, LessonFileSubmission>();
    for (const fs of fileSubmissions) fileSubByLesson.set(Number(fs.lesson_id), fs);

    let prevCompleted = true;
    const lessons = rawLessons.map((rawL: any) => {
      const lid = Number(rawL.id);
      const prog = progMap.get(lid);
      const completed = Boolean(prog?.completed);
      const canAccessPaid = isStaff || isEnrolled || Boolean(rawL.is_free_preview);
      let isLocked = !canAccessPaid;
      let lockReason: 'paid' | 'previous_lesson' | 'scheduled_day' | null = !canAccessPaid ? 'paid' : null;

      if (!isLocked && !isStaff && rawL.require_previous && !prevCompleted) {
        isLocked = true;
        lockReason = 'previous_lesson';
      }
      prevCompleted = completed;

      const uCfg = uploadSettingsMap[String(lid)];
      const allowUpload =
        rawL.allow_student_upload !== undefined ? Boolean(rawL.allow_student_upload) : Boolean(uCfg?.allow_student_upload);
      const instrAr =
        rawL.upload_instructions_ar !== undefined ? String(rawL.upload_instructions_ar || '') : String(uCfg?.upload_instructions_ar || '');
      const instrEn =
        rawL.upload_instructions_en !== undefined ? String(rawL.upload_instructions_en || '') : String(uCfg?.upload_instructions_en || '');

      return {
        ...rawL,
        id: lid,
        course_id: Number(rawL.course_id),
        allow_student_upload: allowUpload,
        upload_instructions_ar: instrAr,
        upload_instructions_en: instrEn,
        is_locked: isLocked,
        lock_reason: lockReason,
        unlock_in_days: 0,
        completed,
        last_code: prog?.last_code ?? null,
        code_runs: Number(prog?.code_runs || 0),
        exam_questions: isLocked ? [] : qByLesson.get(lid) || [],
        exam_submission: subByLesson.get(lid) || null,
        student_file_submission: isLocked ? null : fileSubByLesson.get(lid) || null,
      };
    });

    const completedCount = lessons.filter((l: any) => l.completed).length;
    if (user && isEnrolled) {
      course.certificate_status = await computeCertificateStatus(course, user.id, lessons.length, completedCount, isStaff);
    }

    return { course, lessons } as T;
  }

  const fileSubMatch = pathname.match(/^\/api\/lessons\/(\d+)\/file-submission$/);
  if (fileSubMatch && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const lid = Number(fileSubMatch[1]);
    const [lessonRows, uploadSettingsMap] = await Promise.all([
      sbSelect('lessons', { id: `eq.${lid}`, limit: '1' }),
      readLessonUploadSettingsMap(),
    ]);
    const lesson = lessonRows[0];
    if (!lesson) throw new Error('Lesson not found');

    const isStaff = user.role === 'super_admin' || user.role === 'supervisor';
    const [rawCourses, enrolls] = await Promise.all([
      sbSelect('courses', { id: `eq.${lesson.course_id}`, limit: '1' }),
      sbSelect('enrollments', { user_id: `eq.${user.id}`, course_id: `eq.${lesson.course_id}`, status: 'eq.active', limit: '1' }),
    ]);
    const course = rawCourses[0] ? resolveCoursePricing(rawCourses[0]) : null;
    if (!isStaff && !course?.is_free && enrolls.length === 0 && !lesson.is_free_preview) {
      throw new Error('You are not enrolled in this course');
    }

    const uCfg = uploadSettingsMap[String(lid)];
    const allowUpload =
      lesson.allow_student_upload !== undefined ? Boolean(lesson.allow_student_upload) : Boolean(uCfg?.allow_student_upload);
    if (!isStaff && !allowUpload) {
      throw new Error('File uploads are not enabled for this lesson');
    }

    const sanitized = sanitizeSubmittedFilesListForSupabase(body?.files);
    if (!sanitized.files) {
      throw new Error(sanitized.error || 'Invalid files');
    }
    const studentNote = String(body?.student_note || '').trim().slice(0, 1000);
    const submission = await upsertStudentFileSubmissionInSupabase(lid, user.id, sanitized.files, studentNote);
    return { submission } as T;
  }

  const enrollFreeMatch = pathname.match(/^\/api\/courses\/(\d+)\/enroll-free$/);
  if (enrollFreeMatch && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const cid = Number(enrollFreeMatch[1]);
    await sbUpsert(
      'enrollments',
      { user_id: user.id, course_id: cid, granted_by: 'free_course', status: 'active' },
      'user_id,course_id'
    );
    return { ok: true } as T;
  }

  const progressMatch = pathname.match(/^\/api\/lessons\/(\d+)\/progress$/);
  if (progressMatch && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const lid = Number(progressMatch[1]);
    const lessonRows = await sbSelect('lessons', { id: `eq.${lid}`, limit: '1' });
    const lesson = lessonRows[0];
    if (!lesson) throw new Error('Lesson not found');

    const existing = await sbSelect('lesson_progress', {
      user_id: `eq.${user.id}`,
      lesson_id: `eq.${lid}`,
      limit: '1',
    });
    const cur = existing[0];
    await sbUpsert(
      'lesson_progress',
      {
        user_id: user.id,
        course_id: Number(lesson.course_id),
        lesson_id: lid,
        completed: body.completed !== undefined ? Boolean(body.completed) : Boolean(cur?.completed),
        last_code: body.last_code !== undefined ? body.last_code : cur?.last_code ?? null,
        code_runs: Number(cur?.code_runs || 0) + (body.increment_runs ? 1 : 0),
        updated_at: new Date().toISOString(),
      },
      'user_id,lesson_id'
    );
    return { ok: true } as T;
  }

  const examSubmitMatch = pathname.match(/^\/api\/lessons\/(\d+)\/exam\/submit$/);
  if (examSubmitMatch && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const lid = Number(examSubmitMatch[1]);
    const rawQs = await sbSelect('lesson_exam_questions', { lesson_id: `eq.${lid}`, order: 'order_index.asc,id.asc' });
    const questions = rawQs.map(formatExamQuestion);
    const answers = (body.answers && typeof body.answers === 'object' ? body.answers : {}) as Record<string, any>;

    let mcqScore = 0;
    let mcqTotal = 0;
    let essayTotal = 0;

    for (const q of questions) {
      const qKey = String(q.id || q.order_index);
      if (q.question_type === 'mcq') {
        mcqTotal += q.points;
        if (Number(answers[qKey]) === Number(q.correct_option_index)) {
          mcqScore += q.points;
        }
      } else {
        essayTotal += q.points;
      }
    }

    const status = essayTotal > 0 ? 'submitted' : 'graded';
    const upserted = await sbUpsert(
      'lesson_exam_submissions',
      {
        lesson_id: lid,
        user_id: user.id,
        answers_json: answers,
        mcq_score: mcqScore,
        mcq_total: mcqTotal,
        essay_score: essayTotal === 0 ? 0 : null,
        essay_total: essayTotal,
        admin_feedback: '',
        status,
        submitted_at: new Date().toISOString(),
        graded_at: status === 'graded' ? new Date().toISOString() : null,
      },
      'lesson_id,user_id'
    );

    return {
      submission: formatExamSubmission(upserted[0]),
      exam_questions: questions,
    } as T;
  }

  const claimCertMatch = pathname.match(/^\/api\/courses\/(\d+)\/certificate$/);
  if (claimCertMatch && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const cid = Number(claimCertMatch[1]);
    const existing = await sbSelect('certificates', { user_id: `eq.${user.id}`, course_id: `eq.${cid}`, limit: '1' });
    if (existing[0]) return { certificate: existing[0] } as T;

    const courses = await sbSelect('courses', { id: `eq.${cid}`, limit: '1' });
    const course = courses[0];
    if (!course) throw new Error('Course not found');

    const inserted = await sbInsert('certificates', {
      certificate_code: `CERT-${Date.now().toString(36).toUpperCase()}`,
      user_id: user.id,
      course_id: cid,
      student_name: user.full_name,
      course_title_ar: course.title_ar,
      course_title_en: course.title_en,
      instructor_name: course.instructor_name || 'Code Pack AI',
      completion_date: new Date().toISOString().slice(0, 10),
      issued_by: 'student_claim',
      heading_ar: 'شهادة إتمام دورة تدريبية',
      heading_en: 'Certificate of Completion',
      custom_text_ar: course.certificate_text_ar || '',
      custom_text_en: course.certificate_text_en || '',
      exam_score_pct: 100,
    });
    return { certificate: inserted[0] } as T;
  }

  if (pathname === '/api/student/payments' && method === 'GET') {
    const user = await getCurrentUserFromSupabase();
    if (!user) return { payments: [] } as T;
    const [pays, courses] = await Promise.all([
      sbSelect('payments', { user_id: `eq.${user.id}`, order: 'id.desc' }),
      sbSelect('courses', { select: 'id,title_ar,title_en' }),
    ]);
    const cMap = new Map(courses.map((c: any) => [Number(c.id), c]));
    return {
      payments: pays.map((p: any) => ({
        ...p,
        course_title_ar: cMap.get(Number(p.course_id))?.title_ar || '',
        course_title_en: cMap.get(Number(p.course_id))?.title_en || '',
      })),
    } as T;
  }

  if (pathname === '/api/discount-codes/validate' && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const cid = Number(body.course_id);
    const cleanCode = String(body.code || '').trim().toUpperCase();
    const [courses, allCodes] = await Promise.all([
      sbSelect('courses', { id: `eq.${cid}`, limit: '1' }),
      loadDiscountCodesFromSupabase(),
    ]);
    const rawCourse = courses[0];
    if (!rawCourse) throw new Error('Course not found');
    const course = resolveCoursePricing(rawCourse);
    const row = allCodes.find((d: any) => String(d.code || '').toUpperCase() === cleanCode);
    if (!row || !row.is_active) throw new Error('كود الخصم غير صحيح أو غير مفعّل');
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) throw new Error('انتهت صلاحية كود الخصم');
    if (row.max_uses !== null && row.max_uses !== undefined && Number(row.used_count) >= Number(row.max_uses)) {
      throw new Error('تم الوصول للحد الأقصى لاستخدام هذا الكود');
    }
    if (row.course_id !== null && row.course_id !== undefined && Number(row.course_id) !== cid) {
      throw new Error('هذا الكود مخصص لدورة أخرى');
    }
    const basePrice = Math.max(0, Number(course.effective_price || 0));
    if (basePrice <= 0) throw new Error('هذه الدورة مجانية بالفعل');
    const discountAmount =
      row.discount_type === 'fixed'
        ? Math.min(basePrice, Number(row.discount_value || 0))
        : Math.round(basePrice * (Math.min(100, Number(row.discount_value || 0)) / 100) * 100) / 100;
    const finalAmount = Math.max(0, Math.round((basePrice - discountAmount) * 100) / 100);
    return {
      valid: true,
      code: row.code,
      discount_type: row.discount_type,
      discount_value: Number(row.discount_value),
      original_amount: basePrice,
      discount_amount: discountAmount,
      final_amount: finalAmount,
    } as T;
  }

  if (pathname === '/api/payments' && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const cid = Number(body.course_id);
    const courses = await sbSelect('courses', { id: `eq.${cid}`, limit: '1' });
    const rawCourse = courses[0];
    if (!rawCourse) throw new Error('Course not found');
    const course = resolveCoursePricing(rawCourse);

    let originalAmount = Math.max(0, Number(course.effective_price || 0));
    let discountAmount = 0;
    let finalAmount = originalAmount;
    let appliedCode = '';

    if (typeof body.discount_code === 'string' && body.discount_code.trim()) {
      const cleanCode = body.discount_code.trim().toUpperCase();
      const allCodes = await loadDiscountCodesFromSupabase();
      const row = allCodes.find((d: any) => String(d.code || '').toUpperCase() === cleanCode);
      if (!row || !row.is_active) throw new Error('كود الخصم غير صحيح أو غير مفعّل');
      if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) throw new Error('انتهت صلاحية كود الخصم');
      if (row.max_uses !== null && row.max_uses !== undefined && Number(row.used_count) >= Number(row.max_uses)) {
        throw new Error('تم الوصول للحد الأقصى لاستخدام هذا الكود');
      }
      if (row.course_id !== null && row.course_id !== undefined && Number(row.course_id) !== cid) {
        throw new Error('هذا الكود مخصص لدورة أخرى');
      }
      discountAmount =
        row.discount_type === 'fixed'
          ? Math.min(originalAmount, Number(row.discount_value || 0))
          : Math.round(originalAmount * (Math.min(100, Number(row.discount_value || 0)) / 100) * 100) / 100;
      finalAmount = Math.max(0, Math.round((originalAmount - discountAmount) * 100) / 100);
      appliedCode = row.code;
      await incrementDiscountUsageInSupabase(row.id, 1);
    }

    if (finalAmount === 0 && appliedCode) {
      await sbUpsert(
        'enrollments',
        { user_id: user.id, course_id: cid, granted_by: 'discount_code', status: 'active' },
        'user_id,course_id'
      );
      return { status: 'approved', unlocked: true, amount: 0, discount_code: appliedCode } as T;
    }

    const basePayload = {
      user_id: user.id,
      course_id: cid,
      amount: finalAmount,
      method: body.method || 'vodafone_cash',
      sender_account: String(body.sender_account || ''),
      screenshot_data: String(body.screenshot_data || ''),
      status: 'pending',
      admin_note: '',
    };

    let inserted: any[];
    try {
      inserted = await sbInsert('payments', {
        ...basePayload,
        original_amount: originalAmount,
        discount_amount: discountAmount,
        discount_code: appliedCode,
      });
    } catch (err: any) {
      if (err?.code === '42703' || String(err?.message || '').includes('does not exist')) {
        inserted = await sbInsert('payments', basePayload);
        if (appliedCode && inserted[0]?.id) {
          await savePaymentDiscountMeta(Number(inserted[0].id), {
            original_amount: originalAmount,
            discount_amount: discountAmount,
            discount_code: appliedCode,
          });
        }
      } else {
        throw err;
      }
    }
    return { payment: inserted[0] } as T;
  }

  // --- STUDENT MULTI-FILE CODE WORKSPACES ---
  if (pathname === '/api/student/code-workspaces' && method === 'GET') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const scope = query.get('scope') || '';
    const lessonIdParam = query.get('lesson_id');
    const lessonId = lessonIdParam ? Number(lessonIdParam) : null;
    const all = await loadStudentWorkspacesFromSupabase(user.id);
    const filtered = all.filter((w) => {
      if (scope === 'lesson' && lessonId) return w.scope === 'lesson' && w.lesson_id === lessonId;
      if (scope === 'playground' || scope === 'lesson') return w.scope === scope;
      return true;
    });
    return { workspaces: filtered } as T;
  }

  const wsItemMatch = pathname.match(/^\/api\/student\/code-workspaces\/([a-zA-Z0-9_-]{1,64})$/);
  if (wsItemMatch && method === 'PUT') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const projectKey = wsItemMatch[1];
    const cleanScope = body.scope === 'lesson' ? 'lesson' : 'playground';
    const cleanLessonId = cleanScope === 'lesson' && body.lesson_id ? Number(body.lesson_id) : null;
    const files = Array.isArray(body.files) ? body.files : [];
    if (files.length === 0 || files.length > 40) {
      throw new Error('Workspace must contain between 1 and 40 files');
    }
    const sanitizedFiles: { name: string; language: string; content: string }[] = [];
    const seen = new Set<string>();
    let totalBytes = 0;
    for (const f of files) {
      const cleaned = String(f?.name || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
      if (!cleaned || cleaned.length > 100 || cleaned.includes('..') || cleaned.includes('//') || !/^[a-zA-Z0-9][a-zA-Z0-9._+/-]*$/.test(cleaned)) {
        throw new Error('Invalid filename in workspace');
      }
      if (seen.has(cleaned.toLowerCase())) throw new Error(`Duplicate filename: ${cleaned}`);
      seen.add(cleaned.toLowerCase());
      const content = typeof f?.content === 'string' ? f.content : '';
      totalBytes += content.length;
      if (totalBytes > 1024 * 1024) throw new Error('Workspace size exceeds 1MB limit');
      sanitizedFiles.push({
        name: cleaned,
        language: String(f?.language || 'javascript'),
        content,
      });
    }
    const entryCandidate = String(body.entry_file || '').trim();
    const entryFile = sanitizedFiles.some((f) => f.name === entryCandidate) ? entryCandidate : sanitizedFiles[0].name;
    const workspace = {
      project_key: projectKey,
      title: String(body.title || 'My Project').trim().slice(0, 80) || 'My Project',
      scope: cleanScope as 'playground' | 'lesson',
      lesson_id: cleanLessonId,
      entry_file: entryFile,
      files: sanitizedFiles,
      updated_at: new Date().toISOString(),
    };
    await saveStudentWorkspaceToSupabase(user.id, workspace);
    return { workspace } as T;
  }

  if (wsItemMatch && method === 'DELETE') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    await deleteStudentWorkspaceFromSupabase(user.id, wsItemMatch[1]);
    return { ok: true } as T;
  }

  if (pathname === '/api/student/certificates' && method === 'GET') {
    const user = await getCurrentUserFromSupabase();
    if (!user) return { certificates: [] } as T;
    const certificates = await sbSelect('certificates', { user_id: `eq.${user.id}`, order: 'id.desc' });
    return { certificates } as T;
  }

  if (pathname === '/api/student/profile' && method === 'PUT') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    const updated = await sbUpdate('users', { id: `eq.${user.id}` }, {
      full_name: body.full_name ? String(body.full_name).trim() : user.full_name,
      phone: body.phone !== undefined ? body.phone : user.phone,
      guardian_phone: body.guardian_phone !== undefined ? body.guardian_phone : user.guardian_phone,
      education_system: body.education_system || user.education_system,
      academic_year: body.academic_year || user.academic_year,
    });
    return { user: formatUserRow(updated[0]) } as T;
  }

  if (pathname === '/api/student/account/delete' && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    await sbDelete('users', { id: `eq.${user.id}` });
    return { ok: true } as T;
  }

  if (pathname === '/api/student/notifications' && method === 'GET') {
    const user = await getCurrentUserFromSupabase();
    if (!user) return { notifications: [], unreadCount: 0 } as T;
    const notifications = await sbSelect('student_notifications', { user_id: `eq.${user.id}`, order: 'id.desc' });
    return {
      notifications,
      unreadCount: notifications.filter((n: any) => !n.is_read).length,
    } as T;
  }

  if (pathname === '/api/student/notifications/mark-all-read' && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (user) {
      await sbUpdate('student_notifications', { user_id: `eq.${user.id}` }, { is_read: true });
    }
    return { ok: true, unreadCount: 0 } as T;
  }

  const stuNotifRead = pathname.match(/^\/api\/student\/notifications\/(\d+)\/read$/);
  if (stuNotifRead && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    await sbUpdate('student_notifications', { id: `eq.${stuNotifRead[1]}`, user_id: `eq.${user.id}` }, { is_read: true });
    const left = await sbSelect('student_notifications', { user_id: `eq.${user.id}`, is_read: 'eq.false' });
    return { ok: true, unreadCount: left.length } as T;
  }

  if (pathname === '/api/student/support' && method === 'GET') {
    const user = await getCurrentUserFromSupabase();
    if (!user) return { thread: null, messages: [] } as T;
    const threads = await sbSelect('support_threads', { student_id: `eq.${user.id}`, limit: '1' });
    const thread = threads[0] || null;
    if (!thread) return { thread: null, messages: [] } as T;
    if (query.get('peek') !== '1' && thread.unread_for_student > 0) {
      await sbUpdate('support_threads', { id: `eq.${thread.id}` }, { unread_for_student: 0 }).catch(() => {});
      thread.unread_for_student = 0;
    }
    const msgs = await sbSelect('support_messages', { thread_id: `eq.${thread.id}`, order: 'id.asc' });
    const users = await sbSelect('users', { select: 'id,full_name,username,role' });
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    const sup = thread.assigned_supervisor_id ? uMap.get(Number(thread.assigned_supervisor_id)) : null;
    return {
      thread: {
        ...thread,
        student_name: user.full_name,
        student_email: user.email,
        student_phone: user.phone || null,
        assigned_supervisor_name: sup?.full_name || null,
        assigned_supervisor_username: sup?.username || null,
      },
      messages: msgs.map((m: any) => {
        const sender = uMap.get(Number(m.sender_id));
        return {
          ...m,
          sender_name: sender?.full_name || user.full_name,
          sender_username: sender?.username || user.username,
          sender_role: sender?.role || 'student',
        };
      }),
    } as T;
  }

  if (pathname === '/api/student/support/messages' && method === 'POST') {
    const user = await getCurrentUserFromSupabase();
    if (!user) throw new Error('Authentication required');
    let threads = await sbSelect('support_threads', { student_id: `eq.${user.id}`, limit: '1' });
    let thread = threads[0];
    if (!thread) {
      const settings = await getSettingsMap();
      const defaultSupId = settings.default_support_assignee_id ? Number(settings.default_support_assignee_id) : null;
      const created = await sbInsert('support_threads', {
        student_id: user.id,
        assigned_supervisor_id: defaultSupId || null,
        status: 'open',
        last_message_preview: String(body.body || body.attachment_name || ''),
        last_message_at: new Date().toISOString(),
        unread_for_staff: 1,
        unread_for_student: 0,
      });
      thread = created[0];
    }
    const insertedMsg = await sbInsert('support_messages', {
      thread_id: thread.id,
      sender_id: user.id,
      message_type: body.message_type || 'text',
      body: String(body.body || ''),
      attachment_name: String(body.attachment_name || ''),
      attachment_data: String(body.attachment_data || ''),
    });
    const preview = String(body.body || body.attachment_name || 'Attachment').slice(0, 120);
    await sbUpdate('support_threads', { id: `eq.${thread.id}` }, {
      last_message_preview: preview,
      last_message_at: new Date().toISOString(),
      unread_for_staff: Number(thread.unread_for_staff || 0) + 1,
      status: 'open',
    });
    return {
      thread: { ...thread, student_name: user.full_name, student_email: user.email },
      message: {
        ...insertedMsg[0],
        sender_name: user.full_name,
        sender_username: user.username,
        sender_role: user.role,
      },
    } as T;
  }

  // ========================
  // ADMIN & STAFF ENDPOINTS
  // ========================
  const user = await getCurrentUserFromSupabase();

  if (pathname === '/api/admin/overview' && method === 'GET') {
    requireStaffAccess(user);
    const [users, courses, lessons, payments, enrolls, resets, notifs, threads, tasks, visits] = await Promise.all([
      sbSelect('users', { select: 'id,role,approval_status' }),
      sbSelect('courses', { select: 'id' }),
      sbSelect('lessons', { select: 'id' }),
      sbSelect('payments', { select: 'id,amount,status,created_at' }),
      sbSelect('enrollments', { select: 'id,status', status: 'eq.active' }),
      sbSelect('password_reset_requests', { select: 'id,status', status: 'eq.pending' }),
      sbSelect('admin_notifications', { select: 'id,is_read', is_read: 'eq.false' }),
      sbSelect('support_threads', { select: 'id,unread_for_staff' }),
      sbSelect('supervisor_tasks', { select: 'id,status' }),
      sbSelect('site_visits', { select: 'id,visitor_id,created_at' }),
    ]);

    const approvedPays = payments.filter((p: any) => p.status === 'approved');
    const totalIncome = approvedPays.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayVisits = visits.filter((v: any) => String(v.created_at || '').startsWith(todayStr)).length;

    const unreadStaffRows = user
      ? await sbSelect('staff_messages', { select: 'id', recipient_id: `eq.${user.id}`, is_read: 'eq.false' }).catch(() => [])
      : [];

    return {
      studentsCount: users.filter((u: any) => u.role === 'student' && u.approval_status !== 'pending').length,
      pendingStudentsCount: users.filter((u: any) => u.role === 'student' && u.approval_status === 'pending').length,
      supervisorsCount: users.filter((u: any) => u.role === 'supervisor').length,
      coursesCount: courses.length,
      lessonsCount: lessons.length,
      pendingPayments: payments.filter((p: any) => p.status === 'pending').length,
      activeEnrollments: enrolls.length,
      pendingResetRequests: resets.length,
      unreadNotifications: notifs.length,
      unreadSupportCount: threads.reduce((s: number, t: any) => s + Number(t.unread_for_staff || 0), 0),
      unreadStaffChatCount: unreadStaffRows.length,
      pendingTasksCount: tasks.filter((t: any) => t.status !== 'completed').length,
      totalVisits: visits.length,
      uniqueVisitors: new Set(visits.map((v: any) => v.visitor_id)).size,
      todayVisits,
      dailyIncome: totalIncome,
      monthlyIncome: totalIncome,
      totalIncome,
    } as T;
  }

  if (pathname === '/api/admin/analytics' && method === 'GET') {
    requireStaffAccess(user);
    const [courses, enrolls, progress, visits] = await Promise.all([
      sbSelect('courses', { select: 'id,title_ar,title_en' }),
      sbSelect('enrollments', { select: 'id,course_id,created_at', status: 'eq.active' }),
      sbSelect('lesson_progress', { select: 'id,course_id,completed' }),
      sbSelect('site_visits', { order: 'id.desc', limit: '500' }),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const todayVisits = visits.filter((v: any) => String(v.created_at || '').startsWith(today)).length;
    return {
      series: [
        {
          date: today,
          label: today.slice(5),
          newEnrollments: enrolls.length,
          totalEnrollments: enrolls.length,
          completedLessons: progress.filter((p: any) => p.completed).length,
          completionRate: progress.length > 0 ? Math.round((progress.filter((p: any) => p.completed).length / progress.length) * 100) : 0,
        },
      ],
      courseBreakdown: courses.map((c: any) => ({
        id: Number(c.id),
        title_ar: c.title_ar,
        title_en: c.title_en,
        enrollments: enrolls.filter((e: any) => Number(e.course_id) === Number(c.id)).length,
        completionRate: 0,
      })),
      visitStats: {
        totalVisits: visits.length,
        uniqueVisitors: new Set(visits.map((v: any) => v.visitor_id)).size,
        todayVisits,
      },
      visitsByCountry:
        visits.length > 0
          ? [
              {
                country_code: 'EG',
                country_name_ar: 'مصر',
                country_name_en: 'Egypt',
                visits: visits.length,
                uniqueVisitors: new Set(visits.map((v: any) => v.visitor_id)).size,
              },
            ]
          : [],
      recentVisits: visits.slice(0, 20).map((v: any) => ({
        id: Number(v.id),
        country_code: v.country_code || 'EG',
        country_name_ar: 'مصر',
        country_name_en: 'Egypt',
        path: v.path || '/',
        created_at: v.created_at,
      })),
    } as T;
  }

  if (pathname === '/api/admin/visits' && method === 'DELETE') {
    requireStaffAccess(user, 'manage_settings');
    await sbDelete('site_visits', { id: 'gt.0' });
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/notifications' && method === 'GET') {
    requireStaffAccess(user);
    const notifications = await sbSelect('admin_notifications', { order: 'id.desc', limit: '50' });
    return { notifications } as T;
  }

  if (pathname === '/api/admin/notifications/mark-read' && method === 'POST') {
    requireStaffAccess(user);
    await sbUpdate('admin_notifications', { is_read: 'eq.false' }, { is_read: true });
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/settings' && method === 'PUT') {
    requireStaffAccess(user, 'manage_settings');
    const LOCKED_KEYS = new Set(['platform_name_ar', 'platform_name_en', 'platform_logo']);
    const rows = Object.entries(body || {})
      .filter(([key]) => !LOCKED_KEYS.has(key))
      .map(([key, val]) => ({
        key,
        value: typeof val === 'boolean' ? String(val) : String(val ?? ''),
        updated_at: new Date().toISOString(),
      }));
    if (rows.length > 0) {
      await sbUpsert('settings', rows, 'key');
    }
    await logActivity(user, 'update_settings', 'settings', null, 'تحديث إعدادات المنصة', 'Updated platform settings');
    return { ok: true, settings: await getSettingsMap() } as T;
  }

  // --- TRACKS ---
  if (pathname === '/api/admin/tracks' && method === 'POST') {
    requireStaffAccess(user, 'manage_courses');
    const existing = await sbSelect('tracks', { select: 'id' });
    const inserted = await sbInsert('tracks', {
      title_ar: String(body.title_ar || ''),
      title_en: String(body.title_en || ''),
      description_ar: String(body.description_ar || ''),
      description_en: String(body.description_en || ''),
      image_url: String(body.image_url || '/src/assets/images/track_web_dev_1797097248923.jpg'),
      sort_order: Number(body.sort_order || existing.length + 1),
    });
    await logActivity(user, 'create_track', 'track', Number(inserted[0].id), `إضافة مسار: ${body.title_ar}`, `Created track: ${body.title_en}`);
    return { track: inserted[0] } as T;
  }

  const trackMatch = pathname.match(/^\/api\/admin\/tracks\/(\d+)$/);
  if (trackMatch) {
    requireStaffAccess(user, 'manage_courses');
    const tid = Number(trackMatch[1]);
    if (method === 'PUT') {
      const updated = await sbUpdate('tracks', { id: `eq.${tid}` }, {
        title_ar: body.title_ar,
        title_en: body.title_en,
        description_ar: body.description_ar,
        description_en: body.description_en,
        image_url: body.image_url,
      });
      return { track: updated[0] } as T;
    }
    if (method === 'DELETE') {
      await sbDelete('tracks', { id: `eq.${tid}` });
      await logActivity(user, 'delete_track', 'track', tid, 'حذف مسار تعليمي نهائياً', 'Permanently deleted track');
      return { ok: true } as T;
    }
  }

  // --- COURSES ---
  if (pathname === '/api/admin/courses' && method === 'GET') {
    requireStaffAccess(user);
    const courses = await buildEnrichedCourses(user, true);
    return { courses } as T;
  }

  if (pathname === '/api/admin/courses' && method === 'POST') {
    requireStaffAccess(user, 'manage_courses');
    const promoDays = body.promo_days ? Number(body.promo_days) : 0;
    const promoExpiresAt =
      body.pricing_mode === 'discount' && promoDays > 0
        ? new Date(Date.now() + promoDays * 24 * 60 * 60 * 1000).toISOString()
        : null;
    const inserted = await sbInsert('courses', {
      track_id: body.track_id ? Number(body.track_id) : null,
      course_scope: body.course_scope || 'track',
      target_year: body.target_year || 'all',
      title_ar: String(body.title_ar || ''),
      title_en: String(body.title_en || ''),
      description_ar: String(body.description_ar || ''),
      description_en: String(body.description_en || ''),
      instructor_name: String(body.instructor_name || ''),
      level: body.level || 'beginner',
      language_tag: body.language_tag || 'javascript',
      is_free: Boolean(body.is_free),
      price: Number(body.price || 0),
      pricing_mode: body.pricing_mode || (body.is_free ? 'free' : 'paid'),
      discount_price: Number(body.discount_price || 0),
      promo_expires_at: promoExpiresAt,
      after_expiry_mode: body.after_expiry_mode || 'paid',
      after_expiry_price: Number(body.after_expiry_price || 0),
      image_url: String(body.image_url || '/src/assets/images/track_web_dev_1797097248923.jpg'),
      is_published: body.is_published !== false,
      has_certificate: body.has_certificate !== false,
      require_exam_pass: Boolean(body.require_exam_pass),
      min_exam_score_pct: Number(body.min_exam_score_pct ?? 60),
      certificate_text_ar: String(body.certificate_text_ar || ''),
      certificate_text_en: String(body.certificate_text_en || ''),
    });
    await logActivity(user, 'create_course', 'course', Number(inserted[0].id), `إضافة دورة: ${body.title_ar}`, `Created course: ${body.title_en}`);
    if (typeof window !== 'undefined') fetch('/sitemap-new.xml').catch(() => {});
    return { course: resolveCoursePricing(inserted[0]) } as T;
  }

  const adminCourseMatch = pathname.match(/^\/api\/admin\/courses\/(\d+)$/);
  if (adminCourseMatch) {
    requireStaffAccess(user, 'manage_courses');
    const cid = Number(adminCourseMatch[1]);
    if (method === 'PUT') {
      const promoDays = body.promo_days ? Number(body.promo_days) : 0;
      const patch: Record<string, any> = {
        track_id: body.track_id ? Number(body.track_id) : null,
        course_scope: body.course_scope || 'track',
        target_year: body.target_year || 'all',
        title_ar: body.title_ar,
        title_en: body.title_en,
        description_ar: body.description_ar,
        description_en: body.description_en,
        instructor_name: body.instructor_name,
        level: body.level,
        language_tag: body.language_tag,
        is_free: Boolean(body.is_free),
        price: Number(body.price || 0),
        pricing_mode: body.pricing_mode || (body.is_free ? 'free' : 'paid'),
        discount_price: Number(body.discount_price || 0),
        after_expiry_mode: body.after_expiry_mode || 'paid',
        after_expiry_price: Number(body.after_expiry_price || 0),
        image_url: body.image_url,
        has_certificate: body.has_certificate !== false,
        require_exam_pass: Boolean(body.require_exam_pass),
        min_exam_score_pct: Number(body.min_exam_score_pct ?? 60),
        certificate_text_ar: String(body.certificate_text_ar || ''),
        certificate_text_en: String(body.certificate_text_en || ''),
      };
      if (promoDays > 0) {
        patch.promo_expires_at = new Date(Date.now() + promoDays * 24 * 60 * 60 * 1000).toISOString();
      }
      const updated = await sbUpdate('courses', { id: `eq.${cid}` }, patch);
      if (typeof window !== 'undefined') fetch('/sitemap-new.xml').catch(() => {});
      return { course: resolveCoursePricing(updated[0]) } as T;
    }
    if (method === 'DELETE') {
      await sbDelete('courses', { id: `eq.${cid}` });
      await logActivity(user, 'delete_course', 'course', cid, 'حذف دورة نهائياً', 'Permanently deleted course');
      if (typeof window !== 'undefined') fetch('/sitemap-new.xml').catch(() => {});
      return { ok: true } as T;
    }
  }

  const adminCourseLessonsMatch = pathname.match(/^\/api\/admin\/courses\/(\d+)\/lessons$/);
  if (adminCourseLessonsMatch && method === 'GET') {
    requireStaffAccess(user, 'manage_courses');
    const cid = Number(adminCourseLessonsMatch[1]);
    const [lessons, uploadSettingsMap] = await Promise.all([
      sbSelect('lessons', { course_id: `eq.${cid}`, order: 'order_index.asc,id.asc' }),
      readLessonUploadSettingsMap(),
    ]);
    const lessonIds = lessons.map((l: any) => Number(l.id));
    const qs =
      lessonIds.length > 0
        ? await sbSelect('lesson_exam_questions', { lesson_id: `in.(${lessonIds.join(',')})`, order: 'order_index.asc,id.asc' })
        : [];
    const qMap = new Map<number, LessonExamQuestion[]>();
    for (const q of qs) {
      const lid = Number(q.lesson_id);
      const list = qBy(qMap, lid);
      list.push(formatExamQuestion(q));
    }
    return {
      lessons: lessons.map((l: any) => {
        const lid = Number(l.id);
        const uCfg = uploadSettingsMap[String(lid)];
        return {
          ...l,
          id: lid,
          course_id: Number(l.course_id),
          allow_student_upload:
            l.allow_student_upload !== undefined ? Boolean(l.allow_student_upload) : Boolean(uCfg?.allow_student_upload),
          upload_instructions_ar:
            l.upload_instructions_ar !== undefined ? String(l.upload_instructions_ar || '') : String(uCfg?.upload_instructions_ar || ''),
          upload_instructions_en:
            l.upload_instructions_en !== undefined ? String(l.upload_instructions_en || '') : String(uCfg?.upload_instructions_en || ''),
          exam_questions: qMap.get(lid) || [],
        };
      }),
    } as T;
  }

  const adminCourseSubsMatch = pathname.match(/^\/api\/admin\/courses\/(\d+)\/subscribers$/);
  if (adminCourseSubsMatch && method === 'GET') {
    requireStaffAccess(user, 'manage_courses');
    const cid = Number(adminCourseSubsMatch[1]);
    const [courseRows, enrolls, users, lessons, progRows] = await Promise.all([
      sbSelect('courses', { select: 'id,title_ar,title_en', id: `eq.${cid}`, limit: '1' }),
      sbSelect('enrollments', { course_id: `eq.${cid}`, status: 'eq.active' }),
      sbSelect('users', { select: 'id,full_name,email,phone,education_system,academic_year' }),
      sbSelect('lessons', { select: 'id', course_id: `eq.${cid}` }),
      sbSelect('lesson_progress', { course_id: `eq.${cid}`, completed: 'eq.true' }),
    ]);
    const courseRow = courseRows[0] || { id: cid, title_ar: '', title_en: '' };
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    const subscribers = enrolls
      .map((e: any) => {
        const stu = uMap.get(Number(e.user_id));
        if (!stu) return null;
        return {
          id: Number(stu.id),
          user_id: Number(stu.id),
          full_name: stu.full_name,
          email: stu.email,
          phone: stu.phone || '',
          education_system: stu.education_system || 'thanawiya',
          academic_year: stu.academic_year || '1',
          granted_by: e.granted_by,
          enrolled_at: e.created_at,
          completed_lessons: progRows.filter((p: any) => Number(p.user_id) === Number(stu.id)).length,
          total_lessons: lessons.length,
        };
      })
      .filter(Boolean);
    return {
      course: {
        id: Number(courseRow.id),
        title_ar: courseRow.title_ar || '',
        title_en: courseRow.title_en || '',
      },
      subscribers,
    } as T;
  }

  const adminCourseSubRevoke = pathname.match(/^\/api\/admin\/courses\/(\d+)\/subscribers\/(\d+)$/);
  if (adminCourseSubRevoke && method === 'DELETE') {
    requireStaffAccess(user, 'manage_courses');
    await sbDelete('enrollments', {
      course_id: `eq.${adminCourseSubRevoke[1]}`,
      user_id: `eq.${adminCourseSubRevoke[2]}`,
    });
    return { ok: true } as T;
  }

  // --- LESSONS ---
  if (pathname === '/api/admin/lessons' && method === 'POST') {
    requireStaffAccess(user, 'manage_courses');
    const basePayload = {
      course_id: Number(body.course_id),
      order_index: Number(body.order_index || 1),
      title_ar: String(body.title_ar || ''),
      title_en: String(body.title_en || ''),
      content_ar: String(body.content_ar || ''),
      content_en: String(body.content_en || ''),
      video_url: String(body.video_url || ''),
      attachment_name: String(body.attachment_name || ''),
      attachment_data: String(body.attachment_data || ''),
      duration_minutes: Number(body.duration_minutes || 15),
      code_language: body.code_language || 'javascript',
      starter_code: String(body.starter_code || ''),
      solution_code: String(body.solution_code || ''),
      is_free_preview: Boolean(body.is_free_preview),
      require_previous: Boolean(body.require_previous),
      unlock_after_days: Number(body.unlock_after_days || 0),
    };
    const uploadCfg = {
      allow_student_upload: Boolean(body.allow_student_upload),
      upload_instructions_ar: String(body.upload_instructions_ar || '').slice(0, 600),
      upload_instructions_en: String(body.upload_instructions_en || '').slice(0, 600),
    };
    let inserted: any[];
    try {
      inserted = await sbInsert('lessons', { ...basePayload, ...uploadCfg });
    } catch (err) {
      if (isSchemaMissingError(err)) {
        inserted = await sbInsert('lessons', basePayload);
      } else {
        throw err;
      }
    }
    const lesson = inserted[0];
    await saveLessonUploadConfig(Number(lesson.id), uploadCfg);
    if (Array.isArray(body.exam_questions) && body.exam_questions.length > 0) {
      await sbInsert(
        'lesson_exam_questions',
        body.exam_questions.map((q: any, idx: number) => ({
          lesson_id: Number(lesson.id),
          order_index: idx + 1,
          question_type: q.question_type || 'mcq',
          prompt_ar: String(q.prompt_ar || ''),
          prompt_en: String(q.prompt_en || ''),
          options_json: Array.isArray(q.options) ? q.options : [],
          correct_option_index: Number(q.correct_option_index || 0),
          model_answer: String(q.model_answer || ''),
          points: Math.max(1, Number(q.points || 1)),
        }))
      );
    }
    await logActivity(user, 'create_lesson', 'lesson', Number(lesson.id), `إضافة درس: ${body.title_ar}`, `Created lesson: ${body.title_en}`);
    return { lesson: { ...lesson, ...uploadCfg } } as T;
  }

  const lessonMoveMatch = pathname.match(/^\/api\/admin\/lessons\/(\d+)\/move$/);
  if (lessonMoveMatch && method === 'POST') {
    requireStaffAccess(user, 'manage_courses');
    const lid = Number(lessonMoveMatch[1]);
    const rows = await sbSelect('lessons', { id: `eq.${lid}`, limit: '1' });
    const target = rows[0];
    if (target) {
      const siblings = await sbSelect('lessons', { course_id: `eq.${target.course_id}`, order: 'order_index.asc,id.asc' });
      const idx = siblings.findIndex((s: any) => Number(s.id) === lid);
      const swapIdx = body.direction === 'up' ? idx - 1 : idx + 1;
      if (idx >= 0 && swapIdx >= 0 && swapIdx < siblings.length) {
        const a = siblings[idx];
        const b = siblings[swapIdx];
        await Promise.all([
          sbUpdate('lessons', { id: `eq.${a.id}` }, { order_index: Number(b.order_index) }),
          sbUpdate('lessons', { id: `eq.${b.id}` }, { order_index: Number(a.order_index) }),
        ]);
      }
    }
    return { ok: true } as T;
  }

  const adminLessonMatch = pathname.match(/^\/api\/admin\/lessons\/(\d+)$/);
  if (adminLessonMatch) {
    requireStaffAccess(user, 'manage_courses');
    const lid = Number(adminLessonMatch[1]);
    if (method === 'PUT') {
      const basePatch = {
        order_index: Number(body.order_index || 1),
        title_ar: String(body.title_ar || ''),
        title_en: String(body.title_en || ''),
        content_ar: String(body.content_ar || ''),
        content_en: String(body.content_en || ''),
        video_url: String(body.video_url || ''),
        attachment_name: String(body.attachment_name || ''),
        attachment_data: String(body.attachment_data || ''),
        duration_minutes: Number(body.duration_minutes || 15),
        code_language: body.code_language || 'javascript',
        starter_code: String(body.starter_code || ''),
        solution_code: String(body.solution_code || ''),
        is_free_preview: Boolean(body.is_free_preview),
        require_previous: Boolean(body.require_previous),
        unlock_after_days: Number(body.unlock_after_days || 0),
      };
      const uploadCfg = {
        allow_student_upload: Boolean(body.allow_student_upload),
        upload_instructions_ar: String(body.upload_instructions_ar || '').slice(0, 600),
        upload_instructions_en: String(body.upload_instructions_en || '').slice(0, 600),
      };
      let updated: any[];
      try {
        updated = await sbUpdate('lessons', { id: `eq.${lid}` }, { ...basePatch, ...uploadCfg });
      } catch (err) {
        if (isSchemaMissingError(err)) {
          updated = await sbUpdate('lessons', { id: `eq.${lid}` }, basePatch);
        } else {
          throw err;
        }
      }
      await saveLessonUploadConfig(lid, uploadCfg);
      if (Array.isArray(body.exam_questions)) {
        await sbDelete('lesson_exam_questions', { lesson_id: `eq.${lid}` });
        if (body.exam_questions.length > 0) {
          await sbInsert(
            'lesson_exam_questions',
            body.exam_questions.map((q: any, idx: number) => ({
              lesson_id: lid,
              order_index: idx + 1,
              question_type: q.question_type || 'mcq',
              prompt_ar: String(q.prompt_ar || ''),
              prompt_en: String(q.prompt_en || ''),
              options_json: Array.isArray(q.options) ? q.options : [],
              correct_option_index: Number(q.correct_option_index || 0),
              model_answer: String(q.model_answer || ''),
              points: Math.max(1, Number(q.points || 1)),
            }))
          );
        }
      }
      return { lesson: { ...updated[0], ...uploadCfg } } as T;
    }
    if (method === 'DELETE') {
      await sbDelete('lessons', { id: `eq.${lid}` });
      await logActivity(user, 'delete_lesson', 'lesson', lid, 'حذف درس نهائياً', 'Permanently deleted lesson');
      return { ok: true } as T;
    }
  }

  const lessonExamSubsMatch = pathname.match(/^\/api\/admin\/lessons\/(\d+)\/exam-submissions$/);
  if (lessonExamSubsMatch && method === 'GET') {
    requireStaffAccess(user, 'manage_courses');
    const lid = Number(lessonExamSubsMatch[1]);
    const [qs, subs, users] = await Promise.all([
      sbSelect('lesson_exam_questions', { lesson_id: `eq.${lid}`, order: 'order_index.asc,id.asc' }),
      sbSelect('lesson_exam_submissions', { lesson_id: `eq.${lid}`, order: 'id.desc' }),
      sbSelect('users', { select: 'id,full_name,email' }),
    ]);
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    return {
      questions: qs.map(formatExamQuestion),
      submissions: subs.map((s: any) => formatExamSubmission(s, uMap.get(Number(s.user_id)))),
    } as T;
  }

  const gradeSubMatch = pathname.match(/^\/api\/admin\/exam-submissions\/(\d+)\/grade$/);
  if (gradeSubMatch && method === 'POST') {
    requireStaffAccess(user, 'manage_courses');
    const subId = Number(gradeSubMatch[1]);
    await sbUpdate('lesson_exam_submissions', { id: `eq.${subId}` }, {
      essay_score: Number(body.essay_score || 0),
      admin_feedback: String(body.admin_feedback || ''),
      status: 'graded',
      graded_at: new Date().toISOString(),
    });
    return { ok: true } as T;
  }

  const lessonFileSubsMatch = pathname.match(/^\/api\/admin\/lessons\/(\d+)\/file-submissions$/);
  if (lessonFileSubsMatch && method === 'GET') {
    requireStaffAccess(user, 'manage_courses');
    const lid = Number(lessonFileSubsMatch[1]);
    const submissions = await loadFileSubmissionsForLessonInSupabase(lid);
    return { submissions } as T;
  }

  const reviewFileSubMatch = pathname.match(/^\/api\/admin\/file-submissions\/(\d+)\/review$/);
  if (reviewFileSubMatch && method === 'POST') {
    requireStaffAccess(user, 'manage_courses');
    const subId = Number(reviewFileSubMatch[1]);
    const feedback = String(body?.admin_feedback || '').trim().slice(0, 1000);
    await reviewStudentFileSubmissionInSupabase(subId, feedback);
    return { ok: true } as T;
  }

  // --- STUDENTS ---
  if (pathname === '/api/admin/students' && method === 'GET') {
    requireStaffAccess(user, 'manage_students');
    const [rawStudents, enrolls, courses, lessons, progRows] = await Promise.all([
      sbSelect('users', { role: 'eq.student', order: 'id.desc' }),
      sbSelect('enrollments', { status: 'eq.active' }),
      sbSelect('courses', { select: 'id,title_ar,title_en' }),
      sbSelect('lessons', { select: 'id,course_id' }),
      sbSelect('lesson_progress'),
    ]);

    const cMap = new Map(courses.map((c: any) => [Number(c.id), c]));
    const lessonsPerCourse = new Map<number, number>();
    for (const l of lessons) {
      const cid = Number(l.course_id);
      lessonsPerCourse.set(cid, (lessonsPerCourse.get(cid) || 0) + 1);
    }

    const canViewPasswords = user?.role === 'super_admin' || Boolean(user?.permissions?.view_passwords);

    const buildRecord = (raw: any): AdminStudentRecord => {
      const profile = formatUserRow(raw);
      const stuEnrolls = enrolls.filter((e: any) => Number(e.user_id) === profile.id).map((e: any) => Number(e.course_id));
      const stuProg = progRows.filter((p: any) => Number(p.user_id) === profile.id);
      return {
        ...profile,
        plain_password: null,
        enrolled_course_ids: stuEnrolls,
        completed_lessons_count: stuProg.filter((p: any) => p.completed).length,
        total_code_runs: stuProg.reduce((s: number, p: any) => s + Number(p.code_runs || 0), 0),
        courses_progress: stuEnrolls.map((cid) => {
          const crs = cMap.get(cid);
          const cp = stuProg.filter((p: any) => Number(p.course_id) === cid);
          return {
            course_id: cid,
            course_title_ar: crs?.title_ar || '',
            course_title_en: crs?.title_en || '',
            completed_lessons: cp.filter((p: any) => p.completed).length,
            total_lessons: lessonsPerCourse.get(cid) || 0,
            code_runs: cp.reduce((s: number, p: any) => s + Number(p.code_runs || 0), 0),
          };
        }),
      };
    };

    const records = rawStudents.map(buildRecord);
    return {
      students: records.filter((s) => s.approval_status !== 'pending'),
      pendingStudents: records.filter((s) => s.approval_status === 'pending'),
      deletedStudents: [],
      canViewPasswords,
    } as T;
  }

  if (pathname === '/api/admin/students' && method === 'POST') {
    requireStaffAccess(user, 'manage_students');
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.full_name || '').trim();
    const password = String(body.password || '123456');
    if (!email || !fullName) throw new Error('الاسم والبريد الإلكتروني مطلوبان');

    const existing = await sbSelect('users', { email: `eq.${email}`, limit: '1' });
    if (existing.length > 0) throw new Error('البريد الإلكتروني مسجل مسبقاً');

    const passwordHash = await hashPassword(password);
    const username = `${email.split('@')[0].replace(/[^a-z0-9_]/gi, '') || 'stu'}_${Date.now().toString(36).slice(-4)}`;
    const inserted = await sbInsert('users', {
      username,
      email,
      full_name: fullName,
      role: 'student',
      is_primary: false,
      is_blocked: false,
      password_hash: passwordHash,
      permission_tier: 'limited',
      permissions_json: EMPTY_PERMS,
      birth_date: body.birth_date || null,
      phone: body.phone || null,
      guardian_phone: body.guardian_phone || null,
      education_system: body.education_system || 'thanawiya',
      academic_year: body.academic_year || '1',
      approval_status: 'approved',
    });
    await logActivity(user, 'create_student', 'student', Number(inserted[0].id), `إضافة طالب: ${fullName}`, `Added student: ${fullName}`);
    return { student: formatUserRow(inserted[0]) } as T;
  }

  const stuActionMatch = pathname.match(/^\/api\/admin\/students\/(\d+)(?:\/([a-z-]+))?$/);
  if (stuActionMatch) {
    requireStaffAccess(user, 'manage_students');
    const sid = Number(stuActionMatch[1]);
    const action = stuActionMatch[2];

    if (action === 'files' && method === 'GET') {
      const stuRows = await sbSelect('users', { id: `eq.${sid}`, role: 'eq.student', limit: '1' });
      const stu = stuRows[0];
      if (!stu) throw new Error('Student not found');
      const [workspaces, lesson_submissions, progRows, allLessons, allCourses] = await Promise.all([
        loadStudentWorkspacesFromSupabase(sid),
        loadAllFileSubmissionsForStudentInSupabase(sid, stu),
        sbSelect('lesson_progress', { user_id: `eq.${sid}`, order: 'updated_at.desc' }),
        sbSelect('lessons', { select: 'id,course_id,title_ar,title_en,code_language' }),
        sbSelect('courses', { select: 'id,title_ar,title_en' }),
      ]);
      const lMap = new Map(allLessons.map((l: any) => [Number(l.id), l]));
      const cMap = new Map(allCourses.map((c: any) => [Number(c.id), c]));
      const lesson_progress_codes = progRows
        .filter((p: any) => typeof p.last_code === 'string' && p.last_code.trim().length > 0)
        .map((p: any) => {
          const lsn = lMap.get(Number(p.lesson_id));
          const crs = cMap.get(Number(p.course_id));
          return {
            lesson_id: Number(p.lesson_id),
            course_id: Number(p.course_id),
            last_code: p.last_code,
            code_runs: Number(p.code_runs || 0),
            updated_at: p.updated_at || new Date().toISOString(),
            lesson_title_ar: lsn?.title_ar || '',
            lesson_title_en: lsn?.title_en || '',
            code_language: lsn?.code_language || 'javascript',
            course_title_ar: crs?.title_ar || '',
            course_title_en: crs?.title_en || '',
          };
        });
      return {
        student: {
          id: Number(stu.id),
          full_name: stu.full_name,
          email: stu.email,
          phone: stu.phone || '',
        },
        workspaces,
        lesson_submissions,
        lesson_progress_codes,
      } as T;
    }

    if (!action && method === 'PUT') {
      const updated = await sbUpdate('users', { id: `eq.${sid}`, role: 'eq.student' }, {
        full_name: body.full_name,
        email: body.email ? String(body.email).toLowerCase() : undefined,
        phone: body.phone,
        guardian_phone: body.guardian_phone,
        birth_date: body.birth_date,
        education_system: body.education_system,
        academic_year: body.academic_year,
      });
      return { student: formatUserRow(updated[0]) } as T;
    }

    if ((!action || action === 'permanent') && method === 'DELETE') {
      await sbDelete('users', { id: `eq.${sid}`, role: 'eq.student' });
      await logActivity(user, 'delete_student', 'student', sid, 'حذف حساب طالب نهائياً', 'Permanently deleted student');
      return { ok: true } as T;
    }

    if (action === 'toggle-block' && method === 'POST') {
      const rows = await sbSelect('users', { id: `eq.${sid}`, limit: '1' });
      const cur = rows[0];
      if (!cur) throw new Error('Student not found');
      const nextBlocked = !cur.is_blocked;
      await sbUpdate('users', { id: `eq.${sid}` }, { is_blocked: nextBlocked });
      return { ok: true, is_blocked: nextBlocked } as T;
    }

    if (action === 'password' && (method === 'POST' || method === 'PUT')) {
      const pwd = String(body.new_password || body.password || '');
      if (pwd.length < 4) throw new Error('كلمة المرور يجب أن تكون 4 أحرف على الأقل');
      const passwordHash = await hashPassword(pwd);
      await sbUpdate('users', { id: `eq.${sid}` }, { password_hash: passwordHash });
      return { ok: true } as T;
    }

    if (action === 'approve' && method === 'POST') {
      await sbUpdate('users', { id: `eq.${sid}` }, { approval_status: 'approved' });
      return { ok: true } as T;
    }

    if (action === 'reject' && method === 'POST') {
      await sbDelete('users', { id: `eq.${sid}`, role: 'eq.student' });
      return { ok: true } as T;
    }
  }

  if (pathname === '/api/admin/enrollments/grant' && method === 'POST') {
    requireStaffAccess(user, 'manage_students');
    await sbUpsert(
      'enrollments',
      {
        user_id: Number(body.user_id),
        course_id: Number(body.course_id),
        granted_by: body.grant_type || 'admin_grant',
        status: 'active',
      },
      'user_id,course_id'
    );
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/enrollments/revoke' && method === 'POST') {
    requireStaffAccess(user, 'manage_students');
    await sbDelete('enrollments', {
      user_id: `eq.${Number(body.user_id)}`,
      course_id: `eq.${Number(body.course_id)}`,
    });
    return { ok: true } as T;
  }

  // --- PAYMENTS ---
  if (pathname === '/api/admin/payments' && method === 'GET') {
    requireStaffAccess(user, 'manage_payments');
    const [pays, users, courses, discountMeta] = await Promise.all([
      sbSelect('payments', { order: 'id.desc' }),
      sbSelect('users', { select: 'id,full_name,email,phone' }),
      sbSelect('courses', { select: 'id,title_ar,title_en' }),
      loadPaymentDiscountsMeta(),
    ]);
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    const cMap = new Map(courses.map((c: any) => [Number(c.id), c]));
    const enriched = pays.map((p: any) => {
      const stu = uMap.get(Number(p.user_id));
      const crs = cMap.get(Number(p.course_id));
      const meta = discountMeta[String(p.id)] || {};
      return {
        ...p,
        original_amount: p.original_amount ?? meta.original_amount ?? p.amount,
        discount_amount: p.discount_amount ?? meta.discount_amount ?? 0,
        discount_code: p.discount_code || meta.discount_code || '',
        student_name: stu?.full_name || '',
        student_email: stu?.email || '',
        student_phone: stu?.phone || '',
        course_title_ar: crs?.title_ar || '',
        course_title_en: crs?.title_en || '',
      };
    });
    const approved = enriched.filter((p: any) => p.status === 'approved');
    const total = approved.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
    return {
      payments: enriched,
      incomeSummary: {
        dailyIncome: total,
        dailyCount: approved.length,
        monthlyIncome: total,
        monthlyCount: approved.length,
        totalIncome: total,
        totalCount: approved.length,
        dailyBreakdown: [],
        monthlyBreakdown: [],
      },
    } as T;
  }

  const payReviewMatch = pathname.match(/^\/api\/admin\/payments\/(\d+)\/review$/);
  if (payReviewMatch && method === 'POST') {
    requireStaffAccess(user, 'manage_payments');
    const pid = Number(payReviewMatch[1]);
    const prevRows = await sbSelect('payments', { id: `eq.${pid}`, limit: '1' });
    const prev = prevRows[0];
    const updated = await sbUpdate('payments', { id: `eq.${pid}` }, {
      status: body.status,
      admin_note: String(body.admin_note || ''),
      reviewed_by: user?.id || null,
      reviewed_at: new Date().toISOString(),
    });
    const p = updated[0];
    if (p && body.status === 'approved') {
      await sbUpsert(
        'enrollments',
        { user_id: Number(p.user_id), course_id: Number(p.course_id), granted_by: 'payment_approved', status: 'active' },
        'user_id,course_id'
      );
    } else if (prev && prev.status === 'pending' && body.status === 'rejected') {
      const meta = await loadPaymentDiscountsMeta();
      const usedCode = prev.discount_code || meta[String(pid)]?.discount_code;
      if (usedCode) {
        const codes = await loadDiscountCodesFromSupabase();
        const found = codes.find((d: any) => String(d.code).toUpperCase() === String(usedCode).toUpperCase());
        if (found) await incrementDiscountUsageInSupabase(found.id, -1);
      }
    }
    return { ok: true, payment: p } as T;
  }

  if (pathname === '/api/admin/payments/income-log' && method === 'DELETE') {
    requireStaffAccess(user, 'manage_payments');
    await sbDelete('payments', { status: 'eq.approved' });
    return {
      ok: true,
      deleted_count: 1,
      incomeSummary: {
        dailyIncome: 0,
        dailyCount: 0,
        monthlyIncome: 0,
        monthlyCount: 0,
        totalIncome: 0,
        totalCount: 0,
        dailyBreakdown: [],
        monthlyBreakdown: [],
      },
    } as T;
  }

  // --- DISCOUNT CODES ---
  if (pathname === '/api/admin/discount-codes' && method === 'GET') {
    requireStaffAccess(user, 'manage_payments');
    const [codes, courses] = await Promise.all([
      loadDiscountCodesFromSupabase(),
      sbSelect('courses', { order: 'id.desc' }),
    ]);
    const cMap = new Map(courses.map((c: any) => [Number(c.id), c]));
    return {
      discount_codes: codes.map((d: any) => {
        const crs = d.course_id ? cMap.get(Number(d.course_id)) : null;
        return {
          ...d,
          course_title_ar: crs?.title_ar || null,
          course_title_en: crs?.title_en || null,
          is_active: Boolean(d.is_active),
        };
      }),
      courses: courses
        .map((c: any) => resolveCoursePricing(c))
        .filter((c: any) => (c.effective_price ?? c.price ?? 0) > 0)
        .map((c: any) => ({
          id: c.id,
          title_ar: c.title_ar,
          title_en: c.title_en,
          effective_price: c.effective_price ?? c.price,
        })),
    } as T;
  }

  if (pathname === '/api/admin/discount-codes' && method === 'POST') {
    requireStaffAccess(user, 'manage_payments');
    const cleanCode = String(body.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(cleanCode)) {
      throw new Error('كود الخصم يجب أن يتكون من 3 إلى 32 حرفاً (أحرف إنجليزية أو أرقام أو - أو _)');
    }
    const val = Number(body.discount_value || 0);
    const dtype = body.discount_type === 'fixed' ? 'fixed' : 'percent';
    if (val <= 0 || (dtype === 'percent' && val > 100)) {
      throw new Error('قيمة الخصم غير صالحة');
    }
    const created = await createDiscountCodeInSupabase({
      code: cleanCode,
      discount_type: dtype,
      discount_value: val,
      course_id: body.course_id ? Number(body.course_id) : null,
      max_uses: body.max_uses ? Number(body.max_uses) : null,
      used_count: 0,
      expires_at: body.expires_at || null,
      is_active: true,
      created_by: user?.id || null,
    });
    return { discount_code: created } as T;
  }

  const toggleDiscMatch = pathname.match(/^\/api\/admin\/discount-codes\/(\d+)\/toggle$/);
  if (toggleDiscMatch && method === 'PATCH') {
    requireStaffAccess(user, 'manage_payments');
    const did = Number(toggleDiscMatch[1]);
    const nextActive = await toggleDiscountCodeInSupabase(did);
    return { ok: true, is_active: nextActive } as T;
  }

  const delDiscMatch = pathname.match(/^\/api\/admin\/discount-codes\/(\d+)$/);
  if (delDiscMatch && method === 'DELETE') {
    requireStaffAccess(user, 'manage_payments');
    await deleteDiscountCodeInSupabase(Number(delDiscMatch[1]));
    return { ok: true } as T;
  }

  // --- SUPERVISORS & PASSCODES ---
  if (pathname === '/api/admin/supervisors' && method === 'GET') {
    requireStaffAccess(user, 'manage_supervisors');
    const rows = await sbSelect('users', { role: 'in.(supervisor,super_admin)', order: 'id.asc' });
    return {
      supervisors: rows.map((r: any) => ({
        ...formatUserRow(r),
        permission_tier: r.permission_tier || (r.role === 'super_admin' ? 'full' : 'limited'),
        plain_password: null,
      })),
    } as T;
  }

  if (pathname === '/api/admin/supervisors' && method === 'POST') {
    requireStaffAccess(user, 'manage_supervisors');
    const username = String(body.username || '').trim().toLowerCase();
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.full_name || '').trim();
    const password = String(body.password || '123456');
    const passwordHash = await hashPassword(password);
    const inserted = await sbInsert('users', {
      username,
      email,
      full_name: fullName,
      role: body.role === 'super_admin' ? 'super_admin' : 'supervisor',
      is_primary: false,
      is_blocked: false,
      password_hash: passwordHash,
      permission_tier: body.permission_tier || 'limited',
      permissions_json: body.permissions || DEFAULT_LIMITED_PERMS,
      phone: body.phone || null,
      approval_status: 'approved',
    });
    return { supervisor: formatUserRow(inserted[0]) } as T;
  }

  const supMatch = pathname.match(/^\/api\/admin\/supervisors\/(\d+)$/);
  if (supMatch) {
    requireStaffAccess(user, 'manage_supervisors');
    const sid = Number(supMatch[1]);
    if (method === 'PUT') {
      const patch: Record<string, any> = {};
      if (body.full_name !== undefined) patch.full_name = body.full_name;
      if (body.username !== undefined) patch.username = String(body.username).toLowerCase();
      if (body.email !== undefined) patch.email = String(body.email).toLowerCase();
      if (body.phone !== undefined) patch.phone = body.phone;
      if (body.role !== undefined) patch.role = body.role;
      if (body.permission_tier !== undefined) patch.permission_tier = body.permission_tier;
      if (body.permissions !== undefined) patch.permissions_json = body.permissions;
      if (body.is_blocked !== undefined) patch.is_blocked = Boolean(body.is_blocked);
      if (body.new_password) patch.password_hash = await hashPassword(String(body.new_password));
      const updated = await sbUpdate('users', { id: `eq.${sid}` }, patch);
      return { supervisor: formatUserRow(updated[0]) } as T;
    }
    if (method === 'DELETE') {
      await sbDelete('users', { id: `eq.${sid}`, is_primary: 'eq.false' });
      await logActivity(user, 'delete_supervisor', 'supervisor', sid, 'حذف مشرف نهائياً', 'Permanently deleted supervisor');
      return { ok: true } as T;
    }
  }

  if (pathname === '/api/admin/passcodes' && method === 'GET') {
    requireStaffAccess(user, 'manage_supervisors');
    const rows = await sbSelect('supervisor_passcodes', { order: 'id.desc' });
    return {
      passcodes: rows.map((r: any) => ({
        ...r,
        id: Number(r.id),
        permissions: parsePermissions(r.permissions_json, 'supervisor'),
      })),
    } as T;
  }

  if (pathname === '/api/admin/passcodes' && method === 'POST') {
    requireStaffAccess(user, 'manage_supervisors');
    const inserted = await sbInsert('supervisor_passcodes', {
      code: String(body.code || `SUP-${Math.floor(1000 + Math.random() * 9000)}`).trim(),
      label: String(body.label || 'كود مشرف'),
      permission_tier: body.permission_tier || 'limited',
      permissions_json: body.permissions || DEFAULT_LIMITED_PERMS,
      is_active: true,
      usage_count: 0,
    });
    return { passcode: inserted[0] } as T;
  }

  const pcMatch = pathname.match(/^\/api\/admin\/passcodes\/(\d+)(?:\/toggle)?$/);
  if (pcMatch) {
    requireStaffAccess(user, 'manage_supervisors');
    const pcid = Number(pcMatch[1]);
    if (pathname.endsWith('/toggle') && (method === 'POST' || method === 'PUT')) {
      const rows = await sbSelect('supervisor_passcodes', { id: `eq.${pcid}`, limit: '1' });
      if (rows[0]) {
        await sbUpdate('supervisor_passcodes', { id: `eq.${pcid}` }, { is_active: !rows[0].is_active });
      }
      return { ok: true } as T;
    }
    if (method === 'PUT') {
      const updated = await sbUpdate('supervisor_passcodes', { id: `eq.${pcid}` }, {
        code: body.code,
        label: body.label,
        permission_tier: body.permission_tier,
        permissions_json: body.permissions,
      });
      return { passcode: updated[0] } as T;
    }
    if (method === 'DELETE') {
      await sbDelete('supervisor_passcodes', { id: `eq.${pcid}` });
      return { ok: true } as T;
    }
  }

  // --- CERTIFICATES ---
  if (pathname === '/api/admin/certificates' && method === 'GET') {
    requireStaffAccess(user);
    const certificates = await sbSelect('certificates', { order: 'id.desc' });
    return { certificates } as T;
  }

  if (pathname === '/api/admin/certificates' && method === 'POST') {
    requireStaffAccess(user);
    const inserted = await sbInsert('certificates', {
      certificate_code: `CERT-${Date.now().toString(36).toUpperCase()}`,
      user_id: body.user_id ? Number(body.user_id) : null,
      course_id: body.course_id ? Number(body.course_id) : null,
      student_name: String(body.student_name || ''),
      course_title_ar: String(body.course_title_ar || ''),
      course_title_en: String(body.course_title_en || ''),
      instructor_name: String(body.instructor_name || 'Code Pack AI'),
      completion_date: String(body.completion_date || new Date().toISOString().slice(0, 10)),
      issued_by: user?.username || 'admin',
      heading_ar: String(body.heading_ar || 'شهادة إتمام دورة تدريبية'),
      heading_en: String(body.heading_en || 'Certificate of Completion'),
      custom_text_ar: String(body.custom_text_ar || ''),
      custom_text_en: String(body.custom_text_en || ''),
      exam_score_pct: body.exam_score_pct ?? null,
    });
    return { certificate: inserted[0] } as T;
  }

  const certMatch = pathname.match(/^\/api\/admin\/certificates\/(\d+)$/);
  if (certMatch) {
    requireStaffAccess(user);
    const cid = Number(certMatch[1]);
    if (method === 'PUT') {
      const updated = await sbUpdate('certificates', { id: `eq.${cid}` }, {
        student_name: body.student_name,
        course_title_ar: body.course_title_ar,
        course_title_en: body.course_title_en,
        instructor_name: body.instructor_name,
        completion_date: body.completion_date,
        heading_ar: body.heading_ar,
        heading_en: body.heading_en,
        custom_text_ar: body.custom_text_ar,
        custom_text_en: body.custom_text_en,
        exam_score_pct: body.exam_score_pct,
      });
      return { certificate: updated[0] } as T;
    }
    if (method === 'DELETE') {
      await sbDelete('certificates', { id: `eq.${cid}` });
      return { ok: true } as T;
    }
  }

  // --- RESET REQUESTS / LOGS / NOTIFICATIONS ---
  if (pathname === '/api/admin/reset-requests' && method === 'GET') {
    requireStaffAccess(user);
    const role = query.get('role');
    const [reqs, users] = await Promise.all([
      sbSelect('password_reset_requests', { status: 'eq.pending', ...(role ? { role: `eq.${role}` } : {}), order: 'id.desc' }),
      sbSelect('users', { select: 'id,full_name,email,username,phone' }),
    ]);
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    return {
      requests: reqs.map((r: any) => {
        const u = uMap.get(Number(r.user_id));
        return {
          ...r,
          full_name: u?.full_name || '',
          email: u?.email || '',
          username: u?.username || '',
          phone: u?.phone || '',
        };
      }),
    } as T;
  }

  const resetResolveMatch = pathname.match(/^\/api\/admin\/reset-requests\/(\d+)\/(resolve|dismiss)$/);
  if (resetResolveMatch && method === 'POST') {
    requireStaffAccess(user);
    const reqId = Number(resetResolveMatch[1]);
    const action = resetResolveMatch[2];
    const rows = await sbSelect('password_reset_requests', { id: `eq.${reqId}`, limit: '1' });
    const reqRow = rows[0];
    if (reqRow && action === 'resolve' && body.new_password) {
      const hash = await hashPassword(String(body.new_password));
      await sbUpdate('users', { id: `eq.${reqRow.user_id}` }, { password_hash: hash });
    }
    await sbUpdate('password_reset_requests', { id: `eq.${reqId}` }, {
      status: action === 'resolve' ? 'resolved' : 'dismissed',
      resolved_at: new Date().toISOString(),
    });
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/supervisor-otps' && method === 'GET') {
    requireStaffAccess(user);
    const rows = await sbSelect('settings', { key: 'like.sup_otp_%' }).catch(() => []);
    const otps: any[] = [];
    for (const r of rows) {
      try {
        const p = JSON.parse(r.value);
        if (new Date(p.expires_at).getTime() > Date.now()) {
          otps.push(p);
        }
      } catch {
        // ignore invalid
      }
    }
    return { otps } as T;
  }

  if (pathname === '/api/admin/activity-logs' && method === 'GET') {
    requireStaffAccess(user);
    const actorId = query.get('actor_id');
    const logs = await sbSelect('supervisor_activity_logs', {
      ...(actorId ? { actor_id: `eq.${actorId}` } : {}),
      order: 'id.desc',
      limit: '100',
    });
    return { logs } as T;
  }

  if (pathname === '/api/admin/activity-logs' && method === 'DELETE') {
    requireStaffAccess(user, 'manage_supervisors');
    await sbDelete('supervisor_activity_logs', { id: 'gt.0' });
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/student-notifications' && method === 'GET') {
    requireStaffAccess(user, 'manage_students');
    const rows = await sbSelect('student_notifications', { order: 'id.desc' });
    const batchesMap = new Map<string, any>();
    for (const r of rows) {
      const bid = String(r.batch_id);
      if (!batchesMap.has(bid)) {
        batchesMap.set(bid, {
          batch_id: bid,
          sender_name: r.sender_name,
          target_scope: r.target_scope,
          target_label_ar: r.target_label_ar,
          target_label_en: r.target_label_en,
          title: r.title,
          body: r.body,
          recipient_count: 0,
          read_count: 0,
          created_at: r.created_at,
        });
      }
      const b = batchesMap.get(bid);
      b.recipient_count += 1;
      if (r.is_read) b.read_count += 1;
    }
    return { batches: Array.from(batchesMap.values()) } as T;
  }

  if (pathname === '/api/admin/student-notifications' && method === 'POST') {
    requireStaffAccess(user, 'manage_students');
    const scope = body.target_type || body.target_scope || 'all';
    const students = await sbSelect('users', { role: 'eq.student', approval_status: 'eq.approved' });
    let targets = students;
    let labelAr = 'جميع الطلاب';
    let labelEn = 'All Students';

    if (scope === 'student' && body.student_id) {
      targets = students.filter((s: any) => Number(s.id) === Number(body.student_id));
      labelAr = targets[0]?.full_name || 'طالب محدد';
      labelEn = targets[0]?.full_name || 'Specific Student';
    } else if (scope === 'year' && body.academic_year) {
      targets = students.filter((s: any) => s.academic_year === String(body.academic_year));
      labelAr = `الصف ${body.academic_year}`;
      labelEn = `Year ${body.academic_year}`;
    } else if (scope === 'course' && body.course_id) {
      const enrolls = await sbSelect('enrollments', { course_id: `eq.${Number(body.course_id)}`, status: 'eq.active' });
      const ids = new Set(enrolls.map((e: any) => Number(e.user_id)));
      targets = students.filter((s: any) => ids.has(Number(s.id)));
      labelAr = 'مشتركو الدورة';
      labelEn = 'Course Subscribers';
    }

    const batchId = `batch-${Date.now()}`;
    if (targets.length > 0) {
      await sbInsert(
        'student_notifications',
        targets.map((t: any) => ({
          user_id: Number(t.id),
          sender_id: user?.id || null,
          sender_name: user?.full_name || 'الإدارة',
          batch_id: batchId,
          target_scope: scope,
          target_label_ar: labelAr,
          target_label_en: labelEn,
          title: String(body.title || ''),
          body: String(body.body || ''),
          is_read: false,
        }))
      );
    }
    return { ok: true, batch_id: batchId, sent_count: targets.length } as T;
  }

  const batchDelMatch = pathname.match(/^\/api\/admin\/student-notifications\/(.+)$/);
  if (batchDelMatch && method === 'DELETE') {
    requireStaffAccess(user, 'manage_students');
    const bid = decodeURIComponent(batchDelMatch[1]);
    await sbDelete('student_notifications', { batch_id: `eq.${bid}` });
    return { ok: true } as T;
  }

  // --- SUPPORT DESK & STAFF WORKSPACE ---
  if ((pathname === '/api/admin/support/threads' || pathname === '/api/staff/support/threads') && method === 'GET') {
    requireStaffAccess(user);
    const [threads, users, settings] = await Promise.all([
      sbSelect('support_threads', { order: 'last_message_at.desc' }),
      sbSelect('users', { select: 'id,full_name,username,email,phone,education_system,academic_year' }),
      getSettingsMap(),
    ]);
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    return {
      default_support_assignee_id: settings.default_support_assignee_id || '',
      threads: threads.map((t: any) => {
        const stu = uMap.get(Number(t.student_id));
        const sup = t.assigned_supervisor_id ? uMap.get(Number(t.assigned_supervisor_id)) : null;
        return {
          ...t,
          student_name: stu?.full_name || '',
          student_email: stu?.email || '',
          student_phone: stu?.phone || null,
          education_system: stu?.education_system || null,
          academic_year: stu?.academic_year || null,
          assigned_supervisor_name: sup?.full_name || null,
          assigned_supervisor_username: sup?.username || null,
        };
      }),
    } as T;
  }

  if (pathname === '/api/admin/support/audit' && method === 'GET') {
    requireStaffAccess(user);
    const logs = await sbSelect('supervisor_activity_logs', { order: 'id.desc', limit: '200' });
    return { logs } as T;
  }

  if (pathname === '/api/admin/support/audit' && method === 'DELETE') {
    requireStaffAccess(user, 'manage_supervisors');
    await sbDelete('supervisor_activity_logs', { id: 'gt.0' });
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/support/default-assignee' && method === 'PUT') {
    requireStaffAccess(user);
    const assigneeId = body.assigned_supervisor_id ?? body.supervisor_id ?? '';
    await sbUpsert(
      'settings',
      { key: 'default_support_assignee_id', value: assigneeId ? String(assigneeId) : '', updated_at: new Date().toISOString() },
      'key'
    );
    if (body.apply_to_unassigned && assigneeId) {
      await sbUpdate('support_threads', { assigned_supervisor_id: 'is.null' }, { assigned_supervisor_id: Number(assigneeId) }).catch(() => {});
    }
    return { ok: true, default_support_assignee_id: assigneeId ? String(assigneeId) : '' } as T;
  }

  if (pathname === '/api/staff/support/start' && method === 'POST') {
    requireStaffAccess(user);
    const sid = Number(body.student_id);
    const users = await sbSelect('users', { id: `eq.${sid}`, limit: '1' });
    const stu = users[0];
    if (!stu) throw new Error('Student not found');
    let threads = await sbSelect('support_threads', { student_id: `eq.${sid}`, limit: '1' });
    let thread = threads[0];
    if (!thread) {
      const inserted = await sbInsert('support_threads', {
        student_id: sid,
        assigned_supervisor_id: user?.id || null,
        status: 'open',
        last_message_preview: '',
        last_message_at: new Date().toISOString(),
        unread_for_staff: 0,
        unread_for_student: 0,
      });
      thread = inserted[0];
    }
    return {
      thread: {
        ...thread,
        student_name: stu.full_name,
        student_email: stu.email,
        student_phone: stu.phone || null,
      },
    } as T;
  }

  const staffThreadMsgs = pathname.match(/^\/api\/staff\/support\/threads\/(\d+)\/messages$/);
  if (staffThreadMsgs) {
    requireStaffAccess(user);
    const tid = Number(staffThreadMsgs[1]);
    const threads = await sbSelect('support_threads', { id: `eq.${tid}`, limit: '1' });
    const thread = threads[0];
    if (!thread) throw new Error('Thread not found');
    const users = await sbSelect('users', { select: 'id,full_name,username,role,email,phone' });
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));

    if (method === 'GET') {
      if (thread.unread_for_staff > 0) {
        await sbUpdate('support_threads', { id: `eq.${tid}` }, { unread_for_staff: 0 }).catch(() => {});
      }
      const msgs = await sbSelect('support_messages', { thread_id: `eq.${tid}`, order: 'id.asc' });
      const stu = uMap.get(Number(thread.student_id));
      const sup = thread.assigned_supervisor_id ? uMap.get(Number(thread.assigned_supervisor_id)) : null;
      return {
        thread: {
          ...thread,
          unread_for_staff: 0,
          student_name: stu?.full_name || '',
          student_email: stu?.email || '',
          student_phone: stu?.phone || null,
          assigned_supervisor_name: sup?.full_name || null,
          assigned_supervisor_username: sup?.username || null,
        },
        messages: msgs.map((m: any) => {
          const s = uMap.get(Number(m.sender_id));
          return {
            ...m,
            sender_name: s?.full_name || '',
            sender_username: s?.username || '',
            sender_role: s?.role || 'student',
          };
        }),
      } as T;
    }

    if (method === 'POST') {
      const inserted = await sbInsert('support_messages', {
        thread_id: tid,
        sender_id: user!.id,
        message_type: body.message_type || 'text',
        body: String(body.body || ''),
        attachment_name: String(body.attachment_name || ''),
        attachment_data: String(body.attachment_data || ''),
      });
      const preview = String(body.body || body.attachment_name || 'Attachment').slice(0, 120);
      await sbUpdate('support_threads', { id: `eq.${tid}` }, {
        last_message_preview: preview,
        last_message_at: new Date().toISOString(),
        unread_for_student: Number(thread.unread_for_student || 0) + 1,
      });
      const stu = uMap.get(Number(thread.student_id));
      const sup = thread.assigned_supervisor_id ? uMap.get(Number(thread.assigned_supervisor_id)) : null;
      return {
        thread: {
          ...thread,
          last_message_preview: preview,
          last_message_at: new Date().toISOString(),
          student_name: stu?.full_name || '',
          student_email: stu?.email || '',
          student_phone: stu?.phone || null,
          assigned_supervisor_name: sup?.full_name || null,
          assigned_supervisor_username: sup?.username || null,
        },
        message: {
          ...inserted[0],
          sender_name: user!.full_name,
          sender_username: user!.username,
          sender_role: user!.role,
        },
      } as T;
    }
  }

  const staffThreadStatus = pathname.match(/^\/api\/staff\/support\/threads\/(\d+)\/status$/);
  if (staffThreadStatus && (method === 'PUT' || method === 'PATCH')) {
    requireStaffAccess(user);
    const updated = await sbUpdate('support_threads', { id: `eq.${staffThreadStatus[1]}` }, { status: body.status || 'resolved' });
    const t = updated[0];
    if (!t) throw new Error('Thread not found');
    const users = await sbSelect('users', { select: 'id,full_name,username,email,phone' });
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    const stu = uMap.get(Number(t.student_id));
    const sup = t.assigned_supervisor_id ? uMap.get(Number(t.assigned_supervisor_id)) : null;
    return {
      thread: {
        ...t,
        student_name: stu?.full_name || '',
        student_email: stu?.email || '',
        student_phone: stu?.phone || null,
        assigned_supervisor_name: sup?.full_name || null,
        assigned_supervisor_username: sup?.username || null,
      },
    } as T;
  }

  const adminThreadAssign = pathname.match(/^\/api\/admin\/support\/threads\/(\d+)\/assign$/);
  if (adminThreadAssign && (method === 'PUT' || method === 'POST')) {
    requireStaffAccess(user);
    const supVal = body.assigned_supervisor_id ?? body.supervisor_id ?? null;
    const updated = await sbUpdate('support_threads', { id: `eq.${adminThreadAssign[1]}` }, {
      assigned_supervisor_id: supVal ? Number(supVal) : null,
    });
    const t = updated[0];
    if (!t) throw new Error('Thread not found');
    const users = await sbSelect('users', { select: 'id,full_name,username,email,phone' });
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    const stu = uMap.get(Number(t.student_id));
    const sup = t.assigned_supervisor_id ? uMap.get(Number(t.assigned_supervisor_id)) : null;
    return {
      thread: {
        ...t,
        student_name: stu?.full_name || '',
        student_email: stu?.email || '',
        student_phone: stu?.phone || null,
        assigned_supervisor_name: sup?.full_name || null,
        assigned_supervisor_username: sup?.username || null,
      },
    } as T;
  }

  const adminThreadDel = pathname.match(/^\/api\/admin\/support\/threads\/(\d+)$/);
  if (adminThreadDel && method === 'DELETE') {
    requireStaffAccess(user);
    await sbDelete('support_threads', { id: `eq.${adminThreadDel[1]}` });
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/support/threads' && method === 'DELETE') {
    requireStaffAccess(user);
    await sbDelete('support_threads', { id: 'gt.0' });
    return { ok: true } as T;
  }

  if (pathname === '/api/staff/directory' && method === 'GET') {
    requireStaffAccess(user);
    const [members, msgs] = await Promise.all([
      sbSelect('users', { role: 'in.(super_admin,supervisor)', order: 'id.asc' }),
      sbSelect('staff_messages', { order: 'id.desc', limit: '300' }),
    ]);
    const uNameMap = new Map(members.map((m: any) => [Number(m.id), m.full_name]));
    const lastGroupMsg = msgs.find((m: any) => m.recipient_id === null || m.recipient_id === undefined);
    const groupLastFormatted = lastGroupMsg
      ? {
          preview: `${uNameMap.get(Number(lastGroupMsg.sender_id)) || ''}: ${
            lastGroupMsg.body?.trim() || lastGroupMsg.attachment_name || 'رسالة'
          }`.slice(0, 80),
          created_at: lastGroupMsg.created_at,
        }
      : null;

    const formatted = members.map((m: any) => {
      const mid = Number(m.id);
      const dm = msgs.find(
        (msg: any) =>
          (Number(msg.sender_id) === user!.id && Number(msg.recipient_id) === mid) ||
          (Number(msg.sender_id) === mid && Number(msg.recipient_id) === user!.id)
      );
      return {
        id: mid,
        full_name: m.full_name,
        username: m.username,
        role: m.role,
        is_primary: Boolean(m.is_primary),
        is_blocked: Boolean(m.is_blocked),
        phone: m.phone || null,
        email: m.email,
        last_message_preview: dm ? (dm.body?.trim() || dm.attachment_name || 'رسالة').slice(0, 70) : null,
        last_message_at: dm ? dm.created_at : null,
      };
    });

    return {
      staff: formatted,
      members: formatted,
      group_last_message: groupLastFormatted,
    } as T;
  }

  if (pathname === '/api/staff/students-directory' && method === 'GET') {
    requireStaffAccess(user);
    const students = await sbSelect('users', { role: 'eq.student', order: 'id.desc' });
    return {
      students: students.map((s: any) => ({
        id: Number(s.id),
        full_name: s.full_name,
        email: s.email,
        phone: s.phone || null,
        education_system: s.education_system || null,
        academic_year: s.academic_year || null,
      })),
    } as T;
  }

  if (pathname === '/api/staff/chat/unread' && method === 'GET') {
    requireStaffAccess(user);
    const msgs = await sbSelect('staff_messages', { recipient_id: `eq.${user!.id}`, is_read: 'eq.false' });
    const byPeer: Record<number, number> = {};
    for (const m of msgs) {
      const sid = Number(m.sender_id);
      byPeer[sid] = (byPeer[sid] || 0) + 1;
    }
    return { total: msgs.length, byPeer } as T;
  }

  if (pathname === '/api/staff/chat/messages' && method === 'GET') {
    requireStaffAccess(user);
    const peerParam = query.get('peer_id');
    const isGroup = peerParam === 'group' || !peerParam;
    const peerId = !isGroup ? Number(peerParam) : 0;
    const [msgs, users] = await Promise.all([
      sbSelect('staff_messages', { order: 'id.asc' }),
      sbSelect('users', { select: 'id,full_name,username,role' }),
    ]);
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    const filtered = isGroup
      ? msgs.filter((m: any) => m.recipient_id === null || m.recipient_id === undefined)
      : msgs.filter(
          (m: any) =>
            (Number(m.sender_id) === user!.id && Number(m.recipient_id) === peerId) ||
            (Number(m.sender_id) === peerId && Number(m.recipient_id) === user!.id)
        );

    if (peerId > 0) {
      await sbUpdate('staff_messages', { sender_id: `eq.${peerId}`, recipient_id: `eq.${user!.id}`, is_read: 'eq.false' }, { is_read: true }).catch(() => {});
    }

    return {
      messages: filtered.map((m: any) => {
        const s = uMap.get(Number(m.sender_id));
        return {
          ...m,
          sender_name: s?.full_name || '',
          sender_username: s?.username || '',
          sender_role: s?.role || 'supervisor',
        };
      }),
    } as T;
  }

  if (pathname === '/api/staff/chat/messages' && method === 'POST') {
    requireStaffAccess(user);
    const inserted = await sbInsert('staff_messages', {
      sender_id: user!.id,
      recipient_id: body.recipient_id ? Number(body.recipient_id) : null,
      message_type: body.message_type || 'text',
      body: String(body.body || ''),
      attachment_name: String(body.attachment_name || ''),
      attachment_data: String(body.attachment_data || ''),
      is_read: false,
    });
    return {
      message: {
        ...inserted[0],
        sender_name: user!.full_name,
        sender_username: user!.username,
        sender_role: user!.role,
      },
    } as T;
  }

  if (pathname === '/api/admin/staff/chat/messages' && method === 'DELETE') {
    requireStaffAccess(user);
    const peerId = query.get('peer_id');
    if (peerId === 'all') {
      await sbDelete('staff_messages', { id: 'gt.0' });
    } else if (peerId === 'group') {
      await sbDelete('staff_messages', { recipient_id: 'is.null' });
    } else if (peerId) {
      const pid = Number(peerId);
      await Promise.all([
        sbDelete('staff_messages', { sender_id: `eq.${user!.id}`, recipient_id: `eq.${pid}` }),
        sbDelete('staff_messages', { sender_id: `eq.${pid}`, recipient_id: `eq.${user!.id}` }),
      ]);
    }
    return { ok: true } as T;
  }

  if (pathname === '/api/staff/tasks' && method === 'GET') {
    requireStaffAccess(user);
    const [tasks, users] = await Promise.all([
      sbSelect('supervisor_tasks', {
        ...(user!.role === 'super_admin' ? {} : { assigned_to: `eq.${user!.id}` }),
        order: 'id.desc',
      }),
      sbSelect('users', { select: 'id,full_name,username' }),
    ]);
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    return {
      tasks: tasks.map((t: any) => ({
        ...t,
        assignee_name: uMap.get(Number(t.assigned_to))?.full_name || '',
        assignee_username: uMap.get(Number(t.assigned_to))?.username || '',
        assigner_name: uMap.get(Number(t.assigned_by))?.full_name || '',
      })),
    } as T;
  }

  if (pathname === '/api/admin/tasks' && method === 'POST') {
    requireStaffAccess(user);
    const inserted = await sbInsert('supervisor_tasks', {
      assigned_to: Number(body.assigned_to),
      assigned_by: user!.id,
      title: String(body.title || ''),
      description: String(body.description || ''),
      priority: body.priority || 'medium',
      status: 'pending',
      due_date: body.due_date || null,
      supervisor_note: '',
    });
    return { task: inserted[0] } as T;
  }

  const taskMatch = pathname.match(/^\/api\/(?:admin|staff)\/tasks\/(\d+)$/);
  if (taskMatch) {
    requireStaffAccess(user);
    const tid = Number(taskMatch[1]);
    if (method === 'PATCH' || method === 'PUT') {
      const patch: Record<string, any> = { updated_at: new Date().toISOString() };
      if (body.status !== undefined) patch.status = body.status;
      if (body.supervisor_note !== undefined) patch.supervisor_note = body.supervisor_note;
      if (body.title !== undefined) patch.title = body.title;
      if (body.description !== undefined) patch.description = body.description;
      if (body.priority !== undefined) patch.priority = body.priority;
      if (body.status === 'completed') patch.completed_at = new Date().toISOString();
      const updated = await sbUpdate('supervisor_tasks', { id: `eq.${tid}` }, patch);
      return { task: updated[0] } as T;
    }
    if (method === 'DELETE') {
      await sbDelete('supervisor_tasks', { id: `eq.${tid}` });
      return { ok: true } as T;
    }
  }

  if (pathname === '/api/admin/backup/status' && method === 'GET') {
    requireStaffAccess(user);
    const [users, tracks, courses, lessons, enrolls, pays, certs, supMsgs, staffMsgs] = await Promise.all([
      sbSelect('users', { select: 'id,role' }),
      sbSelect('tracks', { select: 'id' }),
      sbSelect('courses', { select: 'id' }),
      sbSelect('lessons', { select: 'id' }),
      sbSelect('enrollments', { select: 'id' }),
      sbSelect('payments', { select: 'id' }),
      sbSelect('certificates', { select: 'id' }),
      sbSelect('support_messages', { select: 'id' }),
      sbSelect('staff_messages', { select: 'id' }),
    ]);
    return {
      stats: {
        students: users.filter((u: any) => u.role === 'student').length,
        staff: users.filter((u: any) => u.role !== 'student').length,
        tracks: tracks.length,
        courses: courses.length,
        lessons: lessons.length,
        enrollments: enrolls.length,
        payments: pays.length,
        certificates: certs.length,
        messages: supMsgs.length + staffMsgs.length,
        visits: 0,
      },
      snapshots: [],
    } as T;
  }

  if (pathname === '/api/admin/backup/export' && method === 'GET') {
    requireStaffAccess(user);
    const [settings, tracks, courses, lessons, enrollments, certificates, payments] = await Promise.all([
      sbSelect('settings'),
      sbSelect('tracks'),
      sbSelect('courses'),
      sbSelect('lessons'),
      sbSelect('enrollments'),
      sbSelect('certificates'),
      sbSelect('payments'),
    ]);
    return {
      format: 'codepack-backup-v1',
      exported_at: new Date().toISOString(),
      tables: { settings, tracks, courses, lessons, enrollments, certificates, payments },
    } as T;
  }

  return { ok: true } as T;
}

function qBy(map: Map<number, LessonExamQuestion[]>, key: number): LessonExamQuestion[] {
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  return arr;
}

async function readSettingsJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const rows = await sbSelect<{ key: string; value: string }>('settings', { key: `eq.${key}`, limit: '1' });
    if (!rows[0]?.value) return fallback;
    return JSON.parse(rows[0].value) as T;
  } catch {
    return fallback;
  }
}

async function writeSettingsJson(key: string, value: unknown): Promise<void> {
  await sbUpsert(
    'settings',
    { key, value: JSON.stringify(value), updated_at: new Date().toISOString() },
    'key'
  );
}

async function loadDiscountCodesFromSupabase(): Promise<any[]> {
  try {
    return await sbSelect('discount_codes', { order: 'id.desc' });
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<any[]>('discount_codes_json', []);
      return Array.isArray(list) ? list : [];
    }
    throw err;
  }
}

async function createDiscountCodeInSupabase(payload: Record<string, any>): Promise<any> {
  try {
    const inserted = await sbInsert('discount_codes', payload);
    return inserted[0];
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<any[]>('discount_codes_json', []);
      if (list.some((d) => String(d.code).toUpperCase() === payload.code)) {
        throw new Error('كود الخصم هذا موجود بالفعل');
      }
      const nextId = list.reduce((m, d) => Math.max(m, Number(d.id || 0)), 0) + 1;
      const item = { ...payload, id: nextId, created_at: new Date().toISOString() };
      await writeSettingsJson('discount_codes_json', [item, ...list]);
      return item;
    }
    throw err;
  }
}

async function toggleDiscountCodeInSupabase(id: number): Promise<boolean> {
  try {
    const rows = await sbSelect('discount_codes', { id: `eq.${id}`, limit: '1' });
    const nextActive = !rows[0]?.is_active;
    await sbUpdate('discount_codes', { id: `eq.${id}` }, { is_active: nextActive });
    return nextActive;
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<any[]>('discount_codes_json', []);
      let nextActive = true;
      const updated = list.map((d) => {
        if (Number(d.id) === id) {
          nextActive = !d.is_active;
          return { ...d, is_active: nextActive };
        }
        return d;
      });
      await writeSettingsJson('discount_codes_json', updated);
      return nextActive;
    }
    throw err;
  }
}

async function deleteDiscountCodeInSupabase(id: number): Promise<void> {
  try {
    await sbDelete('discount_codes', { id: `eq.${id}` });
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<any[]>('discount_codes_json', []);
      await writeSettingsJson('discount_codes_json', list.filter((d) => Number(d.id) !== id));
      return;
    }
    throw err;
  }
}

async function incrementDiscountUsageInSupabase(id: number, delta: number): Promise<void> {
  try {
    const rows = await sbSelect('discount_codes', { id: `eq.${id}`, limit: '1' });
    if (rows[0]) {
      const nextCount = Math.max(0, Number(rows[0].used_count || 0) + delta);
      await sbUpdate('discount_codes', { id: `eq.${id}` }, { used_count: nextCount });
    }
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<any[]>('discount_codes_json', []);
      const updated = list.map((d) =>
        Number(d.id) === id ? { ...d, used_count: Math.max(0, Number(d.used_count || 0) + delta) } : d
      );
      await writeSettingsJson('discount_codes_json', updated);
      return;
    }
    throw err;
  }
}

async function loadPaymentDiscountsMeta(): Promise<Record<string, any>> {
  return readSettingsJson<Record<string, any>>('payment_discounts_json', {});
}

async function savePaymentDiscountMeta(paymentId: number, meta: Record<string, any>): Promise<void> {
  const cur = await loadPaymentDiscountsMeta();
  cur[String(paymentId)] = meta;
  await writeSettingsJson('payment_discounts_json', cur);
}

async function loadStudentWorkspacesFromSupabase(userId: number): Promise<any[]> {
  try {
    const rows = await sbSelect('student_code_workspaces', {
      user_id: `eq.${userId}`,
      order: 'updated_at.desc',
    });
    return rows.map((r: any) => ({
      project_key: r.project_key,
      title: r.title,
      scope: r.scope,
      lesson_id: r.lesson_id !== null && r.lesson_id !== undefined ? Number(r.lesson_id) : null,
      entry_file: r.entry_file,
      files: typeof r.files_json === 'string' ? JSON.parse(r.files_json || '[]') : Array.isArray(r.files_json) ? r.files_json : [],
      updated_at: r.updated_at,
    }));
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<any[]>(`student_workspaces_u_${userId}`, []);
      return Array.isArray(list) ? list : [];
    }
    throw err;
  }
}

async function saveStudentWorkspaceToSupabase(userId: number, workspace: any): Promise<void> {
  try {
    await sbUpsert(
      'student_code_workspaces',
      {
        user_id: userId,
        project_key: workspace.project_key,
        title: workspace.title,
        scope: workspace.scope,
        lesson_id: workspace.lesson_id,
        entry_file: workspace.entry_file,
        files_json: JSON.stringify(workspace.files),
        updated_at: workspace.updated_at,
      },
      'user_id,project_key'
    );
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<any[]>(`student_workspaces_u_${userId}`, []);
      const filtered = (Array.isArray(list) ? list : []).filter((w) => w.project_key !== workspace.project_key);
      await writeSettingsJson(`student_workspaces_u_${userId}`, [workspace, ...filtered].slice(0, 30));
      return;
    }
    throw err;
  }
}

async function deleteStudentWorkspaceFromSupabase(userId: number, projectKey: string): Promise<void> {
  try {
    await sbDelete('student_code_workspaces', { user_id: `eq.${userId}`, project_key: `eq.${projectKey}` });
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<any[]>(`student_workspaces_u_${userId}`, []);
      const filtered = (Array.isArray(list) ? list : []).filter((w) => w.project_key !== projectKey);
      await writeSettingsJson(`student_workspaces_u_${userId}`, filtered);
      return;
    }
    throw err;
  }
}

const SAFE_UPLOAD_DATA_URL_SB_RE =
  /^data:(application\/pdf|application\/zip|application\/x-zip-compressed|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|text\/plain|image\/png|image\/jpeg|image\/jpg|image\/webp);base64,[A-Za-z0-9+/=]+$/;

function sanitizeSubmittedFilesListForSupabase(rawFiles: unknown): { files?: LessonSubmittedFile[]; error?: string } {
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) {
    return { error: 'يرجى إرفاق ملف واحد على الأقل' };
  }
  if (rawFiles.length > 20) {
    return { error: 'الحد الأقصى هو 20 ملفاً في التسليم الواحد' };
  }
  const out: LessonSubmittedFile[] = [];
  const seen = new Set<string>();
  let totalBytes = 0;

  for (const item of rawFiles) {
    const rawName = String((item as any)?.name || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rawName || rawName.length > 120 || rawName.includes('..') || rawName.includes('//') || !/^[a-zA-Z0-9][a-zA-Z0-9._+/-]*$/.test(rawName)) {
      return { error: `اسم ملف غير صالح: ${rawName || 'untitled'}` };
    }
    const lowerKey = rawName.toLowerCase();
    if (seen.has(lowerKey)) {
      return { error: `اسم ملف مكرر: ${rawName}` };
    }
    seen.add(lowerKey);

    const source = (item as any)?.source === 'platform' ? 'platform' : 'device';
    const language = typeof (item as any)?.language === 'string' ? String((item as any).language).slice(0, 30) : 'text';
    const content = typeof (item as any)?.content === 'string' ? (item as any).content : undefined;
    const dataUrl = typeof (item as any)?.data_url === 'string' ? (item as any).data_url.trim() : undefined;
    const mimeType = typeof (item as any)?.mime_type === 'string' ? String((item as any).mime_type).slice(0, 120) : undefined;

    if (dataUrl) {
      if (!SAFE_UPLOAD_DATA_URL_SB_RE.test(dataUrl)) {
        return { error: `نوع الملف غير مسموح به: ${rawName}` };
      }
      totalBytes += dataUrl.length;
    } else {
      const textBody = content ?? '';
      totalBytes += textBody.length;
    }

    if (totalBytes > 4_500_000) {
      return { error: 'إجمالي حجم الملفات يتجاوز الحد الأقصى المسموح به (4.5 ميجابايت)' };
    }

    out.push({
      name: rawName,
      language,
      source,
      content: content !== undefined ? content : undefined,
      data_url: dataUrl,
      mime_type: mimeType,
      size_bytes: dataUrl ? dataUrl.length : (content ?? '').length,
    });
  }
  return { files: out };
}

type LessonUploadCfg = {
  allow_student_upload: boolean;
  upload_instructions_ar: string;
  upload_instructions_en: string;
};

async function readLessonUploadSettingsMap(): Promise<Record<string, LessonUploadCfg>> {
  return readSettingsJson<Record<string, LessonUploadCfg>>('lesson_upload_settings_json', {});
}

async function saveLessonUploadConfig(lessonId: number, cfg: LessonUploadCfg): Promise<void> {
  const map = await readLessonUploadSettingsMap();
  map[String(lessonId)] = cfg;
  await writeSettingsJson('lesson_upload_settings_json', map);
}

function parseSubmittedFilesField(raw: unknown): LessonSubmittedFile[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function loadFileSubmissionsForStudentLessons(userId: number, lessonIds: number[]): Promise<LessonFileSubmission[]> {
  if (lessonIds.length === 0) return [];
  try {
    const rows = await sbSelect('lesson_file_submissions', {
      user_id: `eq.${userId}`,
      lesson_id: `in.(${lessonIds.join(',')})`,
    });
    return rows.map((r: any) => ({
      id: Number(r.id),
      lesson_id: Number(r.lesson_id),
      user_id: Number(r.user_id),
      files: parseSubmittedFilesField(r.files_json),
      student_note: r.student_note || '',
      admin_feedback: r.admin_feedback || '',
      status: r.status === 'reviewed' ? 'reviewed' : 'submitted',
      submitted_at: r.submitted_at,
      reviewed_at: r.reviewed_at || null,
    }));
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<LessonFileSubmission[]>('lesson_file_submissions_json', []);
      const idSet = new Set(lessonIds);
      return (Array.isArray(list) ? list : []).filter((s) => Number(s.user_id) === userId && idSet.has(Number(s.lesson_id)));
    }
    throw err;
  }
}

async function upsertStudentFileSubmissionInSupabase(
  lessonId: number,
  userId: number,
  files: LessonSubmittedFile[],
  studentNote: string
): Promise<LessonFileSubmission> {
  const now = new Date().toISOString();
  try {
    const upserted = await sbUpsert(
      'lesson_file_submissions',
      {
        lesson_id: lessonId,
        user_id: userId,
        files_json: JSON.stringify(files),
        student_note: studentNote,
        admin_feedback: '',
        status: 'submitted',
        submitted_at: now,
        reviewed_at: null,
      },
      'lesson_id,user_id'
    );
    const r = upserted[0];
    return {
      id: Number(r.id),
      lesson_id: Number(r.lesson_id),
      user_id: Number(r.user_id),
      files,
      student_note: r.student_note || '',
      admin_feedback: r.admin_feedback || '',
      status: r.status === 'reviewed' ? 'reviewed' : 'submitted',
      submitted_at: r.submitted_at || now,
      reviewed_at: r.reviewed_at || null,
    };
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<LessonFileSubmission[]>('lesson_file_submissions_json', []);
      const existing = list.find((s) => Number(s.lesson_id) === lessonId && Number(s.user_id) === userId);
      const nextId = existing ? existing.id : list.reduce((m, s) => Math.max(m, Number(s.id || 0)), 0) + 1;
      const item: LessonFileSubmission = {
        id: nextId,
        lesson_id: lessonId,
        user_id: userId,
        files,
        student_note: studentNote,
        admin_feedback: '',
        status: 'submitted',
        submitted_at: now,
        reviewed_at: null,
      };
      const filtered = list.filter((s) => !(Number(s.lesson_id) === lessonId && Number(s.user_id) === userId));
      await writeSettingsJson('lesson_file_submissions_json', [item, ...filtered]);
      return item;
    }
    throw err;
  }
}

async function loadFileSubmissionsForLessonInSupabase(lessonId: number): Promise<LessonFileSubmission[]> {
  try {
    const [rows, users] = await Promise.all([
      sbSelect('lesson_file_submissions', { lesson_id: `eq.${lessonId}`, order: 'submitted_at.desc' }),
      sbSelect('users', { select: 'id,full_name,email,phone' }),
    ]);
    const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
    return rows.map((r: any) => {
      const stu = uMap.get(Number(r.user_id));
      return {
        id: Number(r.id),
        lesson_id: Number(r.lesson_id),
        user_id: Number(r.user_id),
        student_name: stu?.full_name || '',
        student_email: stu?.email || '',
        student_phone: stu?.phone || '',
        files: parseSubmittedFilesField(r.files_json),
        student_note: r.student_note || '',
        admin_feedback: r.admin_feedback || '',
        status: r.status === 'reviewed' ? 'reviewed' : 'submitted',
        submitted_at: r.submitted_at,
        reviewed_at: r.reviewed_at || null,
      };
    });
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const [list, users] = await Promise.all([
        readSettingsJson<LessonFileSubmission[]>('lesson_file_submissions_json', []),
        sbSelect('users', { select: 'id,full_name,email,phone' }),
      ]);
      const uMap = new Map(users.map((u: any) => [Number(u.id), u]));
      return (Array.isArray(list) ? list : [])
        .filter((s) => Number(s.lesson_id) === lessonId)
        .map((s) => {
          const stu = uMap.get(Number(s.user_id));
          return {
            ...s,
            student_name: stu?.full_name || s.student_name || '',
            student_email: stu?.email || s.student_email || '',
            student_phone: stu?.phone || s.student_phone || '',
          };
        });
    }
    throw err;
  }
}

async function loadAllFileSubmissionsForStudentInSupabase(studentId: number, stu: any): Promise<LessonFileSubmission[]> {
  const [lessons, courses] = await Promise.all([
    sbSelect('lessons', { select: 'id,course_id,title_ar,title_en' }),
    sbSelect('courses', { select: 'id,title_ar,title_en' }),
  ]);
  const lMap = new Map(lessons.map((l: any) => [Number(l.id), l]));
  const cMap = new Map(courses.map((c: any) => [Number(c.id), c]));

  const enrich = (r: any, parsedFiles: LessonSubmittedFile[]): LessonFileSubmission => {
    const lsn = lMap.get(Number(r.lesson_id));
    const cid = lsn ? Number(lsn.course_id) : r.course_id;
    const crs = cid ? cMap.get(Number(cid)) : null;
    return {
      id: Number(r.id),
      lesson_id: Number(r.lesson_id),
      course_id: cid ? Number(cid) : undefined,
      lesson_title_ar: lsn?.title_ar || '',
      lesson_title_en: lsn?.title_en || '',
      course_title_ar: crs?.title_ar || '',
      course_title_en: crs?.title_en || '',
      user_id: Number(r.user_id),
      student_name: stu?.full_name || '',
      student_email: stu?.email || '',
      student_phone: stu?.phone || '',
      files: parsedFiles,
      student_note: r.student_note || '',
      admin_feedback: r.admin_feedback || '',
      status: r.status === 'reviewed' ? 'reviewed' : 'submitted',
      submitted_at: r.submitted_at,
      reviewed_at: r.reviewed_at || null,
    };
  };

  try {
    const rows = await sbSelect('lesson_file_submissions', {
      user_id: `eq.${studentId}`,
      order: 'submitted_at.desc',
    });
    return rows.map((r: any) => enrich(r, parseSubmittedFilesField(r.files_json)));
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<LessonFileSubmission[]>('lesson_file_submissions_json', []);
      return (Array.isArray(list) ? list : [])
        .filter((s) => Number(s.user_id) === studentId)
        .map((s) => enrich(s, Array.isArray(s.files) ? s.files : []));
    }
    throw err;
  }
}

async function reviewStudentFileSubmissionInSupabase(subId: number, feedback: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    await sbUpdate(
      'lesson_file_submissions',
      { id: `eq.${subId}` },
      { admin_feedback: feedback, status: 'reviewed', reviewed_at: now }
    );
  } catch (err) {
    if (isSchemaMissingError(err)) {
      const list = await readSettingsJson<LessonFileSubmission[]>('lesson_file_submissions_json', []);
      const updated = (Array.isArray(list) ? list : []).map((s) =>
        Number(s.id) === subId ? { ...s, admin_feedback: feedback, status: 'reviewed' as const, reviewed_at: now } : s
      );
      await writeSettingsJson('lesson_file_submissions_json', updated);
      return;
    }
    throw err;
  }
}

