import JSZip from 'jszip';
import type { CodeLanguage, CodeWorkspaceFile, LessonSubmittedFile } from '../types.ts';

export type WorkspaceFileLanguage = CodeLanguage | 'json' | 'text';

export interface SandboxLogLine {
  kind: 'log' | 'err' | 'info';
  text: string;
}

export const DEFAULT_SNIPPETS: Record<CodeLanguage, string> = {
  javascript: `// Try editing and running JavaScript
function factorial(n) {
  if (n <= 1) return 1;
  return n * factorial(n - 1);
}

for (let i = 1; i <= 6; i++) {
  console.log(i + "! =", factorial(i));
}`,
  python: `# Python Educational Sandbox
def square(n):
  return n * n

for i in range(1, 6):
  print("Square of", i, "=", square(i))`,
  html: `<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: system-ui, sans-serif; padding: 24px; background: #f8fafc; }
    .card { background: white; padding: 20px; border-radius: 14px; border: 1px solid #e2e8f0; }
    h1 { color: #2563eb; margin: 0 0 8px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Hello Web!</h1>
    <p>Edit HTML and press Run to preview live.</p>
  </div>
</body>
</html>`,
  css: `/* Live CSS Sandbox — styles apply to the preview card */
body {
  font-family: system-ui, sans-serif;
  background: linear-gradient(135deg, #eff6ff, #f8fafc);
  padding: 24px;
  margin: 0;
}
.card {
  background: #ffffff;
  border: 1px solid #bfdbfe;
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 10px 25px rgba(37, 99, 235, 0.08);
}
.badge {
  display: inline-block;
  background: #2563eb;
  color: #fff;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
}
h1 { color: #0f172a; margin: 12px 0 6px; font-size: 20px; }
p { color: #475569; font-size: 14px; line-height: 1.6; }
button {
  margin-top: 10px;
  background: #0f172a;
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 8px;
  cursor: pointer;
}`,
  cpp: `// C++ Educational Sandbox
#include <iostream>
using namespace std;

int main() {
  cout << "Hello from C++!" << endl;
  int sum = 0;
  for (int i = 1; i <= 5; i++) {
    sum += i;
    cout << "Step " << i << " -> sum = " << sum << endl;
  }
  return 0;
}`,
};

export const CPP_HEADER_EXTENSIONS = ['.h', '.hpp', '.hh', '.hxx', '.h++', '.inl'] as const;
export const CPP_SOURCE_EXTENSIONS = ['.cpp', '.cc', '.cxx', '.c++', '.cp', '.c', '.ino'] as const;
export const HTML_EXTENSIONS = ['.html', '.htm', '.xhtml'] as const;
export const CSS_EXTENSIONS = ['.css', '.scss', '.sass', '.less'] as const;
export const JS_EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'] as const;
export const PY_EXTENSIONS = ['.py', '.pyw', '.pyi'] as const;
export const JSON_EXTENSIONS = ['.json', '.jsonc', '.geojson'] as const;
export const TEXT_EXTENSIONS = [
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.xml',
  '.svg',
  '.yaml',
  '.yml',
  '.sql',
  '.env',
  '.ini',
  '.conf',
  '.log',
] as const;

function hasAnyExtension(filename: string, exts: readonly string[]): boolean {
  const lower = filename.trim().toLowerCase();
  return exts.some((ext) => lower.endsWith(ext));
}

export function isCppHeaderFilename(filename: string): boolean {
  return hasAnyExtension(filename, CPP_HEADER_EXTENSIONS);
}

export function isCppSourceFilename(filename: string): boolean {
  return hasAnyExtension(filename, CPP_SOURCE_EXTENSIONS);
}

export function inferLanguageFromFilename(filename: string): WorkspaceFileLanguage {
  if (hasAnyExtension(filename, HTML_EXTENSIONS)) return 'html';
  if (hasAnyExtension(filename, CSS_EXTENSIONS)) return 'css';
  if (hasAnyExtension(filename, PY_EXTENSIONS)) return 'python';
  if (isCppSourceFilename(filename) || isCppHeaderFilename(filename)) return 'cpp';
  if (hasAnyExtension(filename, JSON_EXTENSIONS)) return 'json';
  if (hasAnyExtension(filename, TEXT_EXTENSIONS)) return 'text';
  if (hasAnyExtension(filename, JS_EXTENSIONS)) return 'javascript';
  return 'javascript';
}

export function getExtensionForLanguage(lang: CodeLanguage): string {
  if (lang === 'html') return 'html';
  if (lang === 'css') return 'css';
  if (lang === 'python') return 'py';
  if (lang === 'cpp') return 'cpp';
  return 'js';
}

export function sanitizeClientFilename(raw: string): string | null {
  const cleaned = raw.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.length > 100) return null;
  if (cleaned.includes('..') || cleaned.includes('//')) return null;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._+/-]*$/.test(cleaned)) return null;
  return cleaned;
}

export function getDefaultTemplateForFilename(filename: string): string {
  if (hasAnyExtension(filename, HTML_EXTENSIONS)) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${filename}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="card">
    <h1>Page: ${filename}</h1>
    <p>Linked seamlessly with your CSS &amp; JavaScript files.</p>
  </div>
  <script src="app.js"></script>
</body>
</html>`;
  }
  if (hasAnyExtension(filename, CSS_EXTENSIONS)) {
    return `/* Styles in ${filename} */
body {
  font-family: system-ui, sans-serif;
  background: #f8fafc;
  color: #0f172a;
  padding: 24px;
}
.card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  padding: 20px;
}`;
  }
  if (hasAnyExtension(filename, PY_EXTENSIONS)) {
    return `# Module: ${filename}
def greet(name):
  return "Hello, " + name + "!"
`;
  }
  if (isCppHeaderFilename(filename)) {
    return `#pragma once
// Header: ${filename}
int addNumbers(int a, int b) {
  return a + b;
}
`;
  }
  if (isCppSourceFilename(filename)) {
    return `#include <iostream>
using namespace std;

