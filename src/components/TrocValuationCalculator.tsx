import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  Check,
  Copy,
  FileText,
  RotateCcw,
  Scale,
  Send,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  AD_CATEGORIES,
  formatMru,
  PRODUCT_CONDITIONS,
} from '../constants/marketplace';
import type {
  AdCategory,
  MarketplaceAd,
  ProductCondition,
} from '../types/marketplace';
import { useAppSettings } from '../contexts/AppSettingsContext';
import { translateCategory, translateCondition } from '../i18n/translations';

type WearQuality = 'mint' | 'good' | 'fair';

interface ItemValuationInput {
  title: string;
  category: AdCategory;
  condition: ProductCondition;
  wearQuality: WearQuality;
  manualPrice: string;
}

type MatchTier =
  | 'keyword_exact'
  | 'keyword_broad'
  | 'category_condition'
  | 'category_all'
  | 'market_baseline';

interface MarketEstimateResult {
  estimatedPrice: number;
  medianMarketPrice: number;
  minPrice: number;
  maxPrice: number;
  sampleCount: number;
  tier: MatchTier;
  comparables: MarketplaceAd[];
}

const CATEGORY_FALLBACK_PRICES: Record<AdCategory, number> = {
  'السيارات': 280000,
  'الأراضي': 350000,
  'المنازل': 650000,
  'الإلكترونيات': 22000,
  'المجوهرات': 35000,
  'الأزياء': 4500,
  'المبادلات': 25000,
};

const WEAR_MULTIPLIERS: Record<WearQuality, number> = {
  mint: 1.0,
  good: 0.88,
  fair: 0.74,
};

function normalizeTokens(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ');

  return cleaned
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
}

function roundMarketMru(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 100000) return Math.round(value / 1000) * 1000;
  if (value >= 20000) return Math.round(value / 500) * 500;
  return Math.round(value / 100) * 100;
}

