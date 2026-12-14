import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Eye,
  EyeOff,
  Key,
  Ban,
  CheckCircle,
  Trash2,
  Gift,
  XCircle,
  BarChart3,
  RotateCcw,
  UserCheck,
  UserX,
  MessageSquarePlus,
  Bell,
  Send,
  MessageSquare,
  FolderOpen,
  Download,
  Package,
  FileCode2,
  Copy,
  Check,
  X,
  Code2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { t } from '../../lib/i18n.ts';
import { apiFetch } from '../../lib/api.ts';
import type {
  AdminStudentRecord,
  CodeLanguage,
  CodeWorkspaceProject,
  Course,
  LessonFileSubmission,
  LessonSubmittedFile,
  PasswordResetRequest,
  SentStudentNotificationBatch,
} from '../../types.ts';
import {
  downloadFilesAsZip,
  downloadSubmittedFilesAsZip,
  getExtensionForLanguage,
  isSafePreviewImageUrl,
  triggerSingleFileDownload,
  triggerSubmittedFileDownload,
} from '../../utils/codeWorkspaceRunner.ts';

interface StudentFilesResponse {
  student: { id: number; full_name: string; email: string; phone: string };
  workspaces: CodeWorkspaceProject[];
  lesson_submissions: LessonFileSubmission[];
  lesson_progress_codes: {
    lesson_id: number;
    course_id: number;
    last_code: string;
    code_runs: number;
    updated_at: string;
    lesson_title_ar: string;
    lesson_title_en: string;
    code_language: string;
    course_title_ar: string;
    course_title_en: string;
  }[];
}

interface StudentsManagerProps {
  onOpenStudentChat?: (studentId: number) => void;
}

