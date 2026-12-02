import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Eye, Heart, Search, Star, TrendingUp } from 'lucide-react';
import { formatLocalDayKey } from '../lib/engagement';
import type {
  AdEngagement,
  MarketplaceAd,
  SearchSignal,
  SellerReview,
} from '../types/marketplace';
import { useAppSettings } from '../contexts/AppSettingsContext';

interface SellerPerformanceSectionProps {
  userAds: MarketplaceAd[];
  adEngagements: AdEngagement[];
  sellerReviews: SellerReview[];
  searchSignals: SearchSignal[];
  onGoPublish: () => void;
}

type RangeDays = 7 | 14 | 30;

interface DailySeriesPoint {
  dayKey: string;
  label: string;
  views: number;
  interactions: number;
}

interface AdPerformancePoint {
  adId: string;
  name: string;
  fullTitle: string;
  views: number;
  interactions: number;
}

function toDayKeyFromTimestamp(ts: { toDate?: () => Date } | null | undefined): string | null {
  if (!ts || typeof ts.toDate !== 'function') return null;
  try {
    return formatLocalDayKey(ts.toDate());
  } catch {
    return null;
  }
}

export const SellerPerformanceSection: React.FC<SellerPerformanceSectionProps> = ({
  userAds,
  adEngagements,
  sellerReviews,
  searchSignals,
  onGoPublish,
}) => {
  const { tx, lang, isDark } = useAppSettings();
  const [rangeDays, setRangeDays] = useState<RangeDays>(7);

  const realUserAds = userAds;

  const recentDateKeys = useMemo(() => {
    const keys: Array<{ dayKey: string; label: string }> = [];
    const now = new Date();
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dayKey = formatLocalDayKey(d);
      const label = d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'ar-MR', {
        day: '2-digit',
        month: '2-digit',
      });
      keys.push({ dayKey, label });
    }
    return keys;
  }, [rangeDays, lang]);

  const recentKeySet = useMemo(
    () => new Set(recentDateKeys.map((item) => item.dayKey)),
    [recentDateKeys]
  );

  const analytics = useMemo(() => {
    const dailyMap = new Map<string, DailySeriesPoint>();
    for (const item of recentDateKeys) {
      dailyMap.set(item.dayKey, {
        dayKey: item.dayKey,
        label: item.label,
        views: 0,
        interactions: 0,
      });
    }

    const perAdMap = new Map<
      string,
      { adId: string; fullTitle: string; views: number; interactions: number }
    >();
    for (const ad of realUserAds) {
      perAdMap.set(ad.id, {
        adId: ad.id,
        fullTitle: ad.title,
        views: 0,
        interactions: 0,
      });
    }

    let totalViewsAllTime = 0;
    let totalViewsInRange = 0;
    let totalFavoritesAllTime = 0;
    let totalFavoritesInRange = 0;
    let totalReviewsAllTime = 0;
    let totalReviewsInRange = 0;
    let totalSearchesAllTime = 0;
    let totalSearchesInRange = 0;

    for (const eng of adEngagements) {
      const dayKey = eng.dayKey || toDayKeyFromTimestamp(eng.createdAt);
      const inRange = Boolean(dayKey && recentKeySet.has(dayKey));

      if (eng.kind === 'view') {
        totalViewsAllTime += 1;
        if (inRange) {
          totalViewsInRange += 1;
          const slot = dayKey ? dailyMap.get(dayKey) : undefined;
          if (slot) slot.views += 1;
        }
        const adSlot = perAdMap.get(eng.adId);
        if (adSlot) adSlot.views += 1;
      } else if (eng.kind === 'favorite') {
        totalFavoritesAllTime += 1;
        if (inRange) {
          totalFavoritesInRange += 1;
          const slot = dayKey ? dailyMap.get(dayKey) : undefined;
          if (slot) slot.interactions += 1;
        }
        const adSlot = perAdMap.get(eng.adId);
        if (adSlot) adSlot.interactions += 1;
      }
    }

    for (const rev of sellerReviews) {
      totalReviewsAllTime += 1;
      const dayKey = toDayKeyFromTimestamp(rev.createdAt);
      if (dayKey && recentKeySet.has(dayKey)) {
        totalReviewsInRange += 1;
        const slot = dailyMap.get(dayKey);
        if (slot) slot.interactions += 1;
      }
      if (rev.adId) {
        const adSlot = perAdMap.get(rev.adId);
        if (adSlot) adSlot.interactions += 1;
      }
    }

    for (const sig of searchSignals) {
      totalSearchesAllTime += 1;
      const dayKey = toDayKeyFromTimestamp(sig.createdAt);
      if (dayKey && recentKeySet.has(dayKey)) {
        totalSearchesInRange += 1;
        const slot = dailyMap.get(dayKey);
        if (slot) slot.interactions += 1;
      }
    }

    const totalInteractionsAllTime =
      totalFavoritesAllTime + totalReviewsAllTime + totalSearchesAllTime;
    const totalInteractionsInRange =
      totalFavoritesInRange + totalReviewsInRange + totalSearchesInRange;

    const engagementRate =
      totalViewsInRange > 0
        ? Math.min(100, Number(((totalInteractionsInRange / totalViewsInRange) * 100).toFixed(1)))
        : totalViewsAllTime > 0
          ? Math.min(
              100,
              Number(((totalInteractionsAllTime / totalViewsAllTime) * 100).toFixed(1))
            )
          : 0;

    const perAdChartData: AdPerformancePoint[] = Array.from(perAdMap.values())
      .sort((a, b) => b.views + b.interactions - (a.views + a.interactions))
      .slice(0, 6)
      .map((item) => ({
        adId: item.adId,
        name:
          item.fullTitle.length > 16
            ? `${item.fullTitle.slice(0, 15)}…`
            : item.fullTitle,
        fullTitle: item.fullTitle,
        views: item.views,
        interactions: item.interactions,
      }));

    const topAd = perAdChartData[0] && perAdChartData[0].views + perAdChartData[0].interactions > 0
      ? perAdChartData[0]
      : null;

    return {
      dailySeries: Array.from(dailyMap.values()),
      perAdChartData,
      totalViewsInRange,
      totalViewsAllTime,
      totalInteractionsInRange,
      totalInteractionsAllTime,
      totalFavoritesAllTime,
      totalReviewsAllTime,
      totalSearchesAllTime,
      engagementRate,
      topAd,
    };
  }, [
    recentDateKeys,
    recentKeySet,
    realUserAds,
    adEngagements,
    sellerReviews,
    searchSignals,
  ]);

  const viewsColor = isDark ? '#38BDF8' : '#005CE6';
  const interactionsColor = isDark ? '#FB923C' : '#EA580C';
  const gridStroke = isDark ? '#293548' : '#E2E8F0';
  const axisTickColor = isDark ? '#94A3B8' : '#475569';
  const tooltipBg = isDark ? '#1E293B' : '#FFFFFF';
  const tooltipBorder = isDark ? '#293548' : '#E2E8F0';

  const hasAnyActivity =
    analytics.totalViewsAllTime > 0 || analytics.totalInteractionsAllTime > 0;

  return (
    <section
      aria-label={tx('أدائي وإحصائيات إعلاناتي', 'Mes performances')}
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 space-y-5 transition-colors"
    >
      {/* عنوان القسم ومحدد الفترة الزمنية */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1E293B]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
              {tx('أدائي', 'Mes performances')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                'رسوم بيانية مباشرة توضح مشاهدات إعلاناتك وتفاعل المشترين معها',
                'Graphiques en direct des vues et interactions sur vos annonces'
              )}
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label={tx('الفترة الزمنية للإحصائيات', 'Période des statistiques')}
          className="flex items-center gap-1 p-1 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548]"
        >
          {([7, 14, 30] as RangeDays[]).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                rangeDays === days
                  ? 'bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {days === 7
                ? tx('7 أيام', '7 jours')
                : days === 14
                  ? tx('14 يوماً', '14 jours')
                  : tx('30 يوماً', '30 jours')}
            </button>
          ))}
        </div>
      </div>

      {/* بطاقات المؤشرات الرئيسية */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>{tx('المشاهدات', 'Vues')}</span>
            <Eye className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-[#F8FAFC]">
            {analytics.totalViewsInRange}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
            {tx(
              `الإجمالي الكلي: ${analytics.totalViewsAllTime}`,
              `Total global : ${analytics.totalViewsAllTime}`
            )}
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>{tx('التفاعلات', 'Interactions')}</span>
            <Heart className="w-4 h-4 text-[#EA580C] dark:text-[#FB923C]" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-[#EA580C] dark:text-[#FB923C]">
            {analytics.totalInteractionsInRange}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
            {tx(
              `الإجمالي الكلي: ${analytics.totalInteractionsAllTime}`,
              `Total global : ${analytics.totalInteractionsAllTime}`
            )}
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>{tx('معدل التفاعل', 'Taux d’engagement')}</span>
            <TrendingUp className="w-4 h-4 text-[#EA580C] dark:text-[#FB923C]" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-[#EA580C] dark:text-[#FB923C]">
            {analytics.engagementRate.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {tx('نسبة التفاعل للمشاهدات', 'Ratio interactions / vues')}
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>{tx('إعلاناتك النشطة', 'Annonces actives')}</span>
            <BarChart3 className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-[#F8FAFC]">
            {realUserAds.filter((a) => a.status === 'active').length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {analytics.topAd
              ? `${tx('الأبرز:', 'Top :')} ${analytics.topAd.fullTitle}`
              : tx(`من أصل ${realUserAds.length} إعلان`, `Sur ${realUserAds.length} annonce(s)`)}
          </div>
        </div>
      </div>

      {/* الرسوم البيانية باستخدام Recharts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. تطور المشاهدات والتفاعل اليومي */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-[#293548] bg-slate-50/70 dark:bg-[#0F172A] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                {tx('تطور المشاهدات والتفاعل اليومي', 'Évolution quotidienne vues & interactions')}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tx(
                  `النشاط المسجّل خلال آخر ${rangeDays} يوماً`,
                  `Activité enregistrée sur les ${rangeDays} derniers jours`
                )}
              </p>
            </div>
          </div>

          <div className="h-[240px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={analytics.dailySeries}
                margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="soukakViewsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={viewsColor} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={viewsColor} stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="soukakInterGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={interactionsColor} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={interactionsColor} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                  minTickGap={16}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
                />
                <Area
                  type="monotone"
                  dataKey="views"
                  name={tx('المشاهدات', 'Vues')}
                  stroke={viewsColor}
                  strokeWidth={2.2}
                  fill="url(#soukakViewsGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="interactions"
                  name={tx('التفاعلات', 'Interactions')}
                  stroke={interactionsColor}
                  strokeWidth={2.2}
                  fill="url(#soukakInterGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. مقارنة أداء كل إعلان */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-[#293548] bg-slate-50/70 dark:bg-[#0F172A] space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              {tx('المشاهدات والتفاعل حسب الإعلان', 'Performance par annonce')}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {tx(
                'مقارنة بين إعلاناتك الأكثر مشاهدة وتفاعلاً',
                'Comparatif de vos annonces les plus consultées'
              )}
            </p>
          </div>

          {analytics.perAdChartData.length === 0 ? (
            <div className="h-[240px] flex flex-col items-center justify-center text-center p-4 space-y-3">
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {tx(
                  'انشر إعلانك الأول لتبدأ متابعة إحصائيات المشاهدات والتفاعل لكل إعلان على حدة.',
                  'Publiez votre première annonce pour suivre ses vues et interactions ici.'
                )}
              </p>
              <button
                type="button"
                onClick={onGoPublish}
                className="px-4 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer"
              >
                {tx('نشر إعلان جديد', 'Publier une annonce')}
              </button>
            </div>
          ) : (
            <div className="h-[240px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.perAdChartData}
                  margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: axisTickColor }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                    labelFormatter={(_label, payload) => {
                      const item = payload?.[0]?.payload as AdPerformancePoint | undefined;
                      return item?.fullTitle || String(_label);
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                  <Bar
                    dataKey="views"
                    name={tx('المشاهدات', 'Vues')}
                    fill={viewsColor}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="interactions"
                    name={tx('التفاعلات', 'Interactions')}
                    fill={interactionsColor}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* تفصيل مصادر التفاعل الحقيقية */}
      <div className="pt-2 border-t border-slate-100 dark:border-[#1E293B] space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1E293B]">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
              <Heart className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
              <span>{tx('إعجابات المفضلة', 'Favoris')}</span>
            </span>
            <span className="font-mono-num font-bold text-slate-900 dark:text-[#F8FAFC]">
              {analytics.totalFavoritesAllTime}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1E293B]">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
              <Star className="w-3.5 h-3.5 text-[#FF6B00] dark:text-[#FB923C]" />
              <span>{tx('تقييمات المشترين', 'Avis')}</span>
            </span>
            <span className="font-mono-num font-bold text-slate-900 dark:text-[#F8FAFC]">
              {analytics.totalReviewsAllTime}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1E293B]">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
              <Search className="w-3.5 h-3.5 text-[#005CE6] dark:text-[#38BDF8]" />
              <span>{tx('إشارات البحث', 'Recherches')}</span>
            </span>
            <span className="font-mono-num font-bold text-slate-900 dark:text-[#F8FAFC]">
              {analytics.totalSearchesAllTime}
            </span>
          </div>
        </div>

        {!hasAnyActivity && realUserAds.length > 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tx(
              'يتم تحديث مشاهدات إعلاناتك وتفاعلات المشترين معها (حفظ في المفضلة وتقييمات) لحظياً بمجرد تصفح الزوار لإعلاناتك.',
              'Les vues et interactions (favoris et avis) se mettent à jour en direct dès que les visiteurs consultent vos annonces.'
            )}
          </p>
        )}
      </div>
    </section>
  );
};