int main() {
  cout << "Running ${filename}" << endl;
  return 0;
}
`;
  }
  if (hasAnyExtension(filename, JSON_EXTENSIONS)) {
    return `{
  "app": "Code Pack AI",
  "items": ["HTML", "CSS", "JavaScript", "Python", "C++"]
}
`;
  }
  if (hasAnyExtension(filename, TEXT_EXTENSIONS)) {
    return `Notes for ${filename}\n`;
  }
  return `// Module: ${filename}
export function greet(name) {
  return "Hello, " + name + "!";
}
`;
}

export function computeRelativePath(fromFile: string, targetFile: string): string {
  const fromParts = fromFile.split('/').slice(0, -1);
  const toParts = targetFile.split('/');
  let common = 0;
  while (common < fromParts.length && common < toParts.length - 1 && fromParts[common] === toParts[common]) {
    common++;
  }
  const ups = fromParts.length - common;
  const relParts = [...Array(ups).fill('..'), ...toParts.slice(common)];
  return relParts.join('/');
}

export function getLinkSnippetForFile(targetFile: string, activeFile: CodeWorkspaceFile | null): string {
  const rel = activeFile ? computeRelativePath(activeFile.name, targetFile) : targetFile;
  const targetLang = inferLanguageFromFilename(targetFile);
  const activeLang = activeFile ? activeFile.language : 'html';

  if (activeLang === 'html') {
    if (targetLang === 'css') return `<link rel="stylesheet" href="${rel}" />`;
    if (targetLang === 'javascript') return `<script src="${rel}"></script>`;
    if (targetLang === 'html') return `<a href="${rel}">${targetFile}</a>`;
  }
  if (activeLang === 'javascript') {
    const modPath = rel.startsWith('.') ? rel : `./${rel}`;
    if (targetLang === 'json') return `const data = require('${modPath}');`;
    return `import { } from '${modPath}';`;
  }
  if (activeLang === 'python') {
    const modName = targetFile.replace(/\.(py|pyw|pyi)$/i, '').replace(/\//g, '.');
    return `from ${modName} import *`;
  }
  if (activeLang === 'cpp') {
    return `#include "${rel}"`;
  }
  return rel;
}

