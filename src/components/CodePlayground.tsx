import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  RotateCcw,
  Copy,
  Check,
  Trash2,
  Terminal,
  Eye,
  FilePlus2,
  FolderPlus,
  Download,
  Save,
  Link2,
  Pencil,
  FileCode2,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  CheckSquare,
  Square,
  Package,
  Cloud,
  CloudOff,
  Compass,
  Upload,
} from 'lucide-react';
import type { CodeLanguage, CodeWorkspaceFile, CodeWorkspaceProject } from '../types.ts';
import { useApp } from '../context/AppContext.tsx';
import { t } from '../lib/i18n.ts';
import { apiFetch } from '../lib/api.ts';
import {
  DEFAULT_SNIPPETS,
  type SandboxLogLine,
  type WorkspaceFileLanguage,
  buildCssPreviewDoc,
  buildLinkedWebPreview,
  downloadFilesAsZip,
  getDefaultTemplateForFilename,
  getExtensionForLanguage,
  getLinkSnippetForFile,
  inferLanguageFromFilename,
  isCppHeaderFilename,
  isCppSourceFilename,
  runLinkedCpp,
  runLinkedJavaScript,
  runLinkedPython,
  sanitizeClientFilename,
  triggerSingleFileDownload,
} from '../utils/codeWorkspaceRunner.ts';

export { DEFAULT_SNIPPETS };

interface CodePlaygroundProps {
  initialCode?: string;
  language?: CodeLanguage;
  allowLanguageSwitch?: boolean;
  onCodeChange?: (code: string) => void;
  onCodeRun?: (code: string) => void;
  heightClass?: string;
  workspaceScope?: 'playground' | 'lesson' | 'local';
  lessonId?: number;
  onWorkspaceFilesChange?: (files: CodeWorkspaceFile[], projectTitle: string) => void;
}

type StarterPreset = 'web' | 'javascript' | 'python' | 'cpp';

function createPresetWorkspace(
  preset: StarterPreset,
  lang: 'ar' | 'en',
  customTitle?: string
): CodeWorkspaceProject {
  const key = `proj_${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  if (preset === 'web') {
    return {
      project_key: key,
      title: customTitle || (lang === 'ar' ? 'موقع ويب مترابط' : 'Linked Web Project'),
      scope: 'playground',
      lesson_id: null,
      entry_file: 'index.html',
      updated_at: now,
      files: [
        {
          name: 'index.html',
          language: 'html',
          content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Code Pack Web Project</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="card">
    <span class="badge">Multi-File Project</span>
    <h1 id="heading">Hello from Code Pack AI!</h1>
    <p>This HTML file is linked with <strong>style.css</strong> and <strong>app.js</strong>.</p>
    <button id="actionBtn" type="button">Click Me</button>
    <a class="nav-link" href="about.html">Go to About Page →</a>
  </div>
  <script type="module" src="app.js"></script>
</body>
</html>`,
        },
        {
          name: 'about.html',
          language: 'html',
          content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>About</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="card">
    <span class="badge">Second Page</span>
    <h1>About Page</h1>
    <p>Internal page links work directly inside the preview!</p>
    <a class="nav-link" href="index.html">← Back to Home</a>
  </div>
</body>
</html>`,
        },
        {
          name: 'style.css',
          language: 'css',
          content: `body {
  font-family: system-ui, sans-serif;
  background: #f1f5f9;
  padding: 24px;
  margin: 0;
}
.card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  padding: 24px;
  max-width: 480px;
}
.badge {
  display: inline-block;
  background: #f97316;
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
}
h1 { color: #0f172a; margin: 12px 0 8px; font-size: 22px; }
p { color: #475569; font-size: 14px; line-height: 1.6; }
button {
  background: #2563eb;
  color: #ffffff;
  border: none;
  padding: 9px 16px;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
}
.nav-link {
  display: inline-block;
  margin-left: 12px;
  color: #2563eb;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}`,
        },
        {
          name: 'utils.js',
          language: 'javascript',
          content: `export function formatGreeting(name) {
  return "Welcome, " + name + "!";
}
`,
        },
        {
          name: 'app.js',
          language: 'javascript',
          content: `import { formatGreeting } from './utils.js';

const btn = document.getElementById('actionBtn');
const heading = document.getElementById('heading');

if (btn && heading) {
  let clicks = 0;
  btn.addEventListener('click', () => {
    clicks++;
    heading.textContent = formatGreeting('Developer #' + clicks);
    console.log('Button clicked:', clicks);
  });
}
`,
        },
      ],
    };
  }
  if (preset === 'python') {
    return {
      project_key: key,
      title: customTitle || (lang === 'ar' ? 'مشروع بايثون متعدد الملفات' : 'Python Multi-File Project'),
      scope: 'playground',
      lesson_id: null,
      entry_file: 'main.py',
      updated_at: now,
      files: [
        {
          name: 'main.py',
          language: 'python',
          content: `from helpers import square, greet\n\nprint(greet("Student"))\nfor i in range(1, 5):\n  print(i, "squared =", square(i))`,
        },
        {
          name: 'helpers.py',
          language: 'python',
          content: `def square(n):\n  return n * n\n\ndef greet(name):\n  return "Hello, " + name + "!"`,
        },
      ],
    };
  }
  if (preset === 'cpp') {
    return {
      project_key: key,
      title: customTitle || (lang === 'ar' ? 'مشروع C++ مع ملف Header' : 'C++ Header + Main Project'),
      scope: 'playground',
      lesson_id: null,
      entry_file: 'main.cpp',
      updated_at: now,
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content: `#include <iostream>\n#include "math_utils.h"\nusing namespace std;\n\nint main() {\n  cout << "5 + 7 = " << addNums(5, 7) << endl;\n  cout << "4 * 6 = " << multiplyNums(4, 6) << endl;\n  return 0;\n}`,
        },
        {
          name: 'math_utils.h',
          language: 'cpp',
          content: `#pragma once\nint addNums(int a, int b) {\n  return a + b;\n}\n\nint multiplyNums(int a, int b) {\n  return a * b;\n}`,
        },
      ],
    };
  }
  return {
    project_key: key,
    title: customTitle || (lang === 'ar' ? 'مشروع JavaScript' : 'JavaScript Project'),
    scope: 'playground',
    lesson_id: null,
    entry_file: 'main.js',
    updated_at: now,
    files: [
      {
        name: 'main.js',
        language: 'javascript',
        content: `import { factorial } from './math.js';\n\nfor (let i = 1; i <= 5; i++) {\n  console.log(i + "! =", factorial(i));\n}`,
      },
      {
        name: 'math.js',
        language: 'javascript',
        content: `export function factorial(n) {\n  if (n <= 1) return 1;\n  return n * factorial(n - 1);\n}`,
      },
    ],
  };
}

