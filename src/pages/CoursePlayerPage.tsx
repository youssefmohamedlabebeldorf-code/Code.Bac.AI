import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Lock,
  PlayCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Award,
  FileDown,
  CheckSquare,
  Send,
  RotateCcw,
  Upload,
  FolderOpen,
  FileCode2,
  Trash2,
  Download,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { t } from '../lib/i18n.ts';
import { apiFetch } from '../lib/api.ts';
import type {
  CertificateRecord,
  CodeWorkspaceFile,
  CodeWorkspaceProject,
  Course,
  Lesson,
  LessonExamQuestion,
  LessonExamSubmission,
  LessonFileSubmission,
  LessonSubmittedFile,
} from '../types.ts';
import { CodePlayground } from '../components/CodePlayground.tsx';
import { CertificateModal } from '../components/CertificateModal.tsx';
import {
  SAFE_BINARY_DATA_URL_RE,
  inferLanguageFromFilename,
  isTextCodeFilename,
  sanitizeClientFilename,
  triggerSubmittedFileDownload,
} from '../utils/codeWorkspaceRunner.ts';

interface CoursePlayerPageProps {
  courseId: number;
}

interface LessonWithLock extends Lesson {
  is_locked?: boolean;
}

function getYoutubeEmbed(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}?rel=0`;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts[0] === 'embed' && parts[1]) return `https://www.youtube.com/embed/${parts[1]}?rel=0`;
      if (parts[0] === 'shorts' && parts[1]) return `https://www.youtube.com/embed/${parts[1]}?rel=0`;
      if (parts[0] === 'live' && parts[1]) return `https://www.youtube.com/embed/${parts[1]}?rel=0`;
    }
    if (host.includes('youtu.be')) {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id) return `https://www.youtube.com/embed/${id}?rel=0`;
    }
    if (host.includes('vimeo.com')) {
      const id = parsed.pathname.split('/').filter(Boolean).pop();
      if (id) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

function isSafeAttachmentUrl(val?: string): boolean {
  if (!val) return false;
  return val.startsWith('data:') || val.startsWith('http://') || val.startsWith('https://');
}

export const CoursePlayerPage: React.FC<CoursePlayerPageProps> = ({ courseId }) => {
  const { lang, user, authLoading, navigate, notify } = useApp();
  const labels = t(lang);
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<LessonWithLock[]>([]);
  const [activeLessonId, setActiveLessonId] = useState<number | null>(null);
  const [activeCert, setActiveCert] = useState<CertificateRecord | null>(null);
  const [loading, setLoading] = useState(true);

  // Exam state per active lesson
  const [examAnswers, setExamAnswers] = useState<Record<string, number | string>>({});
  const [submittingExam, setSubmittingExam] = useState(false);
  const [retakingExam, setRetakingExam] = useState(false);

  // Student lesson file upload / submission state
  const [liveWorkspaceFiles, setLiveWorkspaceFiles] = useState<CodeWorkspaceFile[]>([]);
  const [stagedFiles, setStagedFiles] = useState<LessonSubmittedFile[]>([]);
  const [studentUploadNote, setStudentUploadNote] = useState('');
  const [submittingFiles, setSubmittingFiles] = useState(false);
  const [platformPickerOpen, setPlatformPickerOpen] = useState(false);
  const [playgroundProjects, setPlaygroundProjects] = useState<CodeWorkspaceProject[]>([]);
  const [loadingPlaygroundList, setLoadingPlaygroundList] = useState(false);

  const loadCourse = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ course: Course; lessons: LessonWithLock[] }>(`/api/courses/${courseId}`);
      const safeLessons = Array.isArray(data?.lessons) ? data.lessons : [];
      setCourse(data?.course || null);
      setLessons(safeLessons);
      if (safeLessons.length > 0 && !activeLessonId) {
        const firstUnlocked = safeLessons.find((l) => !l.is_locked) || safeLessons[0];
        setActiveLessonId(firstUnlocked.id);
      }
    } catch (err: any) {
      notify(err.message || 'Failed to load course', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCourse();
  }, [courseId, user?.id]);

  const activeLesson = lessons.find((l) => l.id === activeLessonId) || lessons[0] || null;

  useEffect(() => {
    setRetakingExam(false);
    setExamAnswers(activeLesson?.exam_submission?.answers || {});
    setStagedFiles(activeLesson?.student_file_submission?.files || []);
    setStudentUploadNote(activeLesson?.student_file_submission?.student_note || '');
    setPlatformPickerOpen(false);
  }, [activeLesson?.id]);

  const completedCount = lessons.filter((l) => l.completed).length;
  const progressPct = lessons.length > 0 ? Math.round((completedCount / lessons.length) * 100) : 0;

  const handleToggleComplete = async (lesson: LessonWithLock) => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const next = !lesson.completed;
      await apiFetch(`/api/lessons/${lesson.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ completed: next }),
      });
      setLessons((prev) => prev.map((l) => (l.id === lesson.id ? { ...l, completed: next } : l)));
      await loadCourse();
      notify(
        next
          ? lang === 'ar'
            ? 'تم تسجيل إتمام الدرس'
            : 'Lesson marked as complete'
          : lang === 'ar'
            ? 'تم إلغاء تحديد الإتمام'
            : 'Completion removed',
        'success'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleCodeRun = async (lesson: LessonWithLock, code: string) => {
    if (!user || lesson.is_locked) return;
    try {
      await apiFetch(`/api/lessons/${lesson.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ last_code: code, ran_code: true }),
      });
    } catch {
      // ignore silent background save error
    }
  };

  const handleSubmitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson) return;
    if (!user) {
      navigate('/login');
      return;
    }
    setSubmittingExam(true);
    try {
      const res = await apiFetch<{ submission: LessonExamSubmission; exam_questions: LessonExamQuestion[] }>(
        `/api/lessons/${activeLesson.id}/exam/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers: examAnswers }),
        }
      );
      setLessons((prev) =>
        prev.map((l) =>
          l.id === activeLesson.id
            ? { ...l, exam_submission: res.submission, exam_questions: res.exam_questions }
            : l
        )
      );
      setRetakingExam(false);
      await loadCourse();
      notify(
        lang === 'ar' ? 'تم تسليم الامتحان وحفظ النتيجة بنجاح' : 'Exam submitted successfully',
        'success'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSubmittingExam(false);
    }
  };

  const handleClaimCertificate = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiFetch<{ certificate: CertificateRecord }>(`/api/courses/${courseId}/certificate`, {
        method: 'POST',
      });
      setActiveCert(res.certificate);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const mergeStagedFiles = (incoming: LessonSubmittedFile[]) => {
    setStagedFiles((prev) => {
      const next = [...prev];
      for (const f of incoming) {
        if (next.length >= 20 && !next.some((x) => x.name.toLowerCase() === f.name.toLowerCase())) {
          break;
        }
        const idx = next.findIndex((x) => x.name.toLowerCase() === f.name.toLowerCase());
        if (idx >= 0) next[idx] = f;
        else next.push(f);
      }
      return next;
    });
  };

  const handleAttachCurrentWorkspace = () => {
    if (liveWorkspaceFiles.length === 0) {
      notify(lang === 'ar' ? 'لا توجد ملفات في محرر الدرس حالياً' : 'No files in current lesson editor', 'error');
      return;
    }
    mergeStagedFiles(
      liveWorkspaceFiles.map((f) => ({
        name: f.name,
        language: f.language,
        source: 'platform' as const,
        content: f.content,
        size_bytes: (f.content || '').length,
      }))
    );
    notify(
      lang === 'ar'
        ? `تم إرفاق ${liveWorkspaceFiles.length} ملف من محرر الدرس`
        : `Attached ${liveWorkspaceFiles.length} file(s) from lesson editor`,
      'success'
    );
  };

  const handleTogglePlatformPicker = async () => {
    const nextOpen = !platformPickerOpen;
    setPlatformPickerOpen(nextOpen);
    if (nextOpen && playgroundProjects.length === 0 && user) {
      setLoadingPlaygroundList(true);
      try {
        const res = await apiFetch<{ workspaces: CodeWorkspaceProject[] }>('/api/student/code-workspaces?scope=playground');
        setPlaygroundProjects(Array.isArray(res?.workspaces) ? res.workspaces : []);
      } catch {
        setPlaygroundProjects([]);
      } finally {
        setLoadingPlaygroundList(false);
      }
    }
  };

  const handleUploadFilesFromDevice = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) return;

    const added: LessonSubmittedFile[] = [];
    for (const file of picked.slice(0, 15)) {
      const cleanName = sanitizeClientFilename(file.name) || file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      if (!cleanName) continue;

      if (isTextCodeFilename(cleanName)) {
        if (file.size > 500_000) {
          notify(
            lang === 'ar' ? `الملف "${file.name}" يتجاوز 500 كيلوبايت` : `File "${file.name}" exceeds 500KB`,
            'error'
          );
          continue;
        }
        const text = await file.text();
        added.push({
          name: cleanName,
          language: inferLanguageFromFilename(cleanName),
          source: 'device',
          content: text,
          size_bytes: text.length,
        });
      } else {
        if (file.size > 3_200_000) {
          notify(
            lang === 'ar' ? `حجم الملف "${file.name}" يتجاوز 3.2 ميجابايت` : `File "${file.name}" exceeds 3.2MB`,
            'error'
          );
          continue;
        }
        const dataUrl = await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        });
        if (!dataUrl || !SAFE_BINARY_DATA_URL_RE.test(dataUrl)) {
          notify(
            lang === 'ar'
              ? `نوع الملف "${file.name}" غير مدعوم. المسموح: ملفات الكود والنصوص أو PDF, ZIP, DOC/DOCX, PNG/JPG/WebP`
              : `Unsupported file "${file.name}". Allowed: code/text files or PDF, ZIP, DOC/DOCX, PNG/JPG/WebP`,
            'error'
          );
          continue;
        }
        added.push({
          name: cleanName,
          language: 'text',
          source: 'device',
          data_url: dataUrl,
          mime_type: file.type || 'application/octet-stream',
          size_bytes: file.size,
        });
      }
    }

    if (added.length > 0) {
      mergeStagedFiles(added);
      notify(
        lang === 'ar' ? `تم تجهيز ${added.length} ملف من جهازك للإرسال` : `Added ${added.length} file(s) from device`,
        'success'
      );
    }
  };

  const handleSubmitLessonFiles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson || !user) return;
    if (stagedFiles.length === 0) {
      notify(lang === 'ar' ? 'أرفق ملفاً واحداً على الأقل قبل التسليم' : 'Attach at least one file before submitting', 'error');
      return;
    }
    setSubmittingFiles(true);
    try {
      const res = await apiFetch<{ submission: LessonFileSubmission }>(
        `/api/lessons/${activeLesson.id}/file-submission`,
        {
          method: 'POST',
          body: JSON.stringify({
            files: stagedFiles,
            student_note: studentUploadNote,
          }),
        }
      );
      setLessons((prev) =>
        prev.map((l) => (l.id === activeLesson.id ? { ...l, student_file_submission: res.submission } : l))
      );
      notify(
        lang === 'ar' ? 'تم رفع وتسليم ملفاتك للمعلم بنجاح' : 'Your files were submitted successfully',
        'success'
      );
    } catch (err: any) {
      notify(err.message || 'Failed to submit files', 'error');
    } finally {
      setSubmittingFiles(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="h-96 rounded-2xl bg-slate-100 dark:bg-slate-900 animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {lang === 'ar'
              ? 'الدخول إلى الدورات متاح للطلبة المسجلين فقط'
              : 'Sign In Required to Enter Courses'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {lang === 'ar'
              ? 'سجّل دخولك أو أنشئ حساب طالب جديد للوصول إلى الدروس ومحتوى الدورة.'
              : 'Please sign in or create a student account to access course lessons and exercises.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate(`/login?next=/course/${courseId}`)}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              {labels.signIn}
            </button>
            <button
              type="button"
              onClick={() => navigate(`/register?next=/course/${courseId}`)}
              className="px-6 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {labels.register}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <p className="text-slate-600 dark:text-slate-400">
          {lang === 'ar' ? 'لم يتم العثور على الدورة.' : 'Course not found.'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/courses')}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold"
        >
          {labels.backToCourses}
        </button>
      </div>
    );
  }

  const courseTitle = lang === 'ar' ? course.title_ar : course.title_en;
  const lessonTitle = activeLesson ? (lang === 'ar' ? activeLesson.title_ar : activeLesson.title_en) : '';
  const lessonContent = activeLesson ? (lang === 'ar' ? activeLesson.content_ar : activeLesson.content_en) : '';
  const embedUrl = activeLesson?.video_url ? getYoutubeEmbed(activeLesson.video_url) : null;
  const examQuestions = activeLesson?.exam_questions || [];
  const submission = activeLesson?.exam_submission || null;
  const showResultView = Boolean(submission) && !retakingExam;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Course Breadcrumb & Progress Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate('/courses')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <BackIcon className="w-3.5 h-3.5" />
            <span>{labels.backToCourses}</span>
          </button>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">{courseTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0">
          {user && lessons.length > 0 && progressPct === 100 && (course.has_certificate !== false || course.certificate_status?.already_claimed) && (
            course.certificate_status && !course.certificate_status.eligible && !course.certificate_status.already_claimed ? (
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                {course.certificate_status.reason === 'pending_grading'
                  ? lang === 'ar'
                    ? 'بانتظار تصحيح الأسئلة المقالية لاستخراج الشهادة'
                    : 'Awaiting essay grading for certificate'
                  : lang === 'ar'
                    ? `يلزم ${course.certificate_status.min_exam_score_pct}% في الاختبارات للشهادة (درجتك ${course.certificate_status.score_pct}%)`
                    : `Requires ${course.certificate_status.min_exam_score_pct}% exam score (yours: ${course.certificate_status.score_pct}%)`}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleClaimCertificate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>
                  {course.certificate_status?.already_claimed
                    ? lang === 'ar' ? 'عرض الشهادة' : 'View Certificate'
                    : lang === 'ar' ? 'استخراج الشهادة' : 'Claim Certificate'}
                </span>
              </button>
            )
          )}
          {!course.is_free && !course.is_enrolled && (
            <button
              type="button"
              onClick={() => navigate(user ? `/checkout/${course.id}` : '/login')}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {course.pending_payment ? labels.pendingApproval : `${labels.buyCourse} (${course.effective_price ?? course.price} ${labels.egp})`}
            </button>
          )}
          <div className="min-w-[150px]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1 tabular-nums">
              <span>{lang === 'ar' ? 'نسبة الإنجاز' : 'Progress'}</span>
              <span className="font-semibold text-slate-900 dark:text-white">{progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div className="h-full bg-blue-600 transition-all duration-300" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Curriculum Sidebar */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-2">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white flex items-center justify-between">
              <span>{lang === 'ar' ? 'محتوى الدورة التدريجي' : 'Course Curriculum'}</span>
              <span className="text-xs font-normal text-slate-500 tabular-nums">
                {completedCount}/{lessons.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {lessons.map((lesson, idx) => {
                const isSelected = activeLesson?.id === lesson.id;
                const lTitle = lang === 'ar' ? lesson.title_ar : lesson.title_en;
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => setActiveLessonId(lesson.id)}
                    className={`w-full text-start p-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {lesson.is_locked ? (
                        <Lock className="w-4 h-4 text-slate-400" />
                      ) : lesson.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className={`text-xs font-semibold leading-snug ${isSelected ? 'text-blue-700 dark:text-blue-300' : 'text-slate-900 dark:text-slate-100'}`}>
                        {`${String(idx + 1).padStart(2, '0')}. ${lTitle}`}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {lesson.duration_minutes}m
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase font-mono">{lesson.code_language}</span>
                        {lesson.is_free_preview && !course.is_free && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              {lang === 'ar' ? 'معاينة مجانية' : 'Free Preview'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Lesson Content + Video + Attachment + Exam + Interactive Code Editor */}
        <main className="lg:col-span-8 xl:col-span-9 space-y-6">
          {!activeLesson ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-slate-500">
              {lang === 'ar' ? 'لم تُضف دروس لهذه الدورة بعد.' : 'No lessons added to this course yet.'}
            </div>
          ) : activeLesson.is_locked ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-4">
              <Lock className="w-10 h-10 mx-auto text-slate-400" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{lessonTitle}</h2>
              {activeLesson.lock_reason === 'previous_lesson' ? (
                <>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                    {lang === 'ar'
                      ? 'يرجى إتمام الدرس السابق أولاً لفتح هذا الدرس تدريجياً.'
                      : 'Complete the previous lesson first to unlock this lesson sequentially.'}
                  </p>
                  {(() => {
                    const idx = lessons.findIndex((l) => l.id === activeLesson.id);
                    const prev = idx > 0 ? lessons[idx - 1] : null;
                    return prev ? (
                      <button
                        type="button"
                        onClick={() => setActiveLessonId(prev.id)}
                        className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                      >
                        {lang === 'ar' ? 'الانتقال إلى الدرس السابق' : 'Go to Previous Lesson'}
                      </button>
                    ) : null;
                  })()}
                </>
              ) : activeLesson.lock_reason === 'scheduled_day' ? (
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto tabular-nums">
                  {lang === 'ar'
                    ? `سيُفتح هذا الدرس تلقائياً خلال ${activeLesson.unlock_in_days || 1} يوم من تاريخ اشتراكك في الدورة.`
                    : `This lesson unlocks automatically in ${activeLesson.unlock_in_days || 1} day(s) after enrollment.`}
                </p>
              ) : (
                <>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">{labels.lockedLesson}</p>
                  <button
                    type="button"
                    onClick={() => navigate(user ? `/checkout/${course.id}` : '/login')}
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                  >
                    {course.pending_payment ? labels.pendingApproval : `${labels.buyCourse} (${course.effective_price ?? course.price} ${labels.egp})`}
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Video Area (supports YouTube/Vimeo embed, direct video URL, or structured interactive lesson banner) */}
              {activeLesson.video_url ? (
                <div className="aspect-video rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950">
                  {embedUrl ? (
                    <iframe
                      title={lessonTitle}
                      src={embedUrl}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <video src={activeLesson.video_url} controls className="w-full h-full" />
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-white p-6 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0">
                      <PlayCircle className="w-6 h-6 text-blue-400" />
                    </div>
                    <div>
                      <div className="text-xs text-blue-300 font-medium">
                        {lang === 'ar' ? 'درس تفاعلي تطبيقي' : 'Interactive Hands-On Lesson'}
                      </div>
                      <h2 className="text-lg font-bold">{lessonTitle}</h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleComplete(activeLesson)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeLesson.completed
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{activeLesson.completed ? labels.completed : labels.markComplete}</span>
                  </button>
                </div>
              )}

              {/* Lesson Notes + Downloadable File Attachment */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{labels.lessonNotes}</h3>
                  {activeLesson.video_url && (
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(activeLesson)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        activeLesson.completed
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{activeLesson.completed ? labels.completed : labels.markComplete}</span>
                    </button>
                  )}
                </div>
                {lessonContent && (
                  <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {lessonContent}
                  </p>
                )}

                {isSafeAttachmentUrl(activeLesson.attachment_data) && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                      <FileDown className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="font-semibold">
                        {activeLesson.attachment_name || (lang === 'ar' ? 'ملف الدرس المرفق' : 'Lesson Attachment')}
                      </span>
                    </div>
                    <a
                      href={activeLesson.attachment_data}
                      download={activeLesson.attachment_data?.startsWith('data:') ? activeLesson.attachment_name || 'lesson-file' : undefined}
                      target={activeLesson.attachment_data?.startsWith('http') ? '_blank' : undefined}
                      rel={activeLesson.attachment_data?.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'تنزيل الملف' : 'Download File'}</span>
                    </a>
                  </div>
                )}
              </div>

              {/* Interactive Lesson Exam (MCQ & Essay) */}
              {examQuestions.length > 0 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <CheckSquare className="w-5 h-5 text-blue-600" />
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {lang === 'ar' ? 'امتحان الدرس (اختياري ومقالي)' : 'Lesson Exam (MCQ & Essay)'}
                        </h3>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {examQuestions.length} {lang === 'ar' ? 'أسئلة' : 'questions'} ·{' '}
                          {examQuestions.reduce((sum, q) => sum + (q.points || 1), 0)} {lang === 'ar' ? 'درجة إجمالية' : 'total pts'}
                        </p>
                      </div>
                    </div>

                    {showResultView && (
                      <button
                        type="button"
                        onClick={() => setRetakingExam(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'إعادة حل الامتحان' : 'Retake Exam'}</span>
                      </button>
                    )}
                  </div>

                  {showResultView && submission ? (
                    <div className="space-y-4">
                      {/* Score Summary */}
                      <div className="p-4 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {lang === 'ar' ? 'تم تسليم إجاباتك' : 'Your Submission'}
                          </div>
                          {submission.admin_feedback && (
                            <p className="text-xs text-slate-700 dark:text-slate-300">
                              {lang === 'ar' ? 'ملاحظة المعلم:' : 'Teacher Feedback:'} {submission.admin_feedback}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
                          {submission.mcq_total > 0 && (
                            <span className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300">
                              {lang === 'ar' ? 'درجة الاختياري:' : 'MCQ Score:'} {submission.mcq_score} / {submission.mcq_total}
                            </span>
                          )}
                          {submission.essay_total > 0 && (
                            <span className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300">
                              {submission.status === 'graded'
                                ? `${lang === 'ar' ? 'درجة المقالي:' : 'Essay Score:'} ${submission.essay_score ?? 0} / ${submission.essay_total}`
                                : lang === 'ar'
                                  ? 'المقالي بانتظار تصحيح المعلم'
                                  : 'Essay pending teacher grading'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Per-Question Review */}
                      <div className="space-y-3">
                        {(examQuestions || []).map((q, qIdx) => {
                          const qKey = String(q.id || q.order_index);
                          const chosen = submission.answers[qKey];
                          const prompt = lang === 'ar' ? q.prompt_ar : (q.prompt_en || q.prompt_ar);
                          return (
                            <div key={qKey} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                                <span>{qIdx + 1}. {prompt}</span>
                                <span className="text-xs text-slate-500 tabular-nums">{q.points} {lang === 'ar' ? 'د' : 'pts'}</span>
                              </div>
                              {q.question_type === 'mcq' ? (
                                <div className="space-y-1.5">
                                  {(q.options || []).map((opt, optIdx) => {
                                    const isChosen = Number(chosen) === optIdx;
                                    const isCorrect = q.correct_option_index === optIdx;
                                    return (
                                      <div
                                        key={optIdx}
                                        className={`px-3 py-2 rounded-lg text-xs border ${
                                          isCorrect
                                            ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold'
                                            : isChosen
                                              ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                                        }`}
                                      >
                                        {opt} {isChosen ? (lang === 'ar' ? ' (اختيارك)' : ' (Your choice)') : ''}
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="space-y-2 text-xs">
                                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                                    {String(chosen || (lang === 'ar' ? 'لم تتم الإجابة' : 'No answer'))}
                                  </div>
                                  {q.model_answer && (
                                    <div className="p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300">
                                      <span className="font-bold">{lang === 'ar' ? 'الإجابة النموذجية: ' : 'Model Answer: '}</span>
                                      {q.model_answer}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitExam} className="space-y-4">
                      {(examQuestions || []).map((q, qIdx) => {
                        const qKey = String(q.id || q.order_index);
                        const prompt = lang === 'ar' ? q.prompt_ar : (q.prompt_en || q.prompt_ar);
                        return (
                          <div key={qKey} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                            <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                              <span>{qIdx + 1}. {prompt}</span>
                              <span className="text-xs text-slate-500 tabular-nums shrink-0">
                                {q.question_type === 'mcq' ? (lang === 'ar' ? 'اختياري' : 'MCQ') : (lang === 'ar' ? 'مقالي' : 'Essay')} · {q.points} {lang === 'ar' ? 'د' : 'pts'}
                              </span>
                            </div>

                            {q.question_type === 'mcq' ? (
                              <div className="space-y-1.5">
                                {(q.options || []).map((opt, optIdx) => (
                                  <label
                                    key={optIdx}
                                    className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs sm:text-sm text-slate-800 dark:text-slate-200 cursor-pointer"
                                  >
                                    <input
                                      type="radio"
                                      name={`exam_q_${qKey}`}
                                      checked={Number(examAnswers[qKey]) === optIdx}
                                      onChange={() => setExamAnswers((prev) => ({ ...prev, [qKey]: optIdx }))}
                                    />
                                    <span>{opt}</span>
                                  </label>
                                ))}
                              </div>
                            ) : (
                              <textarea
                                rows={3}
                                value={String(examAnswers[qKey] ?? '')}
                                onChange={(e) => setExamAnswers((prev) => ({ ...prev, [qKey]: e.target.value }))}
                                placeholder={lang === 'ar' ? 'اكتب إجابتك المقالية هنا...' : 'Write your essay answer here...'}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            )}
                          </div>
                        );
                      })}

                      <div className="flex items-center gap-3">
                        <button
                          type="submit"
                          disabled={submittingExam}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                        >
                          <Send className="w-4 h-4" />
                          <span>{submittingExam ? '...' : (lang === 'ar' ? 'تسليم إجابات الامتحان' : 'Submit Exam')}</span>
                        </button>
                        {retakingExam && (
                          <button
                            type="button"
                            onClick={() => setRetakingExam(false)}
                            className="px-3 py-2 text-xs text-slate-500 cursor-pointer"
                          >
                            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                          </button>
                        )}
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Strictly LTR Interactive Code Playground */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{labels.codePlayground}</h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar' ? 'المحرر يعمل دائماً من اليسار لليمين (LTR)' : 'Editor is strictly LTR for clean coding'}
                  </span>
                </div>
                <CodePlayground
                  workspaceScope="lesson"
                  lessonId={activeLesson.id}
                  initialCode={activeLesson.last_code ?? activeLesson.starter_code}
                  language={activeLesson.code_language}
                  onCodeRun={(code) => handleCodeRun(activeLesson, code)}
                  onWorkspaceFilesChange={(files) => setLiveWorkspaceFiles(files)}
                  heightClass="h-[430px]"
                />
              </div>

              {/* Per-Lesson Student File Upload & Submission (Platform Workspace + Local Device) */}
              {activeLesson.allow_student_upload && (
                <form
                  onSubmit={handleSubmitLessonFiles}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-start gap-2.5">
                      <Upload className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {lang === 'ar' ? 'رفع وتسليم ملفات الدرس' : 'Submit Lesson Files'}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {lang === 'ar'
                            ? 'يمكنك إرفاق ملفاتك مباشرة من محرر المنصة أو رفع ملفات من جهازك.'
                            : 'Attach files directly from the platform workspace or upload files from your computer.'}
                        </p>
                      </div>
                    </div>

                    {activeLesson.student_file_submission && (
                      <div className="text-xs font-semibold tabular-nums">
                        {activeLesson.student_file_submission.status === 'reviewed' ? (
                          <span className="text-blue-600 dark:text-blue-400">
                            {lang === 'ar' ? 'تمت المراجعة من المعلم' : 'Reviewed by Teacher'}
                          </span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {lang === 'ar' ? 'تم التسليم' : 'Submitted'}
                          </span>
                        )}
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-500">
                          {activeLesson.student_file_submission.submitted_at?.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {(activeLesson.upload_instructions_ar || activeLesson.upload_instructions_en) && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                      {lang === 'ar'
                        ? activeLesson.upload_instructions_ar || activeLesson.upload_instructions_en
                        : activeLesson.upload_instructions_en || activeLesson.upload_instructions_ar}
                    </div>
                  )}

                  {activeLesson.student_file_submission?.admin_feedback && (
                    <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
                      <span className="font-bold">{lang === 'ar' ? 'ملاحظة المعلم: ' : 'Teacher Feedback: '}</span>
                      {activeLesson.student_file_submission.admin_feedback}
                    </div>
                  )}

                  {/* Source Action Controls */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleAttachCurrentWorkspace}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar'
                          ? `إرفاق ملفات محرر الدرس (${liveWorkspaceFiles.length})`
                          : `Attach Lesson Editor Files (${liveWorkspaceFiles.length})`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleTogglePlatformPicker}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{lang === 'ar' ? 'استيراد من مشاريعي بالمنصة' : 'Import from My Platform Projects'}</span>
                    </button>

                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'رفع ملفات من جهازك' : 'Upload from Computer'}</span>
                      <input
                        type="file"
                        multiple
                        accept=".cpp,.cc,.cxx,.c,.ino,.h,.hpp,.hh,.hxx,.py,.pyw,.js,.mjs,.ts,.tsx,.jsx,.html,.htm,.css,.scss,.json,.txt,.md,.csv,.xml,.svg,.yaml,.yml,.sql,.pdf,.zip,.doc,.docx,.png,.jpg,.jpeg,.webp"
                        onChange={handleUploadFilesFromDevice}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {/* Platform Projects & Current Editor File Picker */}
                  {platformPickerOpen && (
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                        <span>{lang === 'ar' ? 'اختر ملفات من مشاريعك المحفوظة على المنصة' : 'Select Files from Saved Platform Projects'}</span>
                        <button
                          type="button"
                          onClick={() => setPlatformPickerOpen(false)}
                          className="text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                        >
                          {lang === 'ar' ? 'إغلاق' : 'Close'}
                        </button>
                      </div>

                      {loadingPlaygroundList ? (
                        <div className="h-16 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
                      ) : (
                        <div className="space-y-2.5 max-h-60 overflow-y-auto">
                          {liveWorkspaceFiles.length > 0 && (
                            <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                {lang === 'ar' ? 'ملفات محرر الدرس الحالي' : 'Current Lesson Editor'}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {liveWorkspaceFiles.map((wf) => (
                                  <button
                                    key={`cur_${wf.name}`}
                                    type="button"
                                    onClick={() =>
                                      mergeStagedFiles([
                                        {
                                          name: wf.name,
                                          language: wf.language,
                                          source: 'platform',
                                          content: wf.content,
                                          size_bytes: (wf.content || '').length,
                                        },
                                      ])
                                    }
                                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-xs font-mono text-slate-800 dark:text-slate-200 cursor-pointer"
                                  >
                                    + {wf.name}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {playgroundProjects.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              {lang === 'ar'
                                ? 'لا توجد مشاريع إضافية محفوظة في محرر الأكواد العام بعد.'
                                : 'No extra saved Playground projects found yet.'}
                            </p>
                          ) : (
                            playgroundProjects.map((proj) => (
                              <div
                                key={proj.project_key}
                                className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-bold text-slate-900 dark:text-white">{proj.title}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      mergeStagedFiles(
                                        proj.files.map((wf) => ({
                                          name: wf.name,
                                          language: wf.language,
                                          source: 'platform',
                                          content: wf.content,
                                          size_bytes: (wf.content || '').length,
                                        }))
                                      )
                                    }
                                    className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                                  >
                                    {lang === 'ar' ? 'إرفاق المشروع بالكامل' : 'Attach Entire Project'}
                                  </button>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {proj.files.map((wf) => (
                                    <button
                                      key={`${proj.project_key}_${wf.name}`}
                                      type="button"
                                      onClick={() =>
                                        mergeStagedFiles([
                                          {
                                            name: wf.name,
                                            language: wf.language,
                                            source: 'platform',
                                            content: wf.content,
                                            size_bytes: (wf.content || '').length,
                                          },
                                        ])
                                      }
                                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-xs font-mono text-slate-800 dark:text-slate-200 cursor-pointer"
                                    >
                                      + {wf.name}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Staged / Submitted Files List */}
                  {stagedFiles.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'ar'
                        ? 'لم تُرفق ملفات بعد — اختر ملفات من محرر المنصة أو ارفعها من جهازك.'
                        : 'No files attached yet — attach from workspace or upload from your computer.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      {stagedFiles.map((f) => {
                        const bytes = f.size_bytes ?? (f.data_url ? f.data_url.length : (f.content || '').length);
                        return (
                          <div
                            key={f.name}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white dark:bg-slate-900"
                          >
                            <div className="min-w-0 flex items-center gap-2.5">
                              <FileCode2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                              <div className="min-w-0">
                                <div className="font-mono font-semibold text-slate-900 dark:text-white truncate" dir="ltr">
                                  {f.name}
                                </div>
                                <div className="text-[11px] text-slate-500 tabular-nums flex items-center gap-1.5">
                                  <span>{f.source === 'platform' ? (lang === 'ar' ? 'من المنصة' : 'Platform') : (lang === 'ar' ? 'من الجهاز' : 'Device')}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => triggerSubmittedFileDownload(f)}
                                title={lang === 'ar' ? 'تنزيل' : 'Download'}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setStagedFiles((prev) => prev.filter((x) => x.name !== f.name))}
                                title={lang === 'ar' ? 'إزالة' : 'Remove'}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={studentUploadNote}
                      onChange={(e) => setStudentUploadNote(e.target.value)}
                      placeholder={lang === 'ar' ? 'ملاحظة للمعلم حول الملفات المرفوعة (اختياري)...' : 'Optional note for the instructor...'}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {lang === 'ar'
                          ? `الملفات الجاهزة للتسليم: ${stagedFiles.length} / 20`
                          : `Files staged: ${stagedFiles.length} / 20`}
                      </span>
                      <button
                        type="submit"
                        disabled={submittingFiles || stagedFiles.length === 0}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {submittingFiles
                            ? '...'
                            : activeLesson.student_file_submission
                              ? lang === 'ar' ? 'تحديث الملفات المسلمة' : 'Update Submitted Files'
                              : lang === 'ar' ? 'تسليم الملفات للمعلم' : 'Submit Files to Teacher'}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </>
          )}
        </main>
      </div>
      {activeCert && <CertificateModal certificate={activeCert} onClose={() => setActiveCert(null)} />}
    </div>
  );
};
