import type {
  AdminNotification,
  CertificateRecord,
  Course,
  Lesson,
  LessonExamQuestion,
  LessonExamSubmission,
  PasswordResetRequest,
  PaymentRequest,
  SentStudentNotificationBatch,
  StaffChatMessage,
  StudentNotification,
  SupervisorActivityLog,
  SupervisorPasscode,
  SupervisorTask,
  SupportMessage,
  SupportThread,
  Track,
  UserProfile,
} from '../types.ts';

const LOCAL_STORAGE_KEY = 'codepack_offline_db_v1';

export interface LocalDatabaseSchema {
  settings: Record<string, string>;
  users: UserProfile[];
  passwords: Record<number, string>;
  tracks: Track[];
  courses: Course[];
  lessons: Lesson[];
  exam_questions: LessonExamQuestion[];
  exam_submissions: LessonExamSubmission[];
  enrollments: { id: number; user_id: number; course_id: number; granted_by: string; status: string; created_at: string }[];
  lesson_progress: { id: number; user_id: number; course_id: number; lesson_id: number; completed: number; last_code: string | null; code_runs: number }[];
  payments: PaymentRequest[];
  certificates: CertificateRecord[];
  notifications: StudentNotification[];
  sent_notification_batches: SentStudentNotificationBatch[];
  admin_notifications: AdminNotification[];
  passcodes: SupervisorPasscode[];
  reset_requests: PasswordResetRequest[];
  activity_logs: SupervisorActivityLog[];
  tasks: SupervisorTask[];
  staff_messages: StaffChatMessage[];
  support_threads: SupportThread[];
  support_messages: SupportMessage[];
  site_visits: { id: number; visitor_id: string; country_code: string; path: string; created_at: string }[];
}