function buildSingleFileWorkspace(
  language: CodeLanguage,
  code: string,
  scope: 'playground' | 'lesson' | 'local',
  lessonId?: number
): CodeWorkspaceProject {
  const ext = getExtensionForLanguage(language);
  const entryName = language === 'html' ? 'index.html' : language === 'css' ? 'style.css' : `main.${ext}`;
  return {
    project_key: scope === 'lesson' && lessonId ? `lesson_${lessonId}` : 'default_workspace',
    title: scope === 'lesson' ? 'Lesson Workspace' : 'My Workspace',
    scope: scope === 'lesson' ? 'lesson' : 'playground',
    lesson_id: scope === 'lesson' && lessonId ? lessonId : null,
    entry_file: entryName,
    files: [{ name: entryName, language, content: code }],
    updated_at: new Date().toISOString(),
  };
}

const FILE_BADGE_MAP: Record<WorkspaceFileLanguage, { label: string; cls: string }> = {
  html: { label: 'HTML', cls: 'text-orange-400' },
  css: { label: 'CSS', cls: 'text-sky-400' },
  javascript: { label: 'JS', cls: 'text-amber-300' },
  python: { label: 'PY', cls: 'text-emerald-400' },
  cpp: { label: 'C++', cls: 'text-indigo-400' },
  json: { label: 'JSON', cls: 'text-yellow-300' },
  text: { label: 'TXT', cls: 'text-slate-400' },
};