export function resolveWorkspaceFile(
  files: CodeWorkspaceFile[],
  specifier: string,
  fromFileName?: string,
  extraExts: string[] = []
): CodeWorkspaceFile | null {
  const cleanSpec = specifier.trim().split('?')[0].split('#')[0].replace(/\\/g, '/');
  if (!cleanSpec || /^(https?:|data:|mailto:|tel:|javascript:)/i.test(cleanSpec)) return null;

  const candidates: string[] = [];
  const normalizeParts = (baseDirParts: string[], relPath: string): string | null => {
    const stack = relPath.startsWith('/') ? [] : [...baseDirParts];
    for (const seg of relPath.replace(/^\/+/, '').split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (stack.length === 0) return null;
        stack.pop();
      } else {
        stack.push(seg);
      }
    }
    return stack.join('/');
  };

  const baseDir = fromFileName ? fromFileName.split('/').slice(0, -1) : [];
  const resolved = normalizeParts(baseDir, cleanSpec);
  if (resolved) candidates.push(resolved);
  candidates.push(cleanSpec.replace(/^\.\//, '').replace(/^\/+/, ''));

  const withExts: string[] = [];
  for (const c of candidates) {
    withExts.push(c);
    for (const ext of extraExts) {
      if (!c.endsWith(ext)) withExts.push(`${c}${ext}`);
    }
  }

  for (const cand of withExts) {
    const exact = files.find((f) => f.name === cand);
    if (exact) return exact;
    const ci = files.find((f) => f.name.toLowerCase() === cand.toLowerCase());
    if (ci) return ci;
  }
  return null;
}

export function buildCssPreviewDoc(cssCode: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>${cssCode}</style>
</head>
<body>
  <div class="card">
    <span class="badge">CSS Live Preview</span>
    <h1>Style Your Interface</h1>
    <p>Edit the CSS rules and click Run to watch this card update immediately, or add an index.html file to link your own layout.</p>
    <ul>
      <li>Flexbox &amp; Grid Ready</li>
      <li>Colors, Shadows &amp; Spacing</li>
    </ul>
    <button type="button">Interactive Button</button>
  </div>
</body>
</html>`;
}

function escapeInlineScript(code: string): string {
  return code.replace(/<\/script>/gi, '<\\/script>');
}

function transformModuleToCommonJs(code: string): string {
  let out = code;

  // Handle `import * as ns from './mod'`
  out = out.replace(
    /^\s*import\s+\*\s+as\s+([a-zA-Z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
    (_m, ns, spec) => `const ${ns} = require('${spec}');`
  );

  // Handle `import def, { a, b as c } from './mod'`
  out = out.replace(
    /^\s*import\s+([a-zA-Z_$][\w$]*)\s*,\s*\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
    (_m, defName, named, spec) => {
      const mapped = named.replace(/\bas\b/g, ':');
      return `const __mod_${defName} = require('${spec}'); const ${defName} = __mod_${defName}.default ?? __mod_${defName}; const {${mapped}} = __mod_${defName};`;
    }
  );

  // Handle `import { a, b as c } from './mod'`
  out = out.replace(
    /^\s*import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
    (_m, named, spec) => {
      const mapped = named.replace(/\bas\b/g, ':');
      return `const {${mapped}} = require('${spec}');`;
    }
  );

  // Handle `import def from './mod'`
  out = out.replace(
    /^\s*import\s+([a-zA-Z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
    (_m, defName, spec) =>
      `const __mod_${defName} = require('${spec}'); const ${defName} = __mod_${defName} && __mod_${defName}.__esModule ? __mod_${defName}.default : __mod_${defName};`
  );

  // Handle side-effect `import './mod'`
  out = out.replace(/^\s*import\s+['"]([^'"]+)['"]\s*;?/gm, (_m, spec) => `require('${spec}');`);

  // Handle `export default function name(...)` or `export default ...`
  out = out.replace(
    /^\s*export\s+default\s+function\s+([a-zA-Z_$][\w$]*)/gm,
    (_m, name) => `exports.__esModule = true; function ${name}`
  );
  out = out.replace(
    /^\s*export\s+default\s+/gm,
    `exports.__esModule = true; exports.default = `
  );

  // Handle `export async function name` / `export function name`
  out = out.replace(
    /^\s*export\s+(async\s+)?function\s+([a-zA-Z_$][\w$]*)/gm,
    (_m, asyncKw, name) => `exports.__esModule = true; exports.${name} = ${asyncKw || ''}function ${name}`
  );

  // Handle `export class Name`
  out = out.replace(
    /^\s*export\s+class\s+([a-zA-Z_$][\w$]*)/gm,
    (_m, name) => `exports.__esModule = true; class ${name}`
  );

  // Handle `export const/let/var name = ...`
  out = out.replace(
    /^\s*export\s+(const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=/gm,
    (_m, kw, name) => `exports.__esModule = true; ${kw} ${name} = exports.${name} =`
  );

  // Handle `export { a, b as c }`
  out = out.replace(/^\s*export\s+\{([^}]+)\}\s*;?/gm, (_m, list) => {
    const assigns = list
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean)
      .map((item: string) => {
        const parts = item.split(/\s+as\s+/);
        const local = parts[0].trim();
        const exported = (parts[1] || parts[0]).trim();
        return `exports.${exported} = ${local};`;
      })
      .join(' ');
    return `exports.__esModule = true; ${assigns}`;
  });

  // Ensure exported classes & named default functions are attached to exports
  const defFnMatches = [...code.matchAll(/^\s*export\s+default\s+function\s+([a-zA-Z_$][\w$]*)/gm)];
  for (const m of defFnMatches) {
    out += `\nexports.default = ${m[1]};`;
  }
  const classMatches = [...code.matchAll(/^\s*export\s+class\s+([a-zA-Z_$][\w$]*)/gm)];
  for (const m of classMatches) {
    out += `\nexports.__esModule = true; exports.${m[1]} = ${m[1]};`;
  }

  return out;
}

export function buildLinkedWebPreview(entryHtmlName: string, files: CodeWorkspaceFile[]): string {
  const entry = resolveWorkspaceFile(files, entryHtmlName, undefined, [...HTML_EXTENSIONS]);
  if (!entry) {
    return '<!DOCTYPE html><html><body style="font-family:system-ui;padding:24px;">HTML file not found.</body></html>';
  }

  let html = entry.content || '';

  // Inline linked stylesheets: <link rel="stylesheet" href="...">
  html = html.replace(/<link\b([^>]*?)>/gi, (fullTag, attrs) => {
    if (!/rel\s*=\s*["']?stylesheet["']?/i.test(attrs)) return fullTag;
    const hrefMatch = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) return fullTag;
    const matched = resolveWorkspaceFile(files, hrefMatch[1], entry.name, [...CSS_EXTENSIONS]);
    if (!matched) return fullTag;
    return `<style data-workspace-file="${matched.name}">\n${matched.content}\n</style>`;
  });

  // Build in-browser workspace runtime (console capture, relative fetch, HTML page links, workspace module loader)
  const workspaceMap: Record<string, string> = {};
  for (const f of files) {
    workspaceMap[f.name] = f.content;
  }

  const jsModulesBundle: Record<string, string> = {};
  for (const f of files) {
    if (f.language === 'javascript' || f.language === 'json') {
      jsModulesBundle[f.name] = f.language === 'json' ? f.content : transformModuleToCommonJs(f.content);
    }
  }

  // Inline <script src="..."> tags referencing workspace files
  html = html.replace(/<script\b([^>]*?)src\s*=\s*["']([^"']+)["']([^>]*)><\/script>/gi, (fullTag, pre, srcVal, post) => {
    const matched = resolveWorkspaceFile(files, srcVal, entry.name, [...JS_EXTENSIONS]);
    if (!matched) return fullTag;
    const isModule = /type\s*=\s*["']module["']/i.test(pre + ' ' + post);
    if (isModule || /\b(import|export)\b/.test(matched.content)) {
      return `<script data-workspace-file="${matched.name}">\nif (window.__cpRunModule) { window.__cpRunModule(${JSON.stringify(
        matched.name
      )}); }\n<\/script>`;
    }
    return `<script data-workspace-file="${matched.name}">\n${escapeInlineScript(matched.content)}\n<\/script>`;
  });

  // Transform any inline <script type="module"> that uses relative imports
  html = html.replace(/<script\b([^>]*type\s*=\s*["']module["'][^>]*)>([\s\S]*?)<\/script>/gi, (_full, _attrs, body) => {
    const transformed = transformModuleToCommonJs(body);
    return `<script>\nif (window.__cpEvalModuleCode) { window.__cpEvalModuleCode(${JSON.stringify(
      entry.name
    )}, ${JSON.stringify(transformed)}); }\n<\/script>`;
  });

  const runtimeBridge = `<script>
(function() {
  var __files = ${escapeInlineScript(JSON.stringify(workspaceMap))};
  var __cjsFiles = ${escapeInlineScript(JSON.stringify(jsModulesBundle))};
  var __currentPage = ${JSON.stringify(entry.name)};
  var __moduleCache = {};

  function __post(payload) {
    try { window.parent.postMessage(Object.assign({ __cpSandbox: true, page: __currentPage }, payload), '*'); } catch(e) {}
  }

  ['log', 'warn', 'error'].forEach(function(lvl) {
    var orig = console[lvl];
    console[lvl] = function() {
      var args = Array.prototype.slice.call(arguments);
      var msg = args.map(function(a) {
        if (typeof a === 'object') {
          try { return JSON.stringify(a); } catch(e) { return String(a); }
        }
        return String(a);
      }).join(' ');
      __post({ kind: lvl === 'error' ? 'err' : lvl === 'warn' ? 'info' : 'log', text: msg });
      if (orig) orig.apply(console, args);
    };
  });

  window.addEventListener('error', function(ev) {
    __post({ kind: 'err', text: (ev.message || 'Runtime error') + (ev.lineno ? ' (line ' + ev.lineno + ')' : '') });
  });

  function __resolvePath(fromFile, spec) {
    var clean = String(spec || '').trim().split('?')[0].split('#')[0].replace(/\\\\/g, '/');
    var base = fromFile ? fromFile.split('/').slice(0, -1) : [];
    var stack = clean.charAt(0) === '/' ? [] : base.slice();
    var parts = clean.replace(/^\\/+/, '').split('/');
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') { if (stack.length) stack.pop(); }
      else stack.push(seg);
    }
    var joined = stack.join('/');
    var bare = clean.replace(/^\\.\\//, '');
    var candidates = [
      joined,
      joined + '.js',
      joined + '.mjs',
      joined + '.cjs',
      joined + '.jsx',
      joined + '.ts',
      joined + '.json',
      bare,
      bare + '.js',
      bare + '.mjs',
      bare + '.json',
    ];
    for (var k = 0; k < candidates.length; k++) {
      if (Object.prototype.hasOwnProperty.call(__cjsFiles, candidates[k]) || Object.prototype.hasOwnProperty.call(__files, candidates[k])) {
        return candidates[k];
      }
    }
    return null;
  }

  window.__cpRunModule = function(fileName) {
    if (__moduleCache[fileName]) return __moduleCache[fileName].exports;
    if (!Object.prototype.hasOwnProperty.call(__cjsFiles, fileName)) {
      throw new Error('Cannot find module: ' + fileName);
    }
    if (fileName.toLowerCase().endsWith('.json')) {
      var parsed = JSON.parse(__cjsFiles[fileName]);
      __moduleCache[fileName] = { exports: parsed };
      return parsed;
    }
    var mod = { exports: {} };
    __moduleCache[fileName] = mod;
    var localReq = function(spec) {
      var target = __resolvePath(fileName, spec);
      if (!target) throw new Error('Module not found: ' + spec);
      return window.__cpRunModule(target);
    };
    var fn = new Function('require', 'module', 'exports', __cjsFiles[fileName]);
    fn(localReq, mod, mod.exports);
    return mod.exports;
  };

  window.__cpEvalModuleCode = function(fromName, code) {
    var mod = { exports: {} };
    var localReq = function(spec) {
      var target = __resolvePath(fromName, spec);
      if (!target) throw new Error('Module not found: ' + spec);
      return window.__cpRunModule(target);
    };
    var fn = new Function('require', 'module', 'exports', code);
    fn(localReq, mod, mod.exports);
  };

  var origFetch = window.fetch;
  window.fetch = function(input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url && !/^(https?:|data:|blob:)/i.test(url)) {
      var resolved = __resolvePath(__currentPage, url);
      if (resolved && Object.prototype.hasOwnProperty.call(__files, resolved)) {
        var content = __files[resolved];
        return Promise.resolve(new Response(content, { status: 200, headers: { 'Content-Type': resolved.endsWith('.json') ? 'application/json' : 'text/plain' } }));
      }
    }
    return origFetch ? origFetch.apply(window, arguments) : Promise.reject(new Error('Network unavailable'));
  };

  document.addEventListener('click', function(ev) {
    var el = ev.target;
    while (el && el.tagName !== 'A') el = el.parentElement;
    if (!el) return;
    var href = el.getAttribute('href');
    if (!href || href.charAt(0) === '#' || /^(https?:|mailto:|tel:|javascript:)/i.test(href)) return;
    var resolved = __resolvePath(__currentPage, href);
    if (resolved && /\\.(html?|xhtml)$/i.test(resolved)) {
      ev.preventDefault();
      __post({ navigateHtml: resolved });
    }
  });
})();
<\/script>`;

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${runtimeBridge}`);
  } else {
    html = `${runtimeBridge}\n${html}`;
  }
  return html;
}