const DEFAULT_DB: LocalDatabaseSchema = {
  settings: {
    platform_name_ar: 'كود باك',
    platform_name_en: 'Code Pack',
    platform_logo: '',
    vodafone_cash_number: '01012345678',
    instapay_address: 'codepack@instapay',
    instapay_name: 'Code Pack Academy',
    whatsapp_support: '201012345678',
    telegram_support: 'https://t.me/codepack_support',
    require_student_approval: 'false',
    default_support_assignee_id: '',
  },
  users: [
    {
      id: 1,
      username: 'admin',
      email: 'admin@codepack.local',
      full_name: 'مدير النظام العام',
      role: 'super_admin',
      is_primary: true,
      is_blocked: false,
      permissions: {
        manage_courses: true,
        manage_students: true,
        view_passwords: true,
        manage_payments: true,
        manage_supervisors: true,
        manage_settings: true,
      },
      birth_date: '1990-01-01',
      phone: '01012345678',
      education_system: 'thanawiya',
      academic_year: '3',
      approval_status: 'approved',
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      username: 'student1',
      email: 'student1@codepack.local',
      full_name: 'محمد أحمد (طالب تجريبي)',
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
      birth_date: '2009-06-15',
      phone: '01098765432',
      education_system: 'thanawiya',
      academic_year: '1',
      approval_status: 'approved',
      created_at: new Date().toISOString(),
    },
  ],
  passwords: {
    1: 'admin123',
    2: 'student123',
  },
  tracks: [
    {
      id: 1,
      title_ar: 'مسار هندسة وتطوير الويب',
      title_en: 'Web Engineering Track',
      description_ar: 'تعلم HTML, CSS, JavaScript وبناء مواقع وتطبيقات ويب متكاملة.',
      description_en: 'Master frontend and full-stack web engineering.',
      image_url: '/src/assets/images/track_web_dev_1797097248923.jpg',
      sort_order: 1,
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      title_ar: 'مسار لغة بايثون والذكاء الاصطناعي',
      title_en: 'Python & AI Foundations',
      description_ar: 'أساسيات البرمجة بلغة بايثون لحل المشكلات والخوارزميات.',
      description_en: 'Python logic, problem solving, and automation.',
      image_url: '/src/assets/images/track_python_ai_1797097249303.jpg',
      sort_order: 2,
      created_at: new Date().toISOString(),
    },
    {
      id: 3,
      title_ar: 'مسار الخوارزميات وعلوم الحاسب',
      title_en: 'Algorithms & CS Core',
      description_ar: 'تفكير منطقي وهياكل بيانات وبناء مهارات حل المشكلات.',
      description_en: 'Problem solving, Big-O, and core data structures.',
      image_url: '/src/assets/images/track_algorithms_cs_1797097250349.jpg',
      sort_order: 3,
      created_at: new Date().toISOString(),
    },
  ],
  courses: [
    {
      id: 1,
      track_id: 1,
      course_scope: 'track',
      target_year: 'all',
      title_ar: 'أساسيات HTML و CSS للصفر',
      title_en: 'Interactive HTML & CSS Foundations',
      description_ar: 'ابدأ رحلتك في تصميم وتنسيق صفحات الويب باحترافية مع تجربة مباشرة داخل المحرر.',
      description_en: 'Learn structuring and styling web pages from scratch with live interactive preview.',
      instructor_name: 'م. عمر الشريف',
      level: 'beginner',
      language_tag: 'html',
      is_free: true,
      price: 0,
      pricing_mode: 'free',
      discount_price: 0,
      promo_expires_at: null,
      after_expiry_mode: 'free',
      after_expiry_price: 0,
      has_certificate: true,
      require_exam_pass: false,
      min_exam_score_pct: 60,
      certificate_text_ar: 'تقديراً لاجتيازه متطلبات الدورة بنجاح وتفوق',
      certificate_text_en: 'For successfully completing all requirements of HTML & CSS',
      image_url: '/src/assets/images/track_web_dev_1797097248923.jpg',
      is_published: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      track_id: 1,
      course_scope: 'track',
      target_year: 'all',
      title_ar: 'احتراف جافاسكريبت وبناء التطبيقات التفاعلية',
      title_en: 'JavaScript Core & Interactive Logic',
      description_ar: 'تعلم لغة البرمجة الأكثر طلباً في العالم لبناء مواقع وتطبيقات ديناميكية.',
      description_en: 'Master JavaScript logic, functions, arrays, and interactive browser programming.',
      instructor_name: 'م. سارة منصور',
      level: 'intermediate',
      language_tag: 'javascript',
      is_free: true,
      price: 350,
      pricing_mode: 'free',
      discount_price: 0,
      promo_expires_at: null,
      after_expiry_mode: 'paid',
      after_expiry_price: 350,
      has_certificate: true,
      require_exam_pass: false,
      min_exam_score_pct: 60,
      certificate_text_ar: 'شهادة إتمام واجتياز اختبارات جافاسكريبت المتقدمة',
      certificate_text_en: 'Certificate of JavaScript Mastery',
      image_url: '/src/assets/images/track_web_dev_1797097248923.jpg',
      is_published: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 3,
      track_id: 2,
      course_scope: 'track',
      target_year: 'all',
      title_ar: 'مقدمة البرمجة بلغة بايثون لطلاب الثانوي والبكالوريا',
      title_en: 'Python Fundamentals for High School & Baccalaureate',
      description_ar: 'دورة تأسيسية في بايثون تشرح المفاهيم الأساسية خطوة بخطوة.',
      description_en: 'Foundational Python course explaining syntax, loops, and functions step by step.',
      instructor_name: 'د. كريم عادل',
      level: 'beginner',
      language_tag: 'python',
      is_free: true,
      price: 0,
      pricing_mode: 'free',
      discount_price: 0,
      promo_expires_at: null,
      after_expiry_mode: 'free',
      after_expiry_price: 0,
      has_certificate: true,
      require_exam_pass: false,
      min_exam_score_pct: 60,
      certificate_text_ar: 'شهادة إتمام أساسيات بايثون',
      certificate_text_en: 'Python Foundations Completion',
      image_url: '/src/assets/images/track_python_ai_1797097249303.jpg',
      is_published: true,
      created_at: new Date().toISOString(),
    },
  ],
  lessons: [
    {
      id: 1,
      course_id: 1,
      order_index: 1,
      title_ar: 'مقدمة في HTML وبنية الصفحة',
      title_en: 'Introduction to HTML & Document Structure',
      content_ar: 'في هذا الدرس سنتعلم كيف تبنى صفحة الويب باستخدام الوسوم الأساسية مثل <html> و <body>.',
      content_en: 'Learn HTML document outline and essential tags.',
      video_url: '',
      duration_minutes: 15,
      code_language: 'html',
      starter_code: '<!DOCTYPE html>\n<html>\n  <head>\n    <title>موقعي الأول</title>\n  </head>\n  <body>\n    <h1>مرحباً بالعالم!</h1>\n  </body>\n</html>',
      solution_code: '',
      is_free_preview: true,
      require_previous: false,
      unlock_after_days: 0,
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      course_id: 1,
      order_index: 2,
      title_ar: 'تنسيق النصوص والألوان بـ CSS',
      title_en: 'Styling Text & Colors with CSS',
      content_ar: 'نتعرف في هذا الدرس على الخصائص الأساسية لتنسيق الألوان والخطوط.',
      content_en: 'Style web components with color, typography, and box model.',
      video_url: '',
      duration_minutes: 20,
      code_language: 'css',
      starter_code: 'body {\n  font-family: system-ui;\n  background-color: #f8fafc;\n  color: #0f172a;\n}',
      solution_code: '',
      is_free_preview: true,
      require_previous: false,
      unlock_after_days: 0,
      created_at: new Date().toISOString(),
    },
    {
      id: 3,
      course_id: 2,
      order_index: 1,
      title_ar: 'المتغيرات والدوال في JavaScript',
      title_en: 'Variables & Functions in JavaScript',
      content_ar: 'تعرف على let و const وكتابة الدوال التفاعلية.',
      content_en: 'Learn variables, constants, and clean functions in JS.',
      video_url: '',
      duration_minutes: 18,
      code_language: 'javascript',
      starter_code: 'const name = "Code Pack";\nconsole.log("Hello,", name);',
      solution_code: '',
      is_free_preview: true,
      require_previous: false,
      unlock_after_days: 0,
      created_at: new Date().toISOString(),
    },
    {
      id: 4,
      course_id: 3,
      order_index: 1,
      title_ar: 'الطباعة والمتغيرات في Python',
      title_en: 'Print & Variables in Python',
      content_ar: 'أول برنامج لك بلغة بايثون.',
      content_en: 'Write your first Python program.',
      video_url: '',
      duration_minutes: 15,
      code_language: 'python',
      starter_code: 'name = "Code Pack"\nprint("Welcome to", name)',
      solution_code: '',
      is_free_preview: true,
      require_previous: false,
      unlock_after_days: 0,
      created_at: new Date().toISOString(),
    },
  ],
  exam_questions: [],
  exam_submissions: [],
  enrollments: [
    { id: 1, user_id: 2, course_id: 1, granted_by: 'free_course', status: 'active', created_at: new Date().toISOString() },
  ],
  lesson_progress: [],
  payments: [],
  certificates: [
    {
      id: 1,
      certificate_code: 'CERT-2026-DEMO1',
      user_id: 2,
      course_id: 1,
      student_name: 'محمد أحمد (طالب تجريبي)',
      course_title_ar: 'أساسيات HTML و CSS للصفر',
      course_title_en: 'Interactive HTML & CSS Foundations',
      instructor_name: 'م. عمر الشريف',
      completion_date: '2026-12-01',
      issued_by: 'admin',
      heading_ar: 'شهادة إتمام دورة تدريبية',
      heading_en: 'Certificate of Completion',
      custom_text_ar: 'تقديراً لاجتيازه متطلبات الدورة بنجاح وتفوق',
      custom_text_en: 'For successfully completing all requirements of HTML & CSS',
      exam_score_pct: 95,
      created_at: new Date().toISOString(),
    },
  ],
  notifications: [
    {
      id: 1,
      user_id: 2,
      sender_id: 1,
      sender_name: 'الإدارة',
      batch_id: 'batch-welcome',
      target_scope: 'all',
      target_label_ar: 'جميع الطلاب',
      target_label_en: 'All Students',
      title: 'مرحباً بك في منصة كود باك',
      body: 'نتمنى لك رحلة تعليمية موفقة في عالم البرمجة والتطوير.',
      is_read: false,
      created_at: new Date().toISOString(),
    },
  ],
  sent_notification_batches: [],
  admin_notifications: [],
  passcodes: [],
  reset_requests: [],
  activity_logs: [],
  tasks: [],
  staff_messages: [],
  support_threads: [],
  support_messages: [],
  site_visits: [
    { id: 1, visitor_id: 'demo-visitor-1', country_code: 'EG', path: '/', created_at: new Date().toISOString() },
  ],
};