export const CodePlayground: React.FC<CodePlaygroundProps> = ({
  initialCode = '',
  language = 'javascript',
  allowLanguageSwitch = false,
  onCodeChange,
  onCodeRun,
  heightClass = 'h-80',
  workspaceScope = 'local',
  lessonId,
  onWorkspaceFilesChange,
}) => {
  const { lang, user, notify } = useApp();
  const labels = t(lang);

  const [projects, setProjects] = useState<CodeWorkspaceProject[]>(() => [
    buildSingleFileWorkspace(language, initialCode || DEFAULT_SNIPPETS[language], workspaceScope, lessonId),
  ]);
  const [activeProjectKey, setActiveProjectKey] = useState<string>(
    workspaceScope === 'lesson' && lessonId ? `lesson_${lessonId}` : 'default_workspace'
  );
  const [activeFileName, setActiveFileName] = useState<string>(() => {
    const ext = getExtensionForLanguage(language);
    return language === 'html' ? 'index.html' : language === 'css' ? 'style.css' : `main.${ext}`;
  });
  const [previewPageName, setPreviewPageName] = useState<string>('');
  const [outputLines, setOutputLines] = useState<SandboxLogLine[]>([]);
  const [htmlPreview, setHtmlPreview] = useState<string>('');
  const [showWebConsole, setShowWebConsole] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // DB Persistence state
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // File management UI state
  const [addingFile, setAddingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [renamingFile, setRenamingFile] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Project creation UI state (for playground scope)
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectPreset, setNewProjectPreset] = useState<StarterPreset>('web');

  // Selective Download modal state
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [selectedDownloadFiles, setSelectedDownloadFiles] = useState<Set<string>>(new Set());
  const [downloadingZip, setDownloadingZip] = useState(false);

  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const activeProjectRef = useRef<CodeWorkspaceProject | null>(null);

  const activeProject = projects.find((p) => p.project_key === activeProjectKey) || projects[0];
  activeProjectRef.current = activeProject;
  const activeFile = activeProject.files.find((f) => f.name === activeFileName) || activeProject.files[0];

  const onWorkspaceFilesChangeRef = useRef(onWorkspaceFilesChange);
  onWorkspaceFilesChangeRef.current = onWorkspaceFilesChange;
  useEffect(() => {
    onWorkspaceFilesChangeRef.current?.(activeProject.files, activeProject.title);
  }, [activeProject.files, activeProject.title]);

  const isHtmlInWorkspace = activeProject.files.some((f) => f.language === 'html');
  const effectiveRunTarget = (() => {
    if (activeFile.language === 'html') return activeFile;
    if (activeFile.language === 'css' && isHtmlInWorkspace) {
      const entryHtml =
        activeProject.files.find((f) => f.name === activeProject.entry_file && f.language === 'html') ||
        activeProject.files.find((f) => f.language === 'html');
      if (entryHtml) return entryHtml;
    }
    if (activeFile.language === 'javascript') {
      const entry = activeProject.files.find((f) => f.name === activeProject.entry_file);
      if (entry && entry.language === 'html') return entry;
    }
    if (activeFile.language === 'cpp' && isCppHeaderFilename(activeFile.name)) {
      const cppEntry =
        activeProject.files.find((f) => f.name === activeProject.entry_file && isCppSourceFilename(f.name)) ||
        activeProject.files.find((f) => isCppSourceFilename(f.name));
      if (cppEntry) return cppEntry;
    }
    if (activeFile.language === 'json' || activeFile.language === 'text') {
      return activeProject.files.find((f) => f.name === activeProject.entry_file) || activeFile;
    }
    return activeFile;
  })();

  const isVisualPreview = effectiveRunTarget.language === 'html' || effectiveRunTarget.language === 'css';
  const activeLang: CodeLanguage =
    activeFile.language === 'json' || activeFile.language === 'text' ? language : activeFile.language;

  const canPersistToDb = Boolean(user) && workspaceScope !== 'local';

  // Load saved workspaces from DB (or fallback localStorage for guest playground)
  useEffect(() => {
    let cancelled = false;

    const initDefault = () => {
      if (workspaceScope === 'playground' && !user) {
        try {
          const cached = localStorage.getItem('codepack_guest_playground_v1');
          if (cached) {
            const parsed = JSON.parse(cached) as CodeWorkspaceProject[];
            if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].files?.length > 0) {
              setProjects(parsed);
              setActiveProjectKey(parsed[0].project_key);
              setActiveFileName(parsed[0].entry_file || parsed[0].files[0].name);
              return;
            }
          }
        } catch {
          // ignore localStorage error
        }
      }
      const starter =
        workspaceScope === 'playground'
          ? createPresetWorkspace('web', lang)
          : buildSingleFileWorkspace(language, initialCode || DEFAULT_SNIPPETS[language], workspaceScope, lessonId);
      setProjects([starter]);
      setActiveProjectKey(starter.project_key);
      setActiveFileName(starter.entry_file || starter.files[0].name);
      setOutputLines([]);
      if (starter.files[0].language === 'html') {
        setHtmlPreview(buildLinkedWebPreview(starter.files[0].name, starter.files));
      } else if (starter.files[0].language === 'css') {
        setHtmlPreview(buildCssPreviewDoc(starter.files[0].content));
      } else {
        setHtmlPreview('');
      }
    };

    if (!canPersistToDb) {
      initDefault();
      setSaveState('idle');
      return;
    }

    const loadFromDb = async () => {
      setLoadingWorkspace(true);
      try {
        const qs =
          workspaceScope === 'lesson' && lessonId
            ? `?scope=lesson&lesson_id=${lessonId}`
            : `?scope=${workspaceScope}`;
        const data = await apiFetch<{ workspaces: CodeWorkspaceProject[] }>(`/api/student/code-workspaces${qs}`);
        if (cancelled) return;
        const list = Array.isArray(data?.workspaces) ? data.workspaces.filter((w) => w.files?.length > 0) : [];
        if (list.length > 0) {
          setProjects(list);
          setActiveProjectKey(list[0].project_key);
          const firstEntry = list[0].entry_file || list[0].files[0].name;
          setActiveFileName(firstEntry);
          setLastSavedAt(list[0].updated_at || null);
          setSaveState('saved');
          const entryObj = list[0].files.find((f) => f.name === firstEntry) || list[0].files[0];
          if (entryObj.language === 'html') {
            setHtmlPreview(buildLinkedWebPreview(entryObj.name, list[0].files));
          } else if (entryObj.language === 'css') {
            setHtmlPreview(buildCssPreviewDoc(entryObj.content));
          } else {
            setHtmlPreview('');
          }
        } else {
          initDefault();
          setSaveState('idle');
        }
      } catch {
        if (!cancelled) initDefault();
      } finally {
        if (!cancelled) setLoadingWorkspace(false);
      }
    };

    loadFromDb();
    return () => {
      cancelled = true;
    };
  }, [user?.id, workspaceScope, lessonId]);

  // Keep local prop sync for non-persisted single-snippet callers (e.g. LandingPage)
  useEffect(() => {
    if (workspaceScope === 'local') {
      const ws = buildSingleFileWorkspace(language, initialCode, 'local');
      setProjects([ws]);
      setActiveProjectKey(ws.project_key);
      setActiveFileName(ws.files[0].name);
      if (language === 'html') setHtmlPreview(buildLinkedWebPreview(ws.files[0].name, ws.files));
      else if (language === 'css') setHtmlPreview(buildCssPreviewDoc(initialCode));
      else setOutputLines([]);
    }
  }, [initialCode, language, workspaceScope]);

  // Listen for postMessage from sandboxed web preview iframe (console logs & internal HTML page links)
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (!previewIframeRef.current || ev.source !== previewIframeRef.current.contentWindow) return;
      const data = ev.data;
      if (!data || !data.__cpSandbox) return;
      if (typeof data.navigateHtml === 'string' && activeProjectRef.current) {
        const target = data.navigateHtml;
        setPreviewPageName(target);
        setHtmlPreview(buildLinkedWebPreview(target, activeProjectRef.current.files));
      } else if (data.text !== undefined) {
        setOutputLines((prev) => [
          ...prev.slice(-80),
          { kind: data.kind === 'err' ? 'err' : data.kind === 'info' ? 'info' : 'log', text: String(data.text) },
        ]);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Save workspace to DB (or localStorage if guest playground)
  const persistWorkspaceToDb = async (proj: CodeWorkspaceProject, silent = true) => {
    if (!canPersistToDb) {
      if (workspaceScope === 'playground' && !user) {
        try {
          localStorage.setItem('codepack_guest_playground_v1', JSON.stringify(projects));
        } catch {
          // ignore
        }
      }
      return;
    }
    setSaveState('saving');
    try {
      const res = await apiFetch<{ workspace: CodeWorkspaceProject }>(
        `/api/student/code-workspaces/${encodeURIComponent(proj.project_key)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            title: proj.title,
            scope: workspaceScope === 'lesson' ? 'lesson' : 'playground',
            lesson_id: workspaceScope === 'lesson' ? lessonId : null,
            entry_file: proj.entry_file,
            files: proj.files,
          }),
        }
      );
      setSaveState('saved');
      setLastSavedAt(res.workspace?.updated_at || new Date().toISOString());
      if (!silent) {
        notify(
          lang === 'ar' ? 'تم حفظ جميع الملفات والأكواد في حسابك بنجاح' : 'All files saved to database',
          'success'
        );
      }
    } catch (err: any) {
      setSaveState('dirty');
      if (!silent) notify(err?.message || 'Failed to save workspace', 'error');
    }
  };

  const scheduleAutoSave = (updatedProject: CodeWorkspaceProject, nextProjects: CodeWorkspaceProject[]) => {
    if (!canPersistToDb) {
      if (workspaceScope === 'playground') {
        try {
          localStorage.setItem('codepack_guest_playground_v1', JSON.stringify(nextProjects));
        } catch {
          // ignore
        }
      }
      return;
    }
    setSaveState('dirty');
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      persistWorkspaceToDb(updatedProject, true);
    }, 1100);
  };

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  const updateActiveProject = (updater: (proj: CodeWorkspaceProject) => CodeWorkspaceProject, triggerSave = true) => {
    setProjects((prev) => {
      const next = prev.map((p) => {
        if (p.project_key !== activeProject.project_key) return p;
        const updated = { ...updater(p), updated_at: new Date().toISOString() };
        if (triggerSave) scheduleAutoSave(updated, prev.map((x) => (x.project_key === p.project_key ? updated : x)));
        return updated;
      });
      return next;
    });
  };

  const handleCodeEdit = (nextContent: string) => {
    onCodeChange?.(nextContent);
    updateActiveProject((proj) => ({
      ...proj,
      files: proj.files.map((f) => (f.name === activeFile.name ? { ...f, content: nextContent } : f)),
    }));
  };

  const handleSwitchLanguage = (nextLang: CodeLanguage) => {
    const ext = getExtensionForLanguage(nextLang);
    const targetName = nextLang === 'html' ? 'index.html' : nextLang === 'css' ? 'style.css' : `main.${ext}`;
    const existing =
      activeProject.files.find((f) => f.language === nextLang && !isCppHeaderFilename(f.name)) ||
      activeProject.files.find((f) => f.language === nextLang);
    if (existing) {
      setActiveFileName(existing.name);
      if (nextLang === 'html') setHtmlPreview(buildLinkedWebPreview(existing.name, activeProject.files));
      else if (nextLang === 'css') setHtmlPreview(buildCssPreviewDoc(existing.content));
      setOutputLines([]);
      return;
    }

    // If workspace only has 1 untouched default snippet, replace it cleanly; otherwise add/switch!
    const isSingleUntouched =
      activeProject.files.length === 1 &&
      (!activeProject.files[0].content.trim() ||
        Object.values(DEFAULT_SNIPPETS).some((s) => s.trim() === activeProject.files[0].content.trim()));

    if (isSingleUntouched) {
      const snippet = DEFAULT_SNIPPETS[nextLang];
      const nextFile: CodeWorkspaceFile = { name: targetName, language: nextLang, content: snippet };
      updateActiveProject((proj) => ({
        ...proj,
        entry_file: targetName,
        files: [nextFile],
      }));
      setActiveFileName(targetName);
      onCodeChange?.(snippet);
      if (nextLang === 'html') setHtmlPreview(buildLinkedWebPreview(targetName, [nextFile]));
      else if (nextLang === 'css') setHtmlPreview(buildCssPreviewDoc(snippet));
      setOutputLines([]);
    } else {
      const snippet = DEFAULT_SNIPPETS[nextLang];
      const safeName = activeProject.files.some((f) => f.name === targetName)
        ? `file_${activeProject.files.length + 1}.${ext}`
        : targetName;
      const newFile: CodeWorkspaceFile = { name: safeName, language: nextLang, content: snippet };
      updateActiveProject((proj) => ({
        ...proj,
        files: [...proj.files, newFile],
      }));
      setActiveFileName(safeName);
      setOutputLines([]);
    }
  };

  const handleRun = () => {
    onCodeRun?.(activeFile.content);
    const target = effectiveRunTarget;

    if (target.language === 'html') {
      setOutputLines([]);
      setPreviewPageName(target.name);
      setHtmlPreview(buildLinkedWebPreview(target.name, activeProject.files));
      if (canPersistToDb) persistWorkspaceToDb(activeProject, true);
      return;
    }

    if (target.language === 'css') {
      setOutputLines([]);
      setHtmlPreview(buildCssPreviewDoc(target.content));
      if (canPersistToDb) persistWorkspaceToDb(activeProject, true);
      return;
    }

    if (target.language === 'python') {
      const start = performance.now();
      const res = runLinkedPython(target.name, activeProject.files);
      const elapsed = (performance.now() - start).toFixed(1);
      const lines: SandboxLogLine[] = res.logs.map((text) => ({ kind: 'log', text }));
      if (res.error) lines.push({ kind: 'err', text: `Error: ${res.error}` });
      lines.push({ kind: 'info', text: `Executed ${target.name} in ${elapsed} ms (Python)` });
      setOutputLines(lines);
      if (canPersistToDb) persistWorkspaceToDb(activeProject, true);
      return;
    }

    if (target.language === 'cpp') {
      const start = performance.now();
      const res = runLinkedCpp(target.name, activeProject.files);
      const elapsed = (performance.now() - start).toFixed(1);
      const lines: SandboxLogLine[] = res.logs.map((text) => ({ kind: 'log', text }));
      if (res.error) lines.push({ kind: 'err', text: `Compile/Runtime Error: ${res.error}` });
      else lines.push({ kind: 'info', text: `Exited with code ${res.exitCode ?? 0} in ${elapsed} ms (${target.name})` });
      setOutputLines(lines);
      if (canPersistToDb) persistWorkspaceToDb(activeProject, true);
      return;
    }

    // JavaScript multi-file module execution
    setOutputLines(runLinkedJavaScript(target.name, activeProject.files));
    if (canPersistToDb) persistWorkspaceToDb(activeProject, true);
  };

  const handleAddFile = (e?: React.FormEvent, quickName?: string) => {
    if (e) e.preventDefault();
    const raw = (quickName || newFileName).trim();
    const clean = sanitizeClientFilename(raw);
    if (!clean) {
      notify(
        lang === 'ar'
          ? 'اسم الملف غير صالح (مثال: style.css أو utils/math.js)'
          : 'Invalid filename (e.g. style.css or utils/math.js)',
        'error'
      );
      return;
    }
    if (activeProject.files.some((f) => f.name.toLowerCase() === clean.toLowerCase())) {
      notify(lang === 'ar' ? 'يوجد ملف بنفس الاسم بالفعل' : 'A file with this name already exists', 'error');
      return;
    }
    const inferredLang = inferLanguageFromFilename(clean);
    const created: CodeWorkspaceFile = {
      name: clean,
      language: inferredLang,
      content: getDefaultTemplateForFilename(clean),
    };
    updateActiveProject((proj) => ({
      ...proj,
      files: [...proj.files, created],
    }));
    setActiveFileName(clean);
    setNewFileName('');
    setAddingFile(false);
  };

  const handleUploadDeviceCodeFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const imported: CodeWorkspaceFile[] = [];
    for (const file of fileList.slice(0, 12)) {
      if (file.size > 300_000) {
        notify(
          lang === 'ar'
            ? `الملف "${file.name}" أكبر من 300 كيلوبايت للمحرر`
            : `File "${file.name}" exceeds 300KB editor limit`,
          'error'
        );
        continue;
      }
      const clean = sanitizeClientFilename(file.name);
      if (!clean) {
        notify(
          lang === 'ar'
            ? `اسم الملف "${file.name}" يحتوي على أحرف غير مدعومة (استخدم أحرفاً إنجليزية وأرقاماً)`
            : `Filename "${file.name}" is not valid (use ASCII letters, numbers, dots, _ or -)`,
          'error'
        );
        continue;
      }
      const text = await file.text();
      imported.push({
        name: clean,
        language: inferLanguageFromFilename(clean),
        content: text,
      });
    }

    if (imported.length === 0) return;
    if (activeProject.files.length + imported.length > 40) {
      notify(lang === 'ar' ? 'الحد الأقصى للمشروع هو 40 ملفاً' : 'Workspace max is 40 files', 'error');
      return;
    }

    updateActiveProject((proj) => {
      const merged = [...proj.files];
      for (const imp of imported) {
        const idx = merged.findIndex((f) => f.name.toLowerCase() === imp.name.toLowerCase());
        if (idx >= 0) {
          merged[idx] = imp;
        } else {
          merged.push(imp);
        }
      }
      return { ...proj, files: merged };
    });
    setActiveFileName(imported[0].name);
    notify(
      lang === 'ar'
        ? `تم رفع ${imported.length} ملف إلى المحرر بنجاح`
        : `Uploaded ${imported.length} file(s) to editor`,
      'success'
    );
  };

  const handleDeleteFile = (fileName: string) => {
    if (activeProject.files.length <= 1) {
      notify(lang === 'ar' ? 'يجب الإبقاء على ملف واحد على الأقل' : 'At least one file is required', 'error');
      return;
    }
    const remaining = activeProject.files.filter((f) => f.name !== fileName);
    const nextEntry = activeProject.entry_file === fileName ? remaining[0].name : activeProject.entry_file;
    updateActiveProject((proj) => ({
      ...proj,
      entry_file: nextEntry,
      files: remaining,
    }));
    if (activeFileName === fileName) {
      setActiveFileName(remaining[0].name);
    }
  };

  const handleCommitRename = (oldName: string) => {
    const clean = sanitizeClientFilename(renameDraft);
    if (!clean) {
      setRenamingFile(null);
      return;
    }
    if (
      clean.toLowerCase() !== oldName.toLowerCase() &&
      activeProject.files.some((f) => f.name.toLowerCase() === clean.toLowerCase())
    ) {
      notify(lang === 'ar' ? 'يوجد ملف بنفس الاسم بالفعل' : 'Filename already exists', 'error');
      return;
    }
    const nextLang = inferLanguageFromFilename(clean);
    updateActiveProject((proj) => ({
      ...proj,
      entry_file: proj.entry_file === oldName ? clean : proj.entry_file,
      files: proj.files.map((f) => (f.name === oldName ? { ...f, name: clean, language: nextLang } : f)),
    }));
    if (activeFileName === oldName) setActiveFileName(clean);
    setRenamingFile(null);
  };

  const handleInsertLinkSnippet = async (targetFileName: string) => {
    const snippet = getLinkSnippetForFile(targetFileName, activeFile);
    if (targetFileName === activeFile.name) {
      try {
        await navigator.clipboard.writeText(snippet);
      } catch {
        // ignore
      }
      return;
    }
    const ta = textareaRef.current;
    if (ta) {
      const start = ta.selectionStart ?? 0;
      const end = ta.selectionEnd ?? 0;
      const before = activeFile.content.slice(0, start);
      const after = activeFile.content.slice(end);
      const insertText =
        before.length === 0 || before.endsWith('\n') ? `${snippet}\n` : `\n${snippet}\n`;
      const nextCode = `${before}${insertText}${after}`;
      handleCodeEdit(nextCode);
    } else {
      handleCodeEdit(`${snippet}\n${activeFile.content}`);
    }
    try {
      await navigator.clipboard.writeText(snippet);
    } catch {
      // ignore
    }
    notify(
      lang === 'ar'
        ? `تم إدراج رابط "${targetFileName}" داخل ${activeFile.name}`
        : `Inserted reference to "${targetFileName}" into ${activeFile.name}`,
      'success'
    );
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = createPresetWorkspace(newProjectPreset, lang, newProjectTitle.trim() || undefined);
    setProjects((prev) => [created, ...prev]);
    setActiveProjectKey(created.project_key);
    setActiveFileName(created.entry_file);
    setCreatingProject(false);
    setNewProjectTitle('');
    setOutputLines([]);
    if (created.files[0].language === 'html') {
      setHtmlPreview(buildLinkedWebPreview(created.files[0].name, created.files));
    } else {
      setHtmlPreview('');
    }
    if (canPersistToDb) {
      await persistWorkspaceToDb(created, true);
    }
  };

  const handleDeleteProject = async (projKey: string) => {
    if (projects.length <= 1) {
      notify(lang === 'ar' ? 'يجب وجود مشروع واحد على الأقل' : 'At least one project must exist', 'error');
      return;
    }
    const remaining = projects.filter((p) => p.project_key !== projKey);
    setProjects(remaining);
    setActiveProjectKey(remaining[0].project_key);
    setActiveFileName(remaining[0].entry_file || remaining[0].files[0].name);
    if (canPersistToDb) {
      await apiFetch(`/api/student/code-workspaces/${encodeURIComponent(projKey)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  };

  const openDownloadModal = () => {
    setSelectedDownloadFiles(new Set(activeProject.files.map((f) => f.name)));
    setDownloadModalOpen(true);
  };

  const toggleDownloadSelection = (name: string) => {
    setSelectedDownloadFiles((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleDownloadSelectedZip = async () => {
    const chosen = activeProject.files.filter((f) => selectedDownloadFiles.has(f.name));
    if (chosen.length === 0) {
      notify(lang === 'ar' ? 'اختر ملفاً واحداً على الأقل للتنزيل' : 'Select at least one file', 'error');
      return;
    }
    setDownloadingZip(true);
    try {
      await downloadFilesAsZip(activeProject.title, chosen);
      setDownloadModalOpen(false);
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadSelectedIndividually = () => {
    const chosen = activeProject.files.filter((f) => selectedDownloadFiles.has(f.name));
    if (chosen.length === 0) {
      notify(lang === 'ar' ? 'اختر ملفاً واحداً على الأقل للتنزيل' : 'Select at least one file', 'error');
      return;
    }
    chosen.forEach((f, idx) => {
      setTimeout(() => {
        triggerSingleFileDownload(f.name, f.content);
      }, idx * 180);
    });
    setDownloadModalOpen(false);
  };

  const handleReset = () => {
    const resetVal = allowLanguageSwitch ? DEFAULT_SNIPPETS[activeLang] : initialCode;
    handleCodeEdit(resetVal);
    setOutputLines([]);
    if (activeFile.language === 'html') setHtmlPreview(buildLinkedWebPreview(activeFile.name, activeProject.files));
    if (activeFile.language === 'css') setHtmlPreview(buildCssPreviewDoc(resetVal));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = activeFile.content.substring(0, start) + '  ' + activeFile.content.substring(end);
      handleCodeEdit(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      persistWorkspaceToDb(activeProject, false);
    }
  };

  const lineCount = Math.max(1, (activeFile.content || '').split('\n').length);

  return (
    <div
      dir="ltr"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden shadow-sm"
    >
      {/* Top Project & Cloud Sync Strip (shown on Playground or Lesson workspaces) */}
      {workspaceScope !== 'local' && (
        <div
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-950 border-b border-slate-800 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            {workspaceScope === 'playground' ? (
              <>
                <select
                  value={activeProject.project_key}
                  onChange={(e) => {
                    const nextProj = projects.find((p) => p.project_key === e.target.value);
                    if (nextProj) {
                      setActiveProjectKey(nextProj.project_key);
                      setActiveFileName(nextProj.entry_file || nextProj.files[0].name);
                      setOutputLines([]);
                      const ent = nextProj.files.find((f) => f.name === nextProj.entry_file) || nextProj.files[0];
                      if (ent.language === 'html') setHtmlPreview(buildLinkedWebPreview(ent.name, nextProj.files));
                      else if (ent.language === 'css') setHtmlPreview(buildCssPreviewDoc(ent.content));
                      else setHtmlPreview('');
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-xs font-medium focus:outline-none focus:border-blue-500"
                >
                  {projects.map((p) => (
                    <option key={p.project_key} value={p.project_key}>
                      {p.title} ({p.files.length} {lang === 'ar' ? 'ملفات' : 'files'})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCreatingProject((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-orange-400" />
                  <span>{lang === 'ar' ? 'مشروع جديد' : 'New Project'}</span>
                </button>
                {projects.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(activeProject.project_key)}
                    title={lang === 'ar' ? 'حذف المشروع الحالي' : 'Delete project'}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            ) : (
              <span className="font-semibold text-slate-300">
                {lang === 'ar'
                  ? `ملفات التطبيق العملي للدرس (${activeProject.files.length} ملف)`
                  : `Lesson Workspace (${activeProject.files.length} files)`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {canPersistToDb ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                  <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                  {loadingWorkspace
                    ? lang === 'ar'
                      ? 'جاري تحميل ملفاتك...'
                      : 'Loading...'
                    : saveState === 'saving'
                      ? lang === 'ar'
                        ? 'جاري الحفظ...'
                        : 'Saving...'
                      : saveState === 'dirty'
                        ? lang === 'ar'
                          ? 'تعديلات بانتظار الحفظ...'
                          : 'Unsaved changes...'
                        : lastSavedAt
                          ? lang === 'ar'
                            ? 'محفوظ في قاعدة البيانات'
                            : 'Saved to database'
                          : lang === 'ar'
                            ? 'جاهز للحفظ التلقائي'
                            : 'Auto-save ready'}
                </span>
                <button
                  type="button"
                  onClick={() => persistWorkspaceToDb(activeProject, false)}
                  disabled={saveState === 'saving'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'حفظ في حسابي' : 'Save'}</span>
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-300/90">
                <CloudOff className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'حفظ محلي مؤقت — سجّل الدخول للحفظ الدائم' : 'Local session — Sign in to save to DB'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Optional New Project Creation Row */}
      {creatingProject && workspaceScope === 'playground' && (
        <form
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          onSubmit={handleCreateProject}
          className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 text-xs"
        >
          <input
            type="text"
            value={newProjectTitle}
            onChange={(e) => setNewProjectTitle(e.target.value)}
            placeholder={lang === 'ar' ? 'اسم المشروع (مثلاً: موقعي الشخصي)' : 'Project title...'}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white w-52 focus:outline-none focus:border-blue-500"
          />
          <select
            value={newProjectPreset}
            onChange={(e) => setNewProjectPreset(e.target.value as StarterPreset)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 focus:outline-none"
          >
            <option value="web">{lang === 'ar' ? 'قالب ويب مترابط (HTML + CSS + JS)' : 'Linked Web (HTML + CSS + JS)'}</option>
            <option value="javascript">{lang === 'ar' ? 'قالب JavaScript متعدد الملفات' : 'JavaScript Modules'}</option>
            <option value="python">{lang === 'ar' ? 'قالب Python متعدد الملفات' : 'Python Multi-File'}</option>
            <option value="cpp">{lang === 'ar' ? 'قالب C++ (Header + Main)' : 'C++ Header + Main'}</option>
          </select>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
          >
            {lang === 'ar' ? 'إنشاء المشروع' : 'Create'}
          </button>
          <button
            type="button"
            onClick={() => setCreatingProject(false)}
            className="px-2 py-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
        </form>
      )}

      {/* Main Toolbar (always LTR for code ergonomics) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 bg-slate-900 border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={lang === 'ar' ? 'إظهار/إخفاء الملفات' : 'Toggle files panel'}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
          </button>

          <span className="text-xs font-mono font-semibold text-slate-200">
            {activeFile.name}
          </span>

          {allowLanguageSwitch && (
            <div className="flex flex-wrap items-center gap-1 bg-slate-800 p-0.5 rounded-lg">
              {(['javascript', 'python', 'html', 'css', 'cpp'] as CodeLanguage[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => handleSwitchLanguage(l)}
                  className={`px-2 py-1 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeLang === l ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {l === 'javascript' ? 'JS' : l === 'cpp' ? 'C++' : l.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeProject.files.length > 1 && (
            <div className="hidden sm:flex items-center gap-1 text-[11px] text-slate-400 mr-1">
              <span>{lang === 'ar' ? 'نقطة التشغيل:' : 'Entry:'}</span>
              <select
                value={activeProject.entry_file}
                onChange={(e) => {
                  const nextEntry = e.target.value;
                  updateActiveProject((proj) => ({ ...proj, entry_file: nextEntry }));
                }}
                className="px-2 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200 font-mono text-[11px] focus:outline-none"
              >
                {activeProject.files.map((f) => (
                  <option key={f.name} value={f.name}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={openDownloadModal}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>{lang === 'ar' ? 'تنزيل ملفات' : 'Download'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? labels.copied : labels.copyCode}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{labels.resetCode}</span>
          </button>

          <button
            type="button"
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{labels.runCode}</span>
          </button>
        </div>
      </div>

      {/* Body: File Explorer + Code Editor + Output/Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
        {/* File Explorer Sidebar */}
        {sidebarOpen && (
          <aside className={`lg:col-span-3 xl:col-span-2 flex flex-col bg-slate-900/70 ${heightClass}`}>
            <div className="flex items-center justify-between gap-1 px-3 py-2 border-b border-slate-800 text-[11px] font-semibold text-slate-400">
              <span className="truncate">{lang === 'ar' ? 'ملفات المشروع' : 'FILES'}</span>
              <div className="flex items-center gap-1 shrink-0">
                <label
                  title={lang === 'ar' ? 'رفع ملف كود من جهازك' : 'Upload file from device'}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'رفع' : 'Upload'}</span>
                  <input
                    type="file"
                    multiple
                    accept=".html,.htm,.css,.scss,.js,.mjs,.cjs,.jsx,.ts,.tsx,.py,.pyw,.cpp,.cc,.cxx,.c,.ino,.h,.hpp,.hh,.hxx,.json,.txt,.md,.csv,.xml,.svg,.yaml,.yml,.sql"
                    onChange={handleUploadDeviceCodeFiles}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setAddingFile((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <FilePlus2 className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'جديد' : 'New'}</span>
                </button>
              </div>
            </div>

            {addingFile && (
              <form onSubmit={(e) => handleAddFile(e)} className="p-2 border-b border-slate-800 bg-slate-950/60 space-y-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="style.css / app.js / mod.py / main.cpp"
                  className="w-full px-2 py-1 text-xs font-mono rounded bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                />
                <div className="flex flex-wrap gap-1">
                  {(activeLang === 'cpp'
                    ? ['main.cpp', 'utils.cpp', 'utils.h', 'math.hpp', 'data.json', 'notes.txt']
                    : activeLang === 'python'
                      ? ['main.py', 'helpers.py', 'data.json', 'main.cpp', 'app.js', 'notes.md']
                      : ['index.html', 'style.css', 'app.js', 'helpers.py', 'main.cpp', 'utils.h', 'data.json']
                  )
                    .filter((preset) => !activeProject.files.some((f) => f.name === preset))
                    .slice(0, 5)
                    .map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleAddFile(undefined, preset)}
                        className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        +{preset}
                      </button>
                    ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    className="flex-1 py-1 text-[11px] font-semibold rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                  >
                    {lang === 'ar' ? 'إضافة' : 'Add'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingFile(false)}
                    className="px-2 py-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              </form>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/40">
              {activeProject.files.map((f) => {
                const isSelected = f.name === activeFile.name;
                const isEntry = f.name === activeProject.entry_file;
                const badge = FILE_BADGE_MAP[f.language] || FILE_BADGE_MAP.text;
                return (
                  <div
                    key={f.name}
                    className={`group flex items-center justify-between gap-1 px-2.5 py-2 text-xs transition-colors ${
                      isSelected ? 'bg-blue-600/20 text-white' : 'text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    {renamingFile === f.name ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => handleCommitRename(f.name)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRename(f.name);
                          if (e.key === 'Escape') setRenamingFile(null);
                        }}
                        className="flex-1 px-1.5 py-0.5 text-xs font-mono rounded bg-slate-950 border border-blue-500 text-white focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveFileName(f.name)}
                        className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                      >
                        <FileCode2 className={`w-3.5 h-3.5 shrink-0 ${badge.cls}`} />
                        <span className="truncate font-mono text-[12px]">{f.name}</span>
                        {isEntry && (
                          <span
                            title={lang === 'ar' ? 'ملف التشغيل الرئيسي' : 'Entry point'}
                            className="text-[10px] text-emerald-400 font-mono shrink-0"
                          >
                            ★
                          </span>
                        )}
                      </button>
                    )}

                    <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 shrink-0">
                      {!isSelected && (
                        <button
                          type="button"
                          onClick={() => handleInsertLinkSnippet(f.name)}
                          title={
                            lang === 'ar'
                              ? `ربط ${f.name} داخل ${activeFile.name}`
                              : `Link ${f.name} into ${activeFile.name}`
                          }
                          className="p-1 rounded hover:bg-slate-700 text-sky-400 cursor-pointer"
                        >
                          <Link2 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingFile(f.name);
                          setRenameDraft(f.name);
                        }}
                        title={lang === 'ar' ? 'إعادة تسمية' : 'Rename'}
                        className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {activeProject.files.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(f.name)}
                          title={lang === 'ar' ? 'حذف الملف' : 'Delete file'}
                          className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
              className="p-2.5 border-t border-slate-800 text-[10px] text-slate-400 leading-relaxed"
            >
              {lang === 'ar'
                ? 'اضغط أيقونة السلسلة لربط أي ملف داخل الكود الحالي، أو نزّل ملفاتك بضغطة زر.'
                : 'Click the link icon on any file to insert its import/link tag into the active file.'}
            </div>
          </aside>
        )}

        {/* Code Editor Area */}
        <div
          className={`${
            sidebarOpen ? 'lg:col-span-5 xl:col-span-5' : 'lg:col-span-7'
          } flex flex-col bg-slate-950 ${heightClass}`}
        >
          {/* Open File Tabs */}
          <div className="flex items-center gap-1 px-2 py-1.5 bg-slate-900/50 border-b border-slate-800 overflow-x-auto">
            {activeProject.files.map((f) => {
              const isSelected = f.name === activeFile.name;
              return (
                <button
                  key={f.name}
                  type="button"
                  onClick={() => setActiveFileName(f.name)}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-slate-800 text-white border border-slate-700'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                  }`}
                >
                  {f.name}
                </button>
              );
            })}
          </div>

          <div className="flex-1 flex overflow-auto">
            <div className="select-none py-3 px-3 text-end text-xs font-mono text-slate-600 bg-slate-950 border-r border-slate-900 leading-6 tabular-nums">
              {Array.from({ length: lineCount }, (_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              dir="ltr"
              spellCheck={false}
              value={activeFile.content}
              onChange={(e) => handleCodeEdit(e.target.value)}
              onKeyDown={handleKeyDown}
              className="code-editor flex-1 w-full h-full p-3 bg-transparent text-slate-100 font-mono text-[13px] leading-6 focus:outline-none resize-none"
              placeholder="// Write your code here..."
            />
          </div>
        </div>

        {/* Output / Live Preview */}
        <div
          className={`${
            sidebarOpen ? 'lg:col-span-4 xl:col-span-5' : 'lg:col-span-5'
          } flex flex-col bg-slate-900/60 ${heightClass}`}
        >
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 text-xs font-medium text-slate-400">
            <span className="inline-flex items-center gap-1.5 truncate">
              {isVisualPreview ? <Eye className="w-3.5 h-3.5 shrink-0" /> : <Terminal className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">
                {isVisualPreview
                  ? `${labels.livePreview}${previewPageName ? ` (${previewPageName})` : ''}`
                  : labels.outputConsole}
              </span>
            </span>

            <div className="flex items-center gap-2 shrink-0">
              {isVisualPreview && (
                <button
                  type="button"
                  onClick={() => setShowWebConsole((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                    showWebConsole ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <Terminal className="w-3 h-3" />
                  <span>Console ({outputLines.length})</span>
                </button>
              )}
              {!isVisualPreview && outputLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setOutputLines([])}
                  className="text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                  title="Clear"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {isVisualPreview ? (
            <div className="flex-1 flex flex-col min-h-0">
              <iframe
                ref={previewIframeRef}
                title="Live Multi-File Preview"
                sandbox="allow-scripts"
                srcDoc={htmlPreview}
                className="flex-1 w-full bg-white border-0 min-h-0"
              />
              {showWebConsole && (
                <div className="h-32 border-t border-slate-800 bg-slate-950 p-2.5 overflow-auto font-mono text-[11px] space-y-1">
                  {outputLines.length === 0 ? (
                    <div className="text-slate-500 italic">No console messages yet...</div>
                  ) : (
                    outputLines.map((line, i) => (
                      <div
                        key={i}
                        className={
                          line.kind === 'err'
                            ? 'text-rose-400 whitespace-pre-wrap'
                            : line.kind === 'info'
                              ? 'text-amber-300'
                              : 'text-emerald-300 whitespace-pre-wrap'
                        }
                      >
                        &gt; {line.text}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 p-3 overflow-auto font-mono text-xs space-y-1.5 leading-5">
              {outputLines.length === 0 ? (
                <div className="text-slate-500 italic">Click &quot;{labels.runCode}&quot; to execute code...</div>
              ) : (
                outputLines.map((line, i) => (
                  <div
                    key={i}
                    className={
                      line.kind === 'err'
                        ? 'text-rose-400 whitespace-pre-wrap'
                        : line.kind === 'info'
                          ? 'text-slate-500 border-t border-slate-800/70 pt-1 mt-1'
                          : 'text-emerald-300 whitespace-pre-wrap'
                    }
                  >
                    {line.kind === 'log' ? `> ${line.text}` : line.text}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Selective File Download Modal */}
      {downloadModalOpen && (
        <div
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-sm font-bold">
                  {lang === 'ar' ? 'تحديد الملفات للتنزيل' : 'Select Files to Download'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDownloadModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {lang === 'ar'
                    ? `المحدد: ${selectedDownloadFiles.size} من ${activeProject.files.length} ملف`
                    : `Selected: ${selectedDownloadFiles.size} of ${activeProject.files.length}`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedDownloadFiles(new Set(activeProject.files.map((f) => f.name)))}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    {lang === 'ar' ? 'تحديد الكل' : 'Select All'}
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedDownloadFiles(new Set())}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء التحديد' : 'Clear'}
                  </button>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {activeProject.files.map((f) => {
                  const checked = selectedDownloadFiles.has(f.name);
                  const bytes = new Blob([f.content || '']).size;
                  return (
                    <button
                      key={f.name}
                      type="button"
                      onClick={() => toggleDownloadSelection(f.name)}
                      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="font-mono font-semibold truncate">{f.name}</span>
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                        {bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={downloadingZip || selectedDownloadFiles.size === 0}
                  onClick={handleDownloadSelectedZip}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  <Package className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'تنزيل المحدد (ZIP)' : 'Download ZIP'}</span>
                </button>
                <button
                  type="button"
                  disabled={selectedDownloadFiles.size === 0}
                  onClick={handleDownloadSelectedIndividually}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                >
                  <Compass className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'تنزيل كل ملف منفرد' : 'Download Separately'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