export function runLinkedJavaScript(entryName: string, files: CodeWorkspaceFile[]): SandboxLogLine[] {
  const logs: SandboxLogLine[] = [];
  const fakeConsole = {
    log: (...args: any[]) =>
      logs.push({
        kind: 'log',
        text: args.map((a) => (typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a))).join(' '),
      }),
    error: (...args: any[]) =>
      logs.push({
        kind: 'err',
        text: args.map((a) => String(a)).join(' '),
      }),
    warn: (...args: any[]) =>
      logs.push({
        kind: 'info',
        text: args.map((a) => String(a)).join(' '),
      }),
  };

  const entry = resolveWorkspaceFile(files, entryName, undefined, [...JS_EXTENSIONS]);
  if (!entry) {
    return [{ kind: 'err', text: `Entry file not found: ${entryName}` }];
  }

  const moduleCache = new Map<string, { exports: any }>();

  const loadModule = (targetFile: CodeWorkspaceFile): any => {
    const cached = moduleCache.get(targetFile.name);
    if (cached) return cached.exports;

    if (targetFile.language === 'json' || hasAnyExtension(targetFile.name, JSON_EXTENSIONS)) {
      const parsed = JSON.parse(targetFile.content || '{}');
      moduleCache.set(targetFile.name, { exports: parsed });
      return parsed;
    }

    const mod = { exports: {} as any };
    moduleCache.set(targetFile.name, mod);

    const localRequire = (specifier: string) => {
      const dep = resolveWorkspaceFile(files, specifier, targetFile.name, [...JS_EXTENSIONS, ...JSON_EXTENSIONS]);
      if (!dep) {
        throw new Error(`Module not found: "${specifier}" (imported from ${targetFile.name})`);
      }
      return loadModule(dep);
    };

    const transformed = transformModuleToCommonJs(targetFile.content);
    const fn = new Function('console', 'require', 'module', 'exports', `"use strict";\n${transformed}`);
    const ret = fn(fakeConsole, localRequire, mod, mod.exports);
    if (targetFile.name === entry.name && ret !== undefined) {
      logs.push({ kind: 'info', text: `Return: ${typeof ret === 'object' ? JSON.stringify(ret) : String(ret)}` });
    }
    return mod.exports;
  };

  const start = performance.now();
  try {
    loadModule(entry);
  } catch (err: any) {
    logs.push({ kind: 'err', text: `${err?.name || 'Error'}: ${err?.message || String(err)}` });
  }
  const elapsed = (performance.now() - start).toFixed(1);
  logs.push({ kind: 'info', text: `Executed ${entry.name} in ${elapsed} ms (JavaScript)` });
  return logs;
}