const IDB_NAME = 'codepack_permanent_db';
const IDB_STORE = 'state';

function syncToIndexedDB(dbData: LocalDatabaseSchema): void {
  if (typeof window === 'undefined' || !window.indexedDB) return;
  try {
    const openReq = window.indexedDB.open(IDB_NAME, 1);
    openReq.onupgradeneeded = () => {
      const idb = openReq.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    openReq.onsuccess = () => {
      const idb = openReq.result;
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(dbData, 'main');
    };
  } catch {
    // ignore storage errors
  }
}

if (typeof window !== 'undefined' && window.indexedDB) {
  try {
    const openReq = window.indexedDB.open(IDB_NAME, 1);
    openReq.onupgradeneeded = () => {
      const idb = openReq.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    openReq.onsuccess = () => {
      const idb = openReq.result;
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const getReq = tx.objectStore(IDB_STORE).get('main');
      getReq.onsuccess = () => {
        if (getReq.result) {
          const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
          if (!raw) {
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(getReq.result));
          }
        }
      };
    };
  } catch {
    // ignore
  }
}

export function getLocalDb(): LocalDatabaseSchema {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(DEFAULT_DB));
      syncToIndexedDB(DEFAULT_DB);
      return JSON.parse(JSON.stringify(DEFAULT_DB));
    }
    const parsed = JSON.parse(raw);
    const merged: LocalDatabaseSchema = {
      ...DEFAULT_DB,
      ...parsed,
      settings: { ...DEFAULT_DB.settings, ...(parsed?.settings || {}) },
    };
    if (!Array.isArray(merged.users)) merged.users = DEFAULT_DB.users;
    if (!merged.passwords) merged.passwords = DEFAULT_DB.passwords;
    if (!Array.isArray(merged.tracks)) merged.tracks = DEFAULT_DB.tracks;
    if (!Array.isArray(merged.courses)) merged.courses = DEFAULT_DB.courses;
    if (!Array.isArray(merged.lessons)) merged.lessons = DEFAULT_DB.lessons;
    if (!Array.isArray(merged.exam_questions)) merged.exam_questions = [];
    if (!Array.isArray(merged.exam_submissions)) merged.exam_submissions = [];
    if (!Array.isArray(merged.enrollments)) merged.enrollments = DEFAULT_DB.enrollments;
    if (!Array.isArray(merged.lesson_progress)) merged.lesson_progress = [];
    if (!Array.isArray(merged.payments)) merged.payments = [];
    if (!Array.isArray(merged.certificates)) merged.certificates = DEFAULT_DB.certificates;
    if (!Array.isArray(merged.notifications)) merged.notifications = DEFAULT_DB.notifications;
    if (!Array.isArray(merged.sent_notification_batches)) merged.sent_notification_batches = [];
    if (!Array.isArray(merged.admin_notifications)) merged.admin_notifications = [];
    if (!Array.isArray(merged.passcodes)) merged.passcodes = [];
    if (!Array.isArray(merged.reset_requests)) merged.reset_requests = [];
    if (!Array.isArray(merged.activity_logs)) merged.activity_logs = [];
    if (!Array.isArray(merged.tasks)) merged.tasks = [];
    if (!Array.isArray(merged.staff_messages)) merged.staff_messages = [];
    if (!Array.isArray(merged.support_threads)) merged.support_threads = [];
    if (!Array.isArray(merged.support_messages)) merged.support_messages = [];
    if (!Array.isArray(merged.site_visits)) merged.site_visits = DEFAULT_DB.site_visits;
    return merged;
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_DB));
  }
}

export function saveLocalDb(db: LocalDatabaseSchema): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(db));
    syncToIndexedDB(db);
  } catch {
    syncToIndexedDB(db);
  }
}
