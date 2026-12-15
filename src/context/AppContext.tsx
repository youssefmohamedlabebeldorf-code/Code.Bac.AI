import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Language, PlatformSettings, Theme, UserProfile } from '../types.ts';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import { supabase } from '../lib/supabaseClient.ts';
import { connectWs, disconnectWs, reconnectWsAuth } from '../lib/ws.ts';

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
};

interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error' | 'info';
}

interface AppContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  user: UserProfile | null;
  authLoading: boolean;
  setAuthSession: (user: UserProfile | null, token?: string | null) => void;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  platformSettings: PlatformSettings;
  refreshPlatformSettings: () => Promise<void>;
  route: string;
  navigate: (path: string) => void;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const detectInitialLanguage = (): Language => {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('codepack_lang');
      if (saved === 'ar' || saved === 'en') {
        return saved;
      }
    }
    // Detect browser languages
    const navLangs =
      typeof navigator !== 'undefined'
        ? [navigator.language, ...(navigator.languages || [])].filter(Boolean)
        : [];

    for (const l of navLangs) {
      const lower = String(l).toLowerCase();
      if (lower.startsWith('ar')) {
        return 'ar';
      }
      if (lower.startsWith('en')) {
        return 'en';
      }
    }
    // If not available on platform or unsupported, default to English ('en')
    return 'en';
  } catch {
    return 'en';
  }
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(detectInitialLanguage);

  const [theme, setThemeState] = useState<Theme>(() => {
    const saved = localStorage.getItem('codepack_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [route, setRoute] = useState<string>(() => {
    const pathnameClean = window.location.pathname.replace(/\/+$/, '');
    if (pathnameClean === '/reset-password') {
      return '/reset-password';
    }
    const hash = window.location.hash.replace(/^#/, '');
    if (hash.includes('type=recovery') || hash.includes('access_token=')) {
      return '/reset-password';
    }
    return hash || '/';
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('codepack_lang', lang);
  }, [lang]);

  useEffect(() => {
    const rawName = lang === 'ar' ? platformSettings.platform_name_ar : platformSettings.platform_name_en;
    const name = rawName && rawName.trim() ? rawName.trim() : 'Code Pack AI';
    const nextTitle =
      lang === 'ar'
        ? `${name} | منصة تعلم البرمجة التفاعلية`
        : `${name} | Interactive Coding Platform`;
    document.title = nextTitle;

    const descText =
      lang === 'ar'
        ? `منصة ${name} لتعلم البرمجة عملياً بالعربية والإنجليزية عبر مسارات تفاعلية، محرر أكواد متعدد الملفات، اختبارات، وشهادات معتمدة.`
        : `Learn programming hands-on with ${name} through structured tracks, a multi-file code playground, assessments, and certificates.`;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', descText);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', nextTitle);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', descText);
    const ogSiteName = document.querySelector('meta[property="og:site_name"]');
    if (ogSiteName) ogSiteName.setAttribute('content', name);
    const twTitle = document.querySelector('meta[name="twitter:title"]');
    if (twTitle) twTitle.setAttribute('content', nextTitle);
    const twDesc = document.querySelector('meta[name="twitter:description"]');
    if (twDesc) twDesc.setAttribute('content', descText);

    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;

    let ogUrl = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.content = canonicalUrl;

    const ogImageUrl = `${window.location.origin}/icon.png`;
    const ogImg = document.querySelector('meta[property="og:image"]') as HTMLMetaElement | null;
    if (ogImg) ogImg.content = ogImageUrl;
    const twImg = document.querySelector('meta[name="twitter:image"]') as HTMLMetaElement | null;
    if (twImg) twImg.content = ogImageUrl;

    let iconLink = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      document.head.appendChild(iconLink);
    }
    if (platformSettings.platform_logo) {
      iconLink.href = platformSettings.platform_logo;
    } else {
      iconLink.type = 'image/svg+xml';
      iconLink.href = '/favicon.svg';
    }
  }, [lang, platformSettings.platform_name_ar, platformSettings.platform_name_en, platformSettings.platform_logo]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('codepack_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onHashChange = () => {
      const pathnameClean = window.location.pathname.replace(/\/+$/, '');
      const h = window.location.hash.replace(/^#/, '');
      if (pathnameClean === '/reset-password' && (!h || !h.startsWith('/'))) {
        setRoute('/reset-password');
        return;
      }
      if (h.includes('type=recovery') || h.includes('access_token=')) {
        setRoute('/reset-password');
        return;
      }
      setRoute(h || '/');
    };
    const pathnameClean = window.location.pathname.replace(/\/+$/, '');
    const currentHash = window.location.hash;
    const hasAuthParams =
      currentHash.includes('access_token=') ||
      currentHash.includes('type=recovery') ||
      currentHash.includes('error=');
    if (!currentHash && pathnameClean !== '/reset-password' && !hasAuthParams) {
      window.location.hash = '#/';
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((path: string) => {
    const clean = path.startsWith('/') ? path : `/${path}`;
    if (window.location.pathname !== '/' && clean !== '/reset-password') {
      window.history.replaceState(null, '', `/#${clean}`);
    } else if (window.location.hash !== `#${clean}`) {
      window.location.hash = `#${clean}`;
    }
    setRoute(clean);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
      setUser(data.user);
      if (typeof localStorage !== 'undefined') {
        if (data.user) {
          localStorage.setItem('codepack_auth_user_id', String(data.user.id));
          localStorage.setItem('codepack_auth_user', JSON.stringify(data.user));
        } else {
          localStorage.removeItem('codepack_auth_user_id');
          localStorage.removeItem('codepack_auth_user');
          localStorage.removeItem('codepack_auth_token');
        }
      }
    } catch {
      setUser(null);
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('codepack_auth_user_id');
        localStorage.removeItem('codepack_auth_user');
        localStorage.removeItem('codepack_auth_token');
      }
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const refreshPlatformSettings = useCallback(async () => {
    try {
      const data = await apiFetch<PlatformSettings>('/api/public/settings');
      setPlatformSettings({
        ...DEFAULT_SETTINGS,
        ...data,
        platform_name_ar: 'Code Pack AI',
        platform_name_en: 'Code Pack AI',
        platform_logo: '',
      });
    } catch {
      // keep defaults
    }
  }, []);

  useEffect(() => {
    refreshMe();
    refreshPlatformSettings();
    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'SIGNED_OUT') {
        refreshMe();
      }
    });
    return () => {
      authSub.subscription.unsubscribe();
    };
  }, [refreshMe, refreshPlatformSettings]);

  useEffect(() => {
    const cleanPath = route.split('?')[0] || '/';
    if (cleanPath.startsWith('/admin')) return;
    let visitorId = localStorage.getItem('cp_visitor_id');
    if (!visitorId) {
      visitorId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem('cp_visitor_id', visitorId);
    }
    apiFetch('/api/public/visit', {
      method: 'POST',
      body: JSON.stringify({ visitor_id: visitorId, path: cleanPath }),
    }).catch(() => {});
  }, [route]);

  useEffect(() => {
    if (user?.id) {
      connectWs();
    } else {
      disconnectWs();
    }
  }, [user?.id]);

  const setAuthSession = useCallback((nextUser: UserProfile | null, token?: string | null) => {
    if (token !== undefined) {
      setAuthToken(token);
    }
    setUser(nextUser);
    if (typeof localStorage !== 'undefined') {
      try {
        if (nextUser) {
          localStorage.setItem('codepack_auth_user_id', String(nextUser.id));
          localStorage.setItem('codepack_auth_user', JSON.stringify(nextUser));
        } else {
          localStorage.removeItem('codepack_auth_user_id');
          localStorage.removeItem('codepack_auth_user');
          localStorage.removeItem('codepack_auth_token');
        }
      } catch {
        // ignore storage errors
      }
    }
    if (nextUser) {
      connectWs();
      reconnectWsAuth();
    } else {
      disconnectWs();
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
    disconnectWs();
    setAuthToken(null);
    setUser(null);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem('codepack_auth_user_id');
        localStorage.removeItem('codepack_auth_user');
        localStorage.removeItem('codepack_auth_token');
      } catch {
        // ignore
      }
    }
    navigate('/');
  }, [navigate]);

  const setLang = (next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem('codepack_lang', next);
    } catch {
      // ignore
    }
  };

  const toggleLang = () => {
    setLangState((prev) => {
      const next = prev === 'ar' ? 'en' : 'ar';
      try {
        localStorage.setItem('codepack_lang', next);
      } catch {
        // ignore
      }
      return next;
    });
  };
  const setTheme = (next: Theme) => setThemeState(next);
  const toggleTheme = () => setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        toggleLang,
        theme,
        setTheme,
        toggleTheme,
        user,
        authLoading,
        setAuthSession,
        refreshMe,
        logout,
        platformSettings,
        refreshPlatformSettings,
        route,
        navigate,
        notify,
      }}
    >
      {children}
      {/* Toast Notifications */}
      <div className="fixed bottom-4 end-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto px-4 py-3 rounded-xl border text-sm font-medium shadow-lg transition-all ${
              item.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                : item.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/90 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
            }`}
          >
            {item.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
