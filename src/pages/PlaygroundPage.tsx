import React from 'react';
import { useApp } from '../context/AppContext.tsx';
import { t } from '../lib/i18n.ts';
import { CodePlayground, DEFAULT_SNIPPETS } from '../components/CodePlayground.tsx';

export const PlaygroundPage: React.FC = () => {
  const { lang } = useApp();
  const labels = t(lang);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">{labels.codePlayground}</h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {lang === 'ar'
            ? 'أنشئ مشاريع متعددة الملفات، اربط ملفات HTML و CSS و JavaScript و Python و C++ معاً، نزّل الملفات التي تحددها، واحفظ مشاريعك في حسابك.'
            : 'Create multi-file projects, link HTML, CSS, JavaScript, Python, and C++ files together, download selected files, and save directly to your account.'}
        </p>
      </div>

      <CodePlayground
        allowLanguageSwitch
        workspaceScope="playground"
        language="html"
        initialCode={DEFAULT_SNIPPETS.html}
        heightClass="h-[520px]"
      />
    </div>
  );
};
