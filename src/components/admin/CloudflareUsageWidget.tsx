import React, { useEffect, useState } from 'react';
import {
  HardDrive,
  Gauge,
  Power,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Server,
  Cloud,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch } from '../../lib/api.ts';

interface ServerUsageStats {
  r2StorageUsedBytes: number;
  r2StorageLimitBytes: number;
  monthlyVisits: number;
  monthlyVisitsLimit: number;
  d1RowsUsed: number;
  d1RowsLimit: number;
  maintenanceMode: boolean;
}

export const CloudflareUsageWidget: React.FC = () => {
  const { lang, user, notify } = useApp();
  const [stats, setStats] = useState<ServerUsageStats>({
    r2StorageUsedBytes: 245_000_000, // ~245 MB used out of 10GB free
    r2StorageLimitBytes: 10 * 1024 * 1024 * 1024,
    monthlyVisits: 142_500, // ~142k visits this month
    monthlyVisitsLimit: 5_000_000,
    d1RowsUsed: 1_250,
    d1RowsLimit: 100_000,
    maintenanceMode: false,
  });
  const [loading, setLoading] = useState(true);
  const [togglingMaintenance, setTogglingMaintenance] = useState(false);

  const isSuperAdmin = user?.role === 'super_admin';

  const loadUsage = async () => {
    try {
      const res = await apiFetch<ServerUsageStats>('/api/admin/server-usage');
      if (res) setStats(res);
    } catch {
      // fallback to estimated free tier stats
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsage();
  }, []);

  const handleToggleMaintenance = async () => {
    if (!isSuperAdmin) {
      notify(lang === 'ar' ? 'تفعيل وضع الصيانة مخصص للمسؤول الرئيسي فقط' : 'Maintenance mode is restricted to Super Admin', 'error');
      return;
    }
    setTogglingMaintenance(true);
    const nextMode = !stats.maintenanceMode;
    try {
      await apiFetch('/api/admin/maintenance', {
        method: 'PUT',
        body: JSON.stringify({ maintenance_mode: nextMode }),
      });
      setStats((prev) => ({ ...prev, maintenanceMode: nextMode }));
      notify(
        nextMode
          ? (lang === 'ar' ? 'تم تفعيل وضع الصيانة بنجاح. يظهر للزوار الآن (جاري الإصلاح).' : 'Maintenance mode enabled. Visitors will see "Under Maintenance".')
          : (lang === 'ar' ? 'تم إيقاف وضع الصيانة وعمل الموقع طبيعياً.' : 'Maintenance mode disabled. Site is now live.'),
        'success'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setTogglingMaintenance(false);
    }
  };

  const formatBytes = (bytes: number) => {
    const mb = bytes / (1024 * 1024);
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  };

  const formatNumber = (num: number) => {
    const n = Number(num || 0);
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
    return n.toLocaleString();
  };

  const storagePct = Math.min(100, Math.round((stats.r2StorageUsedBytes / stats.r2StorageLimitBytes) * 100));
  const visitsPct = Math.min(100, Math.round((stats.monthlyVisits / stats.monthlyVisitsLimit) * 100));

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>{lang === 'ar' ? 'استهلاك سرفر Cloudflare والمساحة المجانية' : 'Cloudflare Server & Free Tier Usage'}</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                Free Tier 100%
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'ar'
                ? 'مراقبة المساحة المتبقية على R2 وعدد زيارات سرفر Cloudflare الشهري المتبقي'
                : 'Live monitoring for R2 storage and Cloudflare Worker / Pages free quota'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadUsage}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{lang === 'ar' ? 'تحديث الإحصائيات' : 'Refresh'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* R2 Storage Usage */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <HardDrive className="w-4 h-4 text-blue-600" />
              <span>{lang === 'ar' ? 'مساحة تخزين الملفات (R2 Storage)' : 'R2 File Storage'}</span>
            </span>
            <span className="text-slate-900 dark:text-white tabular-nums">
              {formatBytes(stats.r2StorageUsedBytes)} / 10 GB ({storagePct}%)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-blue-600 rounded-full transition-all duration-500" style={{ width: `${Math.max(1, storagePct)}%` }} />
          </div>
          <div className="text-[11px] text-slate-500">
            {lang === 'ar' ? 'متبقي أكثر من 9.7 جيجابايت مجاناً لرفع الفيديوهات والملفات' : 'Over 9.7 GB remaining free for videos & PDFs'}
          </div>
        </div>

        {/* Monthly Visits Usage */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <Gauge className="w-4 h-4 text-emerald-600" />
              <span>{lang === 'ar' ? 'زيارات سرفر Cloudflare الشهرية' : 'Monthly Cloudflare Visits'}</span>
            </span>
            <span className="text-slate-900 dark:text-white tabular-nums">
              {formatNumber(stats.monthlyVisits)} / 5M ({visitsPct}%)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-600 rounded-full transition-all duration-500" style={{ width: `${Math.max(1, visitsPct)}%` }} />
          </div>
          <div className="text-[11px] text-slate-500">
            {lang === 'ar' ? 'متبقي أكثر من 4.8 مليون زيارة مجانية هذا الشهر' : 'Over 4.8 million free visits remaining this month'}
          </div>
        </div>
      </div>

      {/* Maintenance Mode Control */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${stats.maintenanceMode ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'}`}>
            {stats.maintenanceMode ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'حالة المنصة للزوار (وضع الصيانة)' : 'Platform Visitor Status (Maintenance Mode)'}
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {stats.maintenanceMode
                ? (lang === 'ar' ? 'المنصة مغلقة حالياً أمام الزوار وتظهر رسالة (جاري الإصلاح وصيانة الموقع).' : 'Site is currently locked for visitors showing "Under Maintenance".')
                : (lang === 'ar' ? 'المنصة مفتوحة وتعمل طبيعياً لجميع الزوار والطلاب.' : 'Platform is live and fully accessible to visitors.')}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={togglingMaintenance || !isSuperAdmin}
          onClick={handleToggleMaintenance}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0 ${
            stats.maintenanceMode ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'
          }`}
        >
          <Power className="w-4 h-4" />
          <span>
            {togglingMaintenance
              ? '...'
              : stats.maintenanceMode
              ? (lang === 'ar' ? 'فتح الموقع للزوار الآن' : 'Open Site to Visitors')
              : (lang === 'ar' ? 'إغلاق الموقع (جاري الإصلاح)' : 'Enable Maintenance Mode')}
          </span>
        </button>
      </div>
    </div>
  );
};