function computeMedian(numbers: number[]): number {
  if (numbers.length === 0) return 0;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function estimateMarketValuation(
  input: ItemValuationInput,
  ads: MarketplaceAd[]
): MarketEstimateResult {
  const pricedAds = ads.filter((a) => a.price > 0 && a.status !== 'sold');
  const tokens = normalizeTokens(input.title);

  let matchedAds: MarketplaceAd[] = [];
  let tier: MatchTier = 'market_baseline';

  if (tokens.length > 0) {
    const scored = pricedAds
      .map((ad) => {
        const haystack = normalizeTokens(`${ad.title} ${ad.description}`).join(' ');
        const tokenHits = tokens.filter((t) => haystack.includes(t)).length;
        const sameCategory = ad.category === input.category;
        const sameCondition = (ad.condition || 'مستعمل') === input.condition;
        return { ad, tokenHits, sameCategory, sameCondition };
      })
      .filter((row) => row.tokenHits > 0)
      .sort((a, b) => {
        if (b.tokenHits !== a.tokenHits) return b.tokenHits - a.tokenHits;
        if (Number(b.sameCategory) !== Number(a.sameCategory)) {
          return Number(b.sameCategory) - Number(a.sameCategory);
        }
        return Number(b.sameCondition) - Number(a.sameCondition);
      });

    const exactSameCategory = scored.filter((s) => s.sameCategory);
    if (exactSameCategory.length > 0) {
      matchedAds = exactSameCategory.map((s) => s.ad);
      tier = 'keyword_exact';
    } else if (scored.length > 0) {
      matchedAds = scored.map((s) => s.ad);
      tier = 'keyword_broad';
    }
  }

  if (matchedAds.length === 0) {
    const sameCatAndCond = pricedAds.filter(
      (a) => a.category === input.category && (a.condition || 'مستعمل') === input.condition
    );
    if (sameCatAndCond.length > 0) {
      matchedAds = sameCatAndCond;
      tier = 'category_condition';
    } else {
      const sameCat = pricedAds.filter((a) => a.category === input.category);
      if (sameCat.length > 0) {
        matchedAds = sameCat;
        tier = 'category_all';
      }
    }
  }

  if (matchedAds.length === 0) {
    const base = CATEGORY_FALLBACK_PRICES[input.category] || 20000;
    const condFactor = input.condition === 'جديد' ? 1.15 : 0.85;
    const wearFactor = input.condition === 'مستعمل' ? WEAR_MULTIPLIERS[input.wearQuality] : 1;
    const estimatedPrice = roundMarketMru(base * condFactor * wearFactor);
    return {
      estimatedPrice,
      medianMarketPrice: roundMarketMru(base),
      minPrice: roundMarketMru(base * 0.65),
      maxPrice: roundMarketMru(base * 1.35),
      sampleCount: 0,
      tier: 'market_baseline',
      comparables: [],
    };
  }

  const prices = matchedAds.map((a) => a.price);
  const medianRaw = computeMedian(prices);
  const minRaw = Math.min(...prices);
  const maxRaw = Math.max(...prices);

  const usedCount = matchedAds.filter((a) => (a.condition || 'مستعمل') === 'مستعمل').length;
  const mostlyUsedSamples = usedCount >= matchedAds.length / 2;

  let conditionFactor = 1;
  if (input.condition === 'جديد' && mostlyUsedSamples) {
    conditionFactor = 1.22;
  } else if (input.condition === 'مستعمل' && !mostlyUsedSamples) {
    conditionFactor = 0.78;
  }

  const wearFactor = input.condition === 'مستعمل' ? WEAR_MULTIPLIERS[input.wearQuality] : 1;
  const estimatedPrice = roundMarketMru(medianRaw * conditionFactor * wearFactor);

  return {
    estimatedPrice: Math.max(500, estimatedPrice),
    medianMarketPrice: roundMarketMru(medianRaw),
    minPrice: roundMarketMru(minRaw),
    maxPrice: roundMarketMru(maxRaw),
    sampleCount: matchedAds.length,
    tier,
    comparables: matchedAds.slice(0, 3),
  };
}

interface TrocValuationCalculatorProps {
  currentUid: string;
  ads: MarketplaceAd[];
  activeAd?: MarketplaceAd | null;
  activeAdTitle?: string;
  activeAdPrice?: number;
  hasActiveChat: boolean;
  sending?: boolean;
  onInsertToDraft: (summaryText: string) => void;
  onSendToChat?: (summaryText: string) => Promise<void>;
  onClose: () => void;
}

export const TrocValuationCalculator: React.FC<TrocValuationCalculatorProps> = ({
  currentUid,
  ads,
  activeAd = null,
  activeAdTitle,
  activeAdPrice,
  hasActiveChat,
  sending = false,
  onInsertToDraft,
  onSendToChat,
  onClose,
}) => {
  const { tx, lang, isFr } = useAppSettings();

  const myAds = useMemo(
    () => ads.filter((a) => a.ownerId === currentUid && a.status !== 'sold' && a.price > 0),
    [ads, currentUid]
  );

  const marketAds = useMemo(
    () => ads.filter((a) => a.price > 0 && a.status !== 'sold').slice(0, 35),
    [ads]
  );

  const [itemA, setItemA] = useState<ItemValuationInput>(() => {
    const starter = myAds[0];
    return {
      title: starter?.title || '',
      category: starter?.category || 'الإلكترونيات',
      condition: starter?.condition || 'مستعمل',
      wearQuality: 'good',
      manualPrice: starter?.price ? String(starter.price) : '',
    };
  });

  const [itemB, setItemB] = useState<ItemValuationInput>(() => ({
    title: activeAd?.title || (activeAdTitle && activeAdTitle !== 'محادثة خاصة مباشرة' ? activeAdTitle : ''),
    category: activeAd?.category || 'الإلكترونيات',
    condition: activeAd?.condition || 'مستعمل',
    wearQuality: 'good',
    manualPrice:
      activeAd?.price && activeAd.price > 0
        ? String(activeAd.price)
        : activeAdPrice && activeAdPrice > 0
          ? String(activeAdPrice)
          : '',
  }));

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [sendingSummary, setSendingSummary] = useState(false);

  // تحديث سلعة الطرف الآخر تلقائياً عند تغيير المحادثة النشطة المرتبطة بإعلان
  useEffect(() => {
    if (activeAd) {
      setItemB({
        title: activeAd.title,
        category: activeAd.category,
        condition: activeAd.condition || 'مستعمل',
        wearQuality: 'good',
        manualPrice: activeAd.price > 0 ? String(activeAd.price) : '',
      });
    } else if (activeAdTitle && activeAdTitle !== 'محادثة خاصة مباشرة') {
      setItemB((prev) => ({
        ...prev,
        title: activeAdTitle,
        manualPrice: activeAdPrice && activeAdPrice > 0 ? String(activeAdPrice) : prev.manualPrice,
      }));
    }
  }, [activeAd?.id, activeAdTitle, activeAdPrice]);

  const estimateA = useMemo(() => estimateMarketValuation(itemA, ads), [itemA, ads]);
  const estimateB = useMemo(() => estimateMarketValuation(itemB, ads), [itemB, ads]);

  const parsedManualA = Number(itemA.manualPrice);
  const parsedManualB = Number(itemB.manualPrice);

  const finalValueA =
    itemA.manualPrice.trim() !== '' && Number.isFinite(parsedManualA) && parsedManualA > 0
      ? Math.round(parsedManualA)
      : estimateA.estimatedPrice;

  const finalValueB =
    itemB.manualPrice.trim() !== '' && Number.isFinite(parsedManualB) && parsedManualB > 0
      ? Math.round(parsedManualB)
      : estimateB.estimatedPrice;

  const diff = finalValueB - finalValueA;
  const absDiff = Math.abs(diff);
  const tolerance = Math.max(1000, Math.round(Math.max(finalValueA, finalValueB) * 0.05));
  const isBalancedSwap = absDiff <= tolerance;

  const totalCombined = Math.max(1, finalValueA + finalValueB);
  const shareAPercent = Math.min(92, Math.max(8, Math.round((finalValueA / totalCombined) * 100)));

  const tierLabelFor = (est: MarketEstimateResult, cat: AdCategory) => {
    if (est.sampleCount === 0 || est.tier === 'market_baseline') {
      return tx('مرجع السوق العام للفئة', 'Référence générale de la catégorie');
    }
    if (est.tier === 'keyword_exact') {
      return tx(
        `استناداً إلى ${est.sampleCount} إعلانات مطابقة في ${translateCategory(cat, lang)}`,
        `Basé sur ${est.sampleCount} annonces similaires (${translateCategory(cat, lang)})`
      );
    }
    if (est.tier === 'keyword_broad') {
      return tx(
        `استناداً إلى ${est.sampleCount} إعلانات مشابهة في السوق`,
        `Basé sur ${est.sampleCount} annonces similaires du marché`
      );
    }
    return tx(
      `متوسط ${est.sampleCount} إعلانات رائجة في ${translateCategory(cat, lang)}`,
      `Moyenne de ${est.sampleCount} annonces en ${translateCategory(cat, lang)}`
    );
  };

  const buildChatSummaryText = (): string => {
    const labelA = itemA.title.trim() || translateCategory(itemA.category, lang);
    const labelB = itemB.title.trim() || translateCategory(itemB.category, lang);
    const condA = translateCondition(itemA.condition, lang);
    const condB = translateCondition(itemB.condition, lang);

    if (isFr) {
      const verdictFr = isBalancedSwap
        ? 'Échange équilibré (sans soulte).'
        : diff > 0
          ? `Différence estimée à ajouter : +${formatMru(absDiff)} MRU en faveur du 2e article.`
          : `Différence estimée en votre faveur : +${formatMru(absDiff)} MRU.`;
      return `Estimation d’échange (Soukak) :\n• Mon article : ${labelA} (${condA}) ≈ ${formatMru(finalValueA)} MRU\n• Votre article : ${labelB} (${condB}) ≈ ${formatMru(finalValueB)} MRU\n• Résultat : ${verdictFr}`;
    }

    const verdictAr = isBalancedSwap
      ? 'مبادلة متكافئة (رأساً برأس بدون فرق تقريباً).'
      : diff > 0
        ? `فرق السعر المُقدّر المضاف من طرفي: ${formatMru(absDiff)} MRU.`
        : `فرق السعر المُقدّر لصالح سلعتي: ${formatMru(absDiff)} MRU.`;

    return `تقييم مبادلة حسب الأسعار الرائجة في سوقك:\n• سلعتي: ${labelA} (${condA}) ≈ ${formatMru(finalValueA)} MRU\n• سلعتك: ${labelB} (${condB}) ≈ ${formatMru(finalValueB)} MRU\n• الخلاصة: ${verdictAr}`;
  };

  const handleSwapSides = () => {
    setItemA(itemB);
    setItemB(itemA);
  };

  const handleCopySummary = () => {
    navigator.clipboard.writeText(buildChatSummaryText());
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const handleDirectSendSummary = async () => {
    if (!onSendToChat || sending || sendingSummary) return;
    setSendingSummary(true);
    try {
      await onSendToChat(buildChatSummaryText());
      onClose();
    } finally {
      setSendingSummary(false);
    }
  };

  const renderSideEditor = (
    side: 'A' | 'B',
    item: ItemValuationInput,
    setItem: React.Dispatch<React.SetStateAction<ItemValuationInput>>,
    estimate: MarketEstimateResult,
    finalValue: number
  ) => {
    const isSideA = side === 'A';
    const selectableAds = isSideA && myAds.length > 0 ? myAds : marketAds;
    const isManual = item.manualPrice.trim() !== '' && Number(item.manualPrice) > 0;

    return (
      <div className="bg-[#F6F8FC] dark:bg-[#0F172A] border border-slate-200 dark:border-[#293548] rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3
              className={`text-sm font-bold ${
                isSideA
                  ? 'text-[#005CE6] dark:text-[#38BDF8]'
                  : 'text-[#EA580C] dark:text-[#FB923C]'
              }`}
            >
              {isSideA
                ? tx('1. سلعتك المعروضة للمبادلة', '1. Votre article à échanger')
                : tx('2. سلعة الطرف الآخر', '2. Article de l’autre partie')}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {tierLabelFor(estimate, item.category)}
            </p>
          </div>
          <div className="text-end shrink-0">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isManual
                ? tx('قيمة مخصصة', 'Valeur ajustée')
                : tx('التقدير الرائج', 'Estimation marché')}
            </div>
            <div className="text-base sm:text-lg font-bold font-mono-num tabular-nums text-slate-900 dark:text-[#F8FAFC]">
              {formatMru(finalValue)} <span className="text-xs font-semibold">MRU</span>
            </div>
          </div>
        </div>

        {/* اختيار سريع من إعلانات السوق أو إعلانات المستخدم */}
        {selectableAds.length > 0 && (
          <div>
            <select
              value=""
              onChange={(e) => {
                const chosen = ads.find((a) => a.id === e.target.value);
                if (!chosen) return;
                setItem({
                  title: chosen.title,
                  category: chosen.category,
                  condition: chosen.condition || 'مستعمل',
                  wearQuality: 'good',
                  manualPrice: chosen.price > 0 ? String(chosen.price) : '',
                });
              }}
              aria-label={
                isSideA
                  ? tx('تعبئة من إعلاناتك أو السوق', 'Choisir parmi vos annonces')
                  : tx('تعبئة من إعلانات السوق', 'Choisir une annonce du marché')
              }
              className="w-full px-3 py-2 border border-slate-200 dark:border-[#334155] rounded-xl text-xs bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            >
              <option value="">
                {isSideA && myAds.length > 0
                  ? tx('— اختر سريعاً من إعلاناتك المنشورة —', '— Remplir depuis vos annonces —')
                  : tx('— اختر سريعاً من إعلانات السوق الرائجة —', '— Remplir depuis une annonce du marché —')}
              </option>
              {selectableAds.map((ad) => (
                <option key={ad.id} value={ad.id}>
                  {ad.title} ({formatMru(ad.price)} MRU)
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-2.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {tx('اسم المادة أو نوعها (للبحث في الأسعار الرائجة)', 'Nom / Modèle de l’article')}
            </label>
            <input
              type="text"
              value={item.title}
              onChange={(e) => setItem((prev) => ({ ...prev, title: e.target.value }))}
              maxLength={100}
              placeholder={
                isSideA
                  ? tx('مثال: iPhone 13، لابتوب، سيارة هيونداي...', 'Ex. : iPhone 13, PC portable, Hyundai...')
                  : tx('مثال: تلفاز ذكي، دراجة، ساعة...', 'Ex. : Smart TV, moto, montre...')
              }
              className="w-full px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tx('الفئة', 'Catégorie')}
              </label>
              <select
                value={item.category}
                onChange={(e) =>
                  setItem((prev) => ({ ...prev, category: e.target.value as AdCategory }))
                }
                className="w-full px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
              >
                {AD_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {translateCategory(cat, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tx('الحالة', 'État')}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {PRODUCT_CONDITIONS.map((cond) => {
                  const active = item.condition === cond;
                  return (
                    <button
                      key={cond}
                      type="button"
                      onClick={() => setItem((prev) => ({ ...prev, condition: cond }))}
                      className={`py-2 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 border-[#005CE6] dark:border-[#0EA5E9]'
                          : 'bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-[#334155] hover:bg-slate-50 dark:hover:bg-[#263348]'
                      }`}
                    >
                      {translateCondition(cond, lang)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {item.condition === 'مستعمل' && (
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tx('حالة الاستعمال والنظافة', 'Degré d’usure')}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'mint', ar: 'ممتازة (95%)', fr: 'Très bon (95%)' },
                    { id: 'good', ar: 'جيدة (88%)', fr: 'Bon (88%)' },
                    { id: 'fair', ar: 'متوسطة (74%)', fr: 'Moyen (74%)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setItem((prev) => ({ ...prev, wearQuality: opt.id }))}
                    className={`py-1.5 px-2 rounded-xl border text-[11px] font-semibold cursor-pointer transition-colors ${
                      item.wearQuality === opt.id
                        ? 'bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-100'
                        : 'bg-white dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#334155] hover:bg-slate-50 dark:hover:bg-[#263348]'
                    }`}
                  >
                    {isFr ? opt.fr : opt.ar}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* تعديل القيمة يدوياً أو الاعتماد على التقدير التلقائي */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('سعر متفق عليه أو تعديل يدوي (MRU)', 'Prix convenu ou ajustement (MRU)')}
              </label>
              {isManual && (
                <button
                  type="button"
                  onClick={() => setItem((prev) => ({ ...prev, manualPrice: '' }))}
                  className="text-[11px] font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{tx('اعتماد السعر الرائج التلقائي', 'Utiliser l’estimation auto')}</span>
                </button>
              )}
            </div>
            <input
              type="number"
              min="0"
              dir="ltr"
              value={item.manualPrice}
              onChange={(e) => setItem((prev) => ({ ...prev, manualPrice: e.target.value }))}
              placeholder={`${tx('تقدير السوق التلقائي:', 'Estimation auto :')} ${formatMru(estimate.estimatedPrice)} MRU`}
              className="w-full px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm font-mono-num tabular-nums bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            />
          </div>
        </div>

        {/* مؤشر النطاق الرائج والعروض المشابهة */}
        <div className="pt-2.5 border-t border-slate-200/80 dark:border-[#293548] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1 font-semibold">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{tx('النطاق الرائج بالسوق:', 'Fourchette du marché :')}</span>
            </span>
            <span className="font-mono-num tabular-nums font-bold">
              {formatMru(estimate.minPrice)} – {formatMru(estimate.maxPrice)} MRU
            </span>
          </div>

          {estimate.comparables.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {tx('إعلانات مرجعية رائجة مشابهة:', 'Annonces comparables actives :')}
              </div>
              <div className="space-y-1">
                {estimate.comparables.map((comp) => (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() =>
                      setItem((prev) => ({ ...prev, manualPrice: String(comp.price) }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] hover:border-[#005CE6] dark:hover:border-[#38BDF8] flex items-center justify-between gap-2 text-[11px] transition-colors cursor-pointer"
                  >
                    <span className="truncate text-slate-700 dark:text-slate-200 font-medium">
                      {comp.title}
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {translateCondition(comp.condition || 'مستعمل', lang)}
                      </span>
                    </span>
                    <span className="font-mono-num tabular-nums font-bold text-[#005CE6] dark:text-[#38BDF8] shrink-0">
                      {formatMru(comp.price)} MRU
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label={tx('حاسبة تقييم المبادلات', 'Calculateur d’évaluation des échanges')}
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-4 sm:p-6 space-y-5"
    >
      {/* العنوان وزر الإغلاق */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-[#1E293B]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
              {tx('حاسبة تقييم المبادلات (الأسعار الرائجة)', 'Calculateur de valeur d’échange (Troc)')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {tx(
                'قدّر القيمة السوقية لمادتك ومادة الطرف الآخر بناءً على الإعلانات الرائجة في سوقك، واحسب فرق السعر العادل قبل الاتفاق.',
                'Estimez la valeur marchande des articles selon les prix courants sur Soukak et calculez la soulte équitable.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSwapSides}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#005CE6] dark:text-[#38BDF8]" />
            <span>{tx('تبديل الطرفين', 'Inverser')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('إغلاق حاسبة المبادلات', 'Fermer le calculateur')}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* شبكـة مقارنة السلعتين */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {renderSideEditor('A', itemA, setItemA, estimateA, finalValueA)}
        {renderSideEditor('B', itemB, setItemB, estimateB, finalValueB)}
      </div>

      {/* خلاصة توازن المبادلة وأزرار الإدراج/الإرسال في المحادثة */}
      <div className="bg-[#F6F8FC] dark:bg-[#0F172A] border border-slate-200 dark:border-[#293548] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Scale className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {tx('نتيجة موازنة المبادلة العادلة', 'Bilan estimatif de l’échange')}
              </div>
              <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC] mt-0.5">
                {isBalancedSwap
                  ? tx(
                      'مبادلة متكافئة — القيمتان متقاربتان جداً (رأساً برأس)',
                      'Échange équilibré — valeurs quasiment identiques'
                    )
                  : diff > 0
                    ? tx(
                        `سلعة الطرف الآخر أعلى بـ ${formatMru(absDiff)} MRU (تُضاف من طرفك عند التبادل)`,
                        `L’article adverse vaut +${formatMru(absDiff)} MRU (soulte à ajouter)`
                      )
                    : tx(
                        `سلعتك أعلى بـ ${formatMru(absDiff)} MRU (تستحق فرقاً نقدياً لصالحك)`,
                        `Votre article vaut +${formatMru(absDiff)} MRU (soulte en votre faveur)`
                      )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono-num tabular-nums shrink-0">
            <div>
              <span className="text-slate-500 dark:text-slate-400">{tx('سلعتك:', 'Votre article :')} </span>
              <span className="font-bold text-[#005CE6] dark:text-[#38BDF8]">
                {formatMru(finalValueA)} MRU
              </span>
            </div>
            <span className="text-slate-300 dark:text-slate-600">|</span>
            <div>
              <span className="text-slate-500 dark:text-slate-400">{tx('الطرف الآخر:', 'Autre :')} </span>
              <span className="font-bold text-[#EA580C] dark:text-[#FB923C]">
                {formatMru(finalValueB)} MRU
              </span>
            </div>
          </div>
        </div>

        {/* شريط التوازن النسبي */}
        <div className="space-y-1.5">
          <div className="h-2.5 w-full rounded-full overflow-hidden bg-[#FF6B00] flex">
            <div
              className="h-full bg-[#005CE6] dark:bg-[#0EA5E9] transition-all duration-200"
              style={{ width: `${shareAPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
            <span>
              {tx('نسبة سلعتك', 'Votre part')}: {shareAPercent}%
            </span>
            <span>
              {tx('الفرق', 'Écart')}: {formatMru(absDiff)} MRU
            </span>
            <span>
              {tx('نسبة الطرف الآخر', 'Autre part')}: {100 - shareAPercent}%
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleCopySummary}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copiedSummary ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>
              {copiedSummary ? tx('تم نسخ التقييم', 'Copié') : tx('نسخ الملخص', 'Copier le bilan')}
            </span>
          </button>

          {hasActiveChat && (
            <>
              <button
                type="button"
                onClick={() => onInsertToDraft(buildChatSummaryText())}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#005CE6]/30 dark:border-[#38BDF8]/40 bg-white dark:bg-[#1E293B] text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:bg-blue-50/70 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{tx('إدراج في حقل الرسالة', 'Insérer dans le message')}</span>
              </button>

              {onSendToChat && (
                <button
                  type="button"
                  disabled={sending || sendingSummary}
                  onClick={handleDirectSendSummary}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#EA580C] text-white text-xs font-bold disabled:opacity-60 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {sendingSummary
                      ? tx('جاري الإرسال...', 'Envoi...')
                      : tx('إرسال عرض المبادلة في المحادثة', 'Envoyer dans le chat')}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};