interface PythonModuleScope {
  env: Record<string, any>;
  funcs: Record<string, { params: string[]; body: string[]; envRef: Record<string, any> }>;
}

export function runLinkedPython(entryName: string, files: CodeWorkspaceFile[]): { logs: string[]; error?: string } {
  const logs: string[] = [];
  const moduleScopes = new Map<string, PythonModuleScope>();

  const splitTopArgs = (str: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let depth = 0;
    let quote: string | null = null;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (quote) {
        cur += ch;
        if (ch === quote && str[i - 1] !== '\\') quote = null;
      } else {
        if (ch === '"' || ch === "'") quote = ch;
        else if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        if (ch === ',' && depth === 0) {
          out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };

  const getIndent = (line: string) => line.match(/^(\s*)/)?.[1].length || 0;

  const evalExpr = (expr: string, scope: PythonModuleScope, localEnv: Record<string, any>): any => {
    const trimmed = expr.trim();
    if (!trimmed) return undefined;

    const rangeMatch = trimmed.match(/^range\((.+)\)$/);
    if (rangeMatch) {
      const args = splitTopArgs(rangeMatch[1]).map((a) => Number(evalExpr(a, scope, localEnv)));
      const start = args.length > 1 ? args[0] : 0;
      const stop = args.length > 1 ? args[1] : args[0];
      const step = args.length > 2 ? args[2] : 1;
      const arr: number[] = [];
      for (let i = start; step > 0 ? i < stop : i > stop; i += step) arr.push(i);
      return arr;
    }

    const lenM = trimmed.match(/^len\((.+)\)$/);
    if (lenM) return evalExpr(lenM[1], scope, localEnv)?.length ?? 0;
    const sumM = trimmed.match(/^sum\((.+)\)$/);
    if (sumM) {
      const v = evalExpr(sumM[1], scope, localEnv);
      return Array.isArray(v) ? v.reduce((a, b) => a + Number(b), 0) : 0;
    }
    const maxM = trimmed.match(/^max\((.+)\)$/);
    if (maxM) {
      const v = evalExpr(maxM[1], scope, localEnv);
      return Array.isArray(v) ? Math.max(...v) : v;
    }
    const minM = trimmed.match(/^min\((.+)\)$/);
    if (minM) {
      const v = evalExpr(minM[1], scope, localEnv);
      return Array.isArray(v) ? Math.min(...v) : v;
    }

    // Module function call: alias.fn(args)
    const modFnCall = trimmed.match(/^([a-zA-Z_]\w*)\.([a-zA-Z_]\w*)\((.*)\)$/);
    if (modFnCall) {
      const modObj = localEnv[modFnCall[1]];
      if (modObj && typeof modObj[modFnCall[2]] === 'function') {
        const args = modFnCall[3].trim()
          ? splitTopArgs(modFnCall[3]).map((a) => evalExpr(a, scope, localEnv))
          : [];
        return modObj[modFnCall[2]](...args);
      }
    }

    const fnCall = trimmed.match(/^([a-zA-Z_]\w*)\((.*)\)$/);
    if (fnCall) {
      if (scope.funcs[fnCall[1]]) {
        const fn = scope.funcs[fnCall[1]];
        const args = fnCall[2].trim() ? splitTopArgs(fnCall[2]).map((a) => evalExpr(a, scope, localEnv)) : [];
        const childEnv = { ...fn.envRef };
        fn.params.forEach((p, idx) => {
          childEnv[p] = args[idx];
        });
        const res = execBlock(fn.body, scope, childEnv, entryName);
        if (res.returned) return res.returnValue;
        return undefined;
      }
      if (typeof localEnv[fnCall[1]] === 'function') {
        const args = fnCall[2].trim() ? splitTopArgs(fnCall[2]).map((a) => evalExpr(a, scope, localEnv)) : [];
        return localEnv[fnCall[1]](...args);
      }
    }

    const jsSafe = trimmed
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g, 'null')
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\s+/g, '!')
      .replace(/\/\//g, '/*div*/');

    if (/\b(window|document|fetch|eval|Function|globalThis|process|import|require)\b/.test(jsSafe)) {
      throw new Error('Restricted identifier in educational sandbox');
    }

    const keys = Object.keys(localEnv);
    const vals = keys.map((k) => localEnv[k]);
    const evaluator = new Function(...keys, `"use strict"; return (${jsSafe});`);
    return evaluator(...vals);
  };

  const loadPyModule = (moduleSpec: string, fromFile: string): Record<string, any> => {
    const relPath = moduleSpec.replace(/\./g, '/');
    const file = resolveWorkspaceFile(files, relPath, fromFile, [...PY_EXTENSIONS]);
    if (!file) {
      throw new Error(`ModuleNotFoundError: No module named '${moduleSpec}'`);
    }
    const existing = moduleScopes.get(file.name);
    if (existing) {
      return buildModuleProxy(existing);
    }
    const modScope: PythonModuleScope = { env: {}, funcs: {} };
    moduleScopes.set(file.name, modScope);
    execBlock(file.content.split('\n'), modScope, modScope.env, file.name);
    return buildModuleProxy(modScope);
  };

  const buildModuleProxy = (modScope: PythonModuleScope): Record<string, any> => {
    const out: Record<string, any> = { ...modScope.env };
    for (const [fnName, fn] of Object.entries(modScope.funcs)) {
      out[fnName] = (...args: any[]) => {
        const childEnv = { ...modScope.env };
        fn.params.forEach((p, idx) => {
          childEnv[p] = args[idx];
        });
        const res = execBlock(fn.body, modScope, childEnv, entryName);
        return res.returned ? res.returnValue : undefined;
      };
    }
    return out;
  };

  const execBlock = (
    lines: string[],
    scope: PythonModuleScope,
    localEnv: Record<string, any>,
    currentFile: string
  ): { returned?: boolean; returnValue?: any } => {
    let i = 0;
    let guard = 0;
    while (i < lines.length) {
      if (++guard > 2000) throw new Error('Execution limit reached (infinite loop guard)');
      const raw = lines[i];
      const line = raw.trim();
      if (!line || line.startsWith('#')) {
        i++;
        continue;
      }

      const baseIndent = getIndent(raw);

      // `import mod` or `import mod as alias`
      const importMatch = line.match(/^import\s+([a-zA-Z_][\w.]*)(?:\s+as\s+([a-zA-Z_]\w*))?$/);
      if (importMatch) {
        const modName = importMatch[1];
        const alias = importMatch[2] || modName.split('.').pop()!;
        localEnv[alias] = loadPyModule(modName, currentFile);
        i++;
        continue;
      }

      // `from mod import a, b` or `from mod import *`
      const fromMatch = line.match(/^from\s+([a-zA-Z_][\w.]*)\s+import\s+(.+)$/);
      if (fromMatch) {
        const modProxy = loadPyModule(fromMatch[1], currentFile);
        const items = fromMatch[2].trim();
        if (items === '*') {
          Object.assign(localEnv, modProxy);
        } else {
          for (const part of items.split(',')) {
            const p = part.trim();
            const asM = p.match(/^([a-zA-Z_]\w*)(?:\s+as\s+([a-zA-Z_]\w*))?$/);
            if (asM) {
              const orig = asM[1];
              const target = asM[2] || orig;
              if (!(orig in modProxy)) {
                throw new Error(`ImportError: cannot import name '${orig}' from '${fromMatch[1]}'`);
              }
              localEnv[target] = modProxy[orig];
            }
          }
        }
        i++;
        continue;
      }

      if (line.startsWith('def ')) {
        const m = line.match(/^def\s+([a-zA-Z_]\w*)\((.*)\):$/);
        if (!m) throw new Error(`SyntaxError in def: ${line}`);
        const body: string[] = [];
        i++;
        while (i < lines.length && (!lines[i].trim() || getIndent(lines[i]) > baseIndent)) {
          body.push(lines[i]);
          i++;
        }
        scope.funcs[m[1]] = {
          params: m[2].split(',').map((p) => p.trim()).filter(Boolean),
          body,
          envRef: localEnv,
        };
        continue;
      }

      if (line.startsWith('return ')) {
        return { returned: true, returnValue: evalExpr(line.slice(7), scope, localEnv) };
      }

      if (line.startsWith('print(') && line.endsWith(')')) {
        const inner = line.slice(6, -1);
        const args = inner.trim() ? splitTopArgs(inner).map((a) => evalExpr(a, scope, localEnv)) : [];
        logs.push(args.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(' '));
        i++;
        continue;
      }

      if (line.startsWith('for ')) {
        const m = line.match(/^for\s+([a-zA-Z_]\w*)\s+in\s+(.+):$/);
        if (!m) throw new Error(`SyntaxError in for loop: ${line}`);
        const iterable = evalExpr(m[2], scope, localEnv);
        const body: string[] = [];
        i++;
        while (i < lines.length && (!lines[i].trim() || getIndent(lines[i]) > baseIndent)) {
          body.push(lines[i]);
          i++;
        }
        if (Array.isArray(iterable)) {
          for (const item of iterable) {
            localEnv[m[1]] = item;
            const res = execBlock(body, scope, localEnv, currentFile);
            if (res.returned) return res;
          }
        }
        continue;
      }

      if (line.startsWith('while ')) {
        const m = line.match(/^while\s+(.+):$/);
        if (!m) throw new Error(`SyntaxError in while loop: ${line}`);
        const body: string[] = [];
        i++;
        while (i < lines.length && (!lines[i].trim() || getIndent(lines[i]) > baseIndent)) {
          body.push(lines[i]);
          i++;
        }
        let wGuard = 0;
        while (evalExpr(m[1], scope, localEnv)) {
          if (++wGuard > 500) throw new Error('While loop exceeded 500 iterations');
          const res = execBlock(body, scope, localEnv, currentFile);
          if (res.returned) return res;
        }
        continue;
      }

      if (line.startsWith('if ')) {
        const branches: { cond: string | null; body: string[] }[] = [];
        const cond = line.slice(3, -1).trim();
        const body: string[] = [];
        i++;
        while (i < lines.length && (!lines[i].trim() || getIndent(lines[i]) > baseIndent)) {
          body.push(lines[i]);
          i++;
        }
        branches.push({ cond, body });

        while (i < lines.length && getIndent(lines[i]) === baseIndent) {
          const nextTrim = lines[i].trim();
          if (nextTrim.startsWith('elif ') && nextTrim.endsWith(':')) {
            const eCond = nextTrim.slice(5, -1).trim();
            const eBody: string[] = [];
            i++;
            while (i < lines.length && (!lines[i].trim() || getIndent(lines[i]) > baseIndent)) {
              eBody.push(lines[i]);
              i++;
            }
            branches.push({ cond: eCond, body: eBody });
          } else if (nextTrim === 'else:') {
            const eBody: string[] = [];
            i++;
            while (i < lines.length && (!lines[i].trim() || getIndent(lines[i]) > baseIndent)) {
              eBody.push(lines[i]);
              i++;
            }
            branches.push({ cond: null, body: eBody });
            break;
          } else {
            break;
          }
        }

        for (const br of branches) {
          if (br.cond === null || evalExpr(br.cond, scope, localEnv)) {
            const res = execBlock(br.body, scope, localEnv, currentFile);
            if (res.returned) return res;
            break;
          }
        }
        continue;
      }

      const assignMatch = line.match(/^([a-zA-Z_]\w*)\s*([+\-*/]?=)\s*(.+)$/);
      if (assignMatch && !line.includes('==')) {
        const [, varName, op, rhs] = assignMatch;
        const val = evalExpr(rhs, scope, localEnv);
        if (op === '=') localEnv[varName] = val;
        else if (op === '+=') localEnv[varName] += val;
        else if (op === '-=') localEnv[varName] -= val;
        else if (op === '*=') localEnv[varName] *= val;
        else if (op === '/=') localEnv[varName] /= val;
        i++;
        continue;
      }

      evalExpr(line, scope, localEnv);
      i++;
    }
    return {};
  };

  try {
    const entry = resolveWorkspaceFile(files, entryName, undefined, [...PY_EXTENSIONS]);
    if (!entry) return { logs, error: `Entry file not found: ${entryName}` };
    const mainScope: PythonModuleScope = { env: {}, funcs: {} };
    execBlock(entry.content.split('\n'), mainScope, mainScope.env, entry.name);
    return { logs };
  } catch (err: any) {
    return { logs, error: err?.message || String(err) };
  }
}

function resolveCppIncludes(entryName: string, files: CodeWorkspaceFile[]): string {
  const included = new Set<string>();
  const allCppExts = [...CPP_HEADER_EXTENSIONS, ...CPP_SOURCE_EXTENSIONS];

  const expandFile = (file: CodeWorkspaceFile): string => {
    if (included.has(file.name)) return '';
    included.add(file.name);
    const lines = (file.content || '').split('\n');
    const out: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      const quoteInc = trimmed.match(/^#include\s+"([^"]+)"/);
      if (quoteInc) {
        const dep = resolveWorkspaceFile(files, quoteInc[1], file.name, allCppExts);
        if (!dep) {
          throw new Error(`Include file not found: "${quoteInc[1]}" in ${file.name}`);
        }
        out.push(expandFile(dep));
        continue;
      }
      const angleInc = trimmed.match(/^#include\s+<([^>]+)>/);
      if (angleInc) {
        const localDep = resolveWorkspaceFile(files, angleInc[1], file.name, allCppExts);
        if (localDep) {
          out.push(expandFile(localDep));
          continue;
        }
      }
      out.push(line);
    }
    return out.join('\n');
  };

  const entry = resolveWorkspaceFile(files, entryName, undefined, [...CPP_SOURCE_EXTENSIONS, ...CPP_HEADER_EXTENSIONS]);
  if (!entry) throw new Error(`Entry file not found: ${entryName}`);
  return expandFile(entry);
}

export function runLinkedCpp(entryName: string, files: CodeWorkspaceFile[]): { logs: string[]; exitCode?: number; error?: string } {
  const logs: string[] = [];
  let lineBuffer = '';

  try {
    const mergedSource = resolveCppIncludes(entryName, files);
    const stripped = mergedSource
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .map((line) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('#') || trimmed.startsWith('using namespace')) return '';
        let inStr = false;
        let quote = '';
        let out = '';
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (inStr) {
            out += ch;
            if (ch === quote && line[i - 1] !== '\\') inStr = false;
          } else {
            if (ch === '"' || ch === "'") {
              inStr = true;
              quote = ch;
              out += ch;
            } else if (ch === '/' && line[i + 1] === '/') {
              break;
            } else {
              out += ch;
            }
          }
        }
        return out;
      })
      .join('\n');

    if (/\b(window|document|fetch|eval|Function|globalThis|process|import|require)\b/.test(stripped)) {
      throw new Error('Restricted identifier in C++ educational sandbox');
    }

    const splitShiftTokens = (expr: string): string[] => {
      const parts: string[] = [];
      let cur = '';
      let depth = 0;
      let quote: string | null = null;
      for (let i = 0; i < expr.length; i++) {
        const ch = expr[i];
        if (quote) {
          cur += ch;
          if (ch === quote && expr[i - 1] !== '\\') quote = null;
        } else {
          if (ch === '"' || ch === "'") {
            quote = ch;
            cur += ch;
          } else if (ch === '(' || ch === '[') {
            depth++;
            cur += ch;
          } else if (ch === ')' || ch === ']') {
            depth--;
            cur += ch;
          } else if (ch === '<' && expr[i + 1] === '<' && depth === 0) {
            parts.push(cur.trim());
            cur = '';
            i++;
          } else {
            cur += ch;
          }
        }
      }
      if (cur.trim()) parts.push(cur.trim());
      return parts;
    };

    const emitCout = (rawArgList: string): string => {
      const parts = splitShiftTokens(rawArgList).map((p) => {
        if (p === 'endl' || p === 'std::endl') return `'\\n'`;
        return p;
      });
      return `__cppPrint(${parts.join(', ')});`;
    };

    let jsCode = '';
    let i = 0;
    let inQuote: string | null = null;
    while (i < stripped.length) {
      const ch = stripped[i];
      if (inQuote) {
        jsCode += ch;
        if (ch === inQuote && stripped[i - 1] !== '\\') inQuote = null;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inQuote = ch;
        jsCode += ch;
        i++;
        continue;
      }
      if (/^(std::)?cout\b/.test(stripped.slice(i))) {
        const prefixLen = stripped.slice(i).startsWith('std::') ? 9 : 4;
        let j = i + prefixLen;
        let q: string | null = null;
        while (j < stripped.length) {
          const c = stripped[j];
          if (q) {
            if (c === q && stripped[j - 1] !== '\\') q = null;
          } else {
            if (c === '"' || c === "'") q = c;
            else if (c === ';') break;
          }
          j++;
        }
        const stmtBody = stripped.slice(i + prefixLen, j).replace(/^\s*<<\s*/, '');
        jsCode += emitCout(stmtBody);
        i = j + 1;
        continue;
      }
      jsCode += ch;
      i++;
    }

    const cppTypeRegex =
      /\b(?:const\s+)?(?:unsigned\s+|signed\s+)?(?:long\s+long|long\s+double|int|long|short|float|double|char|bool|string|std::string|auto)\b/g;

    jsCode = jsCode.replace(
      /\b(?:void|int|long\s+long|long|double|float|bool|char|string|std::string|auto)\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)\s*\{/g,
      (_m, fnName, params) => {
        const cleanParams = String(params || '')
          .split(',')
          .map((p) => p.replace(cppTypeRegex, '').replace(/&/g, '').trim())
          .filter(Boolean)
          .join(', ');
        return `function ${fnName}(${cleanParams}) {`;
      }
    );

    jsCode = jsCode
      .replace(/\b(?:std::)?vector\s*<[^>]+>\s+([a-zA-Z_]\w*)\s*=\s*\{([^}]*)\}/g, 'let $1 = [$2]')
      .replace(
        /\b(?:int|long|double|float|char|bool|string|std::string)\s+([a-zA-Z_]\w*)\s*\[\s*\d*\s*\]\s*=\s*\{([^}]*)\}/g,
        'let $1 = [$2]'
      )
      .replace(/\b(?:int|long|double|float|char|bool|string)\s+([a-zA-Z_]\w*)\s*\[(\d+)\]\s*;/g, 'let $1 = new Array($2).fill(0);');

    jsCode = jsCode
      .replace(/\b(?:const\s+)?(?:unsigned\s+)?(?:long\s+long|int|long|short|float|double|char|bool|string|std::string|auto)\s+(?=[a-zA-Z_])/g, 'let ')
      .replace(/\.push_back\(/g, '.push(')
      .replace(/\.size\(\)/g, '.length')
      .replace(/\.length\(\)/g, '.length');

    let guardCounter = 0;
    const __guard = () => {
      if (++guardCounter > 5000) {
        throw new Error('Execution limit reached (infinite loop guard)');
      }
    };

    const __cppPrint = (...vals: any[]) => {
      for (const v of vals) {
        const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
        lineBuffer += s;
        if (lineBuffer.includes('\n')) {
          const split = lineBuffer.split('\n');
          while (split.length > 1) {
            logs.push(split.shift()!);
          }
          lineBuffer = split[0];
        }
      }
    };

    const injectLoopGuard = (src: string): string => {
      let result = '';
      let k = 0;
      let qChar: string | null = null;
      while (k < src.length) {
        const c = src[k];
        if (qChar) {
          result += c;
          if (c === qChar && src[k - 1] !== '\\') qChar = null;
          k++;
          continue;
        }
        if (c === '"' || c === "'") {
          qChar = c;
          result += c;
          k++;
          continue;
        }
        const slice = src.slice(k);
        const loopMatch = slice.match(/^(?:for|while)\s*\(/);
        if (loopMatch && (k === 0 || !/[a-zA-Z0-9_$]/.test(src[k - 1]))) {
          const openParenIdx = k + loopMatch[0].length - 1;
          let depth = 0;
          let p = openParenIdx;
          let innerQ: string | null = null;
          while (p < src.length) {
            const pc = src[p];
            if (innerQ) {
              if (pc === innerQ && src[p - 1] !== '\\') innerQ = null;
            } else {
              if (pc === '"' || pc === "'") innerQ = pc;
              else if (pc === '(') depth++;
              else if (pc === ')') {
                depth--;
                if (depth === 0) break;
              }
            }
            p++;
          }
          if (depth === 0) {
            let afterParen = p + 1;
            while (afterParen < src.length && /\s/.test(src[afterParen])) afterParen++;
            if (src[afterParen] === '{') {
              result += src.slice(k, afterParen + 1) + ' __guard();';
              k = afterParen + 1;
              continue;
            }
          }
        }
        result += c;
        k++;
      }
      return result;
    };

    const guardedJs = injectLoopGuard(jsCode);
    const wrapped = `"use strict";
      const sqrt = Math.sqrt, pow = Math.pow, abs = Math.abs, max = Math.max, min = Math.min, floor = Math.floor, ceil = Math.ceil, round = Math.round;
      ${guardedJs}
      if (typeof main === 'function') { return main(); }
      return 0;
    `;

    const runner = new Function('__cppPrint', '__guard', wrapped);
    const exitCode = runner(__cppPrint, __guard);
    if (lineBuffer.length > 0) logs.push(lineBuffer);
    return { logs, exitCode: typeof exitCode === 'number' ? exitCode : 0 };
  } catch (err: any) {
    if (lineBuffer.length > 0) logs.push(lineBuffer);
    return { logs, error: err?.message || String(err) };
  }
}