export const StudentsManager: React.FC<StudentsManagerProps> = ({ onOpenStudentChat }) => {
  const { lang, notify } = useApp();
  const labels = t(lang);

  const [students, setStudents] = useState<AdminStudentRecord[]>([]);
  const [pendingStudents, setPendingStudents] = useState<AdminStudentRecord[]>([]);
  const [deletedStudents, setDeletedStudents] = useState<AdminStudentRecord[]>([]);
  const [viewMode, setViewMode] = useState<'active' | 'pending' | 'deleted'>('active');
  const [confirmPermId, setConfirmPermId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminStudentRecord | null>(null);
  const [deleteNoteInput, setDeleteNoteInput] = useState('');
  const [editNoteTarget, setEditNoteTarget] = useState<AdminStudentRecord | null>(null);
  const [editNoteInput, setEditNoteInput] = useState('');
  const [courses, setCourses] = useState<Course[]>([]);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  const [resetPwdMap, setResetPwdMap] = useState<Record<number, string>>({});
  const [canViewPasswords, setCanViewPasswords] = useState(false);
  const [search, setSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<Set<number>>(new Set());

  // Add Student Modal/Panel
  const [addOpen, setAddOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [birthDate, setBirthDate] = useState('2009-06-15');
  const [phone, setPhone] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [eduSys, setEduSys] = useState<'thanawiya' | 'baccalaureate'>('thanawiya');
  const [acadYear, setAcadYear] = useState<'1' | '2' | '3'>('1');

  // Password Reset Inline Modal
  const [pwdTarget, setPwdTarget] = useState<AdminStudentRecord | null>(null);
  const [newPwd, setNewPwd] = useState('');

  // Performance & Course Gift/Revoke Modal
  const [perfTarget, setPerfTarget] = useState<AdminStudentRecord | null>(null);

  // Send Notification to Students Modal & History
  const [sentBatches, setSentBatches] = useState<SentStudentNotificationBatch[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifTargetType, setNotifTargetType] = useState<'student' | 'all' | 'year' | 'course'>('all');
  const [notifStudentId, setNotifStudentId] = useState<string>('');
  const [notifYear, setNotifYear] = useState<'1' | '2' | '3'>('1');
  const [notifCourseId, setNotifCourseId] = useState<string>('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifSending, setNotifSending] = useState(false);
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);

  // Student Files Inspection Modal
  const [filesTarget, setFilesTarget] = useState<AdminStudentRecord | null>(null);
  const [studentFilesData, setStudentFilesData] = useState<StudentFilesResponse | null>(null);
  const [studentFilesLoading, setStudentFilesLoading] = useState(false);
  const [filesTab, setFilesTab] = useState<'workspaces' | 'submissions' | 'lesson_codes'>('workspaces');
  const [selectedWsKey, setSelectedWsKey] = useState<string>('');
  const [selectedWsFileName, setSelectedWsFileName] = useState<string>('');
  const [previewSubFile, setPreviewSubFile] = useState<{ subId: number; file: LessonSubmittedFile } | null>(null);
  const [subFeedbackMap, setSubFeedbackMap] = useState<Record<number, string>>({});
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [stuRes, crsRes, reqRes, batchRes] = await Promise.all([
        apiFetch<{
          students: AdminStudentRecord[];
          pendingStudents?: AdminStudentRecord[];
          deletedStudents: AdminStudentRecord[];
          canViewPasswords: boolean;
        }>('/api/admin/students'),
        apiFetch<{ courses: Course[] }>('/api/admin/courses'),
        apiFetch<{ requests: PasswordResetRequest[] }>('/api/admin/reset-requests?role=student'),
        apiFetch<{ batches: SentStudentNotificationBatch[] }>('/api/admin/student-notifications'),
      ]);
      const safeStudents = Array.isArray(stuRes?.students) ? stuRes.students : [];
      const safePending = Array.isArray(stuRes?.pendingStudents) ? stuRes.pendingStudents : [];
      const safeDeleted = Array.isArray(stuRes?.deletedStudents) ? stuRes.deletedStudents : [];
      const safeCourses = Array.isArray(crsRes?.courses) ? crsRes.courses : [];
      setStudents(safeStudents);
      setPendingStudents(safePending);
      setDeletedStudents(safeDeleted);
      setCanViewPasswords(Boolean(stuRes?.canViewPasswords));
      setCourses(safeCourses);
      setResetRequests(Array.isArray(reqRes?.requests) ? reqRes.requests : []);
      setSentBatches(Array.isArray(batchRes?.batches) ? batchRes.batches : []);
      if (!notifStudentId && safeStudents.length > 0) {
        setNotifStudentId(String(safeStudents[0].id));
      }
      if (!notifCourseId && safeCourses.length > 0) {
        setNotifCourseId(String(safeCourses[0].id));
      }
      if (perfTarget) {
        const updated = safeStudents.find((s) => s.id === perfTarget.id) || null;
        setPerfTarget(updated);
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/students', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          birth_date: birthDate,
          phone,
          guardian_phone: guardianPhone,
          education_system: eduSys,
          academic_year: acadYear,
        }),
      });
      setAddOpen(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setPhone('');
      setGuardianPhone('');
      notify(lang === 'ar' ? 'تمت إضافة الطالب بنجاح' : 'Student added successfully', 'success');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleChangeStudentPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdTarget) return;
    try {
      await apiFetch(`/api/admin/students/${pwdTarget.id}/password`, {
        method: 'POST',
        body: JSON.stringify({ new_password: newPwd }),
      });
      notify(lang === 'ar' ? 'تم تغيير كلمة مرور الطالب' : 'Student password updated', 'success');
      setPwdTarget(null);
      setNewPwd('');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleToggleBlock = async (student: AdminStudentRecord) => {
    try {
      await apiFetch(`/api/admin/students/${student.id}/toggle-block`, { method: 'POST' });
      notify(
        student.is_blocked
          ? lang === 'ar' ? 'تم فك حظر الطالب' : 'Student unblocked'
          : lang === 'ar' ? 'تم حظر الطالب' : 'Student blocked',
        'success'
      );
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleConfirmDeleteStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/admin/students/${deleteTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ deletion_note: deleteNoteInput.trim() }),
      });
      notify(lang === 'ar' ? 'تم حذف الطالب نهائياً من قاعدة البيانات' : 'Student permanently deleted from database', 'success');
      setDeleteTarget(null);
      setDeleteNoteInput('');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleSaveDeletionNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editNoteTarget) return;
    try {
      await apiFetch(`/api/admin/students/${editNoteTarget.id}/deletion-note`, {
        method: 'PUT',
        body: JSON.stringify({ deletion_note: editNoteInput.trim() }),
      });
      notify(lang === 'ar' ? 'تم حفظ الملاحظة للطالب المحذوف' : 'Deletion note saved', 'success');
      setEditNoteTarget(null);
      setEditNoteInput('');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleApproveRejectStudent = async (student: AdminStudentRecord, action: 'approve' | 'reject') => {
    try {
      await apiFetch(`/api/admin/students/${student.id}/${action}`, { method: 'POST' });
      notify(
        action === 'approve'
          ? lang === 'ar' ? `تم قبول الطالب ${student.full_name}` : `Approved ${student.full_name}`
          : lang === 'ar' ? `تم رفض الطالب ${student.full_name}` : `Rejected ${student.full_name}`,
        'success'
      );
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleRestoreStudent = async (student: AdminStudentRecord) => {
    try {
      await apiFetch(`/api/admin/students/${student.id}/restore`, { method: 'POST' });
      notify(lang === 'ar' ? `تمت استعادة حساب ${student.full_name} بنجاح` : `Restored ${student.full_name}`, 'success');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handlePermanentDelete = async (student: AdminStudentRecord) => {
    try {
      await apiFetch(`/api/admin/students/${student.id}/permanent`, { method: 'DELETE' });
      setConfirmPermId(null);
      notify(lang === 'ar' ? 'تم حذف الحساب نهائياً' : 'Account permanently deleted', 'success');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleGrantCourse = async (userId: number, courseId: number, grantType: 'gift' | 'admin_grant') => {
    try {
      await apiFetch('/api/admin/enrollments/grant', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, course_id: courseId, grant_type: grantType }),
      });
      notify(
        grantType === 'gift'
          ? lang === 'ar' ? 'تم إهداء الدورة للطالب مجاناً' : 'Course gifted to student'
          : lang === 'ar' ? 'تم تفعيل الدورة للطالب' : 'Course granted to student',
        'success'
      );
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleRevokeCourse = async (userId: number, courseId: number) => {
    try {
      await apiFetch('/api/admin/enrollments/revoke', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, course_id: courseId }),
      });
      notify(lang === 'ar' ? 'تم سحب الدورة من الطالب' : 'Course revoked from student', 'success');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleResolveResetRequest = async (reqId: number) => {
    const pwd = (resetPwdMap[reqId] || '').trim();
    if (pwd.length < 4) {
      notify(lang === 'ar' ? 'أدخل كلمة مرور من 4 أحرف على الأقل' : 'Enter at least 4 characters', 'error');
      return;
    }
    try {
      await apiFetch(`/api/admin/reset-requests/${reqId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ new_password: pwd }),
      });
      notify(lang === 'ar' ? 'تم تحديث كلمة مرور الطالب بنجاح' : 'Student password reset successfully', 'success');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleDismissResetRequest = async (reqId: number) => {
    try {
      await apiFetch(`/api/admin/reset-requests/${reqId}/dismiss`, { method: 'POST' });
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const openNotifForStudent = (stu: AdminStudentRecord) => {
    setNotifTargetType('student');
    setNotifStudentId(String(stu.id));
    setNotifTitle('');
    setNotifBody('');
    setNotifOpen(true);
  };

  const handleSendStudentNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim()) {
      notify(lang === 'ar' ? 'اكتب عنوان الإشعار ونص الرسالة' : 'Enter notification title and message', 'error');
      return;
    }
    setNotifSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; sent_count: number }>('/api/admin/student-notifications', {
        method: 'POST',
        body: JSON.stringify({
          target_type: notifTargetType,
          student_id: notifTargetType === 'student' ? Number(notifStudentId) : undefined,
          academic_year: notifTargetType === 'year' ? notifYear : undefined,
          course_id: notifTargetType === 'course' ? Number(notifCourseId) : undefined,
          title: notifTitle.trim(),
          body: notifBody.trim(),
        }),
      });
      notify(
        lang === 'ar'
          ? `تم إرسال الإشعار بنجاح إلى ${res.sent_count} طالب`
          : `Notification sent to ${res.sent_count} student(s)`,
        'success'
      );
      setNotifOpen(false);
      setNotifTitle('');
      setNotifBody('');
      loadData();
    } catch (err: any) {
      notify(err.message || 'Failed to send notification', 'error');
    } finally {
      setNotifSending(false);
    }
  };

  const handleDeleteNotificationBatch = async (batchId: string) => {
    try {
      await apiFetch(`/api/admin/student-notifications/${encodeURIComponent(batchId)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteBatchId(null);
      notify(lang === 'ar' ? 'تم حذف الإشعار المرسل' : 'Sent notification deleted', 'success');
      loadData();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const openStudentFilesModal = async (stu: AdminStudentRecord) => {
    setFilesTarget(stu);
    setStudentFilesLoading(true);
    setPreviewSubFile(null);
    try {
      const data = await apiFetch<StudentFilesResponse>(`/api/admin/students/${stu.id}/files`);
      setStudentFilesData(data);
      const firstWs = data.workspaces?.[0];
      setSelectedWsKey(firstWs?.project_key || '');
      setSelectedWsFileName(firstWs?.entry_file || firstWs?.files?.[0]?.name || '');
      const fbMap: Record<number, string> = {};
      for (const s of data.lesson_submissions || []) {
        fbMap[s.id] = s.admin_feedback || '';
      }
      setSubFeedbackMap(fbMap);
      if ((data.lesson_submissions?.length || 0) > 0 && (data.workspaces?.length || 0) === 0) {
        setFilesTab('submissions');
      } else if ((data.workspaces?.length || 0) === 0 && (data.lesson_progress_codes?.length || 0) > 0) {
        setFilesTab('lesson_codes');
      } else {
        setFilesTab('workspaces');
      }
    } catch (err: any) {
      notify(err.message || 'Failed to load student files', 'error');
      setFilesTarget(null);
    } finally {
      setStudentFilesLoading(false);
    }
  };

  const handleSaveStudentSubReview = async (subId: number) => {
    if (!filesTarget) return;
    try {
      await apiFetch(`/api/admin/file-submissions/${subId}/review`, {
        method: 'POST',
        body: JSON.stringify({ admin_feedback: subFeedbackMap[subId] ?? '' }),
      });
      notify(lang === 'ar' ? 'تم حفظ المراجعة للطالب' : 'Review saved', 'success');
      openStudentFilesModal(filesTarget);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const activeList =
    (viewMode === 'deleted' ? deletedStudents : viewMode === 'pending' ? pendingStudents : students) || [];
  const filtered = activeList.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (s.full_name || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      (s.phone || '').includes(q) ||
      (s.guardian_phone || '').includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Pending Student Password Reset Requests */}
      {(resetRequests || []).length > 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-5 space-y-3">
          <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
            {lang === 'ar'
              ? `طلبات استعادة كلمة مرور الطلاب (${(resetRequests || []).length})`
              : `Student Password Reset Requests (${(resetRequests || []).length})`}
          </h3>
          <div className="space-y-2.5">
            {(resetRequests || []).map((reqItem) => (
              <div
                key={reqItem.id}
                className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-slate-900 dark:text-white">{reqItem.full_name}</div>
                  <div className="text-slate-500 tabular-nums">
                    {reqItem.email} · {reqItem.contact_phone || reqItem.phone || '-'}
                  </div>
                  {reqItem.note && <div className="text-slate-600 dark:text-slate-300">{reqItem.note}</div>}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    type="text"
                    dir="ltr"
                    value={resetPwdMap[reqItem.id] || ''}
                    onChange={(e) => setResetPwdMap((prev) => ({ ...prev, [reqItem.id]: e.target.value }))}
                    placeholder={lang === 'ar' ? 'كلمة المرور الجديدة...' : 'New password...'}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleResolveResetRequest(reqItem.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'ar' ? 'تعيين كلمة المرور' : 'Set Password'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissResetRequest(reqItem.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-500 cursor-pointer"
                  >
                    {lang === 'ar' ? 'تجاهل' : 'Dismiss'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Header & Search */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'إدارة الطلاب وكلمات المرور ومراقبة الأداء' : 'Students, Passwords & Performance Monitoring'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar'
                ? 'عرض بيانات الطلاب وأرقامهم، تغيير كلمات المرور، الحظر، ومراقبة التقدم وإهداء أو سحب الدورات.'
                : 'Inspect student records & phones, reset passwords, block/unblock, monitor progress, and gift or revoke courses.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNotifTargetType('all');
                setNotifTitle('');
                setNotifBody('');
                setNotifOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950 text-xs font-semibold cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إرسال إشعار للطلاب' : 'Send Notification'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAddOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إضافة طالب' : 'Add Student'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث بالاسم، البريد، أو رقم الهاتف...' : 'Search by name, email, or phone...'}
              className="w-full ps-10 pe-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('active')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                viewMode === 'active'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lang === 'ar' ? `الطلاب النشطون (${(students || []).length})` : `Active (${(students || []).length})`}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pending')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                viewMode === 'pending'
                  ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lang === 'ar' ? `بانتظار الموافقة (${(pendingStudents || []).length})` : `Pending (${(pendingStudents || []).length})`}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('deleted')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                viewMode === 'deleted'
                  ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lang === 'ar' ? `محذوفون (${(deletedStudents || []).length})` : `Deleted (${(deletedStudents || []).length})`}
            </button>
          </div>
        </div>

        {addOpen && (
          <form onSubmit={handleAddStudent} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={labels.fullName}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                required
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={labels.studentPhone}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                required
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={labels.password}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={lang === 'ar' ? 'البريد (اختياري)' : 'Email (Optional)'}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="date"
                dir="ltr"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                dir="ltr"
                value={guardianPhone}
                onChange={(e) => setGuardianPhone(e.target.value)}
                placeholder={labels.guardianPhone}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <select
                value={eduSys}
                onChange={(e) => setEduSys(e.target.value as any)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              >
                <option value="thanawiya">{labels.thanawiya}</option>
                <option value="baccalaureate">{labels.baccalaureate}</option>
              </select>
              <select
                value={acadYear}
                onChange={(e) => setAcadYear(e.target.value as any)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              >
                <option value="1">{labels.year1}</option>
                <option value="2">{labels.year2}</option>
                <option value="3">{labels.year3}</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer">
                {lang === 'ar' ? 'حفظ الطالب' : 'Create Student'}
              </button>
              <button type="button" onClick={() => setAddOpen(false)} className="px-3 py-2 text-xs text-slate-500 cursor-pointer">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </form>
        )}

        {/* Students Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-xs sm:text-sm text-start">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'الطالب' : 'Student'}</th>
                <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'الأرقام والميلاد' : 'Phones & Birthdate'}</th>
                <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'النظام / السنة' : 'System / Year'}</th>
                {canViewPasswords && (
                  <th className="p-3.5 text-start font-semibold">{labels.password}</th>
                )}
                <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'الأداء' : 'Performance'}</th>
                <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'الإجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(filtered || []).map((stu) => {
                const isRevealed = revealedIds.has(stu.id);
                return (
                  <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <span>{stu.full_name}</span>
                        {stu.is_blocked && (
                          <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            ({labels.blocked})
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 font-mono" dir="ltr">
                        {stu.email.endsWith('@phone.local') ? (stu.phone || stu.email) : stu.email}
                      </div>
                    </td>

                    <td className="p-3.5 tabular-nums text-xs space-y-0.5">
                      <div>
                        <span className="text-slate-400">{lang === 'ar' ? 'طالب:' : 'Stu:'}</span>{' '}
                        <span className="font-mono">{stu.phone || '-'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">{lang === 'ar' ? 'ولي أمر:' : 'Parent:'}</span>{' '}
                        <span className="font-mono">{stu.guardian_phone || '-'}</span>
                      </div>
                      <div className="text-slate-400">{stu.birth_date || '-'}</div>
                    </td>

                    <td className="p-3.5 text-xs">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {stu.education_system === 'baccalaureate' ? labels.baccalaureate : labels.thanawiya}
                      </div>
                      <div className="text-slate-500 tabular-nums">
                        {lang === 'ar' ? `الصف ${stu.academic_year || '1'}` : `Year ${stu.academic_year || '1'}`}
                      </div>
                    </td>

                    {canViewPasswords && (
                      <td className="p-3.5">
                        <div className="inline-flex items-center gap-1.5 font-mono text-xs bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                          <span>{isRevealed ? (stu.plain_password || 'N/A') : '••••••'}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRevealedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(stu.id)) next.delete(stu.id);
                                else next.add(stu.id);
                                return next;
                              });
                            }}
                            className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                    )}

                    <td className="p-3.5 text-xs tabular-nums">
                      {viewMode === 'deleted' ? (
                        <div className="space-y-1">
                          <div className="font-semibold text-rose-600 dark:text-rose-400">
                            {stu.purge_at
                              ? (() => {
                                  const days = Math.max(
                                    0,
                                    Math.ceil((new Date(stu.purge_at).getTime() - Date.now()) / 86400_000)
                                  );
                                  return lang === 'ar' ? `متبقي ${days} يوم للحذف النهائي` : `${days}d until permanent purge`;
                                })()
                              : '-'}
                          </div>
                          <div className="text-slate-500">
                            {lang === 'ar' ? 'حُذف:' : 'Deleted:'} {stu.deleted_at?.slice(0, 10) || '-'}
                          </div>
                          {stu.deletion_note && (
                            <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px] max-w-xs whitespace-pre-wrap">
                              <span className="font-bold">{lang === 'ar' ? 'ملاحظة للطالب:' : 'Note:'} </span>
                              {stu.deletion_note}
                            </div>
                          )}
                        </div>
                      ) : viewMode === 'pending' ? (
                        <div className="space-y-0.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                              stu.approval_status === 'rejected'
                                ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {stu.approval_status === 'rejected'
                              ? lang === 'ar' ? 'مرفوض' : 'Rejected'
                              : lang === 'ar' ? 'بانتظار الموافقة' : 'Pending Approval'}
                          </span>
                          <div className="text-slate-400">{stu.created_at?.slice(0, 10)}</div>
                        </div>
                      ) : (
                        <>
                          <div>{(stu.enrolled_course_ids || []).length} {lang === 'ar' ? 'دورات' : 'courses'}</div>
                          <div className="text-slate-500">
                            {stu.completed_lessons_count || 0} {lang === 'ar' ? 'دروس' : 'done'} · {stu.total_code_runs || 0} {lang === 'ar' ? 'تشغيل كود' : 'runs'}
                          </div>
                        </>
                      )}
                    </td>

                    <td className="p-3.5">
                      {viewMode === 'deleted' ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRestoreStudent(stu)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'استعادة الحساب' : 'Restore'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditNoteTarget(stu);
                              setEditNoteInput(stu.deletion_note || '');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            <span>{stu.deletion_note ? (lang === 'ar' ? 'تعديل الملاحظة' : 'Edit Note') : (lang === 'ar' ? 'إضافة ملاحظة' : 'Add Note')}</span>
                          </button>
                          {confirmPermId === stu.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handlePermanentDelete(stu)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                {lang === 'ar' ? 'تأكيد نهائي' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmPermId(null)}
                                className="px-2 py-1.5 text-xs text-slate-500 cursor-pointer"
                              >
                                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmPermId(stu.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{lang === 'ar' ? 'حذف نهائي' : 'Purge'}</span>
                            </button>
                          )}
                        </div>
                      ) : viewMode === 'pending' ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApproveRejectStudent(stu, 'approve')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'قبول الدخول' : 'Approve'}</span>
                          </button>
                          {stu.approval_status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() => handleApproveRejectStudent(stu, 'reject')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>{lang === 'ar' ? 'رفض' : 'Reject'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(stu);
                              setDeleteNoteInput('');
                            }}
                            title={lang === 'ar' ? 'حذف مع ملاحظة' : 'Delete with Note'}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openStudentFilesModal(stu)}
                            title={lang === 'ar' ? 'عرض ملفات ومشاريع الطالب' : 'View Student Files & Projects'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'ملفات الطالب' : 'Files'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPerfTarget(stu)}
                            title={lang === 'ar' ? 'الأداء وإهداء/سحب الدورات' : 'Performance & Courses'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'الدورات والأداء' : 'Courses'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPwdTarget(stu);
                              setNewPwd('');
                            }}
                            title={lang === 'ar' ? 'تغيير كلمة المرور' : 'Change Password'}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
                          >
                            <Key className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleBlock(stu)}
                            title={stu.is_blocked ? (lang === 'ar' ? 'فك الحظر' : 'Unblock') : (lang === 'ar' ? 'حظر' : 'Block')}
                            className={`p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer ${
                              stu.is_blocked ? 'text-emerald-600' : 'text-amber-600'
                            }`}
                          >
                            {stu.is_blocked ? <CheckCircle className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                          </button>
                          {onOpenStudentChat && (
                            <button
                              type="button"
                              onClick={() => onOpenStudentChat(stu.id)}
                              title={lang === 'ar' ? `محادثة خاصة مع ${stu.full_name}` : `Chat with ${stu.full_name}`}
                              className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openNotifForStudent(stu)}
                            title={lang === 'ar' ? 'إرسال رسالة لإشعارات الطالب' : 'Send Notification to Student'}
                            className="p-1.5 rounded-lg border border-blue-200 dark:border-blue-900 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                          >
                            <Bell className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(stu);
                              setDeleteNoteInput('');
                            }}
                            title={lang === 'ar' ? 'حذف الطالب نهائياً من قاعدة البيانات' : 'Permanently delete student'}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sent Notifications History */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <span>{lang === 'ar' ? 'سجل الإشعارات المرسلة للطلاب' : 'Sent Student Notifications History'}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'ar'
                ? 'جميع الرسائل المرسلة إلى جرس إشعارات الطلاب وحالة قراءتها.'
                : 'Messages sent to student notification inboxes and their read counts.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNotifTargetType('all');
              setNotifTitle('');
              setNotifBody('');
              setNotifOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'إشعار جديد' : 'New Notification'}</span>
          </button>
        </div>

        {(sentBatches || []).length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar'
              ? 'لم يتم إرسال أي رسائل لإشعارات الطلاب حتى الآن.'
              : 'No student notification messages sent yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            {(sentBatches || []).map((b) => (
              <div key={b.batch_id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{b.title}</span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                      {lang === 'ar' ? b.target_label_ar : b.target_label_en}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {b.body}
                  </p>
                  <div className="text-[11px] text-slate-400 tabular-nums flex flex-wrap items-center gap-3">
                    <span>
                      {lang === 'ar' ? 'المرسل:' : 'By:'} {b.sender_name || 'Admin'}
                    </span>
                    <span>
                      {lang === 'ar'
                        ? `تمت القراءة: ${b.read_count} / ${b.recipient_count}`
                        : `Read: ${b.read_count} / ${b.recipient_count}`}
                    </span>
                    <span>{b.created_at?.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                </div>

                <div className="shrink-0">
                  {confirmDeleteBatchId === b.batch_id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteNotificationBatch(b.batch_id)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        {lang === 'ar' ? 'تأكيد الحذف' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBatchId(null)}
                        className="px-2 py-1.5 text-xs text-slate-500 cursor-pointer"
                      >
                        {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteBatchId(b.batch_id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'حذف' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Password Change Modal */}
      {pwdTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleChangeStudentPwd}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? `تغيير كلمة مرور: ${pwdTarget.full_name}` : `Reset Password: ${pwdTarget.full_name}`}
            </h3>
            <input
              type="text"
              required
              minLength={4}
              dir="ltr"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder={lang === 'ar' ? 'أدخل كلمة المرور الجديدة' : 'Enter new password'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPwdTarget(null)} className="px-4 py-2 text-xs text-slate-500 cursor-pointer">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                {lang === 'ar' ? 'تحديث كلمة المرور' : 'Save Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Student with Note Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDeleteStudent}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? `حذف حساب الطالب نهائياً: ${deleteTarget.full_name}` : `Permanently Delete Student: ${deleteTarget.full_name}`}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'ar'
                  ? 'سيتم حذف حساب الطالب وجميع بياناته نهائياً من قاعدة البيانات ولن يعود بعد التحديث.'
                  : 'This permanently deletes the student account and all associated records from Supabase.'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {lang === 'ar' ? 'سبب الحذف (اختياري للسجل)' : 'Deletion reason (optional)'}
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                value={deleteNoteInput}
                onChange={(e) => setDeleteNoteInput(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'اكتب سبب الحذف (اختياري)...'
                    : 'Optional note...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteNoteInput('');
                }}
                className="px-4 py-2 text-xs text-slate-500 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'تأكيد الحذف النهائي' : 'Confirm Permanent Delete'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Deletion Note Modal */}
      {editNoteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDeletionNote}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? `ملاحظة الحذف للطالب: ${editNoteTarget.full_name}` : `Deletion Note: ${editNoteTarget.full_name}`}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'ar'
                  ? 'ستظهر هذه الملاحظة للطالب كأول شيء عند محاولته تسجيل الدخول.'
                  : 'This note appears first to the student whenever they attempt to sign in.'}
              </p>
            </div>
            <textarea
              rows={3}
              maxLength={1000}
              value={editNoteInput}
              onChange={(e) => setEditNoteInput(e.target.value)}
              placeholder={lang === 'ar' ? 'اكتب الملاحظة للطالب...' : 'Write a note for the student...'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditNoteTarget(null);
                  setEditNoteInput('');
                }}
                className="px-4 py-2 text-xs text-slate-500 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'حفظ الملاحظة' : 'Save Note'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Student Performance & Course Gift/Revoke Modal */}
      {perfTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{perfTarget.full_name}</h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {perfTarget.email} · {perfTarget.phone} · {lang === 'ar' ? 'آخر نشاط:' : 'Last active:'} {perfTarget.last_active_at || '-'}
                </p>
              </div>
              <button type="button" onClick={() => setPerfTarget(null)} className="text-xs font-semibold text-slate-500 cursor-pointer">
                {lang === 'ar' ? 'إغلاق' : 'Close'}
              </button>
            </div>

            {/* Course Performance Progress */}
            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? 'مراقبة التقدم في الدورات' : 'Course Progress Monitoring'}
              </h4>
              {(perfTarget.courses_progress || []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  {lang === 'ar' ? 'لا يوجد نشاط مسجل في الدورات بعد.' : 'No course progress recorded yet.'}
                </p>
              ) : (
                (perfTarget.courses_progress || []).map((cp) => {
                  const pct = cp.total_lessons > 0 ? Math.round((cp.completed_lessons / cp.total_lessons) * 100) : 0;
                  return (
                    <div key={cp.course_id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <span>{lang === 'ar' ? cp.course_title_ar : cp.course_title_en}</span>
                        <span className="tabular-nums">{cp.completed_lessons}/{cp.total_lessons} ({pct}%) · {cp.code_runs} runs</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-blue-600" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Gift / Grant Free / Revoke Paid Courses */}
            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? 'إهداء أو سحب الدورات المدفوعة للطالب' : 'Gift, Grant, or Revoke Courses'}
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {(courses || []).map((c) => {
                  const hasAccess = (perfTarget.enrolled_course_ids || []).includes(c.id);
                  return (
                    <div key={c.id} className="p-3 flex items-center justify-between gap-3">
                      <div className="text-xs">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {lang === 'ar' ? c.title_ar : c.title_en}
                        </div>
                        <div className="text-slate-500 tabular-nums">
                          {c.is_free ? (lang === 'ar' ? 'مجاني' : 'Free') : `${c.effective_price ?? c.price} ${labels.egp}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {hasAccess ? (
                          <button
                            type="button"
                            onClick={() => handleRevokeCourse(perfTarget.id, c.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'سحب الكورس' : 'Revoke'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleGrantCourse(perfTarget.id, c.id, 'gift')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Gift className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'إهداء مجاناً' : 'Gift Free'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Send Notification to Student(s) Modal */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendStudentNotification}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-blue-600" />
                  <span>{lang === 'ar' ? 'إرسال رسالة إلى إشعارات الطالب' : 'Send Message to Student Notifications'}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {lang === 'ar'
                    ? 'تصل الرسالة فوراً إلى جرس الإشعارات وصفحة الطالب الرئيسية.'
                    : 'Delivered instantly to the student notification bell and dashboard.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                {lang === 'ar' ? 'إغلاق' : 'Close'}
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'الفئة المستهدفة' : 'Target Recipients'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                {[
                  { id: 'all', ar: 'كل الطلاب', en: 'All' },
                  { id: 'student', ar: 'طالب محدد', en: 'One Student' },
                  { id: 'year', ar: 'صف دراسي', en: 'School Year' },
                  { id: 'course', ar: 'مشتركو دورة', en: 'Course' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setNotifTargetType(opt.id as any)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      notifTargetType === opt.id
                        ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'ar' ? opt.ar : opt.en}
                  </button>
                ))}
              </div>
            </div>

            {notifTargetType === 'student' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'ar' ? 'اختر الطالب' : 'Select Student'}
                </label>
                <select
                  required
                  value={notifStudentId}
                  onChange={(e) => setNotifStudentId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  {(students || []).map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.full_name} ({s.phone || s.email})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {notifTargetType === 'year' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'ar' ? 'اختر الصف الدراسي' : 'Select Academic Year'}
                </label>
                <select
                  value={notifYear}
                  onChange={(e) => setNotifYear(e.target.value as '1' | '2' | '3')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  <option value="1">{labels.year1}</option>
                  <option value="2">{labels.year2}</option>
                  <option value="3">{labels.year3}</option>
                </select>
              </div>
            )}

            {notifTargetType === 'course' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'ar' ? 'اختر الدورة (سيصل الإشعار للمشتركين النشطين)' : 'Select Course'}
                </label>
                <select
                  required
                  value={notifCourseId}
                  onChange={(e) => setNotifCourseId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  {(courses || []).map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {lang === 'ar' ? c.title_ar : c.title_en}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {notifTargetType === 'all' && (
              <div className="px-3.5 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/60 text-xs text-blue-800 dark:text-blue-200">
                {lang === 'ar'
                  ? `سيصل الإشعار إلى جميع الطلاب النشطين المعتمدين (${(students || []).length} طالب).`
                  : `Will notify all approved active students (${(students || []).length}).`}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'عنوان الإشعار' : 'Notification Title'}
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: تنبيه هام بخصوص الحصة القادمة' : 'e.g. Important update about next session'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'نص الرسالة' : 'Message Body'}
              </label>
              <textarea
                rows={4}
                required
                maxLength={2000}
                value={notifBody}
                onChange={(e) => setNotifBody(e.target.value)}
                placeholder={lang === 'ar' ? 'اكتب الرسالة التي ستظهر في إشعارات الطالب...' : 'Write the message to deliver...'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="px-4 py-2 text-xs text-slate-500 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={notifSending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {notifSending
                    ? lang === 'ar' ? 'جاري الإرسال...' : 'Sending...'
                    : lang === 'ar' ? 'إرسال الإشعار الآن' : 'Send Notification'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Student Files & Workspaces Inspection Modal */}
      {filesTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {lang === 'ar' ? 'مجلد ملفات وأكواد الطالب' : 'Student Files & Workspaces'}
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{filesTarget.full_name}</h3>
                <p className="text-xs text-slate-500 tabular-nums" dir="ltr">
                  {filesTarget.phone || filesTarget.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFilesTarget(null);
                  setStudentFilesData(null);
                  setPreviewSubFile(null);
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {studentFilesLoading || !studentFilesData ? (
              <div className="h-56 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
                  <button
                    type="button"
                    onClick={() => setFilesTab('workspaces')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                      filesTab === 'workspaces'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'ar'
                      ? `مشاريع المحرر (${studentFilesData.workspaces.length})`
                      : `Workspaces (${studentFilesData.workspaces.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilesTab('submissions')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                      filesTab === 'submissions'
                        ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'ar'
                      ? `ملفات الدروس المرفوعة (${studentFilesData.lesson_submissions.length})`
                      : `Lesson Uploads (${studentFilesData.lesson_submissions.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilesTab('lesson_codes')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                      filesTab === 'lesson_codes'
                        ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'ar'
                      ? `أكواد الدروس المحفوظة (${studentFilesData.lesson_progress_codes.length})`
                      : `Saved Lesson Code (${studentFilesData.lesson_progress_codes.length})`}
                  </button>
                </div>

                {/* Tab 1: Multi-File Code Workspaces */}
                {filesTab === 'workspaces' && (
                  studentFilesData.workspaces.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-10">
                      {lang === 'ar' ? 'لا توجد مشاريع محفوظة لهذا الطالب في محرر الأكواد بعد.' : 'No saved code workspaces for this student yet.'}
                    </p>
                  ) : (
                    (() => {
                      const activeWs =
                        studentFilesData.workspaces.find((w) => w.project_key === selectedWsKey) ||
                        studentFilesData.workspaces[0];
                      const activeWsFile =
                        activeWs.files.find((f) => f.name === selectedWsFileName) || activeWs.files[0];
                      return (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                          <div className="lg:col-span-4 space-y-3">
                            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                              {studentFilesData.workspaces.map((ws) => {
                                const isSel = ws.project_key === activeWs.project_key;
                                return (
                                  <button
                                    key={ws.project_key}
                                    type="button"
                                    onClick={() => {
                                      setSelectedWsKey(ws.project_key);
                                      setSelectedWsFileName(ws.entry_file || ws.files[0]?.name || '');
                                    }}
                                    className={`w-full text-start p-3 text-xs space-y-1 transition-colors cursor-pointer ${
                                      isSel ? 'bg-blue-50/70 dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <div className="font-bold text-slate-900 dark:text-white truncate">{ws.title}</div>
                                    <div className="text-[11px] text-slate-500 tabular-nums">
                                      {ws.scope === 'lesson' ? (lang === 'ar' ? 'محرر درس' : 'Lesson') : (lang === 'ar' ? 'ساحة التجربة' : 'Playground')} ·{' '}
                                      {ws.files.length} {lang === 'ar' ? 'ملفات' : 'files'}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>

                            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-semibold">
                                <span>{lang === 'ar' ? 'ملفات المشروع' : 'Project Files'}</span>
                                <button
                                  type="button"
                                  onClick={() => downloadFilesAsZip(`${filesTarget.full_name}_${activeWs.title}`, activeWs.files)}
                                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                  <Package className="w-3.5 h-3.5" />
                                  <span>ZIP</span>
                                </button>
                              </div>
                              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                                {activeWs.files.map((wf) => (
                                  <div
                                    key={wf.name}
                                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                                      activeWsFile?.name === wf.name ? 'bg-blue-50/50 dark:bg-blue-950/30 font-semibold' : ''
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setSelectedWsFileName(wf.name)}
                                      className="flex-1 min-w-0 text-start font-mono truncate cursor-pointer text-slate-800 dark:text-slate-200"
                                      dir="ltr"
                                    >
                                      {wf.name}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => triggerSingleFileDownload(wf.name, wf.content)}
                                      className="p-1 text-slate-400 hover:text-blue-600 cursor-pointer shrink-0"
                                      title={lang === 'ar' ? 'تنزيل الملف' : 'Download'}
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden flex flex-col">
                            {activeWsFile ? (
                              <>
                                <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800 text-xs">
                                  <div className="flex items-center gap-2 font-mono" dir="ltr">
                                    <FileCode2 className="w-4 h-4 text-blue-400" />
                                    <span className="font-semibold">{activeWsFile.name}</span>
                                    <span className="text-slate-400 text-[11px] uppercase">({activeWsFile.language})</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await navigator.clipboard.writeText(activeWsFile.content || '').catch(() => {});
                                        const k = `ws_${activeWsFile.name}`;
                                        setCopiedCodeKey(k);
                                        setTimeout(() => setCopiedCodeKey(null), 1500);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                                    >
                                      {copiedCodeKey === `ws_${activeWsFile.name}` ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                      <span>{lang === 'ar' ? 'نسخ' : 'Copy'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => triggerSingleFileDownload(activeWsFile.name, activeWsFile.content)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>{lang === 'ar' ? 'تنزيل' : 'Download'}</span>
                                    </button>
                                  </div>
                                </div>
                                <pre dir="ltr" className="p-4 flex-1 max-h-[420px] overflow-auto font-mono text-xs leading-6 whitespace-pre-wrap">
                                  <code>{activeWsFile.content || ''}</code>
                                </pre>
                              </>
                            ) : null}
                          </div>
                        </div>
                      );
                    })()
                  )
                )}

                {/* Tab 2: Lesson File Submissions */}
                {filesTab === 'submissions' && (
                  studentFilesData.lesson_submissions.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-10">
                      {lang === 'ar' ? 'لم يقم الطالب برفع ملفات في أي درس حتى الآن.' : 'Student has not uploaded files to any lesson yet.'}
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {studentFilesData.lesson_submissions.map((sub) => (
                        <div key={sub.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                                {lang === 'ar' ? sub.course_title_ar : sub.course_title_en}
                              </div>
                              <div className="font-bold text-sm text-slate-900 dark:text-white">
                                {lang === 'ar' ? sub.lesson_title_ar : sub.lesson_title_en}
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5 text-xs tabular-nums">
                              <span className={sub.status === 'reviewed' ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                                {sub.status === 'reviewed' ? (lang === 'ar' ? 'تمت المراجعة' : 'Reviewed') : (lang === 'ar' ? 'بانتظار المراجعة' : 'Pending Review')}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-500">{sub.submitted_at?.slice(0, 16).replace('T', ' ')}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadSubmittedFilesAsZip(
                                    `${filesTarget.full_name}_${sub.lesson_title_en || 'lesson'}`,
                                    sub.files
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold cursor-pointer"
                              >
                                <Package className="w-3.5 h-3.5" />
                                <span>ZIP</span>
                              </button>
                            </div>
                          </div>

                          {sub.student_note && (
                            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                              <span className="font-bold">{lang === 'ar' ? 'ملاحظة الطالب: ' : 'Student Note: '}</span>
                              {sub.student_note}
                            </div>
                          )}

                          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                            {sub.files.map((f) => {
                              const isPrev = previewSubFile?.subId === sub.id && previewSubFile.file.name === f.name;
                              const canPreview = typeof f.content === 'string' || isSafePreviewImageUrl(f.data_url);
                              const bytes = f.size_bytes ?? (f.data_url ? f.data_url.length : (f.content || '').length);
                              return (
                                <div key={f.name} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                  <div className="min-w-0 flex items-center gap-2">
                                    <span className="font-mono font-semibold text-slate-900 dark:text-white truncate" dir="ltr">
                                      {f.name}
                                    </span>
                                    <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                                      ({f.source === 'platform' ? (lang === 'ar' ? 'من المنصة' : 'Platform') : (lang === 'ar' ? 'من الجهاز' : 'Device')} ·{' '}
                                      {bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`})
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {canPreview && (
                                      <button
                                        type="button"
                                        onClick={() => setPreviewSubFile(isPrev ? null : { subId: sub.id, file: f })}
                                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                                      >
                                        {isPrev ? (lang === 'ar' ? 'إخفاء' : 'Hide') : (lang === 'ar' ? 'عرض' : 'View')}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => triggerSubmittedFileDownload(f)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold cursor-pointer"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>{lang === 'ar' ? 'تنزيل' : 'Download'}</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {previewSubFile && previewSubFile.subId === sub.id && (
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden">
                              <div className="px-3.5 py-2 border-b border-slate-800 text-xs font-mono font-semibold" dir="ltr">
                                {previewSubFile.file.name}
                              </div>
                              {isSafePreviewImageUrl(previewSubFile.file.data_url) ? (
                                <div className="p-4 bg-slate-900 flex justify-center">
                                  <img
                                    src={previewSubFile.file.data_url}
                                    alt={previewSubFile.file.name}
                                    className="max-h-72 rounded-lg object-contain"
                                  />
                                </div>
                              ) : (
                                <pre dir="ltr" className="p-3.5 max-h-72 overflow-auto text-xs font-mono leading-6 whitespace-pre-wrap">
                                  <code>{previewSubFile.file.content || ''}</code>
                                </pre>
                              )}
                            </div>
                          )}

                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                            <input
                              value={subFeedbackMap[sub.id] ?? ''}
                              onChange={(e) => setSubFeedbackMap((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                              placeholder={lang === 'ar' ? 'ملاحظة المعلم للطالب...' : 'Instructor feedback...'}
                              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveStudentSubReview(sub.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              {lang === 'ar' ? 'حفظ المراجعة' : 'Save Review'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* Tab 3: Saved Lesson Progress Code Snippets */}
                {filesTab === 'lesson_codes' && (
                  studentFilesData.lesson_progress_codes.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-10">
                      {lang === 'ar' ? 'لا توجد أكواد محفوظة في الدروس لهذا الطالب بعد.' : 'No saved lesson code snippets found.'}
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {studentFilesData.lesson_progress_codes.map((item) => {
                        const ext = getExtensionForLanguage((item.code_language as CodeLanguage) || 'javascript');
                        const fname = `lesson_${item.lesson_id}.${ext}`;
                        return (
                          <div key={item.lesson_id} className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2">
                                <Code2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {lang === 'ar' ? item.course_title_ar : item.course_title_en} —{' '}
                                  {lang === 'ar' ? item.lesson_title_ar : item.lesson_title_en}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 tabular-nums">
                                <span className="text-slate-500">{item.code_runs} runs</span>
                                <button
                                  type="button"
                                  onClick={() => triggerSingleFileDownload(fname, item.last_code)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>{fname}</span>
                                </button>
                              </div>
                            </div>
                            <pre dir="ltr" className="p-3.5 max-h-60 overflow-auto bg-slate-950 text-slate-100 font-mono text-xs leading-6 whitespace-pre-wrap">
                              <code>{item.last_code}</code>
                            </pre>
                          </div>
                        );
                      })}
                    </div>
                  )
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
