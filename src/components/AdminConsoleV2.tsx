import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowRight,
  BadgeCheck,
  Ban,
  BarChart3,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  Flag,
  FolderSearch,
  KeyRound,
  Link2,
  Lock,
  Megaphone,
  MessagesSquare,
  RotateCcw,
  Save,
  Search,
  ShieldBan,
  ShieldCheck,
  ShieldOff,
  Star,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ADMIN_EMAIL, auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AD_CATEGORIES,
  AD_STATUS_LIST,
  AD_STATUS_META,
  formatMru,
  getAdStatusLabel,
  UPGRADE_PACKAGES,
} from '../constants/marketplace';
import type {
  AdReport,
  AdStatus,
  EcosystemConfig,
  MarketplaceAd,
  OrderOrSupport,
  PackageName,
  RecoveryRequest,
  RecoveryStatus,
  ReportStatus,
  SearchSignal,
  SellerPublicProfile,
  SellerReview,
  UserProfile,
} from '../types/marketplace';
import {
  buildCompanionProfileButtonCode,
  DEFAULT_ECOSYSTEM_CONFIG,
  DEFAULT_SOUKAK_PUBLIC_URL,
  sanitizeAppId,
  sanitizeHttpUrl,
  saveStoredCompanionName,
  saveStoredCompanionUrl,
} from '../lib/ecosystem';
import { PWAInstallButton } from './PWAInstallButton';
import { BlueVerifiedBadge } from './BlueVerifiedBadge';
import { AdMediaPreview } from './AdMediaPreview';
import { useAppSettings } from '../contexts/AppSettingsContext';
import { formatLocaleDate, translateAdStatus, translateCategory } from '../i18n/translations';

interface AdminConsoleV2Props {
  isOwner: boolean;
  allOrders: OrderOrSupport[];
  allAds: MarketplaceAd[];
  allUsers: UserProfile[];
  allReviews: SellerReview[];
  allReports: AdReport[];
  allRecoveryRequests?: RecoveryRequest[];
  sellersMap: Record<string, SellerPublicProfile>;
  allSearchSignals: SearchSignal[];
  ecosystemConfig?: EcosystemConfig | null;
  onBackToMarket: () => void;
}

type ConsoleSection =
  | 'overview'
  | 'ecosystem'
  | 'reports'
  | 'recovery'
  | 'verification'
  | 'users'
  | 'orders'
  | 'ads'
  | 'reviews';

const PACKAGE_PRICES: Record<string, number> = {
  'أسبوع - 38 MRU': 38,
  'شهر - 190 MRU': 190,
  'شهران - 380 MRU': 380,
  '4 أشهر - 760 MRU': 760,
  'سنة - 1900 MRU': 1900,
  // أسعار الباقات السابقة لحساب الإيرادات التاريخية بدقة
  'أسبوع - 50 MRU': 50,
  'شهر - 250 MRU': 250,
  'شهران - 500 MRU': 500,
  '4 أشهر - 1000 MRU': 1000,
  'سنة - 2500 MRU': 2500,
};

const ALL_PACKAGES: PackageName[] = [
  'مجانية',
  ...UPGRADE_PACKAGES.map((p) => p.value),
];

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function timestampToDateKey(
  ts: { toDate?: () => Date } | null | undefined
): string | null {
  if (!ts || typeof ts.toDate !== 'function') return null;
  return toLocalDateKey(ts.toDate());
}

function formatArabicDate(
  ts: { toDate?: () => Date } | null | undefined
): string {
  if (!ts || typeof ts.toDate !== 'function') return 'غير متوفر';
  return ts.toDate().toLocaleDateString('ar-MR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function calcTrialDaysLeft(
  trialStartAt: { toDate?: () => Date } | null | undefined
): number {
  if (!trialStartAt || typeof trialStartAt.toDate !== 'function') return 7;
  const elapsed = Math.floor(
    (Date.now() - trialStartAt.toDate().getTime()) / (1000 * 60 * 60 * 24)
  );
  return Math.max(0, 7 - elapsed);
}

function playOwnerAlertChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(784, now, 0.16);
    playTone(1046.5, now + 0.14, 0.24);
  } catch {
    // تجاهل أي حظر صوتي من المتصفح قبل تفاعل المستخدم
  }
}

interface WeeklyPoint {
  dateKey: string;
  lastWeekDateKey: string;
  dayLabel: string;
  shortDate: string;
  lastWeekShortDate: string;
  thisWeekNewAds: number;
  lastWeekNewAds: number;
  thisWeekRegistered: number;
  lastWeekRegistered: number;
  activeUsers: number;
}

interface WeeklyTooltipProps {
  active?: boolean;
  payload?: Array<{
    value?: number;
    dataKey?: string;
    name?: string;
    color?: string;
    payload?: WeeklyPoint;
  }>;
  mode: 'ads' | 'registered' | 'active';
}

const WeeklyChartTooltip: React.FC<WeeklyTooltipProps> = ({
  active,
  payload,
  mode,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  if (mode === 'active') {
    return (
      <div
        dir="rtl"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-xl px-3.5 py-2.5 shadow-sm text-right"
      >
        <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
          {point.dayLabel} <span className="font-mono-num text-slate-400">({point.shortDate})</span>
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 flex items-center gap-1.5">
          <span>المستخدمون النشطون:</span>
          <span className="font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
            {point.activeUsers} مستخدم
          </span>
        </div>
      </div>
    );
  }

  const isAds = mode === 'ads';
  const thisVal = isAds ? point.thisWeekNewAds : point.thisWeekRegistered;
  const lastVal = isAds ? point.lastWeekNewAds : point.lastWeekRegistered;
  const unit = isAds ? 'إعلان' : 'مستخدم';

  return (
    <div
      dir="rtl"
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-xl px-3.5 py-2.5 shadow-sm text-right space-y-1"
    >
      <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{point.dayLabel}</div>
      <div className="text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between gap-4">
        <span>
          هذا الأسبوع <span className="font-mono-num text-slate-400">({point.shortDate})</span>:
        </span>
        <span className={`font-bold font-mono-num ${isAds ? 'text-[#005CE6] dark:text-[#38BDF8]' : 'text-emerald-700 dark:text-emerald-400'}`}>
          {thisVal} {unit}
        </span>
      </div>
      <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-4">
        <span>
          الأسبوع الماضي <span className="font-mono-num text-slate-400">({point.lastWeekShortDate})</span>:
        </span>
        <span className={`font-bold font-mono-num ${isAds ? 'text-slate-700 dark:text-slate-300' : 'text-[#EA580C] dark:text-[#FB923C]'}`}>
          {lastVal} {unit}
        </span>
      </div>
    </div>
  );
};

interface SummaryTooltipProps {
  active?: boolean;
  payload?: Array<{
    value?: number;
    payload?: {
      metric: string;
      thisWeek: number;
      lastWeek: number;
    };
  }>;
}

const WeeklySummaryTooltip: React.FC<SummaryTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div
      dir="rtl"
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-xl px-3.5 py-2.5 shadow-sm text-right space-y-1"
    >
      <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{row.metric}</div>
      <div className="text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between gap-4">
        <span>هذا الأسبوع:</span>
        <span className="font-bold font-mono-num text-[#005CE6] dark:text-[#38BDF8]">{row.thisWeek}</span>
      </div>
      <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-4">
        <span>الأسبوع الماضي:</span>
        <span className="font-bold font-mono-num text-[#EA580C] dark:text-[#FB923C]">{row.lastWeek}</span>
      </div>
    </div>
  );
};

const CATEGORY_CHART_COLORS = [
  '#005CE6',
  '#FF6B00',
  '#10B981',
  '#8B5CF6',
  '#EC4899',
  '#F59E0B',
  '#06B6D4',
];

interface DailyAdsPoint {
  dateKey: string;
  shortDate: string;
  fullDate: string;
  totalAds: number;
  publicAds: number;
}

const DailyAdsTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload?: DailyAdsPoint }>;
  isFr: boolean;
}> = ({ active, payload, isFr }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div
      dir={isFr ? 'ltr' : 'rtl'}
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-xl px-3.5 py-2.5 shadow-sm space-y-1"
    >
      <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{point.fullDate}</div>
      <div className="text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between gap-4">
        <span>{isFr ? 'Total annonces :' : 'إجمالي الإعلانات :'}</span>
        <span className="font-bold font-mono-num text-[#005CE6] dark:text-[#38BDF8]">
          {point.totalAds}
        </span>
      </div>
      <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-4">
        <span>{isFr ? 'Publiques :' : 'الظاهرة في السوق :'}</span>
        <span className="font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
          {point.publicAds}
        </span>
      </div>
    </div>
  );
};

interface CategoryChartDatum {
  cat: string;
  label: string;
  count: number;
  publicCount: number;
  sharePct: number;
  color: string;
}

const CategoryChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload?: CategoryChartDatum }>;
  isFr: boolean;
}> = ({ active, payload, isFr }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div
      dir={isFr ? 'ltr' : 'rtl'}
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-xl px-3.5 py-2.5 shadow-sm space-y-1"
    >
      <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
        <span
          className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
          style={{ backgroundColor: row.color }}
        />
        <span>{row.label}</span>
      </div>
      <div className="text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between gap-4">
        <span>{isFr ? 'Annonces :' : 'عدد الإعلانات :'}</span>
        <span className="font-bold font-mono-num text-[#005CE6] dark:text-[#38BDF8]">
          {row.count} ({row.sharePct}%)
        </span>
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-4">
        <span>{isFr ? 'Publiques :' : 'النشطة والظاهرة :'}</span>
        <span className="font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
          {row.publicCount}
        </span>
      </div>
    </div>
  );
};