export function triggerSingleFileDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.split('/').pop() || filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadFilesAsZip(projectTitle: string, files: CodeWorkspaceFile[]): Promise<void> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.name, f.content ?? '');
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const safeBase = projectTitle.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '-').replace(/^-+|-+$/g, '') || 'codepack-project';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeBase}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function isTextCodeFilename(filename: string): boolean {
  return (
    hasAnyExtension(filename, HTML_EXTENSIONS) ||
    hasAnyExtension(filename, CSS_EXTENSIONS) ||
    hasAnyExtension(filename, JS_EXTENSIONS) ||
    hasAnyExtension(filename, PY_EXTENSIONS) ||
    hasAnyExtension(filename, CPP_SOURCE_EXTENSIONS) ||
    hasAnyExtension(filename, CPP_HEADER_EXTENSIONS) ||
    hasAnyExtension(filename, JSON_EXTENSIONS) ||
    hasAnyExtension(filename, TEXT_EXTENSIONS)
  );
}

export const SAFE_BINARY_DATA_URL_RE =
  /^data:(application\/pdf|application\/zip|application\/x-zip-compressed|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|text\/plain|image\/png|image\/jpeg|image\/jpg|image\/webp);base64,[A-Za-z0-9+/=]+$/;

export function isSafePreviewImageUrl(dataUrl?: string): boolean {
  if (!dataUrl) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
}

export function triggerSubmittedFileDownload(file: LessonSubmittedFile): void {
  const downloadName = file.name.split('/').pop() || file.name;
  if (file.data_url && SAFE_BINARY_DATA_URL_RE.test(file.data_url)) {
    const a = document.createElement('a');
    a.href = file.data_url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }
  triggerSingleFileDownload(file.name, file.content ?? '');
}

export async function downloadSubmittedFilesAsZip(title: string, files: LessonSubmittedFile[]): Promise<void> {
  const zip = new JSZip();
  for (const f of files) {
    if (f.data_url && SAFE_BINARY_DATA_URL_RE.test(f.data_url)) {
      const base64 = f.data_url.split(',')[1] || '';
      zip.file(f.name, base64, { base64: true });
    } else {
      zip.file(f.name, f.content ?? '');
    }
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const safeBase = title.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '-').replace(/^-+|-+$/g, '') || 'student-submission';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeBase}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

