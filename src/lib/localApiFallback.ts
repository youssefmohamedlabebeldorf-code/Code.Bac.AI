import { getLocalDb, saveLocalDb, type LocalDatabaseSchema } from './localDb.ts';
import type {
  AdminStudentRecord,
  Course,
  Lesson,
  LessonExamQuestion,
  SupervisorPermissions,
  UserProfile,
} from '../types.ts';

const FULL_PERMS: SupervisorPermissions = {
  manage_courses: true,
  manage_students: true,
  view_passwords: true,
  manage_payments: true,
  manage_supervisors: true,
  manage_settings: true,
};

function nextId(items: { id?: number }[]): number {
  let max = 0;
  for (const item of items) {
    if (typeof item.id === 'number' && item.id > max) max = item.id;
  }
  return max + 1;
}

function getCurrentLocalUser(db: LocalDatabaseSchema): UserProfile | null {
  try {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('codepack_auth_token') : null;
    if (!token) return null;
    let uid: number | null = null;
    if (token.startsWith('local-token-')) {
      uid = Number(token.slice('local-token-'.length));
    } else {
      const savedId = localStorage.getItem('codepack_auth_user_id');
      if (savedId) uid = Number(savedId);
    }
    if (!uid || Number.isNaN(uid)) return null;
    const found = db.users.find((u) => u.id === uid && !u.deleted_at && !u.is_blocked);
    return found || null;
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

function computeEffectiveCourse(c: Course): Course {
  let effectivePrice = Number(c.price || 0);
  const mode = c.pricing_mode || (c.is_free ? 'free' : 'paid');
  if (mode === 'free' || mode === 'gift' || c.is_free) {
    effectivePrice = 0;
  } else if (mode === 'discount') {
    const expired = c.promo_expires_at ? new Date(c.promo_expires_at).getTime() <= Date.now() : false;
    effectivePrice = expired
      ? c.after_expiry_mode === 'free'
        ? 0
        : Number(c.after_expiry_price || c.price || 0)
      : Number(c.discount_price ?? c.price ?? 0);
  }
  return {
    ...c,
    effective_price: effectivePrice,
    is_free: effectivePrice === 0,
  };
}

function enrichCourses(db: LocalDatabaseSchema, user: UserProfile | null): Course[] {
  const isStaff = user?.role === 'super_admin' || user?.role === 'supervisor';
  return db.courses.map((raw) => {
    const c = computeEffectiveCourse(raw);
    const courseLessons = db.lessons.filter((l) => l.course_id === c.id);
    const enrolled = isStaff
      ? true
      : Boolean(user && db.enrollments.some((e) => e.user_id === user.id && e.course_id === c.id && e.status === 'active'));
    const completedCount = user
      ? db.lesson_progress.filter((p) => p.user_id === user.id && p.course_id === c.id && p.completed === 1).length
      : 0;
    const pendingPayment = user
      ? db.payments.some((p) => p.user_id === user.id && p.course_id === c.id && p.status === 'pending')
      : false;
    const enrollmentsCount = db.enrollments.filter((e) => e.course_id === c.id && e.status === 'active').length;

    return {
      ...c,
      lessons_count: courseLessons.length,
      enrollments_count: enrollmentsCount,
      is_enrolled: enrolled,
      completed_lessons: completedCount,
      pending_payment: pendingPayment,
    };
  });
}

function buildPublicSettings(db: LocalDatabaseSchema) {
  return {
    platform_name_ar: db.settings.platform_name_ar || 'كود باك',
    platform_name_en: db.settings.platform_name_en || 'Code Pack',
    platform_logo: db.settings.platform_logo || '',
    vodafone_cash_number: db.settings.vodafone_cash_number || '01012345678',
    instapay_address: db.settings.instapay_address || 'codepack@instapay',
    instapay_name: db.settings.instapay_name || 'Code Pack Academy',
    whatsapp_support: db.settings.whatsapp_support || '201012345678',
    telegram_support: db.settings.telegram_support || 'https://t.me/codepack_support',
    require_student_approval: db.settings.require_student_approval === 'true',
    default_support_assignee_id: db.settings.default_support_assignee_id || '',
  };
}

function buildAdminStudents(db: LocalDatabaseSchema, includePasswords: boolean) {
  const buildRecord = (u: UserProfile): AdminStudentRecord => {
    const enrolledIds = db.enrollments
      .filter((e) => e.user_id === u.id && e.status === 'active')
      .map((e) => e.course_id);
    const progRows = db.lesson_progress.filter((p) => p.user_id === u.id);
    const completedLessons = progRows.filter((p) => p.completed === 1).length;
    const totalRuns = progRows.reduce((s, p) => s + Number(p.code_runs || 0), 0);
    const coursesProgress = enrolledIds.map((cid) => {
      const course = db.courses.find((c) => c.id === cid);
      const totalLessons = db.lessons.filter((l) => l.course_id === cid).length;
      const done = progRows.filter((p) => p.course_id === cid && p.completed === 1).length;
      const runs = progRows.filter((p) => p.course_id === cid).reduce((s, p) => s + Number(p.code_runs || 0), 0);
      return {
        course_id: cid,
        course_title_ar: course?.title_ar || '',
        course_title_en: course?.title_en || '',
        completed_lessons: done,
        total_lessons: totalLessons,
        code_runs: runs,
      };
    });
    return {
      ...u,
      plain_password: includePasswords ? db.passwords[u.id] || null : null,
      enrolled_course_ids: enrolledIds,
      completed_lessons_count: completedLessons,
      total_code_runs: totalRuns,
      courses_progress: coursesProgress,
    };
  };

  const allStudents = db.users.filter((u) => u.role === 'student');
  return {
    students: allStudents.filter((u) => !u.deleted_at && u.approval_status !== 'pending').map(buildRecord),
    pendingStudents: allStudents.filter((u) => !u.deleted_at && u.approval_status === 'pending').map(buildRecord),
    deletedStudents: allStudents.filter((u) => Boolean(u.deleted_at)).map(buildRecord),
    canViewPasswords: includePasswords,
  };
}

export async function handleLocalApiFallback<T = any>(rawPath: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const [pathname, search = ''] = rawPath.split('?');
  const query = new URLSearchParams(search);
  const body = parseJsonBody(options);
  const db = getLocalDb();
  const user = getCurrentLocalUser(db);

  // --- PUBLIC ---
  if (pathname === '/api/public/settings' && method === 'GET') {
    return buildPublicSettings(db) as T;
  }
  if (pathname === '/api/public/visit' && method === 'POST') {
    db.site_visits.push({
      id: nextId(db.site_visits),
      visitor_id: String(body.visitor_id || 'anon'),
      country_code: 'EG',
      path: String(body.path || '/'),
      created_at: new Date().toISOString(),
    });
    if (db.site_visits.length > 500) db.site_visits = db.site_visits.slice(-500);
    saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/api/catalog' && method === 'GET') {
    const tracks = [...db.tracks].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    const courses = enrichCourses(db, user).filter((c) => c.is_published);
    return { tracks, courses } as T;
  }

  // --- AUTH ---
  if (pathname === '/api/auth/me' && method === 'GET') {
    return { user } as T;
  }
  if (pathname === '/api/auth/logout' && method === 'POST') {
    return { ok: true } as T;
  }
  if (pathname === '/api/auth/check-availability' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').replace(/\D+/g, '');
    const emailHit = email ? db.users.find((u) => u.email.toLowerCase() === email) : undefined;
    const phoneHit = phone ? db.users.find((u) => (u.phone || '').replace(/\D+/g, '') === phone) : undefined;
    return {
      email_status: emailHit ? (emailHit.deleted_at ? 'deleted_hold' : 'taken') : 'available',
      email_purge_at: emailHit?.purge_at || null,
      phone_status: phoneHit ? (phoneHit.deleted_at ? 'deleted_hold' : 'taken') : 'available',
      phone_purge_at: phoneHit?.purge_at || null,
    } as T;
  }
  if (pathname === '/api/auth/login' && method === 'POST') {
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const pwd = String(body.password || '');
    const found = db.users.find(
      (u) =>
        u.email.toLowerCase() === identifier ||
        u.username.toLowerCase() === identifier ||
        (u.phone && u.phone.replace(/\D+/g, '') === identifier.replace(/\D+/g, '') && identifier.replace(/\D+/g, '').length >= 8)
    );
    if (!found || db.passwords[found.id] !== pwd) {
      throw new Error('بيانات الدخول غير صحيحة');
    }
    if (found.deleted_at) {
      const err: any = new Error('الحساب محذوف مؤقتاً');
      err.code = 'ACCOUNT_DELETED_HOLD';
      err.purge_at = found.purge_at || null;
      err.deletion_note = found.deletion_note || '';
      throw err;
    }
    if (found.is_blocked) throw new Error('تم حظر هذا الحساب من قبل الإدارة');
    if (found.approval_status === 'pending') throw new Error('حسابك بانتظار موافقة الإدارة');
    return { user: found, token: `local-token-${found.id}` } as T;
  }
  if (pathname === '/api/auth/admin-login' && method === 'POST') {
    const username = String(body.username || '').trim().toLowerCase();
    const pwd = String(body.password || '');
    const found = db.users.find(
      (u) =>
        (u.role === 'super_admin' || u.role === 'supervisor') &&
        (u.username.toLowerCase() === username || u.email.toLowerCase() === username)
    );
    if (!found || db.passwords[found.id] !== pwd) {
      throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    if (found.is_blocked || found.deleted_at) throw new Error('الحساب غير نشط');
    return { user: found, token: `local-token-${found.id}` } as T;
  }
  if (pathname === '/api/auth/register' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const full_name = String(body.full_name || '').trim();
    const password = String(body.password || '');
    if (!email || !full_name || password.length < 4) {
      throw new Error('يرجى استكمال جميع الحقول المطلوبة');
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('البريد الإلكتروني مسجل مسبقاً');
    }
    const id = nextId(db.users);
    const pendingApproval = db.settings.require_student_approval === 'true';
    const newUser: UserProfile = {
      id,
      username: email.split('@')[0] + id,
      email,
      full_name,
      role: 'student',
      is_primary: false,
      is_blocked: false,
      permissions: {
        manage_courses: false,
        manage_students: false,
        view_passwords: false,
        manage_payments: false,
        manage_supervisors: false,
        manage_settings: false,
      },
      birth_date: body.birth_date || null,
      phone: body.phone || null,
      guardian_phone: body.guardian_phone || null,
      education_system: body.education_system || 'thanawiya',
      academic_year: body.academic_year || '1',
      approval_status: pendingApproval ? 'pending' : 'approved',
      created_at: new Date().toISOString(),
    };
    db.users.push(newUser);
    db.passwords[id] = password;
    saveLocalDb(db);
    if (pendingApproval) {
      return {
        pending_approval: true,
        message: 'تم إنشاء الحساب وبانتظار موافقة الإدارة',
      } as T;
    }
    return { user: newUser, token: `local-token-${id}` } as T;
  }
  if (pathname === '/api/auth/supervisor-register' && method === 'POST') {
    const code = String(body.passcode || '').trim();
    const pc = db.passcodes.find((p) => p.code === code && p.is_active);
    if (!pc) throw new Error('كود التسجيل غير صالح أو معطل');
    const id = nextId(db.users);
    const newSup: UserProfile = {
      id,
      username: String(body.username || `sup${id}`).trim(),
      email: String(body.email || '').trim().toLowerCase(),
      full_name: String(body.full_name || '').trim(),
      role: 'supervisor',
      is_primary: false,
      is_blocked: false,
      permissions: { ...pc.permissions },
      phone: body.phone || null,
      approval_status: 'approved',
      created_at: new Date().toISOString(),
    };
    db.users.push(newSup);
    db.passwords[id] = String(body.password || '123456');
    pc.usage_count = (pc.usage_count || 0) + 1;
    saveLocalDb(db);
    return { user: newSup, token: `local-token-${id}` } as T;
  }
  if (pathname === '/api/auth/change-password' && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    if (db.passwords[user.id] !== body.current_password) {
      throw new Error('كلمة المرور الحالية غير صحيحة');
    }
    db.passwords[user.id] = String(body.new_password || '');
    saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/api/auth/my-profile' && method === 'PUT') {
    if (!user) throw new Error('Authentication required');
    const target = db.users.find((u) => u.id === user.id);
    if (!target) throw new Error('User not found');
    if (body.full_name) target.full_name = String(body.full_name).trim();
    if (body.username) target.username = String(body.username).trim();
    if (body.email) target.email = String(body.email).trim();
    if (body.phone !== undefined) target.phone = body.phone;
    saveLocalDb(db);
    return { user: target } as T;
  }

  // --- COURSE PLAYER & STUDENT ENDPOINTS ---
  const courseMatch = pathname.match(/^\/api\/courses\/(\d+)$/);
  if (courseMatch && method === 'GET') {
    const cid = Number(courseMatch[1]);
    const raw = db.courses.find((c) => c.id === cid);
    if (!raw) throw new Error('Course not found');
    const enriched = enrichCourses(db, user).find((c) => c.id === cid)!;
    const isStaff = user?.role === 'super_admin' || user?.role === 'supervisor';
    const isEnrolled = Boolean(enriched.is_enrolled);
    const lessons = db.lessons
      .filter((l) => l.course_id === cid)
      .sort((a, b) => (a.order_index || 0) - (b.order_index || 0))
      .map((l) => {
        const prog = user ? db.lesson_progress.find((p) => p.user_id === user.id && p.lesson_id === l.id) : undefined;
        const unlocked = isStaff || isEnrolled || l.is_free_preview;
        const qs = db.exam_questions.filter((q) => q.lesson_id === l.id);
        const sub = user ? db.exam_submissions.find((s) => s.lesson_id === l.id && s.user_id === user.id) || null : null;
        return {
          ...l,
          is_locked: !unlocked,
          lock_reason: unlocked ? null : ('paid' as const),
          completed: prog?.completed === 1,
          last_code: prog?.last_code ?? null,
          code_runs: prog?.code_runs || 0,
          exam_questions: qs,
          exam_submission: sub,
        };
      });
    return { course: enriched, lessons } as T;
  }

  const enrollFreeMatch = pathname.match(/^\/api\/courses\/(\d+)\/enroll-free$/);
  if (enrollFreeMatch && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const cid = Number(enrollFreeMatch[1]);
    if (!db.enrollments.some((e) => e.user_id === user.id && e.course_id === cid && e.status === 'active')) {
      db.enrollments.push({
        id: nextId(db.enrollments),
        user_id: user.id,
        course_id: cid,
        granted_by: 'free_course',
        status: 'active',
        created_at: new Date().toISOString(),
      });
      saveLocalDb(db);
    }
    return { ok: true } as T;
  }

  const progressMatch = pathname.match(/^\/api\/lessons\/(\d+)\/progress$/);
  if (progressMatch && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const lid = Number(progressMatch[1]);
    const lesson = db.lessons.find((l) => l.id === lid);
    if (!lesson) throw new Error('Lesson not found');
    let row = db.lesson_progress.find((p) => p.user_id === user.id && p.lesson_id === lid);
    if (!row) {
      row = {
        id: nextId(db.lesson_progress),
        user_id: user.id,
        course_id: lesson.course_id,
        lesson_id: lid,
        completed: 0,
        last_code: null,
        code_runs: 0,
      };
      db.lesson_progress.push(row);
    }
    if (body.completed !== undefined) row.completed = body.completed ? 1 : 0;
    if (body.last_code !== undefined) row.last_code = body.last_code;
    if (body.increment_runs) row.code_runs = (row.code_runs || 0) + 1;
    saveLocalDb(db);
    return { ok: true } as T;
  }

  const certClaimMatch = pathname.match(/^\/api\/courses\/(\d+)\/certificate$/);
  if (certClaimMatch && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const cid = Number(certClaimMatch[1]);
    const existing = db.certificates.find((c) => c.user_id === user.id && c.course_id === cid);
    if (existing) return { certificate: existing } as T;
    const course = db.courses.find((c) => c.id === cid);
    const cert = {
      id: nextId(db.certificates),
      certificate_code: `CERT-${Date.now().toString(36).toUpperCase()}`,
      user_id: user.id,
      course_id: cid,
      student_name: user.full_name,
      course_title_ar: course?.title_ar || '',
      course_title_en: course?.title_en || '',
      instructor_name: course?.instructor_name || 'Code Pack',
      completion_date: new Date().toISOString().slice(0, 10),
      issued_by: 'student_claim',
      heading_ar: 'شهادة إتمام دورة تدريبية',
      heading_en: 'Certificate of Completion',
      custom_text_ar: course?.certificate_text_ar || '',
      custom_text_en: course?.certificate_text_en || '',
      exam_score_pct: 100,
      created_at: new Date().toISOString(),
    };
    db.certificates.push(cert);
    saveLocalDb(db);
    return { certificate: cert } as T;
  }

  if (pathname === '/api/student/payments' && method === 'GET') {
    const payments = user ? db.payments.filter((p) => p.user_id === user.id) : [];
    return { payments } as T;
  }
  if (pathname === '/api/payments' && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const course = db.courses.find((c) => c.id === Number(body.course_id));
    const req = {
      id: nextId(db.payments),
      user_id: user.id,
      course_id: Number(body.course_id),
      student_name: user.full_name,
      student_email: user.email,
      student_phone: user.phone || '',
      course_title_ar: course?.title_ar || '',
      course_title_en: course?.title_en || '',
      amount: Number(body.amount || course?.price || 0),
      method: body.method || 'vodafone_cash',
      sender_account: String(body.sender_account || ''),
      screenshot_data: String(body.screenshot_data || ''),
      status: 'pending' as const,
      admin_note: '',
      created_at: new Date().toISOString(),
    };
    db.payments.push(req);
    saveLocalDb(db);
    return { payment: req } as T;
  }
  if (pathname === '/api/student/certificates' && method === 'GET') {
    const certificates = user ? db.certificates.filter((c) => c.user_id === user.id) : [];
    return { certificates } as T;
  }
  if (pathname === '/api/student/profile' && method === 'PUT') {
    if (!user) throw new Error('Authentication required');
    const target = db.users.find((u) => u.id === user.id);
    if (!target) throw new Error('Not found');
    if (body.full_name) target.full_name = String(body.full_name);
    if (body.phone !== undefined) target.phone = body.phone;
    if (body.guardian_phone !== undefined) target.guardian_phone = body.guardian_phone;
    if (body.education_system) target.education_system = body.education_system;
    if (body.academic_year) target.academic_year = body.academic_year;
    saveLocalDb(db);
    return { user: target } as T;
  }
  if (pathname === '/api/student/notifications' && method === 'GET') {
    const list = user ? db.notifications.filter((n) => n.user_id === user.id) : [];
    return { notifications: list, unreadCount: list.filter((n) => !n.is_read).length } as T;
  }
  if (pathname === '/api/student/notifications/mark-all-read' && method === 'POST') {
    if (user) {
      db.notifications.forEach((n) => {
        if (n.user_id === user.id) n.is_read = true;
      });
      saveLocalDb(db);
    }
    return { ok: true, unreadCount: 0 } as T;
  }
  const stuNotifRead = pathname.match(/^\/api\/student\/notifications\/(\d+)\/read$/);
  if (stuNotifRead && method === 'POST') {
    const nid = Number(stuNotifRead[1]);
    const item = db.notifications.find((n) => n.id === nid && n.user_id === user?.id);
    if (item) {
      item.is_read = true;
      saveLocalDb(db);
    }
    const unreadCount = db.notifications.filter((n) => n.user_id === user?.id && !n.is_read).length;
    return { ok: true, unreadCount } as T;
  }
  if (pathname === '/api/student/support' && method === 'GET') {
    if (!user) return { thread: null, messages: [] } as T;
    const thread = db.support_threads.find((t) => t.student_id === user.id) || null;
    const messages = thread ? db.support_messages.filter((m) => m.thread_id === thread.id) : [];
    return { thread, messages } as T;
  }
  if (pathname === '/api/student/support/messages' && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    let thread = db.support_threads.find((t) => t.student_id === user.id);
    if (!thread) {
      thread = {
        id: nextId(db.support_threads),
        student_id: user.id,
        student_name: user.full_name,
        student_phone: user.phone || null,
        student_email: user.email,
        education_system: user.education_system || null,
        academic_year: user.academic_year || null,
        assigned_supervisor_id: null,
        assigned_supervisor_name: null,
        assigned_supervisor_username: null,
        status: 'open',
        last_message_preview: String(body.body || ''),
        last_message_at: new Date().toISOString(),
        unread_for_staff: 1,
        unread_for_student: 0,
        created_at: new Date().toISOString(),
      };
      db.support_threads.push(thread);
    }
    const msg = {
      id: nextId(db.support_messages),
      thread_id: thread.id,
      sender_id: user.id,
      sender_name: user.full_name,
      sender_username: user.username,
      sender_role: user.role,
      message_type: body.message_type || 'text',
      body: String(body.body || ''),
      attachment_name: String(body.attachment_name || ''),
      attachment_data: String(body.attachment_data || ''),
      created_at: new Date().toISOString(),
    };
    db.support_messages.push(msg);
    thread.last_message_preview = msg.body || msg.attachment_name || 'Attachment';
    thread.last_message_at = msg.created_at;
    thread.unread_for_staff = (thread.unread_for_staff || 0) + 1;
    saveLocalDb(db);
    return { thread, message: msg } as T;
  }

  // --- ADMIN OVERVIEW & ANALYTICS ---
  if (pathname === '/api/admin/overview' && method === 'GET') {
    const activeStudents = db.users.filter((u) => u.role === 'student' && !u.deleted_at && u.approval_status !== 'pending').length;
    const pendingStudents = db.users.filter((u) => u.role === 'student' && !u.deleted_at && u.approval_status === 'pending').length;
    const supervisors = db.users.filter((u) => u.role === 'supervisor' && !u.deleted_at).length;
    const approvedPays = db.payments.filter((p) => p.status === 'approved');
    const totalIncome = approvedPays.reduce((s, p) => s + Number(p.amount || 0), 0);
    return {
      studentsCount: activeStudents,
      supervisorsCount: supervisors,
      coursesCount: db.courses.length,
      lessonsCount: db.lessons.length,
      pendingPayments: db.payments.filter((p) => p.status === 'pending').length,
      activeEnrollments: db.enrollments.filter((e) => e.status === 'active').length,
      pendingResetRequests: db.reset_requests.filter((r) => r.status === 'pending').length,
      unreadNotifications: db.admin_notifications.filter((n) => !n.is_read).length,
      pendingStudentsCount: pendingStudents,
      unreadSupportCount: db.support_threads.reduce((s, t) => s + (t.unread_for_staff || 0), 0),
      unreadStaffChatCount: 0,
      pendingTasksCount: db.tasks.filter((t) => t.status !== 'completed').length,
      totalVisits: db.site_visits.length,
      uniqueVisitors: new Set(db.site_visits.map((v) => v.visitor_id)).size,
      todayVisits: db.site_visits.length,
      dailyIncome: totalIncome,
      monthlyIncome: totalIncome,
      totalIncome,
    } as T;
  }
  if (pathname === '/api/admin/analytics' && method === 'GET') {
    const today = new Date().toISOString().slice(0, 10);
    return {
      series: [
        {
          date: today,
          label: today.slice(5),
          newEnrollments: db.enrollments.length,
          totalEnrollments: db.enrollments.length,
          completedLessons: db.lesson_progress.filter((p) => p.completed === 1).length,
          completionRate: 0,
        },
      ],
      courseBreakdown: db.courses.map((c) => ({
        id: c.id,
        title_ar: c.title_ar,
        title_en: c.title_en,
        enrollments: db.enrollments.filter((e) => e.course_id === c.id && e.status === 'active').length,
        completionRate: 0,
      })),
      visitStats: {
        totalVisits: db.site_visits.length,
        uniqueVisitors: new Set(db.site_visits.map((v) => v.visitor_id)).size,
        todayVisits: db.site_visits.length,
      },
      visitsByCountry: [
        {
          country_code: 'EG',
          country_name_ar: 'مصر',
          country_name_en: 'Egypt',
          visits: db.site_visits.length,
          uniqueVisitors: new Set(db.site_visits.map((v) => v.visitor_id)).size,
        },
      ],
      recentVisits: [],
    } as T;
  }
  if (pathname === '/api/admin/notifications' && method === 'GET') {
    return { notifications: db.admin_notifications } as T;
  }
  if (pathname === '/api/admin/notifications/mark-read' && method === 'POST') {
    db.admin_notifications.forEach((n) => {
      n.is_read = true;
    });
    saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/api/admin/settings' && method === 'PUT') {
    Object.entries(body || {}).forEach(([k, v]) => {
      db.settings[k] = typeof v === 'boolean' ? String(v) : String(v ?? '');
    });
    saveLocalDb(db);
    return { ok: true, settings: buildPublicSettings(db) } as T;
  }

  // --- ADMIN TRACKS / COURSES / LESSONS ---
  if (pathname === '/api/admin/tracks' && method === 'POST') {
    const t = {
      id: nextId(db.tracks),
      title_ar: String(body.title_ar || ''),
      title_en: String(body.title_en || ''),
      description_ar: String(body.description_ar || ''),
      description_en: String(body.description_en || ''),
      image_url: String(body.image_url || '/src/assets/images/track_web_dev_1797097248923.jpg'),
      sort_order: Number(body.sort_order || db.tracks.length + 1),
      created_at: new Date().toISOString(),
    };
    db.tracks.push(t);
    saveLocalDb(db);
    return { track: t } as T;
  }
  const trackMatch = pathname.match(/^\/api\/admin\/tracks\/(\d+)$/);
  if (trackMatch) {
    const tid = Number(trackMatch[1]);
    if (method === 'PUT') {
      const t = db.tracks.find((x) => x.id === tid);
      if (t) Object.assign(t, body);
      saveLocalDb(db);
      return { track: t } as T;
    }
    if (method === 'DELETE') {
      db.tracks = db.tracks.filter((x) => x.id !== tid);
      saveLocalDb(db);
      return { ok: true } as T;
    }
  }

  if (pathname === '/api/admin/courses' && method === 'GET') {
    return { courses: enrichCourses(db, user) } as T;
  }
  if (pathname === '/api/admin/courses' && method === 'POST') {
    const c: Course = {
      id: nextId(db.courses),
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
      promo_expires_at: body.promo_expires_at || null,
      after_expiry_mode: body.after_expiry_mode || 'paid',
      after_expiry_price: Number(body.after_expiry_price || 0),
      image_url: String(body.image_url || '/src/assets/images/track_web_dev_1797097248923.jpg'),
      is_published: body.is_published !== false,
      has_certificate: body.has_certificate !== false,
      require_exam_pass: Boolean(body.require_exam_pass),
      min_exam_score_pct: Number(body.min_exam_score_pct ?? 60),
      certificate_text_ar: body.certificate_text_ar || '',
      certificate_text_en: body.certificate_text_en || '',
      created_at: new Date().toISOString(),
    };
    db.courses.push(c);
    saveLocalDb(db);
    return { course: c } as T;
  }
  const adminCourseMatch = pathname.match(/^\/api\/admin\/courses\/(\d+)$/);
  if (adminCourseMatch) {
    const cid = Number(adminCourseMatch[1]);
    if (method === 'PUT') {
      const c = db.courses.find((x) => x.id === cid);
      if (c) Object.assign(c, body);
      saveLocalDb(db);
      return { course: c } as T;
    }
    if (method === 'DELETE') {
      db.courses = db.courses.filter((x) => x.id !== cid);
      db.lessons = db.lessons.filter((l) => l.course_id !== cid);
      db.enrollments = db.enrollments.filter((e) => e.course_id !== cid);
      saveLocalDb(db);
      return { ok: true } as T;
    }
  }
  const adminCourseLessonsMatch = pathname.match(/^\/api\/admin\/courses\/(\d+)\/lessons$/);
  if (adminCourseLessonsMatch && method === 'GET') {
    const cid = Number(adminCourseLessonsMatch[1]);
    const lessons = db.lessons
      .filter((l) => l.course_id === cid)
      .sort((a, b) => (a.order_index || 0) - (b.order_index || 0))
      .map((l) => ({
        ...l,
        exam_questions: db.exam_questions.filter((q) => q.lesson_id === l.id),
      }));
    return { lessons } as T;
  }
  const adminCourseSubsMatch = pathname.match(/^\/api\/admin\/courses\/(\d+)\/subscribers$/);
  if (adminCourseSubsMatch && method === 'GET') {
    const cid = Number(adminCourseSubsMatch[1]);
    const enrolls = db.enrollments.filter((e) => e.course_id === cid && e.status === 'active');
    const totalLessons = db.lessons.filter((l) => l.course_id === cid).length;
    const subscribers = enrolls
      .map((e) => {
        const stu = db.users.find((u) => u.id === e.user_id);
        if (!stu) return null;
        const done = db.lesson_progress.filter((p) => p.user_id === stu.id && p.course_id === cid && p.completed === 1).length;
        return {
          user_id: stu.id,
          full_name: stu.full_name,
          email: stu.email,
          phone: stu.phone || '',
          education_system: stu.education_system || 'thanawiya',
          academic_year: stu.academic_year || '1',
          granted_by: e.granted_by,
          enrolled_at: e.created_at,
          completed_lessons: done,
          total_lessons: totalLessons,
        };
      })
      .filter(Boolean);
    return { subscribers } as T;
  }
  const adminCourseSubRevoke = pathname.match(/^\/api\/admin\/courses\/(\d+)\/subscribers\/(\d+)$/);
  if (adminCourseSubRevoke && method === 'DELETE') {
    const cid = Number(adminCourseSubRevoke[1]);
    const uid = Number(adminCourseSubRevoke[2]);
    db.enrollments = db.enrollments.filter((e) => !(e.course_id === cid && e.user_id === uid));
    saveLocalDb(db);
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/lessons' && method === 'POST') {
    const lid = nextId(db.lessons);
    const lesson: Lesson = {
      id: lid,
      course_id: Number(body.course_id),
      order_index: Number(body.order_index || db.lessons.filter((l) => l.course_id === Number(body.course_id)).length + 1),
      title_ar: String(body.title_ar || ''),
      title_en: String(body.title_en || ''),
      content_ar: String(body.content_ar || ''),
      content_en: String(body.content_en || ''),
      video_url: String(body.video_url || ''),
      attachment_name: body.attachment_name || '',
      attachment_data: body.attachment_data || '',
      duration_minutes: Number(body.duration_minutes || 15),
      code_language: body.code_language || 'javascript',
      starter_code: String(body.starter_code || ''),
      solution_code: String(body.solution_code || ''),
      is_free_preview: Boolean(body.is_free_preview),
      require_previous: Boolean(body.require_previous),
      unlock_after_days: Number(body.unlock_after_days || 0),
      created_at: new Date().toISOString(),
    };
    db.lessons.push(lesson);
    if (Array.isArray(body.exam_questions)) {
      body.exam_questions.forEach((q: LessonExamQuestion, i: number) => {
        db.exam_questions.push({ ...q, id: nextId(db.exam_questions), lesson_id: lid, order_index: i + 1 });
      });
    }
    saveLocalDb(db);
    return { lesson } as T;
  }
  const lessonMoveMatch = pathname.match(/^\/api\/admin\/lessons\/(\d+)\/move$/);
  if (lessonMoveMatch && method === 'POST') {
    const lid = Number(lessonMoveMatch[1]);
    const target = db.lessons.find((l) => l.id === lid);
    if (target) {
      const courseLessons = db.lessons
        .filter((l) => l.course_id === target.course_id)
        .sort((a, b) => (a.order_index || 0) - (b.order_index || 0));
      const idx = courseLessons.findIndex((l) => l.id === lid);
      const swapIdx = body.direction === 'up' ? idx - 1 : idx + 1;
      if (idx >= 0 && swapIdx >= 0 && swapIdx < courseLessons.length) {
        const tmp = courseLessons[idx].order_index;
        courseLessons[idx].order_index = courseLessons[swapIdx].order_index;
        courseLessons[swapIdx].order_index = tmp;
        saveLocalDb(db);
      }
    }
    return { ok: true } as T;
  }
  const adminLessonMatch = pathname.match(/^\/api\/admin\/lessons\/(\d+)$/);
  if (adminLessonMatch) {
    const lid = Number(adminLessonMatch[1]);
    if (method === 'PUT') {
      const l = db.lessons.find((x) => x.id === lid);
      if (l) {
        Object.assign(l, body);
        if (Array.isArray(body.exam_questions)) {
          db.exam_questions = db.exam_questions.filter((q) => q.lesson_id !== lid);
          body.exam_questions.forEach((q: LessonExamQuestion, i: number) => {
            db.exam_questions.push({ ...q, id: nextId(db.exam_questions), lesson_id: lid, order_index: i + 1 });
          });
        }
        saveLocalDb(db);
      }
      return { lesson: l } as T;
    }
    if (method === 'DELETE') {
      db.lessons = db.lessons.filter((x) => x.id !== lid);
      db.exam_questions = db.exam_questions.filter((q) => q.lesson_id !== lid);
      saveLocalDb(db);
      return { ok: true } as T;
    }
  }

  // --- ADMIN STUDENTS ---
  if (pathname === '/api/admin/students' && method === 'GET') {
    const includePwd = user?.role === 'super_admin' || Boolean(user?.permissions?.view_passwords);
    return buildAdminStudents(db, includePwd) as T;
  }
  if (pathname === '/api/admin/students' && method === 'POST') {
    const id = nextId(db.users);
    const email = String(body.email || `student${id}@codepack.local`).trim().toLowerCase();
    const stu: UserProfile = {
      id,
      username: email.split('@')[0] + id,
      email,
      full_name: String(body.full_name || 'طالب جديد'),
      role: 'student',
      is_primary: false,
      is_blocked: false,
      permissions: {
        manage_courses: false,
        manage_students: false,
        view_passwords: false,
        manage_payments: false,
        manage_supervisors: false,
        manage_settings: false,
      },
      birth_date: body.birth_date || null,
      phone: body.phone || null,
      guardian_phone: body.guardian_phone || null,
      education_system: body.education_system || 'thanawiya',
      academic_year: body.academic_year || '1',
      approval_status: 'approved',
      created_at: new Date().toISOString(),
    };
    db.users.push(stu);
    db.passwords[id] = String(body.password || '123456');
    saveLocalDb(db);
    return { student: stu } as T;
  }
  const stuMatch = pathname.match(/^\/api\/admin\/students\/(\d+)(?:\/([a-z-]+))?$/);
  if (stuMatch) {
    const sid = Number(stuMatch[1]);
    const action = stuMatch[2];
    const stu = db.users.find((u) => u.id === sid && u.role === 'student');
    if (!stu) throw new Error('Student not found');
    if (!action && method === 'PUT') {
      Object.assign(stu, body);
      saveLocalDb(db);
      return { student: stu } as T;
    }
    if (!action && method === 'DELETE') {
      stu.deleted_at = new Date().toISOString();
      stu.purge_at = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
      stu.deletion_note = String(body.deletion_note || '');
      saveLocalDb(db);
      return { ok: true } as T;
    }
    if (action === 'restore' && method === 'POST') {
      stu.deleted_at = null;
      stu.purge_at = null;
      saveLocalDb(db);
      return { ok: true } as T;
    }
    if (action === 'permanent' && method === 'DELETE') {
      db.users = db.users.filter((u) => u.id !== sid);
      db.enrollments = db.enrollments.filter((e) => e.user_id !== sid);
      saveLocalDb(db);
      return { ok: true } as T;
    }
    if (action === 'toggle-block' && method === 'POST') {
      stu.is_blocked = !stu.is_blocked;
      saveLocalDb(db);
      return { ok: true, is_blocked: stu.is_blocked } as T;
    }
    if (action === 'password' && method === 'PUT') {
      db.passwords[sid] = String(body.password || '123456');
      saveLocalDb(db);
      return { ok: true } as T;
    }
    if (action === 'approve' && method === 'POST') {
      stu.approval_status = 'approved';
      saveLocalDb(db);
      return { ok: true } as T;
    }
    if (action === 'reject' && method === 'POST') {
      stu.approval_status = 'rejected';
      saveLocalDb(db);
      return { ok: true } as T;
    }
    if (action === 'deletion-note' && method === 'PUT') {
      stu.deletion_note = String(body.deletion_note || '');
      saveLocalDb(db);
      return { ok: true } as T;
    }
  }
  if (pathname === '/api/admin/enrollments/grant' && method === 'POST') {
    const uid = Number(body.user_id);
    const cid = Number(body.course_id);
    if (!db.enrollments.some((e) => e.user_id === uid && e.course_id === cid && e.status === 'active')) {
      db.enrollments.push({
        id: nextId(db.enrollments),
        user_id: uid,
        course_id: cid,
        granted_by: 'admin_grant',
        status: 'active',
        created_at: new Date().toISOString(),
      });
      saveLocalDb(db);
    }
    return { ok: true } as T;
  }
  if (pathname === '/api/admin/enrollments/revoke' && method === 'POST') {
    const uid = Number(body.user_id);
    const cid = Number(body.course_id);
    db.enrollments = db.enrollments.filter((e) => !(e.user_id === uid && e.course_id === cid));
    saveLocalDb(db);
    return { ok: true } as T;
  }

  // --- ADMIN PAYMENTS ---
  if (pathname === '/api/admin/payments' && method === 'GET') {
    const approved = db.payments.filter((p) => p.status === 'approved');
    const total = approved.reduce((s, p) => s + Number(p.amount || 0), 0);
    return {
      payments: db.payments,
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
    const pid = Number(payReviewMatch[1]);
    const p = db.payments.find((x) => x.id === pid);
    if (p) {
      p.status = body.status;
      p.admin_note = String(body.admin_note || '');
      p.reviewed_at = new Date().toISOString();
      if (body.status === 'approved') {
        if (!db.enrollments.some((e) => e.user_id === p.user_id && e.course_id === p.course_id && e.status === 'active')) {
          db.enrollments.push({
            id: nextId(db.enrollments),
            user_id: p.user_id,
            course_id: p.course_id,
            granted_by: 'payment_approved',
            status: 'active',
            created_at: new Date().toISOString(),
          });
        }
      }
      saveLocalDb(db);
    }
    return { ok: true, payment: p } as T;
  }

  // --- ADMIN SUPERVISORS & PASSCODES ---
  if (pathname === '/api/admin/supervisors' && method === 'GET') {
    const supervisors = db.users
      .filter((u) => u.role === 'supervisor' && !u.deleted_at)
      .map((s) => ({
        ...s,
        permission_tier: 'limited' as const,
        plain_password: db.passwords[s.id] || null,
      }));
    return { supervisors } as T;
  }
  if (pathname === '/api/admin/supervisors' && method === 'POST') {
    const id = nextId(db.users);
    const sup: UserProfile = {
      id,
      username: String(body.username || `sup${id}`).trim(),
      email: String(body.email || `sup${id}@codepack.local`).trim(),
      full_name: String(body.full_name || 'مشرف جديد'),
      role: 'supervisor',
      is_primary: false,
      is_blocked: false,
      permissions: body.permissions || { ...FULL_PERMS, manage_supervisors: false, manage_settings: false },
      phone: body.phone || null,
      approval_status: 'approved',
      created_at: new Date().toISOString(),
    };
    db.users.push(sup);
    db.passwords[id] = String(body.password || '123456');
    saveLocalDb(db);
    return { supervisor: sup } as T;
  }
  const supMatch = pathname.match(/^\/api\/admin\/supervisors\/(\d+)$/);
  if (supMatch) {
    const sid = Number(supMatch[1]);
    if (method === 'PUT') {
      const s = db.users.find((u) => u.id === sid && u.role === 'supervisor');
      if (s) Object.assign(s, body);
      saveLocalDb(db);
      return { supervisor: s } as T;
    }
    if (method === 'DELETE') {
      db.users = db.users.filter((u) => u.id !== sid);
      saveLocalDb(db);
      return { ok: true } as T;
    }
  }
  if (pathname === '/api/admin/passcodes' && method === 'GET') {
    return { passcodes: db.passcodes } as T;
  }
  if (pathname === '/api/admin/passcodes' && method === 'POST') {
    const pc = {
      id: nextId(db.passcodes),
      code: String(body.code || `SUP-${Math.floor(1000 + Math.random() * 9000)}`),
      label: String(body.label || 'كود مشرف'),
      permission_tier: body.permission_tier || 'limited',
      permissions: body.permissions || { ...FULL_PERMS, manage_supervisors: false, manage_settings: false },
      is_active: true,
      usage_count: 0,
      created_at: new Date().toISOString(),
    };
    db.passcodes.push(pc);
    saveLocalDb(db);
    return { passcode: pc } as T;
  }
  const pcMatch = pathname.match(/^\/api\/admin\/passcodes\/(\d+)(?:\/toggle)?$/);
  if (pcMatch) {
    const pcid = Number(pcMatch[1]);
    if (pathname.endsWith('/toggle') && method === 'POST') {
      const pc = db.passcodes.find((p) => p.id === pcid);
      if (pc) {
        pc.is_active = !pc.is_active;
        saveLocalDb(db);
      }
      return { ok: true } as T;
    }
    if (method === 'DELETE') {
      db.passcodes = db.passcodes.filter((p) => p.id !== pcid);
      saveLocalDb(db);
      return { ok: true } as T;
    }
    if (method === 'PUT') {
      const pc = db.passcodes.find((p) => p.id === pcid);
      if (pc) Object.assign(pc, body);
      saveLocalDb(db);
      return { passcode: pc } as T;
    }
  }

  // --- CERTIFICATES ---
  if (pathname === '/api/admin/certificates' && method === 'GET') {
    return { certificates: db.certificates } as T;
  }
  if (pathname === '/api/admin/certificates' && method === 'POST') {
    const cert = {
      id: nextId(db.certificates),
      certificate_code: `CERT-${Date.now().toString(36).toUpperCase()}`,
      user_id: body.user_id ? Number(body.user_id) : null,
      course_id: body.course_id ? Number(body.course_id) : null,
      student_name: String(body.student_name || ''),
      course_title_ar: String(body.course_title_ar || ''),
      course_title_en: String(body.course_title_en || ''),
      instructor_name: String(body.instructor_name || 'Code Pack'),
      completion_date: String(body.completion_date || new Date().toISOString().slice(0, 10)),
      issued_by: user?.username || 'admin',
      heading_ar: body.heading_ar || 'شهادة إتمام دورة تدريبية',
      heading_en: body.heading_en || 'Certificate of Completion',
      custom_text_ar: body.custom_text_ar || '',
      custom_text_en: body.custom_text_en || '',
      exam_score_pct: body.exam_score_pct ?? null,
      created_at: new Date().toISOString(),
    };
    db.certificates.push(cert);
    saveLocalDb(db);
    return { certificate: cert } as T;
  }
  const certMatch = pathname.match(/^\/api\/admin\/certificates\/(\d+)$/);
  if (certMatch) {
    const cid = Number(certMatch[1]);
    if (method === 'PUT') {
      const cert = db.certificates.find((c) => c.id === cid);
      if (cert) Object.assign(cert, body);
      saveLocalDb(db);
      return { certificate: cert } as T;
    }
    if (method === 'DELETE') {
      db.certificates = db.certificates.filter((c) => c.id !== cid);
      saveLocalDb(db);
      return { ok: true } as T;
    }
  }

  // --- RESET REQUESTS / LOGS / NOTIFICATIONS / SUPPORT / STAFF ---
  if (pathname === '/api/admin/reset-requests' && method === 'GET') {
    const role = query.get('role');
    return { requests: role ? db.reset_requests.filter((r) => r.role === role) : db.reset_requests } as T;
  }
  if (pathname === '/api/admin/supervisor-otps' && method === 'GET') {
    return { otps: [] } as T;
  }
  if (pathname === '/api/admin/activity-logs' && method === 'GET') {
    return { logs: db.activity_logs } as T;
  }
  if (pathname === '/api/admin/activity-logs' && method === 'DELETE') {
    db.activity_logs = [];
    saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/api/admin/student-notifications' && method === 'GET') {
    return { batches: db.sent_notification_batches } as T;
  }
  if (pathname === '/api/admin/student-notifications' && method === 'POST') {
    const batchId = `batch-${Date.now()}`;
    const recipients = db.users.filter((u) => u.role === 'student' && !u.deleted_at);
    recipients.forEach((r) => {
      db.notifications.push({
        id: nextId(db.notifications),
        user_id: r.id,
        sender_id: user?.id || 1,
        sender_name: user?.full_name || 'الإدارة',
        batch_id: batchId,
        target_scope: body.target_scope || 'all',
        target_label_ar: 'الطلاب',
        target_label_en: 'Students',
        title: String(body.title || ''),
        body: String(body.body || ''),
        is_read: false,
        created_at: new Date().toISOString(),
      });
    });
    db.sent_notification_batches.unshift({
      batch_id: batchId,
      sender_name: user?.full_name || 'الإدارة',
      target_scope: body.target_scope || 'all',
      target_label_ar: 'الطلاب',
      target_label_en: 'Students',
      title: String(body.title || ''),
      body: String(body.body || ''),
      recipient_count: recipients.length,
      read_count: 0,
      created_at: new Date().toISOString(),
    });
    saveLocalDb(db);
    return { ok: true, batch_id: batchId, sent_count: recipients.length } as T;
  }
  if (pathname === '/api/admin/support/threads' && method === 'GET') {
    return { threads: db.support_threads } as T;
  }
  if (pathname === '/api/staff/support/threads' && method === 'GET') {
    return { threads: db.support_threads } as T;
  }
  if (pathname === '/api/admin/support/audit' && method === 'GET') {
    return { logs: [] } as T;
  }
  if (pathname === '/api/staff/directory' && method === 'GET') {
    const members = db.users
      .filter((u) => (u.role === 'super_admin' || u.role === 'supervisor') && !u.deleted_at)
      .map((u) => ({
        id: u.id,
        full_name: u.full_name,
        username: u.username,
        role: u.role,
        is_primary: u.is_primary,
        is_blocked: u.is_blocked,
        phone: u.phone || null,
        email: u.email,
      }));
    return { members } as T;
  }
  if (pathname === '/api/staff/students-directory' && method === 'GET') {
    const students = db.users
      .filter((u) => u.role === 'student' && !u.deleted_at)
      .map((u) => ({
        id: u.id,
        full_name: u.full_name,
        email: u.email,
        phone: u.phone || null,
        academic_year: u.academic_year || null,
      }));
    return { students } as T;
  }
  if (pathname === '/api/staff/chat/unread' && method === 'GET') {
    return { total: 0, byPeer: {} } as T;
  }
  if (pathname === '/api/staff/chat/messages' && method === 'GET') {
    return { messages: db.staff_messages } as T;
  }
  if (pathname === '/api/staff/tasks' && method === 'GET') {
    return { tasks: db.tasks } as T;
  }
  if (pathname === '/api/admin/backup/status' && method === 'GET') {
    return {
      stats: {
        students: db.users.filter((u) => u.role === 'student').length,
        staff: db.users.filter((u) => u.role !== 'student').length,
        tracks: db.tracks.length,
        courses: db.courses.length,
        lessons: db.lessons.length,
        enrollments: db.enrollments.length,
        payments: db.payments.length,
        certificates: db.certificates.length,
        messages: db.staff_messages.length + db.support_messages.length,
        dbSizeBytes: 0,
      },
      snapshots: [],
    } as T;
  }

  if (pathname === '/api/staff/chat/messages' && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const msg = {
      id: nextId(db.staff_messages),
      sender_id: user.id,
      recipient_id: body.recipient_id ? Number(body.recipient_id) : null,
      sender_name: user.full_name,
      sender_username: user.username,
      sender_role: user.role,
      message_type: body.message_type || 'text',
      body: String(body.body || ''),
      attachment_name: String(body.attachment_name || ''),
      attachment_data: String(body.attachment_data || ''),
      is_read: false,
      created_at: new Date().toISOString(),
    };
    db.staff_messages.push(msg);
    saveLocalDb(db);
    return { message: msg } as T;
  }
  if (pathname === '/api/admin/staff/chat/messages' && method === 'DELETE') {
    const peerId = query.get('peer_id');
    if (peerId === 'all') {
      db.staff_messages = [];
    } else if (peerId) {
      const pid = Number(peerId);
      db.staff_messages = db.staff_messages.filter((m) => m.sender_id !== pid && m.recipient_id !== pid);
    }
    saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/api/admin/tasks' && method === 'POST') {
    const assignee = db.users.find((u) => u.id === Number(body.assigned_to));
    const task = {
      id: nextId(db.tasks),
      assigned_to: Number(body.assigned_to),
      assigned_by: user?.id || 1,
      assignee_name: assignee?.full_name || '',
      assignee_username: assignee?.username || '',
      assigner_name: user?.full_name || '',
      title: String(body.title || ''),
      description: String(body.description || ''),
      priority: body.priority || 'medium',
      status: 'pending' as const,
      due_date: body.due_date || null,
      supervisor_note: '',
      completed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    db.tasks.unshift(task);
    saveLocalDb(db);
    return { task } as T;
  }
  const taskMatch = pathname.match(/^\/api\/(?:admin|staff)\/tasks\/(\d+)$/);
  if (taskMatch) {
    const tid = Number(taskMatch[1]);
    if (method === 'PATCH' || method === 'PUT') {
      const task = db.tasks.find((t) => t.id === tid);
      if (task) {
        Object.assign(task, body, { updated_at: new Date().toISOString() });
        if (body.status === 'completed') task.completed_at = new Date().toISOString();
        saveLocalDb(db);
      }
      return { task } as T;
    }
    if (method === 'DELETE') {
      db.tasks = db.tasks.filter((t) => t.id !== tid);
      saveLocalDb(db);
      return { ok: true } as T;
    }
  }

  if (pathname === '/api/staff/support/start' && method === 'POST') {
    const sid = Number(body.student_id);
    const stu = db.users.find((u) => u.id === sid);
    if (!stu) throw new Error('Student not found');
    let thread = db.support_threads.find((t) => t.student_id === sid);
    if (!thread) {
      thread = {
        id: nextId(db.support_threads),
        student_id: stu.id,
        student_name: stu.full_name,
        student_phone: stu.phone || null,
        student_email: stu.email,
        education_system: stu.education_system || null,
        academic_year: stu.academic_year || null,
        assigned_supervisor_id: user?.id || null,
        assigned_supervisor_name: user?.full_name || null,
        assigned_supervisor_username: user?.username || null,
        status: 'open',
        last_message_preview: '',
        last_message_at: new Date().toISOString(),
        unread_for_staff: 0,
        unread_for_student: 0,
        created_at: new Date().toISOString(),
      };
      db.support_threads.unshift(thread);
      saveLocalDb(db);
    }
    return { thread } as T;
  }
  const supThreadMsgs = pathname.match(/^\/api\/staff\/support\/threads\/(\d+)\/messages$/);
  if (supThreadMsgs) {
    const tid = Number(supThreadMsgs[1]);
    const thread = db.support_threads.find((t) => t.id === tid);
    if (method === 'GET') {
      if (thread) {
        thread.unread_for_staff = 0;
        saveLocalDb(db);
      }
      return { thread: thread || null, messages: db.support_messages.filter((m) => m.thread_id === tid) } as T;
    }
    if (method === 'POST' && thread && user) {
      const msg = {
        id: nextId(db.support_messages),
        thread_id: tid,
        sender_id: user.id,
        sender_name: user.full_name,
        sender_username: user.username,
        sender_role: user.role,
        message_type: body.message_type || 'text',
        body: String(body.body || ''),
        attachment_name: String(body.attachment_name || ''),
        attachment_data: String(body.attachment_data || ''),
        created_at: new Date().toISOString(),
      };
      db.support_messages.push(msg);
      thread.last_message_preview = msg.body || msg.attachment_name || 'Attachment';
      thread.last_message_at = msg.created_at;
      thread.unread_for_student = (thread.unread_for_student || 0) + 1;
      saveLocalDb(db);
      return { thread, message: msg } as T;
    }
  }
  const supThreadStatus = pathname.match(/^\/api\/staff\/support\/threads\/(\d+)\/status$/);
  if (supThreadStatus && method === 'PATCH') {
    const tid = Number(supThreadStatus[1]);
    const thread = db.support_threads.find((t) => t.id === tid);
    if (thread) {
      thread.status = body.status || 'resolved';
      saveLocalDb(db);
    }
    return { thread } as T;
  }
  const adminSupThreadDel = pathname.match(/^\/api\/admin\/support\/threads\/(\d+)$/);
  if (adminSupThreadDel && method === 'DELETE') {
    const tid = Number(adminSupThreadDel[1]);
    db.support_threads = db.support_threads.filter((t) => t.id !== tid);
    db.support_messages = db.support_messages.filter((m) => m.thread_id !== tid);
    saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/api/admin/support/threads' && method === 'DELETE') {
    db.support_threads = [];
    db.support_messages = [];
    saveLocalDb(db);
    return { ok: true } as T;
  }
  const batchDelMatch = pathname.match(/^\/api\/admin\/student-notifications\/(.+)$/);
  if (batchDelMatch && method === 'DELETE') {
    const bid = decodeURIComponent(batchDelMatch[1]);
    db.sent_notification_batches = db.sent_notification_batches.filter((b) => b.batch_id !== bid);
    db.notifications = db.notifications.filter((n) => n.batch_id !== bid);
    saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/api/student/account/delete' && method === 'POST') {
    if (user) {
      const target = db.users.find((u) => u.id === user.id);
      if (target) {
        target.deleted_at = new Date().toISOString();
        target.purge_at = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
        saveLocalDb(db);
      }
    }
    return { ok: true } as T;
  }

  return { ok: true } as T;
}