export const AdminConsoleV2: React.FC<AdminConsoleV2Props> = ({
  isOwner,
  allOrders,
  allAds,
  allUsers,
  allReviews,
  allReports,
  allRecoveryRequests = [],
  sellersMap,
  allSearchSignals,
  ecosystemConfig = null,
  onBackToMarket,
}) => {
  const { isDark, lang, isFr, tx } = useAppSettings();
  const [section, setSection] = useState<ConsoleSection>('overview');

  const [reportStatusFilter, setReportStatusFilter] = useState<'all' | ReportStatus>('all');
  const [reportSearch, setReportSearch] = useState('');
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});

  const [recoveryStatusFilter, setRecoveryStatusFilter] = useState<'all' | RecoveryStatus>('all');
  const [recoverySearch, setRecoverySearch] = useState('');
  const [recoveryNotes, setRecoveryNotes] = useState<Record<string, string>>({});

  const knownReportIdsRef = useRef<Set<string> | null>(null);
  const [newReportAlerts, setNewReportAlerts] = useState<AdReport[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notifyPermission, setNotifyPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const [verificationFilter, setVerificationFilter] = useState<
    'all' | 'verified' | 'unverified'
  >('all');
  const [verificationSearch, setVerificationSearch] = useState('');

  const [orderStatusFilter, setOrderStatusFilter] = useState<
    'all' | 'pending' | 'approved' | 'rejected' | 'replied'
  >('all');
  const [orderKindFilter, setOrderKindFilter] = useState<'all' | 'upgrade' | 'support'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [zoomReceipt, setZoomReceipt] = useState<string | null>(null);

  const [adSearch, setAdSearch] = useState('');
  const [adCategoryFilter, setAdCategoryFilter] = useState('الكل');
  const [dailyAdsRange, setDailyAdsRange] = useState<14 | 30>(14);
  const [categoryChartMode, setCategoryChartMode] = useState<'donut' | 'bar'>('donut');

  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'banned'>('all');
  const [reviewSearch, setReviewSearch] = useState('');

  const [inspectUserUid, setInspectUserUid] = useState<string | null>(null);
  const [inspectAdsFilter, setInspectAdsFilter] = useState<'all' | 'public' | 'hidden'>('all');

  const [banDialogTarget, setBanDialogTarget] = useState<{
    user: UserProfile;
    relatedReport?: AdReport;
  } | null>(null);
  const [banReasonInput, setBanReasonInput] = useState('');
  const [banHideAllAds, setBanHideAllAds] = useState(true);
  const [banResolveReport, setBanResolveReport] = useState(true);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedConsoleLink, setCopiedConsoleLink] = useState(false);
  const [ownerSignInLoading, setOwnerSignInLoading] = useState(false);
  const [ownerSignInError, setOwnerSignInError] = useState<string | null>(null);

  const [ecosystemEnabled, setEcosystemEnabled] = useState<boolean>(
    ecosystemConfig?.enabled ?? DEFAULT_ECOSYSTEM_CONFIG.enabled
  );
  const [companionAppId, setCompanionAppId] = useState<string>(
    ecosystemConfig?.companionAppId ?? DEFAULT_ECOSYSTEM_CONFIG.companionAppId
  );
  const [companionAppName, setCompanionAppName] = useState<string>(
    ecosystemConfig?.companionAppName ?? DEFAULT_ECOSYSTEM_CONFIG.companionAppName
  );
  const [companionAppUrl, setCompanionAppUrl] = useState<string>(
    ecosystemConfig?.companionAppUrl ?? DEFAULT_ECOSYSTEM_CONFIG.companionAppUrl ?? ''
  );
  const [companionTagline, setCompanionTagline] = useState<string>(
    ecosystemConfig?.companionTagline ?? DEFAULT_ECOSYSTEM_CONFIG.companionTagline ?? ''
  );
  const [allowAutoHandoff, setAllowAutoHandoff] = useState<boolean>(
    ecosystemConfig?.allowAutoHandoff ?? DEFAULT_ECOSYSTEM_CONFIG.allowAutoHandoff
  );
  const [ecosystemDirty, setEcosystemDirty] = useState(false);
  const [ecosystemSaving, setEcosystemSaving] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState<'url' | 'code' | null>(null);

  useEffect(() => {
    if (ecosystemDirty) return;
    setEcosystemEnabled(ecosystemConfig?.enabled ?? DEFAULT_ECOSYSTEM_CONFIG.enabled);
    setCompanionAppId(ecosystemConfig?.companionAppId ?? DEFAULT_ECOSYSTEM_CONFIG.companionAppId);
    setCompanionAppName(
      ecosystemConfig?.companionAppName ?? DEFAULT_ECOSYSTEM_CONFIG.companionAppName
    );
    setCompanionAppUrl(
      ecosystemConfig?.companionAppUrl ?? DEFAULT_ECOSYSTEM_CONFIG.companionAppUrl ?? ''
    );
    setCompanionTagline(
      ecosystemConfig?.companionTagline ?? DEFAULT_ECOSYSTEM_CONFIG.companionTagline ?? ''
    );
    setAllowAutoHandoff(
      ecosystemConfig?.allowAutoHandoff ?? DEFAULT_ECOSYSTEM_CONFIG.allowAutoHandoff
    );
  }, [ecosystemConfig, ecosystemDirty]);

  // نظام التنبيه الفوري فور وصول أي بلاغ جديد للمالك
  useEffect(() => {
    if (!isOwner) {
      knownReportIdsRef.current = null;
      setNewReportAlerts([]);
      return;
    }

    if (knownReportIdsRef.current === null) {
      knownReportIdsRef.current = new Set(allReports.map((r) => r.id));
      return;
    }

    const arrived = allReports.filter((r) => !knownReportIdsRef.current!.has(r.id));
    if (arrived.length === 0) return;

    for (const r of arrived) {
      knownReportIdsRef.current.add(r.id);
    }

    const openArrived = arrived.filter((r) => r.status === 'open');
    if (openArrived.length > 0) {
      setNewReportAlerts((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const uniqueNew = openArrived.filter((r) => !existingIds.has(r.id));
        return [...uniqueNew, ...prev].slice(0, 10);
      });

      if (soundEnabled) {
        playOwnerAlertChime();
      }

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification('بلاغ جديد في سوقك', {
            body: `${openArrived[0].reason} — ${openArrived[0].targetTitle}`,
          });
        } catch {
          // ignore notification error in constrained webviews
        }
      }
    }
  }, [allReports, isOwner, soundEnabled]);

  const handleRequestBrowserNotify = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifyPermission(perm);
      if (perm === 'granted') {
        showToast('تم تفعيل إشعارات المتصفح الفورية للبلاغات الجديدة.');
      }
    } catch {
      // ignore
    }
  };

  const handleCopyConsoleLink = () => {
    const url = `${window.location.origin}/#console`;
    navigator.clipboard.writeText(url);
    setCopiedConsoleLink(true);
    setTimeout(() => setCopiedConsoleLink(false), 2000);
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2800);
  };

  const handleSaveEcosystemConfig = async () => {
    if (!isOwner) return;
    const cleanName = companionAppName.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      showToast(
        tx(
          'يرجى إدخال اسم صالح للتطبيق الشقيق (من 2 إلى 80 حرفاً).',
          'Veuillez saisir un nom valide (2 à 80 caractères).'
        )
      );
      return;
    }

    const rawUrl = companionAppUrl.trim();
    const safeUrl = rawUrl ? sanitizeHttpUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) {
      showToast(
        tx(
          'يجب أن يبدأ رابط التطبيق الشقيق بـ https:// أو http://.',
          'L’URL de l’app sœur doit commencer par https:// ou http://.'
        )
      );
      return;
    }

    setEcosystemSaving(true);
    try {
      const payload: Record<string, unknown> = {
        enabled: ecosystemEnabled,
        companionAppId: sanitizeAppId(companionAppId),
        companionAppName: cleanName,
        companionAppUrl: safeUrl,
        companionTagline: companionTagline.trim().slice(0, 160),
        allowAutoHandoff,
        updatedAt: serverTimestamp(),
      };
      if (auth.currentUser?.uid) {
        payload.updatedBy = auth.currentUser.uid;
      }
      await setDoc(doc(db, 'ecosystemConfig', 'companion'), payload);
      saveStoredCompanionUrl(safeUrl);
      saveStoredCompanionName(cleanName);
      setEcosystemDirty(false);
      showToast(
        tx(
          'تم حفظ إعدادات الربط مع التطبيق الشقيق وتفعيلها.',
          'Configuration de l’app sœur enregistrée.'
        )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'ecosystemConfig/companion');
    } finally {
      setEcosystemSaving(false);
    }
  };

  // خريطة نشاط كل مستخدم (عدد إعلاناته وطلباته) لعرضها في جدول المستخدمين الكامل
  const userStatsMap = useMemo(() => {
    const map: Record<string, { adsCount: number; ordersCount: number }> = {};
    for (const ad of allAds) {
      if (!map[ad.ownerId]) map[ad.ownerId] = { adsCount: 0, ordersCount: 0 };
      map[ad.ownerId].adsCount += 1;
    }
    for (const ord of allOrders) {
      if (!map[ord.userId]) map[ord.userId] = { adsCount: 0, ordersCount: 0 };
      map[ord.userId].ordersCount += 1;
    }
    return map;
  }, [allAds, allOrders]);

  const analytics = useMemo(() => {
    const pendingOrders = allOrders.filter((o) => o.status === 'pending').length;
    const openReports = allReports.filter(
      (r) => r.status === 'open' || r.status === 'reviewing'
    ).length;
    const openRecoveries = allRecoveryRequests.filter(
      (r) => r.status === 'pending' || r.status === 'reviewing'
    ).length;
    const approvedUpgrades = allOrders.filter(
      (o) => o.orderKind === 'upgrade' && o.status === 'approved'
    );
    const totalRevenueMru = approvedUpgrades.reduce(
      (sum, o) => sum + (PACKAGE_PRICES[o.packageName || ''] || 0),
      0
    );
    const activeAdsCount = allAds.filter((a) => a.status === 'active' && a.isPublic).length;
    const promotedAdsCount = allAds.filter((a) => a.isPromoted).length;
    const paidUsersCount = allUsers.filter((u) => u.activePackage !== 'مجانية').length;
    const bannedUsersCount = allUsers.filter((u) => Boolean(u.isBanned)).length;

    const avgRating =
      allReviews.length > 0
        ? Number(
            (
              allReviews.reduce((acc, r) => acc + r.rating, 0) / allReviews.length
            ).toFixed(1)
          )
        : 0;

    const byCategory = AD_CATEGORIES.map((cat) => ({
      cat,
      count: allAds.filter((a) => a.category === cat).length,
    }));
    const maxCatCount = Math.max(1, ...byCategory.map((c) => c.count));

    const listingBreakdown = [
      {
        label: 'إعلانات البيع فقط',
        labelFr: 'Vente uniquement',
        count: allAds.filter((a) => a.listingType === 'بيع').length,
      },
      {
        label: 'إعلانات المبادلة (Troc)',
        labelFr: 'Échange (Troc)',
        count: allAds.filter((a) => a.listingType === 'مبادلة').length,
      },
      {
        label: 'بيع أو مبادلة معاً',
        labelFr: 'Vente ou échange',
        count: allAds.filter((a) => a.listingType === 'بيع أو مبادلة').length,
      },
      {
        label: 'إعلانات مروّجة ومميزة',
        labelFr: 'Annonces sponsorisées',
        count: allAds.filter((a) => a.isPromoted).length,
      },
      {
        label: 'صفقات مكتملة (تم البيع)',
        labelFr: 'Vendues / Clôturées',
        count: allAds.filter((a) => a.status === 'sold').length,
      },
    ];

    const now = new Date();
    const dayBuckets: WeeklyPoint[] = [];
    const thisWeekKeyIndex = new Map<string, number>();
    const lastWeekKeyIndex = new Map<string, number>();
    const activeUsersPerDay = new Map<string, Set<string>>();
    const weeklyActiveSet = new Set<string>();

    for (let offset = 6; offset >= 0; offset -= 1) {
      const thisDay = new Date(now);
      thisDay.setHours(0, 0, 0, 0);
      thisDay.setDate(thisDay.getDate() - offset);

      const lastDay = new Date(thisDay);
      lastDay.setDate(lastDay.getDate() - 7);

      const dateKey = toLocalDateKey(thisDay);
      const lastWeekDateKey = toLocalDateKey(lastDay);
      const dayLabel = ARABIC_WEEKDAYS[thisDay.getDay()];
      const shortDate = `${thisDay.getDate()}/${thisDay.getMonth() + 1}`;
      const lastWeekShortDate = `${lastDay.getDate()}/${lastDay.getMonth() + 1}`;

      const idx = dayBuckets.length;
      thisWeekKeyIndex.set(dateKey, idx);
      lastWeekKeyIndex.set(lastWeekDateKey, idx);
      activeUsersPerDay.set(dateKey, new Set<string>());

      dayBuckets.push({
        dateKey,
        lastWeekDateKey,
        dayLabel,
        shortDate,
        lastWeekShortDate,
        thisWeekNewAds: 0,
        lastWeekNewAds: 0,
        thisWeekRegistered: 0,
        lastWeekRegistered: 0,
        activeUsers: 0,
      });
    }

    const markUserActive = (dateKey: string | null, uid: string | undefined) => {
      if (!dateKey || !uid) return;
      const set = activeUsersPerDay.get(dateKey);
      if (set) {
        set.add(uid);
        weeklyActiveSet.add(uid);
      }
    };

    for (const ad of allAds) {
      const createdKey = timestampToDateKey(ad.createdAt);
      if (createdKey && thisWeekKeyIndex.has(createdKey)) {
        dayBuckets[thisWeekKeyIndex.get(createdKey)!].thisWeekNewAds += 1;
      } else if (createdKey && lastWeekKeyIndex.has(createdKey)) {
        dayBuckets[lastWeekKeyIndex.get(createdKey)!].lastWeekNewAds += 1;
      }
      markUserActive(createdKey, ad.ownerId);
      markUserActive(timestampToDateKey(ad.updatedAt), ad.ownerId);
    }

    for (const user of allUsers) {
      const registeredKey = timestampToDateKey(user.createdAt);
      if (registeredKey && thisWeekKeyIndex.has(registeredKey)) {
        dayBuckets[thisWeekKeyIndex.get(registeredKey)!].thisWeekRegistered += 1;
      } else if (registeredKey && lastWeekKeyIndex.has(registeredKey)) {
        dayBuckets[lastWeekKeyIndex.get(registeredKey)!].lastWeekRegistered += 1;
      }
      markUserActive(registeredKey, user.uid);
      markUserActive(timestampToDateKey(user.updatedAt), user.uid);
      markUserActive(timestampToDateKey(user.packageActivatedAt), user.uid);
    }

    for (const order of allOrders) {
      markUserActive(timestampToDateKey(order.createdAt), order.userId);
      markUserActive(timestampToDateKey(order.updatedAt), order.userId);
    }

    let thisWeekNewAdsTotal = 0;
    let lastWeekNewAdsTotal = 0;
    let thisWeekRegisteredTotal = 0;
    let lastWeekRegisteredTotal = 0;
    for (const point of dayBuckets) {
      const set = activeUsersPerDay.get(point.dateKey);
      point.activeUsers = set ? set.size : 0;
      thisWeekNewAdsTotal += point.thisWeekNewAds;
      lastWeekNewAdsTotal += point.lastWeekNewAds;
      thisWeekRegisteredTotal += point.thisWeekRegistered;
      lastWeekRegisteredTotal += point.lastWeekRegistered;
    }

    const weeklySummaryBars = [
      {
        metric: 'الإعلانات الجديدة',
        lastWeek: lastWeekNewAdsTotal,
        thisWeek: thisWeekNewAdsTotal,
      },
      {
        metric: 'المستخدمون المسجلون',
        lastWeek: lastWeekRegisteredTotal,
        thisWeek: thisWeekRegisteredTotal,
      },
    ];

    return {
      pendingOrders,
      openReports,
      openRecoveries,
      totalRevenueMru,
      activeAdsCount,
      promotedAdsCount,
      paidUsersCount,
      bannedUsersCount,
      avgRating,
      byCategory,
      maxCatCount,
      listingBreakdown,
      weeklySeries: dayBuckets,
      thisWeekNewAdsTotal,
      lastWeekNewAdsTotal,
      thisWeekRegisteredTotal,
      lastWeekRegisteredTotal,
      weeklyUniqueActiveUsers: weeklyActiveSet.size,
      weeklySummaryBars,
    };
  }, [allOrders, allAds, allUsers, allReviews, allReports, allRecoveryRequests]);

  const dailyAdsStats = useMemo(() => {
    const now = new Date();
    const buckets: DailyAdsPoint[] = [];
    const indexByDate = new Map<string, number>();

    for (let offset = dailyAdsRange - 1; offset >= 0; offset -= 1) {
      const day = new Date(now);
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - offset);
      const dateKey = toLocalDateKey(day);
      const shortDate = `${day.getDate()}/${day.getMonth() + 1}`;
      const fullDate = day.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'ar-MR', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      indexByDate.set(dateKey, buckets.length);
      buckets.push({
        dateKey,
        shortDate,
        fullDate,
        totalAds: 0,
        publicAds: 0,
      });
    }

    let totalInRange = 0;
    for (const ad of allAds) {
      const createdKey = timestampToDateKey(ad.createdAt);
      if (!createdKey || !indexByDate.has(createdKey)) continue;
      const point = buckets[indexByDate.get(createdKey)!];
      point.totalAds += 1;
      if (ad.isPublic !== false) {
        point.publicAds += 1;
      }
      totalInRange += 1;
    }

    const todayCount = buckets.length > 0 ? buckets[buckets.length - 1].totalAds : 0;
    const dailyAverage =
      dailyAdsRange > 0 ? Number((totalInRange / dailyAdsRange).toFixed(1)) : 0;

    return {
      series: buckets,
      totalInRange,
      todayCount,
      dailyAverage,
    };
  }, [allAds, dailyAdsRange, lang]);

  const categoryChartData = useMemo<CategoryChartDatum[]>(() => {
    const total = Math.max(1, allAds.length);
    return AD_CATEGORIES.map((cat, idx) => {
      const catAds = allAds.filter((a) => a.category === cat);
      const count = catAds.length;
      const publicCount = catAds.filter((a) => a.isPublic !== false).length;
      return {
        cat,
        label: translateCategory(cat, lang),
        count,
        publicCount,
        sharePct: allAds.length > 0 ? Math.round((count / total) * 100) : 0,
        color: CATEGORY_CHART_COLORS[idx % CATEGORY_CHART_COLORS.length],
      };
    }).sort((a, b) => b.count - a.count);
  }, [allAds, lang]);

  const filteredRecoveryRequests = useMemo(() => {
    const q = recoverySearch.trim().toLowerCase();
    return allRecoveryRequests.filter((r) => {
      if (recoveryStatusFilter !== 'all' && r.status !== recoveryStatusFilter) return false;
      if (!q) return true;
      return (
        r.phone.includes(q) ||
        r.contactMethod.toLowerCase().includes(q) ||
        (r.accountHint || '').toLowerCase().includes(q)
      );
    });
  }, [allRecoveryRequests, recoveryStatusFilter, recoverySearch]);

  const filteredReports = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return allReports.filter((r) => {
      if (reportStatusFilter !== 'all' && r.status !== reportStatusFilter) return false;
      if (!q) return true;
      return (
        r.targetTitle.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        r.details.toLowerCase().includes(q) ||
        r.reporterPhone.includes(q) ||
        (r.reporterName || '').toLowerCase().includes(q)
      );
    });
  }, [allReports, reportStatusFilter, reportSearch]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return allOrders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderKindFilter !== 'all' && o.orderKind !== orderKindFilter) return false;
      if (!q) return true;
      return (
        o.title.toLowerCase().includes(q) ||
        o.userPhone.includes(q) ||
        o.transferPhone.includes(q) ||
        o.message.toLowerCase().includes(q)
      );
    });
  }, [allOrders, orderStatusFilter, orderKindFilter, orderSearch]);

  const filteredAds = useMemo(() => {
    const q = adSearch.trim().toLowerCase();
    return allAds.filter((a) => {
      if (adCategoryFilter !== 'الكل' && a.category !== adCategoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        (a.sellerPhone || '').includes(q) ||
        (a.sellerName || '').toLowerCase().includes(q)
      );
    });
  }, [allAds, adCategoryFilter, adSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.phone.includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        (u.activePackage || '').toLowerCase().includes(q)
      );
    });
  }, [allUsers, userSearch]);

  const filteredUsersTable = useMemo(() => {
    return filteredUsers.filter((u) => {
      if (userStatusFilter === 'active') return !u.isBanned;
      if (userStatusFilter === 'banned') return Boolean(u.isBanned);
      return true;
    });
  }, [filteredUsers, userStatusFilter]);

  const resolveReportTarget = (rep: AdReport) => {
    const matchedAd = allAds.find((a) => a.id === rep.targetId);
    const reportedUid =
      rep.targetOwnerId ||
      matchedAd?.ownerId ||
      (rep.targetType === 'seller' ? rep.targetId : '');
    const reportedUser = reportedUid
      ? allUsers.find((u) => u.uid === reportedUid)
      : undefined;
    return { matchedAd, reportedUid, reportedUser };
  };

  const getReportsForAccount = (uid: string) => {
    if (!uid) return [];
    const ownerAdIds = new Set(allAds.filter((a) => a.ownerId === uid).map((a) => a.id));
    return allReports.filter(
      (r) =>
        r.targetOwnerId === uid ||
        (r.targetType === 'seller' && r.targetId === uid) ||
        ownerAdIds.has(r.targetId)
    );
  };

  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return allReviews.filter((r) => {
      if (!q) return true;
      return (
        r.buyerName.toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q) ||
        (r.adTitle || '').toLowerCase().includes(q)
      );
    });
  }, [allReviews, reviewSearch]);

  const verificationRows = useMemo(() => {
    const signalCountsBySeller: Record<string, number> = {};
    for (const sig of allSearchSignals) {
      signalCountsBySeller[sig.sellerId] = (signalCountsBySeller[sig.sellerId] || 0) + 1;
    }

    const reviewsBySeller: Record<string, { sum: number; count: number }> = {};
    for (const rev of allReviews) {
      if (!rev.isPublic) continue;
      if (!reviewsBySeller[rev.sellerId]) reviewsBySeller[rev.sellerId] = { sum: 0, count: 0 };
      reviewsBySeller[rev.sellerId].sum += rev.rating;
      reviewsBySeller[rev.sellerId].count += 1;
    }

    const adOwnerLookup: Record<string, string> = {};
    for (const ad of allAds) {
      adOwnerLookup[ad.id] = ad.ownerId;
    }

    const openReportsBySeller: Record<string, number> = {};
    for (const rep of allReports) {
      if (rep.status !== 'open' && rep.status !== 'reviewing') continue;
      const targetUid = rep.targetOwnerId || adOwnerLookup[rep.targetId];
      if (targetUid) {
        openReportsBySeller[targetUid] = (openReportsBySeller[targetUid] || 0) + 1;
      }
    }

    return allUsers.map((user) => {
      const adsCount = userStatsMap[user.uid]?.adsCount || 0;
      const liveSignals = signalCountsBySeller[user.uid] || 0;
      const syncedSignals = sellersMap[user.uid]?.searchDemandCount || 0;
      const uniqueSearchers = Math.max(liveSignals, syncedSignals);

      const revStat = reviewsBySeller[user.uid];
      const reviewsCount = revStat ? revStat.count : 0;
      const avgRating = revStat && revStat.count > 0 ? Number((revStat.sum / revStat.count).toFixed(1)) : 0;
      const openReportsCount = openReportsBySeller[user.uid] || 0;

      const isVerifiedBlue = Boolean(sellersMap[user.uid]?.isVerifiedBlue);

      return {
        user,
        adsCount,
        uniqueSearchers,
        liveSignals,
        syncedSignals,
        reviewsCount,
        avgRating,
        openReportsCount,
        isVerifiedBlue,
        hasSellerStorefront: Boolean(sellersMap[user.uid]),
      };
    });
  }, [allUsers, allSearchSignals, allReviews, allAds, allReports, userStatsMap, sellersMap]);

  const verifiedAccountsCount = useMemo(
    () => verificationRows.filter((r) => r.isVerifiedBlue).length,
    [verificationRows]
  );

  const filteredVerificationRows = useMemo(() => {
    const q = verificationSearch.trim().toLowerCase();
    return verificationRows.filter((row) => {
      if (verificationFilter === 'verified' && !row.isVerifiedBlue) {
        return false;
      }
      if (verificationFilter === 'unverified' && row.isVerifiedBlue) {
        return false;
      }
      if (!q) return true;
      return (
        row.user.displayName.toLowerCase().includes(q) ||
        row.user.phone.includes(q) ||
        row.user.uid.toLowerCase().includes(q)
      );
    });
  }, [verificationRows, verificationFilter, verificationSearch]);

  const recentReports = useMemo(() => allReports.slice(0, 5), [allReports]);

  const handleUpdateReport = async (report: AdReport, nextStatus: ReportStatus) => {
    setBusyId(report.id);
    const path = `reports/${report.id}`;
    const note = (reportNotes[report.id] ?? report.adminNote ?? '').trim();
    try {
      const payload: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (note) {
        payload.adminNote = note;
      }
      await updateDoc(doc(db, 'reports', report.id), payload);
      showToast('تم تحديث حالة البلاغ.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    setBusyId(reportId);
    const path = `reports/${reportId}`;
    try {
      await deleteDoc(doc(db, 'reports', reportId));
      showToast(tx('تم حذف البلاغ.', 'Signalement supprimé.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateRecovery = async (req: RecoveryRequest, nextStatus: RecoveryStatus) => {
    setBusyId(req.id);
    const path = `recoveryRequests/${req.id}`;
    const note = (recoveryNotes[req.id] ?? req.adminNote ?? '').trim();
    try {
      const payload: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (note) {
        payload.adminNote = note;
      }
      await updateDoc(doc(db, 'recoveryRequests', req.id), payload);
      showToast(tx('تم تحديث حالة طلب الاسترجاع.', 'Statut de récupération mis à jour.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRecovery = async (reqId: string) => {
    setBusyId(reqId);
    const path = `recoveryRequests/${reqId}`;
    try {
      await deleteDoc(doc(db, 'recoveryRequests', reqId));
      showToast(tx('تم حذف طلب الاسترجاع.', 'Demande de récupération supprimée.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateOrder = async (
    order: OrderOrSupport,
    nextStatus: OrderOrSupport['status']
  ) => {
    setBusyId(order.id);
    const orderPath = `orders/${order.id}`;
    const replyText = (replyDrafts[order.id] ?? order.adminReply ?? '').trim();

    try {
      const orderPayload: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (replyText) {
        orderPayload.adminReply = replyText;
      }
      await updateDoc(doc(db, 'orders', order.id), orderPayload);

      if (nextStatus === 'approved' && order.orderKind === 'upgrade' && order.packageName) {
        const userPath = `users/${order.userId}`;
        try {
          await updateDoc(doc(db, 'users', order.userId), {
            activePackage: order.packageName,
            packageActivatedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (userErr) {
          handleFirestoreError(userErr, OperationType.UPDATE, userPath);
        }
      }
      showToast('تم تحديث حالة الطلب بنجاح.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, orderPath);
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateAdField = async (
    adId: string,
    updates: Record<string, unknown>,
    notice: string
  ) => {
    setBusyId(adId);
    const path = `ads/${adId}`;
    try {
      await updateDoc(doc(db, 'ads', adId), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      showToast(notice);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAd = async (adId: string) => {
    setBusyId(adId);
    const path = `ads/${adId}`;
    try {
      await deleteDoc(doc(db, 'ads', adId));
      showToast('تم حذف الإعلان نهائياً.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleSetUserPackage = async (userId: string, pkg: PackageName) => {
    setBusyId(userId);
    const path = `users/${userId}`;
    try {
      await updateDoc(doc(db, 'users', userId), {
        activePackage: pkg,
        packageActivatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`تم تحديث باقة العضو إلى: ${pkg}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleReviewVisibility = async (review: SellerReview) => {
    setBusyId(review.id);
    const path = `reviews/${review.id}`;
    try {
      await updateDoc(doc(db, 'reviews', review.id), {
        isPublic: !review.isPublic,
        updatedAt: serverTimestamp(),
      });
      showToast(review.isPublic ? 'تم إخفاء المراجعة.' : 'تم إظهار المراجعة.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    setBusyId(reviewId);
    const path = `reviews/${reviewId}`;
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
      showToast('تم حذف المراجعة.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleBlueBadge = async (
    sellerId: string,
    grant: boolean,
    searchDemandCount: number
  ) => {
    if (!sellersMap[sellerId]) {
      showToast('يلزم دخول العضو مرة واحدة على الأقل لمزامنة ملف المتجر قبل التوثيق.');
      return;
    }
    setBusyId(`badge_${sellerId}`);
    const path = `sellers/${sellerId}`;
    try {
      await updateDoc(doc(db, 'sellers', sellerId), {
        isVerifiedBlue: grant,
        verifiedAt: grant ? serverTimestamp() : deleteField(),
        searchDemandCount,
        updatedAt: serverTimestamp(),
      });
      showToast(
        grant ? 'تم منح الشارة الزرقاء وتوثيق الحساب بنجاح.' : 'تم إلغاء الشارة الزرقاء للحساب.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyId(null);
    }
  };

  const openBanDialog = (targetUser: UserProfile, relatedReport?: AdReport) => {
    const currentAdminUid = auth.currentUser?.uid;
    if (currentAdminUid && targetUser.uid === currentAdminUid) {
      showToast(
        tx('لا يمكن حظر حساب المالك الرئيسي.', 'Impossible de bannir le compte propriétaire.')
      );
      return;
    }
    setBanDialogTarget({ user: targetUser, relatedReport });
    setBanReasonInput(
      targetUser.banReason ||
        (relatedReport?.reason
          ? `${relatedReport.reason}${relatedReport.targetTitle ? ` — ${relatedReport.targetTitle}` : ''}`
          : '')
    );
    setBanHideAllAds(true);
    setBanResolveReport(Boolean(relatedReport && relatedReport.status !== 'resolved'));
  };

  const handleConfirmBan = async () => {
    if (!banDialogTarget) return;
    const { user: targetUser, relatedReport } = banDialogTarget;
    const currentAdminUid = auth.currentUser?.uid;
    if (!currentAdminUid || targetUser.uid === currentAdminUid) {
      showToast(
        tx('لا يمكن حظر حساب المالك الرئيسي.', 'Impossible de bannir le compte propriétaire.')
      );
      return;
    }

    setBusyId(`ban_${targetUser.uid}`);
    try {
      const sellerRef = doc(db, 'sellers', targetUser.uid);
      const sellerSnap = await getDoc(sellerRef);

      const userAdsToHide = banHideAllAds
        ? allAds.filter((a) => a.ownerId === targetUser.uid && a.isPublic !== false)
        : [];

      const batch = writeBatch(db);
      const trimmedReason = banReasonInput.trim().slice(0, 300);

      batch.update(doc(db, 'users', targetUser.uid), {
        isBanned: true,
        ...(trimmedReason ? { banReason: trimmedReason } : { banReason: deleteField() }),
        bannedAt: serverTimestamp(),
        bannedBy: currentAdminUid,
        updatedAt: serverTimestamp(),
      });

      if (sellerSnap.exists()) {
        batch.update(sellerRef, {
          isBanned: true,
          isPublic: false,
          updatedAt: serverTimestamp(),
        });
      }

      if (banResolveReport && relatedReport) {
        const note = (reportNotes[relatedReport.id] ?? relatedReport.adminNote ?? '').trim();
        batch.update(doc(db, 'reports', relatedReport.id), {
          status: 'resolved',
          ...(note ? { adminNote: note } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      const firstChunkAds = userAdsToHide.slice(0, 400);
      for (const ad of firstChunkAds) {
        batch.update(doc(db, 'ads', ad.id), {
          isPublic: false,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      for (let i = 400; i < userAdsToHide.length; i += 400) {
        const extraBatch = writeBatch(db);
        for (const ad of userAdsToHide.slice(i, i + 400)) {
          extraBatch.update(doc(db, 'ads', ad.id), {
            isPublic: false,
            updatedAt: serverTimestamp(),
          });
        }
        await extraBatch.commit();
      }

      setBanDialogTarget(null);
      setBanReasonInput('');
      showToast(
        banHideAllAds && userAdsToHide.length > 0
          ? tx(
              `تم حظر حساب ${targetUser.displayName} وإخفاء ${userAdsToHide.length} إعلاناً من السوق.`,
              `Compte ${targetUser.displayName} banni et ${userAdsToHide.length} annonce(s) masquée(s).`
            )
          : tx(
              `تم حظر حساب ${targetUser.displayName} بنجاح.`,
              `Compte ${targetUser.displayName} banni.`
            )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleUnbanUser = async (targetUser: UserProfile) => {
    setBusyId(`ban_${targetUser.uid}`);
    try {
      const sellerRef = doc(db, 'sellers', targetUser.uid);
      const sellerSnap = await getDoc(sellerRef);
      const batch = writeBatch(db);

      batch.update(doc(db, 'users', targetUser.uid), {
        isBanned: false,
        banReason: deleteField(),
        bannedAt: deleteField(),
        bannedBy: deleteField(),
        updatedAt: serverTimestamp(),
      });

      if (sellerSnap.exists()) {
        batch.update(sellerRef, {
          isBanned: false,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      showToast(
        tx(
          `تم رفع الحظر عن حساب ${targetUser.displayName}. يمكنك الآن إظهار منشوراته يدوياً إذا أردت.`,
          `Le compte ${targetUser.displayName} a été débloqué.`
        )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkSetUserAdsVisibility = async (uid: string, makePublic: boolean) => {
    const targetAds = allAds.filter(
      (a) => a.ownerId === uid && Boolean(a.isPublic) !== makePublic
    );
    if (targetAds.length === 0) return;
    setBusyId(`bulk_ads_${uid}`);
    try {
      for (let i = 0; i < targetAds.length; i += 400) {
        const batch = writeBatch(db);
        for (const ad of targetAds.slice(i, i + 400)) {
          batch.update(doc(db, 'ads', ad.id), {
            isPublic: makePublic,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      showToast(
        makePublic
          ? tx(
              `تم إظهار ${targetAds.length} إعلاناً للحساب.`,
              `${targetAds.length} annonce(s) réaffichée(s).`
            )
          : tx(
              `تم إخفاء ${targetAds.length} إعلاناً للحساب.`,
              `${targetAds.length} annonce(s) masquée(s).`
            )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `ads/bulk/${uid}`);
    } finally {
      setBusyId(null);
    }
  };

  // منع تام لأي مستخدم غير المالك — بدون أي نموذج فتح أو رمز للمستخدمين
  if (!isOwner) {
    const handleOwnerGoogleSignIn = async () => {
      setOwnerSignInError(null);
      setOwnerSignInLoading(true);
      try {
        const ownerProvider = new GoogleAuthProvider();
        ownerProvider.setCustomParameters({
          prompt: 'select_account',
          login_hint: ADMIN_EMAIL,
        });
        await signInWithPopup(auth, ownerProvider);
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          setOwnerSignInError(
            tx(
              'تم إغلاق نافذة تسجيل الدخول قبل إتمام اختيار حساب Google.',
              'Fenêtre Google fermée avant la fin de la connexion.'
            )
          );
        } else if (code === 'auth/popup-blocked') {
          setOwnerSignInError(
            tx(
              'حظر المتصفح النافذة المنبثقة. اسمح بالنوافذ المنبثقة أو افتح التطبيق في متصفح Chrome/Safari مباشرة.',
              'Pop-up bloqué par le navigateur. Autorisez les fenêtres pop-up.'
            )
          );
        } else if (code === 'auth/unauthorized-domain') {
          const host = typeof window !== 'undefined' ? window.location.hostname : '';
          setOwnerSignInError(
            tx(
              `النطاق (${host}) غير مضاف في النطاقات المصرح بها بـ Firebase Auth.`,
              `Domaine (${host}) non autorisé dans Firebase Auth.`
            )
          );
        } else {
          setOwnerSignInError(
            tx(
              `تعذر تسجيل الدخول عبر Google (${code || 'unknown-error'}). تأكد من السماح بالنوافذ المنبثقة وحاول مجدداً.`,
              `Connexion Google impossible (${code || 'unknown-error'}).`
            )
          );
        }
      } finally {
        setOwnerSignInLoading(false);
      }
    };

    const currentSignedEmail = auth.currentUser?.email || '';

    return (
      <div className="max-w-lg mx-auto py-10">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
            {tx('هذه اللوحة مخصصة لمالك التطبيق فقط', "Console réservée au propriétaire")}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {tx(
              `لا يمكن للمستخدمين الوصول إلى لوحة إدارة التطبيق. إذا كنت مالك التطبيق، تأكد من تسجيل الدخول بحساب Google المعتمد (${ADMIN_EMAIL}).`,
              `Accès restreint. Connectez-vous avec le compte Google administrateur (${ADMIN_EMAIL}).`
            )}
          </p>
          {currentSignedEmail && (
            <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] rounded-xl px-3 py-2">
              <span>{tx('الحساب المسجل حالياً:', 'Compte actuel :')} </span>
              <span className="font-mono-num font-bold text-slate-700 dark:text-slate-200" dir="ltr">
                {currentSignedEmail}
              </span>
            </div>
          )}
          {ownerSignInError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300 font-semibold leading-relaxed">
              {ownerSignInError}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              disabled={ownerSignInLoading}
              onClick={handleOwnerGoogleSignIn}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {ownerSignInLoading
                  ? tx('جاري فتح نافذة Google...', 'Ouverture de Google...')
                  : tx('تسجيل الدخول بحساب المالك (Google)', 'Connexion propriétaire (Google)')}
              </span>
            </button>
            <button
              type="button"
              onClick={onBackToMarket}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-300 dark:border-[#334155] text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>{tx('العودة إلى السوق', 'Retour au marché')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: {
    id: ConsoleSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    { id: 'overview', label: tx('النظرة العامة والإحصائيات', 'Vue générale et statistiques'), icon: BarChart3 },
    { id: 'ecosystem', label: tx('التطبيق الشقيق والربط', 'App sœur & SSO (Meta)'), icon: Link2 },
    { id: 'reports', label: tx('البلاغات والتنبيهات', 'Signalements'), icon: Flag, count: analytics.openReports },
    {
      id: 'recovery',
      label: tx('طلبات استرجاع الحساب', 'Récupération de compte'),
      icon: KeyRound,
      count: analytics.openRecoveries,
    },
    {
      id: 'verification',
      label: tx('توثيق الشارة الزرقاء', 'Badge bleu vérifié'),
      icon: BadgeCheck,
      count: verifiedAccountsCount,
    },
    { id: 'users', label: tx('المستخدمون وكامل البيانات', 'Utilisateurs'), icon: Users, count: allUsers.length },
    { id: 'orders', label: tx('الطلبات وإيصالات بنكيلي', 'Commandes & Support'), icon: FileCheck2, count: analytics.pendingOrders },
    { id: 'ads', label: tx('إدارة الإعلانات', 'Gestion des annonces'), icon: Megaphone, count: allAds.length },
    { id: 'reviews', label: tx('مراقبة التقييمات', 'Avis clients'), icon: Star, count: allReviews.length },
  ];

  const activeNavMeta = navItems.find((i) => i.id === section);
  const axisTickFill = isDark ? '#94A3B8' : '#475569';
  const gridStroke = isDark ? '#293548' : '#E2E8F0';
  const axisLineStroke = isDark ? '#334155' : '#CBD5E1';
  const cursorFill = isDark ? '#1E293B' : '#F1F5F9';

  return (
    <div className="space-y-5">
      {/* شريط المالك الحصري */}
      <div className="bg-gradient-to-r from-[#0A2E6E] to-[#005CE6] dark:from-[#0F172A] dark:to-[#1E293B] text-white border border-[#0A2E6E] dark:border-[#293548] rounded-2xl px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#FF6B00] text-white flex items-center justify-center shrink-0 shadow-sm">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-sky-100/80 flex flex-wrap items-center gap-1.5">
              <span>{tx('لوحة المالك الحصرية', 'Console propriétaire')}</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#FF9E44]">{activeNavMeta?.label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num text-sky-100">{ADMIN_EMAIL}</span>
            </div>
            <h1 className="text-base sm:text-lg font-bold text-white">
              {tx('مركز تحكم مالك تطبيق سوقك', 'Centre d’administration Soukak')}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSection('reports');
              setNewReportAlerts([]);
            }}
            aria-label={tx('جرس تنبيهات البلاغات', 'Alertes signalements')}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              newReportAlerts.length > 0 || analytics.openReports > 0
                ? 'bg-red-600 text-white border-red-500 hover:bg-red-700'
                : 'bg-white/10 text-slate-100 border-white/20 hover:bg-white/15'
            }`}
          >
            {newReportAlerts.length > 0 ? (
              <BellRing className="w-3.5 h-3.5 animate-pulse" />
            ) : (
              <Bell className="w-3.5 h-3.5" />
            )}
            <span>{tx('البلاغات', 'Signalements')}</span>
            <span className="font-mono-num">({analytics.openReports})</span>
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            title={soundEnabled ? tx('كتم صوت التنبيهات', 'Couper le son') : tx('تفعيل صوت التنبيهات', 'Activer le son')}
            aria-label={soundEnabled ? tx('كتم صوت التنبيهات', 'Couper le son') : tx('تفعيل صوت التنبيهات', 'Activer le son')}
            className="p-2 rounded-xl border border-white/20 text-slate-100 hover:bg-white/10 cursor-pointer shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {notifyPermission === 'default' && (
            <button
              type="button"
              onClick={handleRequestBrowserNotify}
              className="px-3 py-2 rounded-xl border border-[#FF9E44]/50 text-[#FF9E44] text-xs font-bold hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0"
            >
              {tx('تفعيل إشعارات الجهاز', 'Activer notifications')}
            </button>
          )}

          <PWAInstallButton variant="header" showFallbackHint />
          <button
            type="button"
            onClick={handleCopyConsoleLink}
            className="px-3 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold hover:bg-[#EA580C] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedConsoleLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>
              {copiedConsoleLink
                ? tx('تم نسخ رابط اللوحة', 'Lien copié')
                : tx('نسخ رابط اللوحة المباشر', 'Copier le lien')}
            </span>
          </button>
          <button
            type="button"
            onClick={onBackToMarket}
            className="px-3.5 py-2 rounded-xl border border-white/25 text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>{tx('العودة إلى السوق', 'Retour au marché')}</span>
          </button>
        </div>
      </div>

      {/* تنبيه فوري عند وصول بلاغ جديد عن إعلان */}
      {newReportAlerts.length > 0 && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-900/60 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-red-900 dark:text-red-200">
                {tx(
                  `تنبيه فوري للمالك: وصل ${newReportAlerts.length} بلاغ جديد الآن`,
                  `Alerte : ${newReportAlerts.length} nouveau(x) signalement(s)`
                )}
              </div>
              <div className="text-xs text-red-800 dark:text-red-300 mt-0.5">
                {newReportAlerts[0].reason} — {newReportAlerts[0].targetTitle} (
                <span className="font-mono-num">+222 {newReportAlerts[0].reporterPhone}</span>)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSection('reports');
                setReportStatusFilter('open');
                setNewReportAlerts([]);
              }}
              className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer"
            >
              {tx('مراجعة البلاغ فوراً', 'Examiner')}
            </button>
            <button
              type="button"
              onClick={() => setNewReportAlerts([])}
              className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#111827] text-xs font-semibold text-red-800 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/80 cursor-pointer"
            >
              {tx('تجاهل التنبيه', 'Ignorer')}
            </button>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <aside className="w-full lg:w-[260px] shrink-0 bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-2 lg:p-3">
          <nav className="flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const IconComp = item.icon;
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E293B]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <IconComp className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`text-xs font-mono-num ${
                        isActive
                          ? 'text-sky-100 dark:text-slate-900'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="flex-1 w-full min-w-0 space-y-6">
          {/* 1. النظرة العامة والإحصائيات */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                    {tx('إيرادات الباقات المعتمدة', 'Revenus validés')}
                  </div>
                  <div className="text-2xl font-bold font-mono-num text-[#0A2E6E] dark:text-[#38BDF8]">
                    {formatMru(analytics.totalRevenueMru)}{' '}
                    <span className="text-xs font-semibold">MRU</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {analytics.paidUsersCount} / {allUsers.length}
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                    {tx('البلاغات وطلبات الاسترجاع', 'Signalements & Récupérations')}
                  </div>
                  <div className="text-2xl font-bold font-mono-num text-red-700 dark:text-red-400">
                    {analytics.openReports + analytics.openRecoveries}
                  </div>
                  <div className="flex items-center gap-3 mt-1">
                    <button
                      type="button"
                      onClick={() => setSection('reports')}
                      className="text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline cursor-pointer"
                    >
                      {tx(`البلاغات (${allReports.length})`, `Signalements (${allReports.length})`)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection('recovery')}
                      className="text-xs font-bold text-[#EA580C] dark:text-[#FB923C] hover:underline cursor-pointer"
                    >
                      {tx(`استرجاع (${analytics.openRecoveries})`, `Récup. (${analytics.openRecoveries})`)}
                    </button>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                    {tx('طلبات بانتظار المراجعة', 'Demandes en attente')}
                  </div>
                  <div className="text-2xl font-bold font-mono-num text-[#EA580C] dark:text-[#FB923C]">
                    {analytics.pendingOrders}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('orders')}
                    className="text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline mt-1 cursor-pointer"
                  >
                    {tx('فتح قائمة الطلبات', 'Ouvrir les demandes')}
                  </button>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                    {tx('الإعلانات والتقييم العام', 'Annonces & note globale')}
                  </div>
                  <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-[#F8FAFC]">
                    {analytics.activeAdsCount}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      {tx('إعلان نشط', 'actives')}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
                    {tx('متوسط التقييم', 'Moyenne')} {analytics.avgRating > 0 ? analytics.avgRating.toFixed(1) : '—'} / 5
                  </div>
                </div>
              </div>

              {/* البحث السريع عن المستخدمين مباشرة من النظرة العامة للمالك */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('البحث السريع عن المستخدمين', 'Recherche rapide d’utilisateurs')}
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {tx(
                        'ابحث فوراً بالاسم أو رقم الهاتف أو الباقة أو معرف UID للوصول لأي حساب بسرعة',
                        'Trouvez rapidement un compte par nom, téléphone, offre ou UID'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('users')}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#293548] text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
                  >
                    {tx(`كل المستخدمين (${allUsers.length})`, `Tous (${allUsers.length})`)}
                  </button>
                </div>

                <div className="relative">
                  <Search
                    className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                      isFr ? 'left-3.5' : 'right-3.5'
                    }`}
                  />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder={tx(
                      'اكتب اسم المستخدم، رقم الهاتف (مثل 36...)، الباقة أو UID...',
                      'Nom, téléphone, offre ou UID...'
                    )}
                    aria-label={tx('البحث السريع عن المستخدمين', 'Recherche rapide d’utilisateurs')}
                    className={`w-full py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-slate-50/50 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:bg-white dark:focus:bg-[#263348] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8] ${
                      isFr ? 'pl-10 pr-10' : 'pr-10 pl-10'
                    }`}
                  />
                  {userSearch && (
                    <button
                      type="button"
                      onClick={() => setUserSearch('')}
                      aria-label={tx('مسح البحث', 'Effacer')}
                      className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer ${
                        isFr ? 'right-3' : 'left-3'
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {userSearch.trim() ? (
                  filteredUsers.length === 0 ? (
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-[#293548] text-center text-xs text-slate-500 dark:text-slate-400">
                      {tx('لا توجد حسابات مطابقة لعبارة البحث.', 'Aucun utilisateur correspondant.')}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {tx(
                          `تم العثور على ${filteredUsers.length} مستخدم`,
                          `${filteredUsers.length} utilisateur(s) trouvé(s)`
                        )}
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-[#1E293B] border border-slate-200 dark:border-[#293548] rounded-xl overflow-hidden">
                        {filteredUsers.slice(0, 6).map((u) => {
                          const userAdsCount = userStatsMap[u.uid]?.adsCount || 0;
                          const isCurrentOwner = u.uid === auth.currentUser?.uid;
                          return (
                            <div
                              key={u.uid}
                              className="p-3 flex flex-wrap items-center justify-between gap-2 bg-[#F6F8FC]/60 dark:bg-[#1E293B]/60 hover:bg-slate-50 dark:hover:bg-[#1E293B]"
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5 flex-wrap">
                                  <span className="truncate">{u.displayName}</span>
                                  {Boolean(sellersMap[u.uid]?.isVerifiedBlue) && (
                                    <BlueVerifiedBadge size="sm" />
                                  )}
                                  {u.isBanned && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800 text-[10px] font-bold text-red-700 dark:text-red-300">
                                      <ShieldBan className="w-3 h-3" />
                                      <span>{tx('محظور', 'Banni')}</span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                                  <span className="font-mono-num" dir="ltr">
                                    +222 {u.phone}
                                  </span>
                                  <span>·</span>
                                  <span className="font-mono-num">
                                    {userAdsCount} {tx('منشور', 'annonce(s)')}
                                  </span>
                                  <span>·</span>
                                  <span className="font-semibold text-[#005CE6] dark:text-[#38BDF8]">
                                    {u.activePackage || 'مجانية'}
                                  </span>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectAdsFilter('all');
                                    setInspectUserUid(u.uid);
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer flex items-center gap-1.5"
                                >
                                  <FolderSearch className="w-3.5 h-3.5" />
                                  <span>
                                    {tx(`مراجعة المنشورات (${userAdsCount})`, `Annonces (${userAdsCount})`)}
                                  </span>
                                </button>
                                {!isCurrentOwner &&
                                  (u.isBanned ? (
                                    <button
                                      type="button"
                                      disabled={busyId === `ban_${u.uid}`}
                                      onClick={() => handleUnbanUser(u)}
                                      className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 cursor-pointer flex items-center gap-1"
                                    >
                                      <UserCheck className="w-3.5 h-3.5" />
                                      <span>{tx('رفع الحظر', 'Débloquer')}</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busyId === `ban_${u.uid}`}
                                      onClick={() => openBanDialog(u)}
                                      className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 cursor-pointer flex items-center gap-1"
                                    >
                                      <Ban className="w-3.5 h-3.5" />
                                      <span>{tx('حظر', 'Bannir')}</span>
                                    </button>
                                  ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )
                ) : null}
              </div>

              {/* تنبيهات وقائمة البلاغات الأخيرة مباشرة للمالك */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Flag className="w-4 h-4 text-red-700 dark:text-red-400" />
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('قائمة البلاغات الأخيرة والتنبيهات', 'Derniers signalements')}
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {tx('عرض أحدث بلاغات الإعلانات الواردة مع إمكانية المعالجة أو الإخفاء السريع', 'Suivi rapide des annonces signalées')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('reports')}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#293548] text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
                  >
                    {tx(`عرض كل البلاغات (${allReports.length})`, `Tout voir (${allReports.length})`)}
                  </button>
                </div>

                {recentReports.length === 0 ? (
                  <div className="p-6 rounded-xl border border-slate-200 dark:border-[#293548] text-center text-sm text-slate-500 dark:text-slate-400">
                    {tx('لا توجد بلاغات عن إعلانات حتى الآن.', 'Aucun signalement pour le moment.')}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                    {recentReports.map((rep) => {
                      const { matchedAd, reportedUid, reportedUser } = resolveReportTarget(rep);
                      const isCurrentOwner = reportedUser?.uid === auth.currentUser?.uid;
                      return (
                        <div
                          key={rep.id}
                          className="py-3.5 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span
                                className={`font-bold ${
                                  rep.status === 'resolved'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : rep.status === 'dismissed'
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : rep.status === 'reviewing'
                                    ? 'text-[#EA580C] dark:text-[#FB923C]'
                                    : 'text-red-700 dark:text-red-400'
                                }`}
                              >
                                {rep.status === 'open'
                                  ? tx('بلاغ جديد', 'Nouveau')
                                  : rep.status === 'reviewing'
                                  ? tx('قيد المراجعة', 'En cours')
                                  : rep.status === 'resolved'
                                  ? tx('تمت المعالجة', 'Résolu')
                                  : tx('تم التجاهل', 'Ignoré')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">{rep.reason}</span>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-600 dark:text-slate-400 truncate">
                                {rep.targetTitle}
                              </span>
                              {reportedUser?.isBanned && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/70 text-[10px] font-bold text-red-700 dark:text-red-300">
                                  {tx('حساب محظور', 'Banni')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">{rep.details}</p>
                            <div className="text-[11px] text-slate-400 font-mono-num">
                              {tx('المُبلّغ:', 'Par :')} {rep.reporterName || tx('عضو', 'Membre')} (+222 {rep.reporterPhone})
                              {reportedUser && (
                                <>
                                  {' · '}
                                  {tx('المُبلّغ عليه:', 'Cible :')} {reportedUser.displayName} (+222 {reportedUser.phone})
                                </>
                              )}{' '}
                              · {formatLocaleDate(rep.createdAt, lang)}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {rep.status === 'open' && (
                              <button
                                type="button"
                                disabled={busyId === rep.id}
                                onClick={() => handleUpdateReport(rep, 'reviewing')}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                              >
                                {tx('بدء المراجعة', 'Examiner')}
                              </button>
                            )}
                            {reportedUid && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectAdsFilter('all');
                                  setInspectUserUid(reportedUid);
                                }}
                                className="px-3 py-1.5 rounded-lg border border-[#005CE6]/30 dark:border-[#38BDF8]/40 bg-[#005CE6]/5 dark:bg-[#38BDF8]/10 text-[#005CE6] dark:text-[#38BDF8] text-xs font-bold hover:bg-[#005CE6]/10 cursor-pointer flex items-center gap-1"
                              >
                                <FolderSearch className="w-3.5 h-3.5" />
                                <span>{tx('مراجعة المنشورات', 'Voir annonces')}</span>
                              </button>
                            )}
                            {reportedUser && !isCurrentOwner && !reportedUser.isBanned && (
                              <button
                                type="button"
                                disabled={busyId === `ban_${reportedUser.uid}`}
                                onClick={() => openBanDialog(reportedUser, rep)}
                                className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 cursor-pointer flex items-center gap-1"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>{tx('حظر الحساب', 'Bannir')}</span>
                              </button>
                            )}
                            {matchedAd && (
                              <button
                                type="button"
                                disabled={busyId === matchedAd.id}
                                onClick={() =>
                                  handleUpdateAdField(
                                    matchedAd.id,
                                    { isPublic: !matchedAd.isPublic },
                                    matchedAd.isPublic
                                      ? tx('تم إخفاء الإعلان المُبلّغ عنه.', 'Annonce masquée.')
                                      : tx('تمت إعادة إظهار الإعلان.', 'Annonce réaffichée.')
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-800 text-[#EA580C] dark:text-[#FB923C] text-xs font-bold hover:bg-orange-100 cursor-pointer"
                              >
                                {matchedAd.isPublic ? tx('إخفاء الإعلان', 'Masquer') : tx('إظهار الإعلان', 'Afficher')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSection('reports')}
                              className="px-3 py-1.5 rounded-lg bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] cursor-pointer"
                            >
                              {tx('التفاصيل', 'Détails')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {/* 1. الإعلانات الجديدة: هذا الأسبوع مقابل الأسبوع الماضي */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('الإعلانات الجديدة (هذا الأسبوع مقابل الماضي)', 'Nouvelles annonces (cette semaine vs précédente)')}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tx('مقارنة يومية لعدد الإعلانات المنشورة خلال آخر 7 أيام والـ 7 أيام السابقة', 'Comparaison quotidienne sur 7 jours')}
                      </p>
                    </div>
                    <div className="text-left shrink-0 flex items-center gap-3">
                      <div>
                        <div className="text-lg font-bold font-mono-num text-[#005CE6] dark:text-[#38BDF8]">
                          {analytics.thisWeekNewAdsTotal}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{tx('هذا الأسبوع', 'Cette sem.')}</div>
                      </div>
                      <div className="border-r border-slate-200 dark:border-[#293548] pr-3">
                        <div className="text-lg font-bold font-mono-num text-slate-500 dark:text-slate-400">
                          {analytics.lastWeekNewAdsTotal}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{tx('الأسبوع الماضي', 'Sem. passée')}</div>
                      </div>
                    </div>
                  </div>

                  <div className="h-[260px] w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.weeklySeries}
                        margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                        <XAxis
                          dataKey="dayLabel"
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={{ stroke: axisLineStroke }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: cursorFill }}
                          content={<WeeklyChartTooltip mode="ads" />}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                        <Bar
                          dataKey="lastWeekNewAds"
                          name={tx('الأسبوع الماضي', 'Sem. passée')}
                          fill="#94A3B8"
                          radius={[5, 5, 0, 0]}
                          maxBarSize={22}
                        />
                        <Bar
                          dataKey="thisWeekNewAds"
                          name={tx('هذا الأسبوع', 'Cette sem.')}
                          fill={isDark ? '#38BDF8' : '#005CE6'}
                          radius={[5, 5, 0, 0]}
                          maxBarSize={22}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 2. المستخدمون المسجلون: هذا الأسبوع مقابل الأسبوع الماضي */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('المستخدمون المسجلون (هذا الأسبوع مقابل الماضي)', 'Nouveaux inscrits (cette semaine vs précédente)')}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tx('الحسابات الجديدة المسجلة يومياً خلال الأسبوع الماضي مقارنة بهذا الأسبوع', 'Inscriptions quotidiennes')}
                      </p>
                    </div>
                    <div className="text-left shrink-0 flex items-center gap-3">
                      <div>
                        <div className="text-lg font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                          {analytics.thisWeekRegisteredTotal}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{tx('هذا الأسبوع', 'Cette sem.')}</div>
                      </div>
                      <div className="border-r border-slate-200 dark:border-[#293548] pr-3">
                        <div className="text-lg font-bold font-mono-num text-[#EA580C] dark:text-[#FB923C]">
                          {analytics.lastWeekRegisteredTotal}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{tx('الأسبوع الماضي', 'Sem. passée')}</div>
                      </div>
                    </div>
                  </div>

                  <div className="h-[260px] w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.weeklySeries}
                        margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                        <XAxis
                          dataKey="dayLabel"
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={{ stroke: axisLineStroke }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: cursorFill }}
                          content={<WeeklyChartTooltip mode="registered" />}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                        <Bar
                          dataKey="lastWeekRegistered"
                          name={tx('المسجلون (الأسبوع الماضي)', 'Sem. passée')}
                          fill="#FF6B00"
                          radius={[5, 5, 0, 0]}
                          maxBarSize={22}
                        />
                        <Bar
                          dataKey="thisWeekRegistered"
                          name={tx('المسجلون (هذا الأسبوع)', 'Cette sem.')}
                          fill="#10B981"
                          radius={[5, 5, 0, 0]}
                          maxBarSize={22}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {/* 3. ملخص المقارنة الإجمالية الأسبوعية */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('المقارنة الإجمالية: الأسبوع الماضي مقابل هذا الأسبوع', 'Comparaison globale hebdomadaire')}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tx('إجمالي الإعلانات الجديدة والمستخدمين المسجلين في الفترتين', 'Total des nouvelles annonces et inscriptions')}
                      </p>
                    </div>
                  </div>

                  <div className="h-[230px] w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.weeklySummaryBars}
                        margin={{ top: 10, right: 16, left: -14, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                        <XAxis
                          dataKey="metric"
                          tick={{ fontSize: 12, fill: axisTickFill }}
                          axisLine={{ stroke: axisLineStroke }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: cursorFill }}
                          content={<WeeklySummaryTooltip />}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                        <Bar
                          dataKey="lastWeek"
                          name={tx('الأسبوع الماضي', 'Sem. passée')}
                          fill="#FF6B00"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={44}
                        />
                        <Bar
                          dataKey="thisWeek"
                          name={tx('هذا الأسبوع', 'Cette sem.')}
                          fill={isDark ? '#38BDF8' : '#005CE6'}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={44}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 4. المستخدمون النشطون خلال هذا الأسبوع */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('المستخدمون النشطون خلال هذا الأسبوع', 'Utilisateurs actifs cette semaine')}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tx('الحسابات الفريدة التي نشرت أو طلبت أو حدّثت ملفها يومياً', 'Comptes actifs quotidiennement')}
                      </p>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="text-xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                        {analytics.weeklyUniqueActiveUsers}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('مستخدم نشط', 'actifs')}
                      </div>
                    </div>
                  </div>

                  <div className="h-[230px] w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={analytics.weeklySeries}
                        margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="soukakOwnerActiveFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                            <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                        <XAxis
                          dataKey="dayLabel"
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={{ stroke: axisLineStroke }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip content={<WeeklyChartTooltip mode="active" />} />
                        <Area
                          type="monotone"
                          dataKey="activeUsers"
                          name={tx('المستخدمون النشطون', 'Actifs')}
                          stroke="#10B981"
                          strokeWidth={2.5}
                          fill="url(#soukakOwnerActiveFill)"
                          activeDot={{ r: 5, fill: '#10B981', stroke: '#FFFFFF', strokeWidth: 2 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* رسوم بيانية متقدمة عبر Recharts: الإعلانات اليومية وتوزيع الفئات */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {/* 1. عدد الإعلانات اليومية (14 أو 30 يوماً) */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('عدد الإعلانات اليومية', 'Annonces publiées par jour')}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tx(
                          `تطور النشر اليومي خلال آخر ${dailyAdsRange} يوماً (إجمالي ${dailyAdsStats.totalInRange} إعلان · اليوم ${dailyAdsStats.todayCount})`,
                          `Évolution sur ${dailyAdsRange}j (${dailyAdsStats.totalInRange} au total · ${dailyAdsStats.todayCount} aujourd’hui)`
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#1E293B] p-1 rounded-xl shrink-0">
                      <button
                        type="button"
                        onClick={() => setDailyAdsRange(14)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          dailyAdsRange === 14
                            ? 'bg-white dark:bg-[#0F172A] text-[#005CE6] dark:text-[#38BDF8] shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tx('14 يوماً', '14 jours')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDailyAdsRange(30)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          dailyAdsRange === 30
                            ? 'bg-white dark:bg-[#0F172A] text-[#005CE6] dark:text-[#38BDF8] shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tx('30 يوماً', '30 jours')}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B] px-3 py-2">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('اليوم', 'Aujourd’hui')}
                      </div>
                      <div className="text-base font-bold font-mono-num text-[#005CE6] dark:text-[#38BDF8]">
                        {dailyAdsStats.todayCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B] px-3 py-2">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx(`إجمالي ${dailyAdsRange} يوم`, `Total ${dailyAdsRange}j`)}
                      </div>
                      <div className="text-base font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                        {dailyAdsStats.totalInRange}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B] px-3 py-2">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('المتوسط اليومي', 'Moyenne / jour')}
                      </div>
                      <div className="text-base font-bold font-mono-num text-[#EA580C] dark:text-[#FB923C]">
                        {dailyAdsStats.dailyAverage}
                      </div>
                    </div>
                  </div>

                  <div className="h-[250px] w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={dailyAdsStats.series}
                        margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="soukakDailyAdsFill" x1="0" y1="0" x2="0" y2="1">
                            <stop
                              offset="5%"
                              stopColor={isDark ? '#38BDF8' : '#005CE6'}
                              stopOpacity={0.32}
                            />
                            <stop
                              offset="95%"
                              stopColor={isDark ? '#38BDF8' : '#005CE6'}
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                        <XAxis
                          dataKey="shortDate"
                          interval={dailyAdsRange === 30 ? 4 : 1}
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={{ stroke: axisLineStroke }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: axisTickFill }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip content={<DailyAdsTooltip isFr={isFr} />} />
                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                        <Area
                          type="monotone"
                          dataKey="totalAds"
                          name={tx('إجمالي الإعلانات اليومية', 'Total annonces / jour')}
                          stroke={isDark ? '#38BDF8' : '#005CE6'}
                          strokeWidth={2.5}
                          fill="url(#soukakDailyAdsFill)"
                          activeDot={{
                            r: 5,
                            fill: isDark ? '#38BDF8' : '#005CE6',
                            stroke: '#FFFFFF',
                            strokeWidth: 2,
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="publicAds"
                          name={tx('الإعلانات الظاهرة', 'Annonces publiques')}
                          stroke="#10B981"
                          strokeWidth={2}
                          fillOpacity={0}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 2. توزيع الإعلانات حسب الفئة (Recharts Donut / Bar) */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('توزيع الإعلانات حسب الفئة', 'Répartition des annonces par catégorie')}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tx(
                          `إجمالي ${allAds.length} إعلان موزعة على ${AD_CATEGORIES.length} فئات`,
                          `${allAds.length} annonce(s) réparties sur ${AD_CATEGORIES.length} catégories`
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#1E293B] p-1 rounded-xl shrink-0">
                      <button
                        type="button"
                        onClick={() => setCategoryChartMode('donut')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          categoryChartMode === 'donut'
                            ? 'bg-white dark:bg-[#0F172A] text-[#005CE6] dark:text-[#38BDF8] shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tx('دائري', 'Anneau')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCategoryChartMode('bar')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          categoryChartMode === 'bar'
                            ? 'bg-white dark:bg-[#0F172A] text-[#005CE6] dark:text-[#38BDF8] shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tx('أعمدة', 'Barres')}
                      </button>
                    </div>
                  </div>

                  {allAds.length === 0 ? (
                    <div className="h-[290px] flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-[#293548] text-xs text-slate-500 dark:text-slate-400">
                      {tx('لا توجد إعلانات لعرض توزيع الفئات بعد.', 'Aucune annonce publiée pour le moment.')}
                    </div>
                  ) : categoryChartMode === 'donut' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                      <div className="h-[250px] w-full" dir="ltr">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={categoryChartData.filter((d) => d.count > 0)}
                              dataKey="count"
                              nameKey="label"
                              cx="50%"
                              cy="50%"
                              innerRadius={56}
                              outerRadius={92}
                              paddingAngle={3}
                              stroke={isDark ? '#111827' : '#FFFFFF'}
                              strokeWidth={2}
                            >
                              {categoryChartData
                                .filter((d) => d.count > 0)
                                .map((entry) => (
                                  <Cell key={entry.cat} fill={entry.color} />
                                ))}
                            </Pie>
                            <Tooltip content={<CategoryChartTooltip isFr={isFr} />} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="space-y-2">
                        {categoryChartData.map((row) => (
                          <div
                            key={row.cat}
                            className="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-[#1E293B] last:border-b-0"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: row.color }}
                              />
                              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {row.label}
                              </span>
                            </div>
                            <div className="font-mono-num shrink-0 flex items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                                {row.count}
                              </span>
                              <span className="text-[11px] text-slate-400 w-9 text-left">
                                {row.sharePct}%
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="h-[290px] w-full" dir="ltr">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={categoryChartData}
                          margin={{ top: 10, right: 8, left: -18, bottom: 16 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 10, fill: axisTickFill }}
                            axisLine={{ stroke: axisLineStroke }}
                            tickLine={false}
                            interval={0}
                            angle={-15}
                            textAnchor="end"
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: axisTickFill }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{ fill: cursorFill }}
                            content={<CategoryChartTooltip isFr={isFr} />}
                          />
                          <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={36}>
                            {categoryChartData.map((entry) => (
                              <Cell key={entry.cat} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {tx('توزيع أنواع العروض وحالات الإعلانات', 'Répartition des types d’annonces')}
                  </h2>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-2 py-0.5 rounded-md">
                    <Lock className="w-3 h-3" />
                    <span>{tx('الوضع الخاص مفعّل', 'Mode privé')}</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {analytics.listingBreakdown.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B] px-4 py-3 flex items-center justify-between text-sm"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {isFr ? item.labelFr : item.label}
                      </span>
                      <span className="font-mono-num text-[#005CE6] dark:text-[#38BDF8] font-bold">
                        {item.count} {tx('إعلان', 'annonces')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 2. لوحة البلاغات والشكاوى */}
          {section === 'reports' && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {tx('بلاغات المستخدمين والشكاوى', 'Signalements et plaintes')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx('متابعة بلاغات الإعلانات المخالفة واتخاذ إجراء الإخفاء أو الحذف مباشرة', 'Suivez les signalements et masquez les annonces non conformes')}
                  </p>
                </div>

                <select
                  value={reportStatusFilter}
                  onChange={(e) =>
                    setReportStatusFilter(e.target.value as 'all' | ReportStatus)
                  }
                  className="px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                >
                  <option value="all">{tx('كل الحالات', 'Tous')}</option>
                  <option value="open">{tx('بلاغ جديد', 'Nouveau')}</option>
                  <option value="reviewing">{tx('قيد المراجعة', 'En cours')}</option>
                  <option value="resolved">{tx('تمت المعالجة', 'Résolu')}</option>
                  <option value="dismissed">{tx('تم التجاهل', 'Ignoré')}</option>
                </select>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  placeholder={tx('ابحث في البلاغات بعنوان الإعلان، السبب، أو هاتف المُبلّغ...', 'Rechercher par titre, motif ou téléphone...')}
                  className="w-full pr-10 pl-4 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>

              {filteredReports.length === 0 ? (
                <div className="p-8 border border-slate-200 dark:border-[#293548] rounded-xl text-center text-sm text-slate-500 dark:text-slate-400">
                  {tx('لا توجد بلاغات مسجلة مطابقة حالياً.', 'Aucun signalement correspondant.')}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredReports.map((rep) => {
                    const { matchedAd, reportedUid, reportedUser } = resolveReportTarget(rep);
                    const reportedUserAdsCount = reportedUid
                      ? allAds.filter((a) => a.ownerId === reportedUid).length
                      : 0;
                    const reportedUserReportsCount = reportedUid
                      ? getReportsForAccount(reportedUid).length
                      : 0;
                    const isCurrentOwner = reportedUser?.uid === auth.currentUser?.uid;

                    return (
                      <div
                        key={rep.id}
                        className="border border-slate-200 dark:border-[#293548] rounded-xl p-4 sm:p-5 space-y-3.5 bg-[#F6F8FC] dark:bg-[#1E293B]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            {matchedAd?.mediaUrl && (
                              <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#111827] shrink-0">
                                <AdMediaPreview
                                  mediaUrl={matchedAd.mediaUrl}
                                  mediaType={matchedAd.mediaType}
                                  alt={matchedAd.title}
                                  variant="card"
                                />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                                {rep.reason} — {rep.targetTitle}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                                {tx('المُبلّغ:', 'Signalé par :')} {rep.reporterName || tx('عضو', 'Membre')} · +222{' '}
                                {rep.reporterPhone} · {formatLocaleDate(rep.createdAt, lang)}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`text-xs font-bold shrink-0 ${
                              rep.status === 'resolved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : rep.status === 'dismissed'
                                ? 'text-slate-500 dark:text-slate-400'
                                : rep.status === 'reviewing'
                                ? 'text-[#EA580C] dark:text-[#FB923C]'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {rep.status === 'open'
                              ? tx('بلاغ جديد', 'Nouveau')
                              : rep.status === 'reviewing'
                              ? tx('قيد المراجعة', 'En cours')
                              : rep.status === 'resolved'
                              ? tx('تمت المعالجة', 'Résolu')
                              : tx('تم التجاهل', 'Ignoré')}
                          </span>
                        </div>

                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{rep.details}</p>

                        {/* بطاقة ملخص الحساب المُبلّغ عنه للمراجعة السريعة أو الحظر */}
                        {reportedUid && (
                          <div className="rounded-xl border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#111827] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="font-bold text-slate-800 dark:text-slate-100">
                                {tx('الحساب المعني:', 'Compte concerné :')}{' '}
                                {reportedUser?.displayName ||
                                  matchedAd?.sellerName ||
                                  sellersMap[reportedUid]?.displayName ||
                                  tx('مستخدم', 'Utilisateur')}
                              </span>
                              {(reportedUser?.phone || matchedAd?.sellerPhone) && (
                                <span className="font-mono-num text-slate-500 dark:text-slate-400" dir="ltr">
                                  +222 {reportedUser?.phone || matchedAd?.sellerPhone}
                                </span>
                              )}
                              <span className="text-slate-400">·</span>
                              <span className="font-mono-num text-[#005CE6] dark:text-[#38BDF8] font-semibold">
                                {reportedUserAdsCount} {tx('منشور', 'annonce(s)')}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="font-mono-num text-amber-700 dark:text-amber-400 font-semibold">
                                {reportedUserReportsCount} {tx('بلاغ إجمالاً', 'signalement(s)')}
                              </span>
                              {reportedUser?.isBanned && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800 text-[10px] font-bold text-red-700 dark:text-red-300">
                                  <ShieldBan className="w-3 h-3" />
                                  <span>{tx('حساب محظور', 'Compte banni')}</span>
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectAdsFilter('all');
                                  setInspectUserUid(reportedUid);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center gap-1.5 cursor-pointer"
                              >
                                <FolderSearch className="w-3.5 h-3.5" />
                                <span>
                                  {tx(
                                    `مراجعة منشورات الحساب (${reportedUserAdsCount})`,
                                    `Examiner les annonces (${reportedUserAdsCount})`
                                  )}
                                </span>
                              </button>

                              {reportedUser && !isCurrentOwner && (
                                reportedUser.isBanned ? (
                                  <button
                                    type="button"
                                    disabled={busyId === `ban_${reportedUser.uid}`}
                                    onClick={() => handleUnbanUser(reportedUser)}
                                    className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 flex items-center gap-1 cursor-pointer"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>{tx('رفع الحظر', 'Débloquer')}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyId === `ban_${reportedUser.uid}`}
                                    onClick={() => openBanDialog(reportedUser, rep)}
                                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 flex items-center gap-1 cursor-pointer"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>{tx('حظر الحساب', 'Bannir le compte')}</span>
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        )}

                        <textarea
                          rows={2}
                          value={reportNotes[rep.id] ?? rep.adminNote ?? ''}
                          onChange={(e) =>
                            setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder={tx('ملاحظة المالك الداخلية حول البلاغ...', 'Note interne...')}
                          maxLength={1000}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => handleUpdateReport(rep, 'reviewing')}
                            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                          >
                            {tx('قيد المراجعة', 'En cours')}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => handleUpdateReport(rep, 'resolved')}
                            className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                          >
                            {tx('تمت المعالجة', 'Résolu')}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => handleUpdateReport(rep, 'dismissed')}
                            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
                          >
                            {tx('تجاهل البلاغ', 'Ignorer')}
                          </button>

                          {matchedAd && (
                            <button
                              type="button"
                              disabled={busyId === matchedAd.id}
                              onClick={() =>
                                handleUpdateAdField(
                                  matchedAd.id,
                                  { isPublic: !matchedAd.isPublic },
                                  matchedAd.isPublic
                                    ? tx('تم إخفاء الإعلان المُبلّغ عنه.', 'Annonce masquée.')
                                    : tx('تمت إعادة إظهار الإعلان.', 'Annonce réaffichée.')
                                )
                              }
                              className="px-3.5 py-2 rounded-xl bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-800 text-[#EA580C] dark:text-[#FB923C] text-xs font-bold hover:bg-orange-100 cursor-pointer"
                            >
                              {matchedAd.isPublic ? tx('إخفاء الإعلان المُبلّغ عنه', 'Masquer') : tx('إظهار الإعلان', 'Afficher')}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => handleDeleteReport(rep.id)}
                            aria-label={tx('حذف البلاغ', 'Supprimer')}
                            className="p-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 hover:bg-red-100 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2.5 طلبات استرجاع الحساب وكلمة المرور */}
          {section === 'recovery' && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8]" />
                    <span>{tx('طلبات استرجاع الحسابات المفقودة', 'Demandes de récupération de compte')}</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {tx(
                      'طلبات المستخدمين الذين نسوا كلمة المرور لحسابات الهاتف ويريدون التحقق والتواصل لاستعادة حسابهم',
                      'Demandes des utilisateurs ayant oublié leur mot de passe pour vérification et assistance'
                    )}
                  </p>
                </div>

                <select
                  value={recoveryStatusFilter}
                  onChange={(e) =>
                    setRecoveryStatusFilter(e.target.value as 'all' | RecoveryStatus)
                  }
                  className="px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                >
                  <option value="all">{tx('كل الحالات', 'Tous')}</option>
                  <option value="pending">{tx('جديد / قيد الانتظار', 'En attente')}</option>
                  <option value="reviewing">{tx('قيد التحقق', 'En vérification')}</option>
                  <option value="resolved">{tx('تمت الاستعادة', 'Résolu')}</option>
                  <option value="rejected">{tx('مرفوض', 'Rejeté')}</option>
                </select>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={recoverySearch}
                  onChange={(e) => setRecoverySearch(e.target.value)}
                  placeholder={tx('ابحث برقم الهاتف أو وسيلة التواصل أو التفاصيل...', 'Rechercher par numéro, contact ou détails...')}
                  className="w-full pr-10 pl-4 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>

              {filteredRecoveryRequests.length === 0 ? (
                <div className="p-8 border border-slate-200 dark:border-[#293548] rounded-xl text-center text-sm text-slate-500 dark:text-slate-400">
                  {tx('لا توجد طلبات استرجاع حساب مطابقة حالياً.', 'Aucune demande de récupération pour le moment.')}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredRecoveryRequests.map((req) => {
                    const matchedUser = allUsers.find((u) => u.phone === req.phone);
                    return (
                      <div
                        key={req.id}
                        className="border border-slate-200 dark:border-[#293548] rounded-xl p-4 sm:p-5 space-y-3 bg-[#F6F8FC] dark:bg-[#1E293B]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2 flex-wrap">
                              <span className="font-mono-num" dir="ltr">+222 {req.phone}</span>
                              {matchedUser && (
                                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                  ({matchedUser.displayName})
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {tx('وسيلة التواصل:', 'Contact :')}{' '}
                              <span className="font-semibold text-slate-800 dark:text-slate-200" dir="ltr">
                                {req.contactMethod}
                              </span>{' '}
                              · <span className="font-mono-num">{formatLocaleDate(req.createdAt, lang)}</span>
                            </div>
                          </div>
                          <span
                            className={`text-xs font-bold ${
                              req.status === 'resolved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : req.status === 'rejected'
                                ? 'text-red-700 dark:text-red-400'
                                : req.status === 'reviewing'
                                ? 'text-[#005CE6] dark:text-[#38BDF8]'
                                : 'text-[#EA580C] dark:text-[#FB923C]'
                            }`}
                          >
                            {req.status === 'pending'
                              ? tx('قيد الانتظار', 'En attente')
                              : req.status === 'reviewing'
                              ? tx('قيد التحقق', 'En vérification')
                              : req.status === 'resolved'
                              ? tx('تمت الاستعادة', 'Résolu')
                              : tx('مرفوض', 'Rejeté')}
                          </span>
                        </div>

                        {req.accountHint && (
                          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                            {req.accountHint}
                          </p>
                        )}

                        <textarea
                          rows={2}
                          value={recoveryNotes[req.id] ?? req.adminNote ?? ''}
                          onChange={(e) =>
                            setRecoveryNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder={tx('ملاحظة المالك أو نتيجة التواصل مع صاحب الحساب...', 'Note interne après vérification...')}
                          maxLength={500}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleUpdateRecovery(req, 'reviewing')}
                            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                          >
                            {tx('قيد التحقق', 'Vérifier')}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleUpdateRecovery(req, 'resolved')}
                            className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                          >
                            {tx('تمت الاستعادة', 'Marquer résolu')}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleUpdateRecovery(req, 'rejected')}
                            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 cursor-pointer"
                          >
                            {tx('رفض', 'Rejeter')}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleDeleteRecovery(req.id)}
                            aria-label={tx('حذف الطلب', 'Supprimer')}
                            className="p-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 hover:bg-red-100 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 3. توثيق الشارة الزرقاء */}
          {section === 'verification' && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <BlueVerifiedBadge size="md" />
                    <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {tx('إدارة توثيق الشارة الزرقاء', 'Gestion du badge bleu vérifié')}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {tx(
                      'يتم توثيق حساب المالك تلقائياً، ويمكنك منح أو إلغاء الشارة الزرقاء لأي حساب موثوق مباشرة من هنا.',
                      'Accordez ou retirez le badge bleu aux vendeurs de confiance.'
                    )}
                  </p>
                </div>

                <select
                  value={verificationFilter}
                  onChange={(e) =>
                    setVerificationFilter(e.target.value as 'all' | 'verified' | 'unverified')
                  }
                  className="px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                >
                  <option value="all">{tx(`جميع الحسابات (${verificationRows.length})`, `Tous (${verificationRows.length})`)}</option>
                  <option value="verified">
                    {tx(`الموثقون حالياً (${verifiedAccountsCount})`, `Vérifiés (${verifiedAccountsCount})`)}
                  </option>
                  <option value="unverified">
                    {tx(`غير الموثقين (${verificationRows.length - verifiedAccountsCount})`, `Non vérifiés (${verificationRows.length - verifiedAccountsCount})`)}
                  </option>
                </select>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={verificationSearch}
                  onChange={(e) => setVerificationSearch(e.target.value)}
                  placeholder={tx('ابحث بالاسم أو الهاتف أو المعرف...', 'Rechercher par nom, téléphone ou UID...')}
                  className="w-full pr-10 pl-4 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>

              {filteredVerificationRows.length === 0 ? (
                <div className="p-8 border border-slate-200 dark:border-[#293548] rounded-xl text-center text-sm text-slate-500 dark:text-slate-400">
                  {tx('لا توجد حسابات مطابقة للتصفية الحالية.', 'Aucun compte correspondant.')}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredVerificationRows.map((row) => {
                    const { user, isVerifiedBlue } = row;
                    return (
                      <div
                        key={user.uid}
                        className="border border-slate-200 dark:border-[#293548] rounded-xl p-4 sm:p-5 bg-[#F6F8FC] dark:bg-[#1E293B] space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                                {user.displayName}
                              </span>
                              {isVerifiedBlue && <BlueVerifiedBadge size="md" withLabel />}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                              +222 {user.phone} · {tx('الإعلانات:', 'Annonces :')} {row.adsCount} · {tx('التقييم:', 'Note :')}{' '}
                              {row.reviewsCount > 0
                                ? `${row.avgRating.toFixed(1)} (${row.reviewsCount})`
                                : tx('بلا تقييم', 'Sans avis')}{' '}
                              · {tx('البلاغات المفتوحة:', 'Signalements :')} {row.openReportsCount}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {isVerifiedBlue ? (
                              <button
                                type="button"
                                disabled={busyId === `badge_${user.uid}`}
                                onClick={() =>
                                  handleToggleBlueBadge(user.uid, false, row.uniqueSearchers)
                                }
                                className="px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 cursor-pointer"
                              >
                                {tx('إلغاء الشارة الزرقاء', 'Retirer le badge')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyId === `badge_${user.uid}` || !row.hasSellerStorefront}
                                onClick={() =>
                                  handleToggleBlueBadge(user.uid, true, row.uniqueSearchers)
                                }
                                className="px-4 py-2 rounded-xl bg-[#005CE6] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#004BB8] cursor-pointer disabled:opacity-50"
                              >
                                <BadgeCheck className="w-4 h-4" />
                                <span>{tx('منح الشارة الزرقاء', 'Accorder le badge')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. المستخدمون وكامل المعلومات المسموح بها */}
          {section === 'users' && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {tx(`سجل المستخدمين والمراقبة (${allUsers.length})`, `Utilisateurs enregistrés (${allUsers.length})`)}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      'الاطلاع على بيانات الأعضاء، مراجعة منشورات أي حساب، وحظر أو فك حظر الحسابات المخالفة',
                      'Consultation des membres, examen de leurs annonces et bannissement'
                    )}
                  </p>
                </div>

                <select
                  value={userStatusFilter}
                  onChange={(e) =>
                    setUserStatusFilter(e.target.value as 'all' | 'active' | 'banned')
                  }
                  className="px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                >
                  <option value="all">
                    {tx(`كل الحسابات (${allUsers.length})`, `Tous (${allUsers.length})`)}
                  </option>
                  <option value="active">
                    {tx(
                      `الحسابات النشطة (${allUsers.length - analytics.bannedUsersCount})`,
                      `Actifs (${allUsers.length - analytics.bannedUsersCount})`
                    )}
                  </option>
                  <option value="banned">
                    {tx(
                      `الحسابات المحظورة (${analytics.bannedUsersCount})`,
                      `Bannis (${analytics.bannedUsersCount})`
                    )}
                  </option>
                </select>
              </div>

              <div className="space-y-2">
                <div className="relative">
                  <Search
                    className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                      isFr ? 'left-3.5' : 'right-3.5'
                    }`}
                  />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder={tx(
                      'ابحث بالاسم، رقم الهاتف، الباقة أو معرف المستخدم UID...',
                      'Rechercher par nom, téléphone, offre ou UID...'
                    )}
                    className={`w-full py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8] ${
                      isFr ? 'pl-10 pr-10' : 'pr-10 pl-10'
                    }`}
                  />
                  {userSearch && (
                    <button
                      type="button"
                      onClick={() => setUserSearch('')}
                      aria-label={tx('مسح البحث', 'Effacer')}
                      className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer ${
                        isFr ? 'right-3' : 'left-3'
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {(userSearch.trim() || userStatusFilter !== 'all') && (
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {tx(
                      `عرض ${filteredUsersTable.length} من أصل ${allUsers.length} مستخدم`,
                      `${filteredUsersTable.length} sur ${allUsers.length} utilisateur(s)`
                    )}
                  </div>
                )}
              </div>

              {filteredUsersTable.length === 0 ? (
                <div className="p-8 border border-slate-200 dark:border-[#293548] rounded-xl text-center text-sm text-slate-500 dark:text-slate-400">
                  {tx('لا توجد حسابات مطابقة للبحث.', 'Aucun utilisateur correspondant.')}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-[#293548] text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <th className="py-2.5 px-3 font-semibold">{tx('المستخدم والمعرف', 'Utilisateur')}</th>
                        <th className="py-2.5 px-3 font-semibold">{tx('الهاتف', 'Téléphone')}</th>
                        <th className="py-2.5 px-3 font-semibold">{tx('الحالة', 'Statut')}</th>
                        <th className="py-2.5 px-3 font-semibold">{tx('النشاط والتجربة', 'Activité')}</th>
                        <th className="py-2.5 px-3 font-semibold">{tx('تاريخ التسجيل', 'Inscription')}</th>
                        <th className="py-2.5 px-3 font-semibold">{tx('الباقة النشطة', 'Offre')}</th>
                        <th className="py-2.5 px-3 font-semibold">{tx('المراجعة والحظر', 'Modération')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B] text-sm">
                      {filteredUsersTable.map((u) => {
                        const stats = userStatsMap[u.uid] || { adsCount: 0, ordersCount: 0 };
                        const trialLeft = calcTrialDaysLeft(u.trialStartAt);
                        const isCurrentOwner = u.uid === auth.currentUser?.uid;
                        return (
                          <tr
                            key={u.uid}
                            className={`hover:bg-slate-50/70 dark:hover:bg-[#1E293B]/70 align-top ${
                              u.isBanned ? 'bg-red-50/35 dark:bg-red-950/15' : ''
                            }`}
                          >
                            <td className="py-3 px-3">
                              <div className="font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5 flex-wrap">
                                <span>{u.displayName}</span>
                                {Boolean(sellersMap[u.uid]?.isVerifiedBlue) && (
                                  <BlueVerifiedBadge size="sm" />
                                )}
                              </div>
                              <div className="text-[11px] font-mono-num text-slate-400">
                                {u.uid}
                              </div>
                              {u.isBanned && u.banReason && (
                                <div className="text-[11px] text-red-700 dark:text-red-300 mt-1 max-w-[220px] line-clamp-2">
                                  {tx('السبب:', 'Motif :')} {u.banReason}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 font-mono-num text-slate-800 dark:text-slate-200 whitespace-nowrap" dir="ltr">
                              +222 {u.phone}
                            </td>
                            <td className="py-3 px-3 text-xs whitespace-nowrap">
                              {u.isBanned ? (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800 font-bold text-red-700 dark:text-red-300">
                                  <ShieldBan className="w-3.5 h-3.5" />
                                  <span>{tx('محظور', 'Banni')}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                  <Lock className="w-3 h-3" />
                                  <span>{tx('نشط · خاص', 'Actif · Privé')}</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-400 font-mono-num whitespace-nowrap">
                              <div>
                                {stats.adsCount} {tx('إعلان', 'ann.')} · {stats.ordersCount} {tx('طلب', 'dem.')}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {trialLeft > 0 ? tx(`تجربة: ${trialLeft} يوم`, `Essai : ${trialLeft}j`) : tx('انتهت التجربة', 'Terminé')}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-500 dark:text-slate-400 font-mono-num whitespace-nowrap">
                              <div>{formatLocaleDate(u.createdAt, lang)}</div>
                              <div className="text-[11px] text-slate-400">
                                {tx('تحديث:', 'MàJ :')} {formatLocaleDate(u.updatedAt, lang)}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <select
                                disabled={busyId === u.uid}
                                value={u.activePackage}
                                onChange={(e) =>
                                  handleSetUserPackage(u.uid, e.target.value as PackageName)
                                }
                                className="px-2.5 py-1.5 border border-slate-300 dark:border-[#334155] rounded-lg text-xs font-semibold bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                              >
                                {!ALL_PACKAGES.includes(u.activePackage) && (
                                  <option value={u.activePackage}>{u.activePackage}</option>
                                )}
                                {ALL_PACKAGES.map((pkg) => (
                                  <option key={pkg} value={pkg}>
                                    {pkg}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectAdsFilter('all');
                                    setInspectUserUid(u.uid);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#005CE6]/30 dark:border-[#38BDF8]/40 bg-[#005CE6]/5 dark:bg-[#38BDF8]/10 text-[#005CE6] dark:text-[#38BDF8] text-xs font-bold hover:bg-[#005CE6]/10 cursor-pointer flex items-center gap-1"
                                >
                                  <FolderSearch className="w-3.5 h-3.5" />
                                  <span>
                                    {tx(`مراجعة (${stats.adsCount})`, `Annonces (${stats.adsCount})`)}
                                  </span>
                                </button>

                                {isCurrentOwner ? (
                                  <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1E293B] text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                    {tx('المالك', 'Propriétaire')}
                                  </span>
                                ) : u.isBanned ? (
                                  <button
                                    type="button"
                                    disabled={busyId === `ban_${u.uid}`}
                                    onClick={() => handleUnbanUser(u)}
                                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 cursor-pointer flex items-center gap-1"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>{tx('رفع الحظر', 'Débloquer')}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyId === `ban_${u.uid}`}
                                    onClick={() => openBanDialog(u)}
                                    className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 cursor-pointer flex items-center gap-1"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>{tx('حظر', 'Bannir')}</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 4. الطلبات وإيصالات بنكيلي */}
          {section === 'orders' && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {tx('مراجعة الطلبات وإيصالات الدفع', 'Demandes et reçus de paiement')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx('اعتماد ترقيات بنكيلي وسداد والرد على استفسارات الأعضاء', 'Validation et réponses aux membres')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={orderKindFilter}
                    onChange={(e) =>
                      setOrderKindFilter(e.target.value as 'all' | 'upgrade' | 'support')
                    }
                    className="px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                  >
                    <option value="all">{tx('كل الأنواع', 'Tous types')}</option>
                    <option value="upgrade">{tx('طلبات الترقية', 'Mises à niveau')}</option>
                    <option value="support">{tx('الدعم الفني', 'Support')}</option>
                  </select>

                  <select
                    value={orderStatusFilter}
                    onChange={(e) =>
                      setOrderStatusFilter(
                        e.target.value as 'all' | 'pending' | 'approved' | 'rejected' | 'replied'
                      )
                    }
                    className="px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                  >
                    <option value="all">{tx('كل الحالات', 'Tous statuts')}</option>
                    <option value="pending">{tx('قيد المعالجة', 'En cours')}</option>
                    <option value="approved">{tx('مقبول', 'Approuvé')}</option>
                    <option value="rejected">{tx('مرفوض', 'Rejeté')}</option>
                    <option value="replied">{tx('تم الرد', 'Répondu')}</option>
                  </select>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder={tx('ابحث برقم الهاتف أو عنوان الطلب...', 'Rechercher par téléphone ou titre...')}
                  className="w-full pr-10 pl-4 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>

              {filteredOrders.length === 0 ? (
                <div className="p-8 border border-slate-200 dark:border-[#293548] rounded-xl text-center text-sm text-slate-500 dark:text-slate-400">
                  {tx('لا توجد طلبات مطابقة لخيارات البحث الحالية.', 'Aucune demande correspondante.')}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className="border border-slate-200 dark:border-[#293548] rounded-xl p-4 sm:p-5 space-y-3 bg-[#F6F8FC] dark:bg-[#1E293B]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                            {order.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                            {tx('حساب:', 'Compte :')} {order.userPhone} · {tx('محوّل:', 'Transfert :')}{' '}
                            {order.transferPhone}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-bold ${
                            order.status === 'approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : order.status === 'rejected'
                              ? 'text-red-700 dark:text-red-400'
                              : order.status === 'pending'
                              ? 'text-[#EA580C] dark:text-[#FB923C]'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {order.status === 'pending'
                            ? tx('قيد المعالجة', 'En cours')
                            : order.status === 'approved'
                            ? tx('مقبول ومفعل', 'Approuvé')
                            : order.status === 'rejected'
                            ? tx('مرفوض', 'Rejeté')
                            : tx('تم الرد', 'Répondu')}
                        </span>
                      </div>

                      <p className="text-sm text-slate-700 dark:text-slate-300">{order.message}</p>

                      {order.receiptImage && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setZoomReceipt(order.receiptImage || null)}
                            className="cursor-pointer group relative inline-block"
                          >
                            <img
                              src={order.receiptImage}
                              alt={tx('إيصال التحويل', 'Reçu')}
                              className="max-h-48 rounded-lg border border-slate-200 dark:border-[#293548] group-hover:opacity-90"
                            />
                            <span className="block text-[11px] font-semibold text-[#005CE6] dark:text-[#38BDF8] mt-1">
                              {tx('اضغط لتكبير صورة الإيصال', 'Agrandir le reçu')}
                            </span>
                          </button>
                        </div>
                      )}

                      <div className="space-y-2 pt-2">
                        <textarea
                          rows={2}
                          value={replyDrafts[order.id] ?? order.adminReply ?? ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                          }
                          placeholder={tx('اكتب رد المالك للمستخدم هنا...', 'Écrire la réponse...')}
                          maxLength={1500}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          {order.orderKind === 'upgrade' ? (
                            <>
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => handleUpdateOrder(order, 'approved')}
                                className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-800 cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>{tx('قبول وتفعيل الباقة', 'Approuver')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => handleUpdateOrder(order, 'rejected')}
                                className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-red-800 cursor-pointer"
                              >
                                <XCircle className="w-4 h-4" />
                                <span>{tx('رفض', 'Rejeter')}</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => handleUpdateOrder(order, 'replied')}
                              className="px-4 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold cursor-pointer hover:bg-[#004BB8] dark:hover:bg-[#38BDF8]"
                            >
                              {tx('حفظ وإرسال الرد', 'Envoyer la réponse')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. إدارة الإعلانات */}
          {section === 'ads' && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {tx('إدارة إعلانات السوق', 'Gestion des annonces')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx('ترويج الإعلانات في الواجهة الرئيسية أو إخفاؤها أو حذفها', 'Mettre en avant, masquer ou supprimer des annonces')}
                  </p>
                </div>

                <select
                  value={adCategoryFilter}
                  onChange={(e) => setAdCategoryFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                >
                  <option value="الكل">{tx('كل الفئات', 'Toutes catégories')}</option>
                  {AD_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {translateCategory(c, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={adSearch}
                  onChange={(e) => setAdSearch(e.target.value)}
                  placeholder={tx('ابحث بالعنوان أو اسم أو رقم البائع...', 'Rechercher par titre ou vendeur...')}
                  className="w-full pr-10 pl-4 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>

              {filteredAds.length === 0 ? (
                <div className="p-8 border border-slate-200 dark:border-[#293548] rounded-xl text-center text-sm text-slate-500 dark:text-slate-400">
                  {tx('لا توجد إعلانات مطابقة حالياً.', 'Aucune annonce correspondante.')}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                  {filteredAds.map((ad) => (
                    <div
                      key={ad.id}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                          {ad.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-1">
                          <span>{translateCategory(ad.category, lang)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num text-[#EA580C] dark:text-[#FB923C] font-semibold">
                            {formatMru(ad.price)} MRU
                          </span>
                          {ad.sellerPhone && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">{ad.sellerPhone}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{translateAdStatus(ad.status, lang)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ad.isPublic ? tx('ظاهر', 'Public') : tx('مخفي', 'Masqué')}</span>
                          {ad.isPromoted && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#005CE6] dark:text-[#38BDF8] font-bold">
                                {tx('مروّج', 'En vedette')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === ad.id}
                          onClick={() =>
                            handleUpdateAdField(
                              ad.id,
                              { isPromoted: !ad.isPromoted },
                              ad.isPromoted
                                ? tx('تم إلغاء الترويج.', 'Promotion retirée.')
                                : tx('تم ترويج الإعلان.', 'Annonce mise en avant.')
                            )
                          }
                          className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                            ad.isPromoted
                              ? 'bg-[#FF6B00] text-white border-[#FF6B00] hover:bg-[#EA580C]'
                              : 'bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 border-slate-300 dark:border-[#334155] hover:bg-slate-50'
                          }`}
                        >
                          <Crown className="w-3.5 h-3.5" />
                          <span>{ad.isPromoted ? tx('إلغاء الترويج', 'Retirer') : tx('ترويج', 'Promouvoir')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyId === ad.id}
                          onClick={() =>
                            handleUpdateAdField(
                              ad.id,
                              { isPublic: !ad.isPublic },
                              ad.isPublic
                                ? tx('تم إخفاء الإعلان.', 'Annonce masquée.')
                                : tx('تم إظهار الإعلان.', 'Annonce affichée.')
                            )
                          }
                          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                        >
                          {ad.isPublic ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>{tx('إخفاء', 'Masquer')}</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>{tx('إظهار', 'Afficher')}</span>
                            </>
                          )}
                        </button>

                        <select
                          aria-label={tx('تحديث حالة الإعلان', 'Statut de l’annonce')}
                          disabled={busyId === ad.id}
                          value={ad.status}
                          onChange={(e) =>
                            handleUpdateAdField(
                              ad.id,
                              { status: e.target.value as AdStatus },
                              `تم تحديث حالة الإعلان إلى ${getAdStatusLabel(
                                e.target.value as AdStatus
                              )}.`
                            )
                          }
                          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8] cursor-pointer"
                        >
                          {AD_STATUS_LIST.map((st) => (
                            <option key={st} value={st}>
                              {translateAdStatus(st, lang)}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={busyId === ad.id}
                          onClick={() => handleDeleteAd(ad.id)}
                          aria-label={tx('حذف الإعلان', 'Supprimer')}
                          className="p-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. مراقبة التقييمات */}
          {section === 'reviews' && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {tx('مراقبة التقييمات والمراجعات', 'Modération des avis')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx('مراجعة تعليقات المشترين وإخفاء أو حذف المراجعات غير اللائقة', 'Contrôlez et modérez les avis des acheteurs')}
                </p>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={reviewSearch}
                  onChange={(e) => setReviewSearch(e.target.value)}
                  placeholder={tx('ابحث باسم المشتري أو نص التعليق أو عنوان الإعلان...', 'Rechercher par acheteur, avis ou annonce...')}
                  className="w-full pr-10 pl-4 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>

              {filteredReviews.length === 0 ? (
                <div className="p-8 border border-slate-200 dark:border-[#293548] rounded-xl text-center text-sm text-slate-500 dark:text-slate-400">
                  {tx('لا توجد مراجعات مسجلة من المشترين حتى الآن.', 'Aucun avis enregistré.')}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                  {filteredReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">{rev.buyerName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num text-[#EA580C] dark:text-[#FB923C] font-bold">
                            {rev.rating} / 5 {tx('نجوم', 'étoiles')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={rev.isPublic ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                            {rev.isPublic ? tx('ظاهرة', 'Public') : tx('مخفية', 'Masqué')}
                          </span>
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-300">{rev.comment}</p>
                        {rev.adTitle && (
                          <div className="text-xs text-slate-400">{tx('الإعلان:', 'Annonce :')} {rev.adTitle}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === rev.id}
                          onClick={() => handleToggleReviewVisibility(rev)}
                          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                        >
                          {rev.isPublic ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>{tx('إخفاء', 'Masquer')}</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>{tx('إظهار', 'Afficher')}</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rev.id}
                          onClick={() => handleDeleteReview(rev.id)}
                          aria-label={tx('حذف المراجعة', 'Supprimer')}
                          className="p-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* مركز حسابات التطبيقات الشقيقة (نمط ميتا) */}
          {section === 'ecosystem' && (() => {
            const liveOrigin =
              typeof window !== 'undefined' && window.location.origin
                ? window.location.origin
                : DEFAULT_SOUKAK_PUBLIC_URL;
            const snippetKit = buildCompanionProfileButtonCode(
              liveOrigin,
              companionAppId,
              companionAppName
            );

            return (
              <div className="space-y-5">
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1E293B]">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
                        <MessagesSquare className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                          {tx(
                            'التعرّف المتبادل وربط موري لايب (نمط مركز حسابات ميتا)',
                            'Liaison croisée avec Mauri Live (style Meta)'
                          )}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {tx(
                            'تحكّم في إعدادات الربط بين تطبيق سوقك وتطبيق موري لايب بحيث يتعرفان على حساب المستخدم تلقائياً تماماً مثل واتساب وإنستغرام وفيسبوك.',
                            'Configurez la liaison entre Soukak et Mauri Live comme le Centre de comptes Meta.'
                          )}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setEcosystemEnabled((prev) => !prev);
                        setEcosystemDirty(true);
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                        ecosystemEnabled
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-[#1E293B] border-slate-300 dark:border-[#334155] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {ecosystemEnabled
                        ? tx('الربط التلقائي مفعّل', 'Liaison active')
                        : tx('الربط متوقف مؤقتاً', 'Liaison en pause')}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                        {tx('اسم التطبيق الشقيق (موري لايب)', 'Nom de l’application (Mauri Live)')}
                      </label>
                      <input
                        type="text"
                        value={companionAppName}
                        onChange={(e) => {
                          setCompanionAppName(e.target.value);
                          setEcosystemDirty(true);
                        }}
                        maxLength={80}
                        placeholder={DEFAULT_ECOSYSTEM_CONFIG.companionAppName}
                        className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                        {tx('معرّف التطبيق (App ID)', 'Identifiant de l’application (App ID)')}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={companionAppId}
                        onChange={(e) => {
                          setCompanionAppId(e.target.value);
                          setEcosystemDirty(true);
                        }}
                        maxLength={64}
                        placeholder="mauri_live"
                        className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm font-mono-num bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      {tx('رابط موري لايب العام (يُدار من المالك فقط)', 'URL publique de Mauri Live (Admin uniquement)')}
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={companionAppUrl}
                      onChange={(e) => {
                        setCompanionAppUrl(e.target.value);
                        setEcosystemDirty(true);
                      }}
                      maxLength={500}
                      placeholder="https://mauri-live-app.run.app"
                      className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm font-mono-num bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      {tx('وصف التعرّف الظاهر للمستخدمين في مركز الحسابات', 'Message descriptif du Centre de comptes')}
                    </label>
                    <input
                      type="text"
                      value={companionTagline}
                      onChange={(e) => {
                        setCompanionTagline(e.target.value);
                        setEcosystemDirty(true);
                      }}
                      maxLength={160}
                      className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                    />
                  </div>

                  <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowAutoHandoff}
                      onChange={(e) => {
                        setAllowAutoHandoff(e.target.checked);
                        setEcosystemDirty(true);
                      }}
                      className="rounded border-slate-300 dark:border-[#334155] accent-[#005CE6] dark:accent-[#38BDF8]"
                    />
                    <span>
                      {tx(
                        'تفعيل الربط الفوري وتعبئة البيانات تلقائياً عند قدوم المستخدم من زر الملف الشخصي في التطبيق الشقيق',
                        'Activer la liaison automatique lors de l’arrivée depuis l’app sœur'
                      )}
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-[#1E293B]">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {ecosystemDirty
                        ? tx('توجد تعديلات غير محفوظة.', 'Modifications non enregistrées.')
                        : tx('التعرّف المتبادل وملف /.well-known/soukak-ecosystem.json جاهزان.', 'Manifeste /.well-known/soukak-ecosystem.json actif.')}
                    </span>
                    <button
                      type="button"
                      disabled={ecosystemSaving}
                      onClick={handleSaveEcosystemConfig}
                      className="px-5 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] disabled:opacity-60 flex items-center gap-2 cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {ecosystemSaving
                          ? tx('جاري الحفظ...', 'Enregistrement...')
                          : tx('حفظ إعدادات التطبيق الشقيق', 'Enregistrer la configuration')}
                      </span>
                    </button>
                  </div>
                </div>

                {/* كود الربط الجاهز لتطبيق الترفيه والمحادثة */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h3 className="text-base font-bold text-[#0A2E6E] dark:text-[#38BDF8] flex items-center gap-2">
                        <ExternalLink className="w-4 h-4 text-[#FF6B00]" />
                        <span>{tx('كود الربط الجاهز لزر الملف الشخصي في تطبيقك الآخر', 'Code prêt pour le bouton du profil dans votre autre app')}</span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        {tx(
                          'انسخ الرابط أو الكود التالي وضعه في زر "اذهب إلى سوقك" داخل الملف الشخصي في تطبيق الترفيه والمحادثة لكي يتعرف سوقك على المستخدم ويربط حسابه فوراً.',
                          'Copiez cette URL ou ce code sur le bouton de redirection de votre autre application.'
                        )}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300" dir="ltr">
                      /.well-known/soukak-ecosystem.json
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        {tx('1) صيغة الرابط المباشر للزر:', '1) Modèle d’URL directe :')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(snippetKit.urlTemplate);
                          setCopiedSnippet('url');
                          setTimeout(() => setCopiedSnippet(null), 2000);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1E293B] text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:bg-slate-200 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedSnippet === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedSnippet === 'url' ? tx('تم النسخ', 'Copié') : tx('نسخ الرابط', 'Copier URL')}</span>
                      </button>
                    </div>
                    <pre
                      dir="ltr"
                      className="p-3.5 rounded-xl bg-slate-950 text-sky-300 text-xs font-mono-num overflow-x-auto leading-relaxed select-all"
                    >
                      {snippetKit.urlTemplate}
                    </pre>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        {tx('2) كود JavaScript / React جاهز عند النقر:', '2) Extrait JavaScript / React au clic :')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(snippetKit.jsxSnippet);
                          setCopiedSnippet('code');
                          setTimeout(() => setCopiedSnippet(null), 2000);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#FF6B00] text-white text-xs font-bold hover:bg-[#EA580C] flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedSnippet === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedSnippet === 'code' ? tx('تم النسخ', 'Copié') : tx('نسخ الكود', 'Copier code')}</span>
                      </button>
                    </div>
                    <pre
                      dir="ltr"
                      className="p-3.5 rounded-xl bg-slate-950 text-emerald-300 text-xs font-mono-num overflow-x-auto leading-relaxed select-all"
                    >
                      {snippetKit.jsxSnippet}
                    </pre>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* نافذة تكبير إيصال الدفع */}
      {zoomReceipt && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setZoomReceipt(null)}
        >
          <div
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl max-w-2xl w-full p-3 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-2">
              <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                {tx('معاينة إيصال التحويل', 'Aperçu du reçu')}
              </span>
              <button
                type="button"
                onClick={() => setZoomReceipt(null)}
                aria-label={tx('إغلاق', 'Fermer')}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={zoomReceipt}
              alt={tx('إيصال التحويل', 'Reçu')}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-100 dark:bg-[#0B1120]"
            />
          </div>
        </div>
      )}

      {/* نافذة مراجعة منشورات وبلاغات الحساب */}
      {inspectUserUid &&
        (() => {
          const inspectedUser = allUsers.find((u) => u.uid === inspectUserUid);
          const inspectedSeller = sellersMap[inspectUserUid];
          const accountAds = allAds.filter((a) => a.ownerId === inspectUserUid);
          const publicAdsCount = accountAds.filter((a) => a.isPublic).length;
          const hiddenAdsCount = accountAds.length - publicAdsCount;
          const filteredInspectAds = accountAds.filter((a) => {
            if (inspectAdsFilter === 'public') return Boolean(a.isPublic);
            if (inspectAdsFilter === 'hidden') return !a.isPublic;
            return true;
          });
          const accountReports = getReportsForAccount(inspectUserUid);
          const openAccountReportsCount = accountReports.filter(
            (r) => r.status === 'open' || r.status === 'reviewing'
          ).length;
          const displayName =
            inspectedUser?.displayName ||
            inspectedSeller?.displayName ||
            accountAds[0]?.sellerName ||
            tx('حساب غير مكتمل', 'Compte');
          const displayPhone =
            inspectedUser?.phone ||
            accountAds[0]?.sellerPhone ||
            '';
          const isCurrentOwner = inspectUserUid === auth.currentUser?.uid;
          const firstActionableReport =
            accountReports.find((r) => r.status !== 'resolved') || accountReports[0];

          return (
            <div
              className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
              onClick={() => setInspectUserUid(null)}
            >
              <div
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl my-auto"
                onClick={(e) => e.stopPropagation()}
              >
                {/* رأس النافذة */}
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#293548] flex flex-wrap items-start justify-between gap-3 bg-[#F6F8FC] dark:bg-[#0F172A]">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <FolderSearch className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8] shrink-0" />
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {displayName}
                      </h3>
                      {Boolean(inspectedSeller?.isVerifiedBlue) && (
                        <BlueVerifiedBadge size="sm" withLabel />
                      )}
                      {inspectedUser?.isBanned ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300">
                          <ShieldBan className="w-3.5 h-3.5" />
                          <span>{tx('محظور حالياً', 'Compte banni')}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {tx('نشط', 'Actif')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-num">
                      {displayPhone && <span dir="ltr">+222 {displayPhone}</span>}
                      <span>·</span>
                      <span>UID: {inspectUserUid}</span>
                      {inspectedUser?.activePackage && (
                        <>
                          <span>·</span>
                          <span className="text-[#005CE6] dark:text-[#38BDF8] font-bold">
                            {inspectedUser.activePackage}
                          </span>
                        </>
                      )}
                    </div>
                    {inspectedUser?.isBanned && inspectedUser.banReason && (
                      <div className="text-xs text-red-700 dark:text-red-300 font-semibold pt-0.5">
                        {tx('سبب الحظر:', 'Motif du bannissement :')} {inspectedUser.banReason}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {publicAdsCount > 0 && (
                      <button
                        type="button"
                        disabled={busyId === `bulk_ads_${inspectUserUid}`}
                        onClick={() => handleBulkSetUserAdsVisibility(inspectUserUid, false)}
                        className="px-3 py-1.5 rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/50 text-[#EA580C] dark:text-[#FB923C] text-xs font-bold hover:bg-orange-100 cursor-pointer flex items-center gap-1"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>{tx(`إخفاء الكل (${publicAdsCount})`, `Tout masquer (${publicAdsCount})`)}</span>
                      </button>
                    )}
                    {hiddenAdsCount > 0 && (
                      <button
                        type="button"
                        disabled={busyId === `bulk_ads_${inspectUserUid}`}
                        onClick={() => handleBulkSetUserAdsVisibility(inspectUserUid, true)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 cursor-pointer flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{tx(`إظهار الكل (${hiddenAdsCount})`, `Tout afficher (${hiddenAdsCount})`)}</span>
                      </button>
                    )}

                    {inspectedUser &&
                      !isCurrentOwner &&
                      (inspectedUser.isBanned ? (
                        <button
                          type="button"
                          disabled={busyId === `ban_${inspectedUser.uid}`}
                          onClick={() => handleUnbanUser(inspectedUser)}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer flex items-center gap-1.5"
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          <span>{tx('رفع الحظر', 'Débloquer')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === `ban_${inspectedUser.uid}`}
                          onClick={() => openBanDialog(inspectedUser, firstActionableReport)}
                          className="px-3.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer flex items-center gap-1.5"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>{tx('حظر الحساب', 'Bannir le compte')}</span>
                        </button>
                      ))}

                    <button
                      type="button"
                      onClick={() => setInspectUserUid(null)}
                      aria-label={tx('إغلاق', 'Fermer')}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-[#1E293B] cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* جسم النافذة القابل للتمرير */}
                <div className="p-5 overflow-y-auto space-y-6">
                  {/* شريط المؤشرات السريعة للحساب */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('إجمالي المنشورات', 'Total annonces')}
                      </div>
                      <div className="text-lg font-bold font-mono-num text-slate-900 dark:text-[#F8FAFC]">
                        {accountAds.length}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('المنشورة حالياً', 'Publiques')}
                      </div>
                      <div className="text-lg font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                        {publicAdsCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('المخفية', 'Masquées')}
                      </div>
                      <div className="text-lg font-bold font-mono-num text-[#EA580C] dark:text-[#FB923C]">
                        {hiddenAdsCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('البلاغات على الحساب', 'Signalements')}
                      </div>
                      <div className="text-lg font-bold font-mono-num text-red-700 dark:text-red-400">
                        {accountReports.length}{' '}
                        {openAccountReportsCount > 0 && (
                          <span className="text-xs font-semibold">
                            ({openAccountReportsCount} {tx('مفتوح', 'ouvert(s)')})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* قسم البلاغات المرتبطة بالحساب */}
                  {accountReports.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
                        <Flag className="w-4 h-4 text-red-600 dark:text-red-400" />
                        <span>
                          {tx(
                            `البلاغات المرتبطة بهذا الحساب (${accountReports.length})`,
                            `Signalements liés à ce compte (${accountReports.length})`
                          )}
                        </span>
                      </h4>
                      <div className="space-y-3">
                        {accountReports.map((rep) => (
                          <div
                            key={rep.id}
                            className="border border-red-200/80 dark:border-red-900/50 bg-red-50/40 dark:bg-red-950/20 rounded-xl p-3.5 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                                  {rep.reason} — {rep.targetTitle}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                                  {rep.reporterName || tx('عضو', 'Membre')} · +222 {rep.reporterPhone} ·{' '}
                                  {formatLocaleDate(rep.createdAt, lang)}
                                </div>
                              </div>
                              <span
                                className={`text-xs font-bold ${
                                  rep.status === 'resolved'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : rep.status === 'dismissed'
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : rep.status === 'reviewing'
                                    ? 'text-[#EA580C] dark:text-[#FB923C]'
                                    : 'text-red-700 dark:text-red-400'
                                }`}
                              >
                                {rep.status === 'open'
                                  ? tx('بلاغ جديد', 'Nouveau')
                                  : rep.status === 'reviewing'
                                  ? tx('قيد المراجعة', 'En cours')
                                  : rep.status === 'resolved'
                                  ? tx('تمت المعالجة', 'Résolu')
                                  : tx('تم التجاهل', 'Ignoré')}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                              {rep.details}
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={reportNotes[rep.id] ?? rep.adminNote ?? ''}
                                onChange={(e) =>
                                  setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                                }
                                placeholder={tx('ملاحظة المالك حول البلاغ...', 'Note interne...')}
                                maxLength={500}
                                className="flex-1 px-3 py-1.5 border border-slate-300 dark:border-[#334155] rounded-lg text-xs bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                              />
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={busyId === rep.id}
                                  onClick={() => handleUpdateReport(rep, 'reviewing')}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  {tx('قيد المراجعة', 'En cours')}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === rep.id}
                                  onClick={() => handleUpdateReport(rep, 'resolved')}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-bold hover:bg-emerald-800 cursor-pointer"
                                >
                                  {tx('تمت المعالجة', 'Résolu')}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === rep.id}
                                  onClick={() => handleUpdateReport(rep, 'dismissed')}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  {tx('تجاهل', 'Ignorer')}
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* قسم منشورات الحساب */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
                        <Megaphone className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
                        <span>
                          {tx(
                            `منشورات وإعلانات الحساب (${accountAds.length})`,
                            `Annonces du compte (${accountAds.length})`
                          )}
                        </span>
                      </h4>

                      <div className="flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setInspectAdsFilter('all')}
                          className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer ${
                            inspectAdsFilter === 'all'
                              ? 'bg-[#005CE6] text-white border-[#005CE6]'
                              : 'bg-white dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#334155]'
                          }`}
                        >
                          {tx(`الكل (${accountAds.length})`, `Tout (${accountAds.length})`)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectAdsFilter('public')}
                          className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer ${
                            inspectAdsFilter === 'public'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#334155]'
                          }`}
                        >
                          {tx(`ظاهرة (${publicAdsCount})`, `Publiques (${publicAdsCount})`)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectAdsFilter('hidden')}
                          className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer ${
                            inspectAdsFilter === 'hidden'
                              ? 'bg-[#EA580C] text-white border-[#EA580C]'
                              : 'bg-white dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#334155]'
                          }`}
                        >
                          {tx(`مخفية (${hiddenAdsCount})`, `Masquées (${hiddenAdsCount})`)}
                        </button>
                      </div>
                    </div>

                    {filteredInspectAds.length === 0 ? (
                      <div className="p-6 border border-slate-200 dark:border-[#293548] rounded-xl text-center text-xs text-slate-500 dark:text-slate-400">
                        {tx('لا توجد منشورات في هذا التصنيف لهذا الحساب.', 'Aucune annonce dans ce filtre.')}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredInspectAds.map((ad) => {
                          const adReportsCount = accountReports.filter(
                            (r) => r.targetId === ad.id
                          ).length;
                          return (
                            <div
                              key={ad.id}
                              className={`border rounded-xl p-3.5 flex flex-col sm:flex-row gap-3.5 justify-between ${
                                adReportsCount > 0
                                  ? 'border-red-200 dark:border-red-900/60 bg-red-50/25 dark:bg-red-950/15'
                                  : 'border-slate-200 dark:border-[#293548] bg-[#F6F8FC] dark:bg-[#1E293B]'
                              }`}
                            >
                              <div className="flex gap-3 min-w-0">
                                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#111827] shrink-0">
                                  <AdMediaPreview
                                    mediaUrl={ad.mediaUrl}
                                    mediaType={ad.mediaType}
                                    alt={ad.title}
                                    categoryLabel={translateCategory(ad.category, lang)}
                                    variant="card"
                                  />
                                </div>
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                                      {ad.title}
                                    </span>
                                    {adReportsCount > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/70 text-[10px] font-bold text-red-700 dark:text-red-300">
                                        {adReportsCount} {tx('بلاغ', 'signalement(s)')}
                                      </span>
                                    )}
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                        ad.isPublic
                                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                          : 'bg-orange-100 dark:bg-orange-950/60 text-[#EA580C] dark:text-[#FB923C]'
                                      }`}
                                    >
                                      {ad.isPublic ? tx('ظاهر', 'Public') : tx('مخفي', 'Masqué')}
                                    </span>
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                                    <span>{translateCategory(ad.category, lang)}</span>
                                    <span>·</span>
                                    <span className="font-mono-num font-bold text-[#EA580C] dark:text-[#FB923C]">
                                      {formatMru(ad.price)} MRU
                                    </span>
                                    <span>·</span>
                                    <span>{translateAdStatus(ad.status, lang)}</span>
                                    <span>·</span>
                                    <span className="font-mono-num">{formatLocaleDate(ad.createdAt, lang)}</span>
                                  </div>
                                  {ad.description && (
                                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                                      {ad.description}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex sm:flex-col items-center sm:items-end justify-end gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={busyId === ad.id}
                                  onClick={() =>
                                    handleUpdateAdField(
                                      ad.id,
                                      { isPublic: !ad.isPublic },
                                      ad.isPublic
                                        ? tx('تم إخفاء الإعلان.', 'Annonce masquée.')
                                        : tx('تم إظهار الإعلان.', 'Annonce affichée.')
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                                >
                                  {ad.isPublic ? (
                                    <>
                                      <EyeOff className="w-3.5 h-3.5" />
                                      <span>{tx('إخفاء', 'Masquer')}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>{tx('إظهار', 'Afficher')}</span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === ad.id}
                                  onClick={() => handleDeleteAd(ad.id)}
                                  className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 text-xs font-bold hover:bg-red-100 flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{tx('حذف', 'Supprimer')}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* نافذة تأكيد حظر الحساب */}
      {banDialogTarget &&
        (() => {
          const { user: targetUser, relatedReport } = banDialogTarget;
          const targetPublicAdsCount = allAds.filter(
            (a) => a.ownerId === targetUser.uid && a.isPublic !== false
          ).length;
          const presetReasons = [
            tx('نشر إعلانات مخالفة أو احتيالية', 'Annonces frauduleuses ou non conformes'),
            tx('تكرار البلاغات الموثقة من المستخدمين', 'Signalements répétés des utilisateurs'),
            tx('محتوى أو صور غير لائقة', 'Contenu ou médias inappropriés'),
            tx('التحايل أو إساءة استخدام المنصة', 'Abus ou tentative d’escroquerie'),
          ];

          return (
            <div
              className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
              onClick={() => setBanDialogTarget(null)}
            >
              <div
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 flex items-center justify-center shrink-0">
                      <ShieldBan className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {tx('تأكيد حظر الحساب', 'Confirmer le bannissement')}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {targetUser.displayName} ·{' '}
                        <span className="font-mono-num" dir="ltr">
                          +222 {targetUser.phone}
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBanDialogTarget(null)}
                    aria-label={tx('إغلاق', 'Fermer')}
                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {relatedReport && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                    <span className="font-bold">{tx('البلاغ المرتبط:', 'Signalement lié :')} </span>
                    <span>
                      {relatedReport.reason} — {relatedReport.targetTitle}
                    </span>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                    {tx('سبب الحظر (سيظهر لصاحب الحساب عند محاولة الدخول):', 'Motif du bannissement :')}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {presetReasons.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBanReasonInput(preset)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          banReasonInput === preset
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-slate-50 dark:bg-[#1E293B] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#334155] hover:bg-slate-100'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    maxLength={300}
                    value={banReasonInput}
                    onChange={(e) => setBanReasonInput(e.target.value)}
                    placeholder={tx(
                      'اكتب سبب الحظر بوضوح (مثال: مخالفة شروط النشر وتكرار البلاغات)...',
                      'Saisissez le motif du bannissement...'
                    )}
                    className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={banHideAllAds}
                      onChange={(e) => setBanHideAllAds(e.target.checked)}
                      className="rounded border-slate-300 dark:border-[#334155] accent-red-600"
                    />
                    <span>
                      {tx(
                        `إخفاء جميع منشورات هذا الحساب من السوق تلقائياً (${targetPublicAdsCount} إعلان ظاهر)`,
                        `Masquer toutes les annonces actives de ce compte (${targetPublicAdsCount})`
                      )}
                    </span>
                  </label>

                  {relatedReport && relatedReport.status !== 'resolved' && (
                    <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={banResolveReport}
                        onChange={(e) => setBanResolveReport(e.target.checked)}
                        className="rounded border-slate-300 dark:border-[#334155] accent-emerald-600"
                      />
                      <span>
                        {tx(
                          'تعليم البلاغ المرتبط كـ "تمت المعالجة"',
                          'Marquer le signalement lié comme résolu'
                        )}
                      </span>
                    </label>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-[#1E293B]">
                  <button
                    type="button"
                    onClick={() => setBanDialogTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-[#334155] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
                  >
                    {tx('إلغاء', 'Annuler')}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === `ban_${targetUser.uid}`}
                    onClick={handleConfirmBan}
                    className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-4 h-4" />
                    <span>
                      {busyId === `ban_${targetUser.uid}`
                        ? tx('جاري التنفيذ...', 'Application...')
                        : tx('تأكيد حظر الحساب', 'Confirmer le bannissement')}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};
