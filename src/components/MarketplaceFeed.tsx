import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowUpDown,
  Award,
  Banknote,
  Building2,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Flag,
  Gem,
  Heart,
  Home as HomeIcon,
  LayoutGrid,
  Link2,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  Repeat,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  Star,
  Tag,
  Trash2,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { recordAdView } from '../lib/engagement';
import {
  buildPhoneCallUrl,
  buildSellerWhatsAppUrl,
  cleanMauritanianPhone,
  formatMauritanianPhoneDisplay,
} from '../lib/whatsapp';
import {
  AD_CATEGORIES,
  AD_STATUS_LIST,
  AD_STATUS_META,
  cleanPhoneInput,
  formatMru,
  isValidMauritanianPhone,
  LISTING_TYPES,
  PRODUCT_CONDITIONS,
} from '../constants/marketplace';
import type {
  AdCategory,
  AdStatus,
  ListingType,
  MarketplaceAd,
  ProductCondition,
  SellerPublicProfile,
  SellerReview,
} from '../types/marketplace';
import { SellerProfileModal } from './SellerProfileModal';
import { BlueVerifiedBadge } from './BlueVerifiedBadge';
import { UserAvatar } from './UserAvatar';
import { AdMediaPreview } from './AdMediaPreview';
import { useAppSettings } from '../contexts/AppSettingsContext';
import {
  formatLocaleDate,
  translateAdStatus,
  translateCategory,
  translateCondition,
  translateListingType,
} from '../i18n/translations';

interface MarketplaceFeedProps {
  ads: MarketplaceAd[];
  reviews: SellerReview[];
  firestoreReviews?: SellerReview[];
  sellersMap: Record<string, SellerPublicProfile>;
  loading: boolean;
  currentUid: string;
  currentUserName: string;
  currentUserPhone: string;
  isAdmin: boolean;
  isGuest?: boolean;
  onRequireAuth?: (mode: 'login' | 'register', reason?: string) => void;
  favoriteIds: Set<string>;
  pendingFavoriteIds: Set<string>;
  onToggleFavorite: (adId: string) => void;
  onGoFavorites: () => void;
  onGoPublish: () => void;
  externalAdToOpen?: string | null;
  onExternalAdOpened?: () => void;
  externalFilter?: {
    id: number;
    searchQuery?: string;
    category?: string;
  } | null;
  onExternalFilterHandled?: () => void;
}

const REPORT_REASONS: Array<{ value: string; labelAr: string; labelFr: string }> = [
  {
    value: 'إعلان مضلل أو اشتباه احتيال',
    labelAr: 'إعلان مضلل أو اشتباه احتيال',
    labelFr: 'Annonce trompeuse ou suspicion de fraude',
  },
  {
    value: 'سعر غير حقيقي أو مبالغ فيه',
    labelAr: 'سعر غير حقيقي أو مبالغ فيه',
    labelFr: 'Prix irréaliste ou exagéré',
  },
  {
    value: 'محتوى غير لائق أو مخالف',
    labelAr: 'محتوى غير لائق أو مخالف',
    labelFr: 'Contenu inapproprié ou non conforme',
  },
  {
    value: 'مخالفة شروط سوقك',
    labelAr: 'مخالفة شروط سوقك',
    labelFr: 'Violation des règles de Soukak',
  },
  {
    value: 'أخرى',
    labelAr: 'أخرى',
    labelFr: 'Autre',
  },
];

type CategoryFilterValue = AdCategory | 'الكل' | 'عقارات';

const TOP_CATEGORY_FILTERS: Array<{
  value: CategoryFilterValue;
  labelAr: string;
  labelFr: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'الكل', labelAr: 'الكل', labelFr: 'Tout', icon: LayoutGrid },
  { value: 'الإلكترونيات', labelAr: 'الإلكترونيات', labelFr: 'Électronique', icon: Smartphone },
  { value: 'عقارات', labelAr: 'العقارات', labelFr: 'Immobilier', icon: Building2 },
  { value: 'السيارات', labelAr: 'المركبات والسيارات', labelFr: 'Véhicules', icon: Car },
  { value: 'الأزياء', labelAr: 'الأزياء', labelFr: 'Mode', icon: Shirt },
  { value: 'المجوهرات', labelAr: 'المجوهرات', labelFr: 'Bijoux', icon: Gem },
  { value: 'المبادلات', labelAr: 'المبادلات', labelFr: 'Troc', icon: Repeat },
];

const PRICE_PRESETS = [
  { id: 'all', labelAr: 'كل الأسعار', labelFr: 'Tous les prix', min: '', max: '' },
  { id: 'under_10k', labelAr: 'أقل من 10,000 MRU', labelFr: 'Moins de 10 000 MRU', min: '0', max: '10000' },
  { id: '10k_50k', labelAr: '10,000 – 50,000 MRU', labelFr: '10 000 – 50 000 MRU', min: '10000', max: '50000' },
  { id: '50k_300k', labelAr: '50,000 – 300,000 MRU', labelFr: '50 000 – 300 000 MRU', min: '50000', max: '300000' },
  { id: '300k_1500k', labelAr: '300,000 – 1,500,000 MRU', labelFr: '300 000 – 1 500 000 MRU', min: '300000', max: '1500000' },
  { id: 'over_1500k', labelAr: 'أكثر من 1,500,000 MRU', labelFr: 'Plus de 1 500 000 MRU', min: '1500000', max: '' },
] as const;

export const MarketplaceFeed: React.FC<MarketplaceFeedProps> = ({
  ads,
  reviews,
  firestoreReviews,
  sellersMap,
  loading,
  currentUid,
  currentUserName,
  currentUserPhone,
  isAdmin,
  isGuest = false,
  onRequireAuth,
  favoriteIds,
  pendingFavoriteIds,
  onToggleFavorite,
  onGoFavorites,
  onGoPublish,
  externalAdToOpen = null,
  onExternalAdOpened,
  externalFilter = null,
  onExternalFilterHandled,
}) => {
  const { tx, lang, isFr, compactLayout } = useAppSettings();
  const recordedSignalsRef = useRef<Set<string>>(new Set());
  const [homeSectionTab, setHomeSectionTab] = useState<'ads' | 'top_sellers'>('ads');
  const [sellerSearchQuery, setSellerSearchQuery] = useState('');
  const [verifiedSellersOnly, setVerifiedSellersOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilterValue>('الكل');
  const [selectedType, setSelectedType] = useState<ListingType | 'الكل'>('الكل');
  const [selectedCondition, setSelectedCondition] = useState<ProductCondition | 'الكل'>('الكل');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [promotedOnly, setPromotedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const [activeAd, setActiveAd] = useState<MarketplaceAd | null>(null);
  const [sellerModalTarget, setSellerModalTarget] = useState<{
    sellerId: string;
    fallbackName: string;
    fallbackWilaya: string;
    fallbackCity: string;
    adContext?: { adId: string; adTitle: string } | null;
    openReviewForm?: boolean;
  } | null>(null);

  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [ownerPhoneDraft, setOwnerPhoneDraft] = useState('');
  const [savingOwnerPhone, setSavingOwnerPhone] = useState(false);
  const [ownerPhoneMsg, setOwnerPhoneMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0].value);
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const [shareTargetAd, setShareTargetAd] = useState<MarketplaceAd | null>(null);
  const [copiedAdId, setCopiedAdId] = useState<string | null>(null);
  const [shareStatusMsg, setShareStatusMsg] = useState<string | null>(null);
  const copyFeedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!externalAdToOpen) return;
    const found = ads.find((a) => a.id === externalAdToOpen);
    if (found) {
      setHomeSectionTab('ads');
      setActiveAd(found);
      if (!isGuest && currentUid) {
        void recordAdView(found, currentUid);
      }
      onExternalAdOpened?.();
    }
  }, [externalAdToOpen, ads, currentUid, isGuest, onExternalAdOpened]);

  useEffect(() => {
    if (!externalFilter) return;
    setHomeSectionTab('ads');
    if (typeof externalFilter.searchQuery === 'string') {
      setSearchQuery(externalFilter.searchQuery);
    }
    if (
      externalFilter.category &&
      (TOP_CATEGORY_FILTERS.some((c) => c.value === externalFilter.category) ||
        AD_CATEGORIES.includes(externalFilter.category as AdCategory))
    ) {
      setSelectedCategory(
        externalFilter.category === 'الأراضي' || externalFilter.category === 'المنازل'
          ? 'عقارات'
          : (externalFilter.category as CategoryFilterValue)
      );
    }
    onExternalFilterHandled?.();
  }, [externalFilter, onExternalFilterHandled]);

  const sellerRatingMap = useMemo(() => {
    const map: Record<string, { sum: number; count: number; avg: number }> = {};
    for (const r of reviews) {
      if (!map[r.sellerId]) {
        map[r.sellerId] = { sum: 0, count: 0, avg: 0 };
      }
      map[r.sellerId].sum += r.rating;
      map[r.sellerId].count += 1;
    }
    for (const key of Object.keys(map)) {
      map[key].avg = Number((map[key].sum / map[key].count).toFixed(1));
    }
    return map;
  }, [reviews]);

  const liveReviewsList = useMemo(() => {
    return firestoreReviews || reviews;
  }, [firestoreReviews, reviews]);

  const topSellersData = useMemo(() => {
    const activeAdsBySeller: Record<
      string,
      { count: number; fallbackName?: string }
    > = {};
    for (const ad of ads) {
      if (!activeAdsBySeller[ad.ownerId]) {
        activeAdsBySeller[ad.ownerId] = {
          count: 0,
          fallbackName: ad.sellerName,
        };
      }
      if (ad.status !== 'sold') {
        activeAdsBySeller[ad.ownerId].count += 1;
      }
    }

    const statsBySeller: Record<
      string,
      {
        sum: number;
        count: number;
        verifiedCount: number;
        latestComment: string;
        latestBuyerName: string;
        latestTime: number;
      }
    > = {};

    for (const r of liveReviewsList) {
      if (!r.sellerId || !r.isPublic) continue;
      if (!statsBySeller[r.sellerId]) {
        statsBySeller[r.sellerId] = {
          sum: 0,
          count: 0,
          verifiedCount: 0,
          latestComment: '',
          latestBuyerName: '',
          latestTime: -1,
        };
      }
      const entry = statsBySeller[r.sellerId];
      entry.sum += r.rating;
      entry.count += 1;
      if (r.purchaseVerified) entry.verifiedCount += 1;
      const t = r.createdAt ? r.createdAt.toMillis() : 0;
      if (r.comment?.trim() && t >= entry.latestTime) {
        entry.latestTime = t;
        entry.latestComment = r.comment.trim();
        entry.latestBuyerName = r.buyerName || '';
      }
    }

    const ratedSellers = Object.entries(statsBySeller)
      .map(([sellerId, st]) => {
        const sellerProfile = sellersMap[sellerId];
        const adMeta = activeAdsBySeller[sellerId];
        const avgRating = Number((st.sum / st.count).toFixed(1));
        return {
          uid: sellerId,
          displayName:
            sellerProfile?.displayName ||
            adMeta?.fallbackName ||
            tx('تاجر في سوقك', 'Vendeur Soukak'),
          wilaya: 'وضع خاص',
          city: 'موقع محمي',
          avatarUrl: sellerProfile?.avatarUrl,
          locationPrivate: true,
          isVerifiedBlue: Boolean(sellerProfile?.isVerifiedBlue),
          avgRating,
          reviewCount: st.count,
          verifiedPurchaseCount: st.verifiedCount,
          activeAdsCount: adMeta?.count || 0,
          latestComment: st.latestComment,
          latestBuyerName: st.latestBuyerName,
        };
      })
      .sort((a, b) => {
        if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
        if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount;
        if (b.isVerifiedBlue !== a.isVerifiedBlue) return b.isVerifiedBlue ? 1 : -1;
        return b.activeAdsCount - a.activeAdsCount;
      });

    const ratedIds = new Set(ratedSellers.map((s) => s.uid));
    const unratedPublicSellers = Object.values(sellersMap)
      .filter((s) => s && s.uid && !ratedIds.has(s.uid))
      .map((s) => ({
        uid: s.uid,
        displayName: s.displayName || tx('تاجر في سوقك', 'Vendeur Soukak'),
        wilaya: 'وضع خاص',
        city: 'موقع محمي',
        avatarUrl: s.avatarUrl,
        locationPrivate: true,
        isVerifiedBlue: Boolean(s.isVerifiedBlue),
        avgRating: 0,
        reviewCount: 0,
        verifiedPurchaseCount: 0,
        activeAdsCount: activeAdsBySeller[s.uid]?.count || 0,
        latestComment: '',
        latestBuyerName: '',
      }))
      .sort((a, b) => {
        if (b.isVerifiedBlue !== a.isVerifiedBlue) return b.isVerifiedBlue ? 1 : -1;
        return b.activeAdsCount - a.activeAdsCount;
      });

    return { ratedSellers, unratedPublicSellers };
  }, [liveReviewsList, sellersMap, ads, tx]);

  const filteredTopSellers = useMemo(() => {
    const q = sellerSearchQuery.trim().toLowerCase();
    const filterFn = (s: (typeof topSellersData.ratedSellers)[number]) => {
      if (verifiedSellersOnly && !s.isVerifiedBlue) return false;
      if (!q) return true;
      return s.displayName.toLowerCase().includes(q);
    };
    return {
      rated: topSellersData.ratedSellers.filter(filterFn),
      unrated: topSellersData.unratedPublicSellers.filter(filterFn),
    };
  }, [topSellersData, sellerSearchQuery, verifiedSellersOnly]);

  const normalizeCategory = (cat: string): string => {
    if (cat === 'الهواتف' || cat === 'أجهزة الكمبيوتر') return 'الإلكترونيات';
    return cat;
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ad of ads) {
      const normalized = normalizeCategory(ad.category);
      counts[normalized] = (counts[normalized] || 0) + 1;
    }
    counts['عقارات'] = (counts['الأراضي'] || 0) + (counts['المنازل'] || 0);
    return counts;
  }, [ads]);

  const conditionCounts = useMemo(() => {
    const counts: Record<ProductCondition, number> = { جديد: 0, مستعمل: 0 };
    for (const ad of ads) {
      const cond: ProductCondition = ad.condition === 'جديد' ? 'جديد' : 'مستعمل';
      counts[cond] += 1;
    }
    return counts;
  }, [ads]);

  const promotedAds = useMemo(() => {
    const list = ads.filter((a) => a.isPromoted && a.status === 'active');
    return (list.length > 0 ? list : ads.filter((a) => a.status === 'active')).slice(0, 2);
  }, [ads]);

  const selectedPricePreset = useMemo(() => {
    const cleanMin = minPrice.trim();
    const cleanMax = maxPrice.trim();
    if (!cleanMin && !cleanMax) return 'all';
    const matched = PRICE_PRESETS.find(
      (p) => p.id !== 'all' && p.min === cleanMin && p.max === cleanMax
    );
    return matched ? matched.id : 'custom';
  }, [minPrice, maxPrice]);

  const isPriceRangeInvalid = useMemo(() => {
    if (!minPrice.trim() || !maxPrice.trim()) return false;
    const minVal = Number(minPrice);
    const maxVal = Number(maxPrice);
    return !Number.isNaN(minVal) && !Number.isNaN(maxVal) && minVal > maxVal;
  }, [minPrice, maxPrice]);

  const handlePricePresetChange = (presetId: string) => {
    const found = PRICE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setMinPrice(found.min);
    setMaxPrice(found.max);
  };

  const handlePriceInputChange =
    (setter: React.Dispatch<React.SetStateAction<string>>) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      if (!raw) {
        setter('');
        return;
      }
      const numeric = Number(raw);
      if (Number.isNaN(numeric) || numeric < 0) return;
      setter(raw);
    };

  const secondaryFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCategory !== 'الكل') count += 1;
    if (selectedType !== 'الكل') count += 1;
    if (promotedOnly) count += 1;
    return count;
  }, [selectedCategory, selectedType, promotedOnly]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      selectedCategory !== 'الكل' ||
      selectedType !== 'الكل' ||
      selectedCondition !== 'الكل' ||
      minPrice.trim() ||
      maxPrice.trim() ||
      promotedOnly
  );

  const filteredAds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minVal = minPrice.trim() ? Number(minPrice) : null;
    const maxVal = maxPrice.trim() ? Number(maxPrice) : null;

    const result = ads.filter((ad) => {
      const adCondition = ad.condition || 'مستعمل';
      const normalizedCategory = normalizeCategory(ad.category);

      if (selectedCategory === 'عقارات') {
        if (normalizedCategory !== 'الأراضي' && normalizedCategory !== 'المنازل') return false;
      } else if (selectedCategory !== 'الكل' && normalizedCategory !== selectedCategory) {
        return false;
      }
      if (selectedType !== 'الكل' && ad.listingType !== selectedType) return false;
      if (selectedCondition !== 'الكل' && adCondition !== selectedCondition) return false;
      if (promotedOnly && !ad.isPromoted) return false;
      if (minVal !== null && !Number.isNaN(minVal) && ad.price < minVal) return false;
      if (maxVal !== null && !Number.isNaN(maxVal) && ad.price > maxVal) return false;

      if (!q) return true;
      return (
        ad.title.toLowerCase().includes(q) ||
        ad.description.toLowerCase().includes(q) ||
        (ad.sellerName || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'price_asc') {
      return [...result].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price_desc') {
      return [...result].sort((a, b) => b.price - a.price);
    }
    return result;
  }, [
    ads,
    searchQuery,
    selectedCategory,
    selectedType,
    selectedCondition,
    minPrice,
    maxPrice,
    promotedOnly,
    sortBy,
  ]);

  // تسجيل إشارة بحث فريدة للبائعين الذين يبحث عنهم المستخدمون لتقييم شروط الشارة الزرقاء
  useEffect(() => {
    if (isGuest || !currentUid) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return;

    const timer = setTimeout(() => {
      const matchedSellers = Array.from(
        new Set(
          filteredAds
            .filter(
              (ad) =>
                ad.ownerId &&
                ad.ownerId !== currentUid &&
                /^[a-zA-Z0-9_-]+$/.test(ad.ownerId)
            )
            .map((ad) => ad.ownerId)
        )
      ).slice(0, 5);

      matchedSellers.forEach(async (sellerId) => {
        const signalId = `${sellerId}_${currentUid}`;
        if (recordedSignalsRef.current.has(signalId)) return;
        recordedSignalsRef.current.add(signalId);
        try {
          const sigRef = doc(db, 'searchSignals', signalId);
          const snap = await getDoc(sigRef);
          if (!snap.exists()) {
            await setDoc(sigRef, {
              sellerId,
              viewerId: currentUid,
              searchTerm: trimmed.slice(0, 80),
              createdAt: serverTimestamp(),
            });
          }
        } catch {
          // تجاهل أخطاء تسجيل الإشارة بهدوء
        }
      });
    }, 700);

    return () => clearTimeout(timer);
  }, [searchQuery, filteredAds, currentUid, isGuest]);

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedCategory('الكل');
    setSelectedType('الكل');
    setSelectedCondition('الكل');
    setMinPrice('');
    setMaxPrice('');
    setPromotedOnly(false);
    setSortBy('newest');
  };

  const handleSaveAdSellerPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAd || activeAd.ownerId !== currentUid || isGuest) return;
    setOwnerPhoneMsg(null);
    const cleaned = cleanPhoneInput(ownerPhoneDraft);
    if (!isValidMauritanianPhone(cleaned)) {
      setOwnerPhoneMsg({
        type: 'err',
        text: tx(
          'أدخل رقم هاتف موريتاني صحيحاً من 8 أرقام (يبدأ بـ 2 أو 3 أو 4).',
          'Veuillez saisir un numéro mauritanien valide à 8 chiffres (2, 3 ou 4).'
        ),
      });
      return;
    }

    setSavingOwnerPhone(true);
    const path = `ads/${activeAd.id}`;
    try {
      await updateDoc(doc(db, 'ads', activeAd.id), {
        sellerPhone: cleaned,
        updatedAt: serverTimestamp(),
      });
      setActiveAd({ ...activeAd, sellerPhone: cleaned });
      setOwnerPhoneDraft(cleaned);
      setOwnerPhoneMsg({
        type: 'ok',
        text: tx(
          'تم حفظ رقم التواصل على هذا الإعلان للواتساب والاتصال المباشر.',
          'Numéro WhatsApp et appel enregistré pour cette annonce.'
        ),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setSavingOwnerPhone(false);
    }
  };

  const handleUpdateAdStatus = async (ad: MarketplaceAd, nextStatus: AdStatus) => {
    if (ad.status === nextStatus) return;
    setMutatingId(ad.id);
    const path = `ads/${ad.id}`;
    try {
      await updateDoc(doc(db, 'ads', ad.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (activeAd && activeAd.id === ad.id) {
        setActiveAd({ ...activeAd, status: nextStatus });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setMutatingId(null);
    }
  };

  const handleDeleteAd = async (ad: MarketplaceAd) => {
    setMutatingId(ad.id);
    const path = `ads/${ad.id}`;
    try {
      await deleteDoc(doc(db, 'ads', ad.id));
      if (activeAd && activeAd.id === ad.id) {
        setActiveAd(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setMutatingId(null);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAd) return;
    setReportError(null);
    const trimmed = reportDetails.trim();
    if (trimmed.length < 5 || trimmed.length > 1000) {
      setReportError(
        tx(
          'يرجى كتابة تفاصيل البلاغ (5 أحرف على الأقل).',
          'Veuillez décrire le signalement (5 caractères minimum).'
        )
      );
      return;
    }

    setReportSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        reporterId: currentUid,
        reporterPhone: currentUserPhone,
        reporterName: currentUserName.trim().slice(0, 80) || 'مستخدم سوقك',
        targetType: 'ad',
        targetId: activeAd.id,
        targetTitle: activeAd.title.slice(0, 140),
        reason: reportReason,
        details: trimmed,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (activeAd.ownerId && /^[a-zA-Z0-9_-]+$/.test(activeAd.ownerId)) {
        payload.targetOwnerId = activeAd.ownerId;
      }
      await addDoc(collection(db, 'reports'), payload);
      setReportDetails('');
      setReportSent(true);
      setReportOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    } finally {
      setReportSubmitting(false);
    }
  };

  const openAdDetails = (ad: MarketplaceAd) => {
    setActiveAd(ad);
    if (!isGuest && currentUid) {
      void recordAdView(ad, currentUid);
    }
    setReportOpen(false);
    setReportSent(false);
    setReportError(null);
    setReportDetails('');
    setOwnerPhoneDraft(ad.sellerPhone || currentUserPhone || '');
    setOwnerPhoneMsg(null);
  };

  const canUseWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const getAdShareUrl = (adId: string): string => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}?ad=${encodeURIComponent(adId)}`;
  };

  const buildAdShareText = (ad: MarketplaceAd): string => {
    const priceLabel = `${formatMru(ad.price)} MRU`;
    return tx(
      `${ad.title} — ${priceLabel} على سوقك`,
      `${ad.title} — ${priceLabel} sur Soukak`
    );
  };

  const copyTextToClipboard = async (value: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleCopyAdLink = async (ad: MarketplaceAd) => {
    const shareUrl = getAdShareUrl(ad.id);
    if (!shareUrl) return;
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopiedAdId(ad.id);
      setShareStatusMsg(
        tx('تم نسخ رابط الإعلان بنجاح.', 'Lien de l’annonce copié.')
      );
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        setCopiedAdId((prev) => (prev === ad.id ? null : prev));
      }, 2600);
    } else {
      setShareStatusMsg(
        tx(
          'تعذر النسخ التلقائي، يمكنك نسخ الرابط يدوياً من المربع أعلاه.',
          'Copie automatique impossible, copiez le lien ci-dessus.'
        )
      );
    }
  };

  const handleNativeWebShare = async (ad: MarketplaceAd) => {
    const shareUrl = getAdShareUrl(ad.id);
    const shareText = buildAdShareText(ad);
    if (canUseWebShare) {
      try {
        await navigator.share({
          title: ad.title,
          text: shareText,
          url: shareUrl,
        });
        setShareStatusMsg(
          tx('تمت مشاركة الإعلان بنجاح.', 'Annonce partagée avec succès.')
        );
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
      }
    }
    await handleCopyAdLink(ad);
  };

  const openShareDialog = (ad: MarketplaceAd, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setShareStatusMsg(null);
    setShareTargetAd(ad);
  };

  const openSellerProfile = (ad: MarketplaceAd, openReviewForm = false) => {
    if (openReviewForm && isGuest) {
      onRequireAuth?.(
        'login',
        tx('سجّل دخولك أولاً لتقييم البائع.', 'Connectez-vous pour évaluer ce vendeur.')
      );
      return;
    }
    setSellerModalTarget({
      sellerId: ad.ownerId,
      fallbackName: ad.sellerName || 'تاجر في سوقك',
      fallbackWilaya: 'وضع خاص',
      fallbackCity: 'موقع محمي',
      adContext: { adId: ad.id, adTitle: ad.title },
      openReviewForm,
    });
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* 0. قسم لماذا سوقك؟ في أعلى الصفحة الرئيسية */}
      <section
        aria-labelledby="why-soukak-heading"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-[#1E293B]">
          <div>
            <h2
              id="why-soukak-heading"
              className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#F8FAFC]"
            >
              {tx('لماذا سوقك؟', 'Pourquoi Soukak ?')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                'منصة البيع والشراء والمبادلة الموثوقة في موريتانيا',
                'La plateforme de confiance pour acheter, vendre et troquer en Mauritanie'
              )}
            </p>
          </div>
          <span className="text-xs font-bold text-[#FF6B00] dark:text-[#FB923C] whitespace-nowrap">
            {tx('مجاني 100%', '100 % Gratuit')}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* البطاقة 1: الأمان */}
          <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-slate-50/70 dark:bg-[#0B1120]/60 p-4 flex items-start gap-3.5 hover:border-[#005CE6]/40 dark:hover:border-[#38BDF8]/40 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-[#005CE6]/10 dark:bg-[#38BDF8]/15 text-[#005CE6] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-bold text-[#0A2E6E] dark:text-[#F8FAFC]">
                {tx('الأمان والموثوقية', 'Sécurité et confiance')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {tx(
                  'توثيق البائعين بالشارة الزرقاء وتقييمات حقيقية من المشترين مع حماية خصوصيتك دون كشف رقم هاتفك.',
                  'Vendeurs vérifiés par badge bleu, avis authentiques et confidentialité préservée sans exposer votre numéro.'
                )}
              </p>
            </div>
          </div>

          {/* البطاقة 2: السرعة */}
          <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-slate-50/70 dark:bg-[#0B1120]/60 p-4 flex items-start gap-3.5 hover:border-[#FF6B00]/40 dark:hover:border-[#FB923C]/40 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-[#FF6B00]/10 dark:bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FB923C] flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-bold text-[#0A2E6E] dark:text-[#F8FAFC]">
                {tx('السرعة والوصول الفوري', 'Rapidité et efficacité')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {tx(
                  'انشر إعلانك في أقل من دقيقة وابحث بدقة حسب السعر والفئة وحالة المنتج مع خصوصية كاملة للموقع.',
                  'Publiez en moins d’une minute et filtrez instantanément par prix, catégorie et état en mode privé.'
                )}
              </p>
            </div>
          </div>

          {/* البطاقة 3: سهولة التواصل */}
          <div className="rounded-xl border border-slate-200 dark:border-[#293548] bg-slate-50/70 dark:bg-[#0B1120]/60 p-4 flex items-start gap-3.5 hover:border-[#005CE6]/40 dark:hover:border-[#38BDF8]/40 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/10 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-bold text-[#0A2E6E] dark:text-[#F8FAFC]">
                {tx('تواصل مباشر عبر واتساب والاتصال', 'Contact direct WhatsApp & Appel')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {tx(
                  'تواصل مع صاحب الإعلان بضغطة زر عبر واتساب أو الاتصال الهاتفي المباشر دون وسطاء.',
                  'Contactez directement le vendeur via WhatsApp ou appel téléphonique en un clic, sans intermédiaire.'
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* شريط تبويبات الصفحة الرئيسية: الإعلانات | أفضل البائعين */}
      <div
        role="tablist"
        aria-label={tx('أقسام الصفحة الرئيسية', 'Sections de l’accueil')}
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-1.5 grid grid-cols-2 gap-1.5 shadow-sm"
      >
        <button
          type="button"
          role="tab"
          aria-selected={homeSectionTab === 'ads'}
          onClick={() => setHomeSectionTab('ads')}
          className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            homeSectionTab === 'ads'
              ? 'bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B]'
          }`}
        >
          <LayoutGrid className="w-4 h-4 shrink-0" />
          <span>{tx('تصفح الإعلانات', 'Annonces du marché')}</span>
          <span
            className={`text-[11px] font-mono-num ${
              homeSectionTab === 'ads'
                ? 'text-sky-100 dark:text-slate-900/80'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            ({ads.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={homeSectionTab === 'top_sellers'}
          onClick={() => setHomeSectionTab('top_sellers')}
          className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            homeSectionTab === 'top_sellers'
              ? 'bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B]'
          }`}
        >
          <Award
            className={`w-4 h-4 shrink-0 ${
              homeSectionTab === 'top_sellers'
                ? 'text-[#FF9E44] dark:text-slate-950'
                : 'text-[#FF6B00] dark:text-[#FB923C]'
            }`}
          />
          <span>{tx('أفضل البائعين', 'Meilleurs vendeurs')}</span>
          <span
            className={`text-[11px] font-mono-num ${
              homeSectionTab === 'top_sellers'
                ? 'text-sky-100 dark:text-slate-900/80'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            (
            {topSellersData.ratedSellers.length > 0
              ? topSellersData.ratedSellers.length
              : topSellersData.unratedPublicSellers.length}
            )
          </span>
        </button>
      </div>

      {homeSectionTab === 'ads' ? (
        <>
      {/* 1. شريط البحث المتقدم والفلاتر الموحد في صفحة الإعلانات */}
      <section
        aria-label={tx('شريط البحث المتقدم وفلاتر الإعلانات', 'Barre de recherche avancée et filtres')}
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm"
      >
        {/* عنوان شريط البحث المتقدم + عداد النتائج الفوري */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#005CE6]/10 dark:bg-[#38BDF8]/15 text-[#005CE6] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
              <Search className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#0A2E6E] dark:text-slate-100 leading-tight">
                {tx('البحث المتقدم في السوق', 'Recherche avancée')}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'صفّ الإعلانات مباشرة حسب النطاق السعري، الفئة، أو حالة المنتج (المواقع محمية في الوضع الخاص)',
                  'Filtrez par prix, catégorie ou état du produit (localisation protégée en mode privé)'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-[#0A2E6E] dark:text-[#38BDF8] font-mono-num whitespace-nowrap">
              {filteredAds.length} {tx('إعلان مطابق', 'annonce(s)')}
            </span>
            {(hasActiveFilters || sortBy !== 'newest') && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-bold text-[#EA580C] dark:text-[#FB923C] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{tx('إعادة ضبط', 'Réinitialiser')}</span>
              </button>
            )}
          </div>
        </div>

        {/* الصف الأول: حقل البحث النصي + الترتيب + المفضلة + فلاتر إضافية */}
        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                isFr ? 'left-3.5' : 'right-3.5'
              }`}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tx(
                'ابحث عن سلعة أو عقار أو سيارة أو اسم البائع...',
                'Rechercher un article, bien, voiture ou vendeur...'
              )}
              aria-label={tx(
                'البحث عن الإعلانات بالعنوان أو الوصف أو اسم البائع',
                'Rechercher des annonces'
              )}
              className={`w-full min-h-[44px] py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-slate-50/70 dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-[#263348] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8] ${
                isFr ? 'pl-10 pr-10' : 'pr-10 pl-10'
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={tx('مسح البحث', 'Effacer la recherche')}
                className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer ${
                  isFr ? 'right-3' : 'left-3'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <div className="relative flex-1 sm:flex-initial min-w-[165px]">
              <ArrowUpDown
                className={`w-3.5 h-3.5 text-[#EA580C] dark:text-[#FB923C] absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                  isFr ? 'left-3' : 'right-3'
                }`}
              />
              <select
                id="feed-filter-sort"
                aria-label={tx('ترتيب النتائج', 'Trier les résultats')}
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'newest' | 'price_asc' | 'price_desc')
                }
                className={`w-full min-h-[44px] py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm font-semibold bg-white dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8] cursor-pointer ${
                  isFr ? 'pl-9 pr-3' : 'pr-9 pl-3'
                }`}
              >
                <option value="newest">{tx('الترتيب: الأحدث نشراً', 'Tri : Plus récentes')}</option>
                <option value="price_asc">{tx('السعر: من الأقل للأعلى', 'Prix : Croissant')}</option>
                <option value="price_desc">{tx('السعر: من الأعلى للأقل', 'Prix : Décroissant')}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={onGoFavorites}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 hover:bg-red-50/70 dark:hover:bg-red-950/40 hover:border-red-200 dark:hover:border-red-900/60 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Heart
                className={`w-4 h-4 ${
                  favoriteIds.size > 0
                    ? 'fill-red-600 text-red-600'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span>{tx('المفضلة', 'Favoris')}</span>
              {favoriteIds.size > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-num leading-none">
                  {favoriteIds.size}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              aria-expanded={showAdvancedFilters}
              className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                showAdvancedFilters || secondaryFiltersCount > 0
                  ? 'bg-[#005CE6] text-white border-[#005CE6] dark:bg-[#0EA5E9] dark:text-slate-950 dark:border-[#0EA5E9]'
                  : 'bg-white dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 border-slate-300 dark:border-[#334155] hover:bg-slate-50 dark:hover:bg-[#263348]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>
                {tx('فلاتر إضافية', 'Plus de filtres')}
                {secondaryFiltersCount > 0 ? ` (${secondaryFiltersCount})` : ''}
              </span>
            </button>
          </div>
        </div>

        {/* الصف الثاني: شريط التصفية المتقدمة (النطاق السعري، حالة المنتج جديد/مستعمل) */}
        <div className="bg-slate-50/80 dark:bg-[#0B1120]/60 border border-slate-200/90 dark:border-[#1E293B] rounded-xl p-3 sm:p-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5 items-start">
            {/* 1. النطاق السعري */}
            <div className="md:col-span-2 lg:col-span-7">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="feed-filter-price-preset"
                  className="flex items-center gap-1.5 text-xs font-bold text-[#0A2E6E] dark:text-[#38BDF8]"
                >
                  <Banknote className="w-3.5 h-3.5 text-[#EA580C] dark:text-[#FB923C]" />
                  <span>{tx('النطاق السعري (MRU)', 'Fourchette de prix (MRU)')}</span>
                </label>
                {(minPrice.trim() || maxPrice.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMinPrice('');
                      setMaxPrice('');
                    }}
                    className="text-[11px] font-semibold text-[#EA580C] dark:text-[#FB923C] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {tx('مسح السعر', 'Effacer')}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <select
                  id="feed-filter-price-preset"
                  aria-label={tx('اختيار نطاق سعر جاهز', 'Plage de prix prédéfinie')}
                  value={selectedPricePreset}
                  onChange={(e) => handlePricePresetChange(e.target.value)}
                  className="sm:col-span-6 w-full min-h-[42px] px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                >
                  {PRICE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {isFr ? preset.labelFr : preset.labelAr}
                    </option>
                  ))}
                  {selectedPricePreset === 'custom' && (
                    <option value="custom">{tx('نطاق سعر مخصص', 'Plage personnalisée')}</option>
                  )}
                </select>

                <div className="sm:col-span-6 grid grid-cols-2 gap-2">
                  <input
                    id="feed-filter-min-price"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={minPrice}
                    onChange={handlePriceInputChange(setMinPrice)}
                    placeholder={tx('من (MRU)', 'Min')}
                    aria-label={tx('الحد الأدنى للسعر بالأوقية', 'Prix minimum en MRU')}
                    className={`w-full min-h-[42px] px-2.5 py-2 border rounded-xl text-xs sm:text-sm font-mono-num bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none ${
                      isPriceRangeInvalid
                        ? 'border-red-500 dark:border-red-400'
                        : 'border-slate-300 dark:border-[#334155] focus:border-[#005CE6] dark:focus:border-[#38BDF8]'
                    }`}
                  />
                  <input
                    id="feed-filter-max-price"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={maxPrice}
                    onChange={handlePriceInputChange(setMaxPrice)}
                    placeholder={tx('إلى (MRU)', 'Max')}
                    aria-label={tx('الحد الأقصى للسعر بالأوقية', 'Prix maximum en MRU')}
                    className={`w-full min-h-[42px] px-2.5 py-2 border rounded-xl text-xs sm:text-sm font-mono-num bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none ${
                      isPriceRangeInvalid
                        ? 'border-red-500 dark:border-red-400'
                        : 'border-slate-300 dark:border-[#334155] focus:border-[#005CE6] dark:focus:border-[#38BDF8]'
                    }`}
                  />
                </div>
              </div>

              {isPriceRangeInvalid && (
                <p className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {tx(
                    'الحد الأدنى أكبر من الحد الأقصى — يرجى تعديل السعر.',
                    'Le prix minimum dépasse le maximum.'
                  )}
                </p>
              )}
            </div>

            {/* 2. حالة المنتج (جديد / مستعمل) */}
            <div className="md:col-span-2 lg:col-span-5">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                  <Tag className="w-3.5 h-3.5 text-[#EA580C] dark:text-[#FB923C]" />
                  <span>{tx('حالة المنتج', 'État du produit')}</span>
                </span>
                {selectedCondition !== 'الكل' && (
                  <button
                    type="button"
                    onClick={() => setSelectedCondition('الكل')}
                    className="text-[11px] font-semibold text-[#EA580C] dark:text-[#FB923C] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {tx('عرض الكل', 'Tout afficher')}
                  </button>
                )}
              </div>

              <div
                role="radiogroup"
                aria-label={tx('تصفية حسب حالة المنتج', 'Filtrer par état du produit')}
                className="grid grid-cols-3 gap-1 p-1 min-h-[42px] rounded-xl bg-white dark:bg-[#1E293B] border border-slate-300 dark:border-[#334155]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedCondition === 'الكل'}
                  onClick={() => setSelectedCondition('الكل')}
                  className={`px-2 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    selectedCondition === 'الكل'
                      ? 'bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#263348]'
                  }`}
                >
                  <span>{tx('الكل', 'Tout')}</span>
                  <span
                    className={`text-[10px] font-mono-num ${
                      selectedCondition === 'الكل'
                        ? 'text-sky-100 dark:text-slate-900/80'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {ads.length}
                  </span>
                </button>

                {PRODUCT_CONDITIONS.map((cond) => {
                  const isActive = selectedCondition === cond;
                  const count = conditionCounts[cond] || 0;
                  return (
                    <button
                      key={cond}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      onClick={() => setSelectedCondition(isActive ? 'الكل' : cond)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#263348]'
                      }`}
                    >
                      <span>{translateCondition(cond, lang)}</span>
                      <span
                        className={`text-[10px] font-mono-num ${
                          isActive
                            ? 'text-sky-100 dark:text-slate-900/80'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* الصف الثالث: شريط التصفية السريعة حسب فئة السلعة والولاية */}
        <div className="pt-3 border-t border-slate-100 dark:border-[#1E293B] space-y-3">
          {/* تصفية حسب فئة السلعة */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                <LayoutGrid className="w-3.5 h-3.5 text-[#EA580C] dark:text-[#FB923C]" />
                <span>{tx('تصفية حسب فئة السلعة', 'Filtrer par catégorie')}</span>
              </span>
              {selectedCategory !== 'الكل' && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('الكل')}
                  className="text-xs font-semibold text-[#EA580C] dark:text-[#FB923C] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {tx('عرض كل الفئات', 'Toutes les catégories')}
                </button>
              )}
            </div>

            <div
              role="tablist"
              aria-label={tx('تصنيفات الإعلانات', 'Catégories d’annonces')}
              className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap"
            >
              {TOP_CATEGORY_FILTERS.map((item) => {
                const IconComp = item.icon;
                const isRealEstateGroupActive =
                  item.value === 'عقارات' &&
                  (selectedCategory === 'عقارات' ||
                    selectedCategory === 'الأراضي' ||
                    selectedCategory === 'المنازل');
                const isSelected =
                  item.value === 'عقارات'
                    ? isRealEstateGroupActive
                    : selectedCategory === item.value;
                const count =
                  item.value === 'الكل' ? ads.length : categoryCounts[item.value] || 0;

                return (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      if (item.value === 'الكل') {
                        setSelectedCategory('الكل');
                      } else if (isSelected) {
                        setSelectedCategory('الكل');
                      } else {
                        setSelectedCategory(item.value);
                      }
                    }}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#005CE6] dark:focus-visible:outline-[#38BDF8] ${
                      isSelected
                        ? 'bg-[#005CE6] text-white border-[#005CE6] dark:bg-[#0EA5E9] dark:text-slate-950 dark:border-[#0EA5E9]'
                        : 'bg-slate-50 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#334155] hover:bg-slate-100 dark:hover:bg-[#263348] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <IconComp
                      className={`w-4 h-4 shrink-0 ${
                        isSelected
                          ? 'text-white dark:text-slate-950'
                          : 'text-[#0A2E6E] dark:text-[#38BDF8]'
                      }`}
                    />
                    <span>{isFr ? item.labelFr : item.labelAr}</span>
                    <span
                      className={`text-[11px] font-mono-num ${
                        isSelected
                          ? 'text-sky-100 dark:text-slate-900/80'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {(selectedCategory === 'عقارات' ||
              selectedCategory === 'الأراضي' ||
              selectedCategory === 'المنازل') && (
              <div className="pt-2 border-t border-slate-100 dark:border-[#1E293B] flex items-center gap-2 overflow-x-auto">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                  {tx('نوع العقار:', 'Type de bien :')}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('عقارات')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selectedCategory === 'عقارات'
                      ? 'bg-[#FF6B00] text-white'
                      : 'bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#263348]'
                  }`}
                >
                  {tx('كل العقارات', 'Tout l’immobilier')} ({categoryCounts['عقارات'] || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('الأراضي')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selectedCategory === 'الأراضي'
                      ? 'bg-[#FF6B00] text-white'
                      : 'bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#263348]'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>
                    {translateCategory('الأراضي', lang)} ({categoryCounts['الأراضي'] || 0})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('المنازل')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selectedCategory === 'المنازل'
                      ? 'bg-[#FF6B00] text-white'
                      : 'bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#263348]'
                  }`}
                >
                  <HomeIcon className="w-3.5 h-3.5" />
                  <span>
                    {translateCategory('المنازل', lang)} ({categoryCounts['المنازل'] || 0})
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* لوحة الفلاتر الإضافية */}
        {showAdvancedFilters && (
          <div className="pt-3 border-t border-slate-100 dark:border-[#1E293B]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
              <div>
                <label
                  htmlFor="feed-filter-category"
                  className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  {tx('التصنيف', 'Catégorie')}
                </label>
                <select
                  id="feed-filter-category"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value as CategoryFilterValue)}
                  className="w-full px-3 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                >
                  <option value="الكل">
                    {tx('كل التصنيفات', 'Toutes')} ({ads.length})
                  </option>
                  <option value="عقارات">
                    {tx('العقارات (أراضي ومنازل)', 'Immobilier (Terrains & Maisons)')} (
                    {categoryCounts['عقارات'] || 0})
                  </option>
                  {AD_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {translateCategory(cat, lang)} ({categoryCounts[cat] || 0})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tx('نوع الإعلان', 'Type d’annonce')}
                </label>
                <select
                  value={selectedType}
                  onChange={(e) =>
                    setSelectedType(e.target.value as ListingType | 'الكل')
                  }
                  className="w-full px-3 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                >
                  <option value="الكل">{tx('الكل (بيع / مبادلة)', 'Tout (Vente / Troc)')}</option>
                  {LISTING_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {translateListingType(t, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pb-2">
                <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={promotedOnly}
                    onChange={(e) => setPromotedOnly(e.target.checked)}
                    className="rounded border-slate-300 dark:border-[#334155] accent-[#005CE6] dark:accent-[#38BDF8]"
                  />
                  <span>{tx('العروض الترويجية فقط', 'Annonces mises en avant')}</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* ملخص التصفية النشطة وزر إعادة الضبط */}
        {(hasActiveFilters || sortBy !== 'newest') && (
          <div className="pt-3 border-t border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-slate-600 dark:text-slate-300">
              <span className="font-bold text-[#0A2E6E] dark:text-[#38BDF8] font-mono-num">
                {filteredAds.length} {tx('نتيجة مطابقة', 'résultat(s)')}
              </span>
              {selectedCategory !== 'الكل' && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('الكل')}
                  className="inline-flex items-center gap-1 hover:text-[#005CE6] dark:hover:text-[#38BDF8] cursor-pointer"
                >
                  <span>{tx('الفئة:', 'Catégorie :')}</span>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {translateCategory(selectedCategory, lang)}
                  </strong>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}
              {(minPrice.trim() || maxPrice.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setMinPrice('');
                    setMaxPrice('');
                  }}
                  className="inline-flex items-center gap-1 hover:text-[#005CE6] dark:hover:text-[#38BDF8] cursor-pointer"
                >
                  <span>{tx('السعر:', 'Prix :')}</span>
                  <strong className="text-slate-900 dark:text-slate-100 font-mono-num">
                    {minPrice.trim() ? `${formatMru(Number(minPrice))}` : '0'} –{' '}
                    {maxPrice.trim() ? `${formatMru(Number(maxPrice))}` : '∞'} MRU
                  </strong>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}
              {selectedCondition !== 'الكل' && (
                <button
                  type="button"
                  onClick={() => setSelectedCondition('الكل')}
                  className="inline-flex items-center gap-1 hover:text-[#005CE6] dark:hover:text-[#38BDF8] cursor-pointer"
                >
                  <span>{tx('الحالة:', 'État :')}</span>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {translateCondition(selectedCondition, lang)}
                  </strong>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}
              {selectedType !== 'الكل' && (
                <button
                  type="button"
                  onClick={() => setSelectedType('الكل')}
                  className="inline-flex items-center gap-1 hover:text-[#005CE6] dark:hover:text-[#38BDF8] cursor-pointer"
                >
                  <span>{tx('النوع:', 'Type :')}</span>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {translateListingType(selectedType, lang)}
                  </strong>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}
              {promotedOnly && (
                <button
                  type="button"
                  onClick={() => setPromotedOnly(false)}
                  className="inline-flex items-center gap-1 hover:text-[#005CE6] dark:hover:text-[#38BDF8] cursor-pointer"
                >
                  <strong className="text-slate-900 dark:text-slate-100">
                    {tx('عروض ترويجية فقط', 'Mises en avant')}
                  </strong>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={resetAllFilters}
              className="text-xs font-bold text-[#EA580C] dark:text-[#FB923C] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tx('إعادة ضبط الفلاتر', 'Réinitialiser')}</span>
            </button>
          </div>
        )}
      </section>

      {/* 2. الواجهة الترويجية وأقوى العروض في سوقك */}
      {!hasActiveFilters && (
        <section className="bg-gradient-to-br from-[#0A2E6E] via-[#005CE6] to-[#004BB8] dark:from-[#0F172A] dark:via-[#111827] dark:to-[#1E293B] text-white rounded-2xl p-5 sm:p-8 border border-[#0A2E6E] dark:border-[#293548]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-[#FF9E44]">
                <Phone className="w-4 h-4" />
                <span>
                  {tx(
                    'تطبيق سوقك مجاني بالكامل الآن في موريتانيا',
                    'Soukak est 100 % gratuit en Mauritanie'
                  )}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-white">
                {tx(
                  'بيع، شراء ومبادلة موثوقة مع تواصل مباشر',
                  'Achat, vente et troc fiables avec contact direct'
                )}
              </h1>
              <p className="text-sm text-slate-200 leading-relaxed">
                {tx(
                  'تصفح الإعلانات مجاناً بالأوقية الجديدة، وتواصل مع البائعين مباشرة عبر واتساب أو الاتصال الهاتفي في وضع خاص يحمي موقعك.',
                  'Parcourez les annonces en MRU gratuitement et contactez les vendeurs via WhatsApp ou téléphone en toute confidentialité.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onGoPublish}
                  className="px-4 py-2.5 rounded-xl bg-[#FF6B00] text-white text-xs font-bold hover:bg-[#EA580C] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {tx('انشر إعلانك مجاناً', 'Publier gratuitement')}
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {promotedAds.map((promo) => (
                <div
                  key={promo.id}
                  onClick={() => openAdDetails(promo)}
                  className="bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 rounded-xl overflow-hidden border border-white/15 dark:border-[#293548] cursor-pointer hover:opacity-95 transition-opacity flex flex-col"
                >
                  <div className="aspect-[16/10] bg-slate-100 dark:bg-[#1E293B] overflow-hidden relative">
                    <AdMediaPreview
                      mediaUrl={promo.mediaUrl}
                      mediaType={promo.mediaType}
                      alt={promo.title}
                      categoryLabel={translateCategory(normalizeCategory(promo.category), lang)}
                      variant="card"
                    />
                    <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => openShareDialog(promo, e)}
                        aria-label={tx('مشاركة الإعلان', 'Partager l’annonce')}
                        title={tx('مشاركة الإعلان', 'Partager l’annonce')}
                        className="w-8 h-8 rounded-full bg-white/95 dark:bg-[#111827]/95 backdrop-blur-xs border border-slate-200 dark:border-[#334155] shadow-sm flex items-center justify-center cursor-pointer hover:bg-white dark:hover:bg-[#1E293B] transition-transform active:scale-95 text-slate-600 dark:text-slate-300 hover:text-[#005CE6] dark:hover:text-[#38BDF8]"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={pendingFavoriteIds.has(promo.id)}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(promo.id);
                        }}
                        aria-label={
                          favoriteIds.has(promo.id)
                            ? tx('إزالة من المفضلة', 'Retirer des favoris')
                            : tx('حفظ في المفضلة', 'Ajouter aux favoris')
                        }
                        title={
                          favoriteIds.has(promo.id)
                            ? tx('إزالة من المفضلة', 'Retirer des favoris')
                            : tx('حفظ في المفضلة', 'Ajouter aux favoris')
                        }
                        className="w-8 h-8 rounded-full bg-white/95 dark:bg-[#111827]/95 backdrop-blur-xs border border-slate-200 dark:border-[#334155] shadow-sm flex items-center justify-center cursor-pointer hover:bg-white dark:hover:bg-[#1E293B] transition-transform active:scale-95 disabled:opacity-60"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            favoriteIds.has(promo.id)
                              ? 'fill-red-600 text-red-600'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="text-[11px] font-semibold text-[#EA580C] dark:text-[#FB923C] mb-1 flex items-center gap-1">
                      <span>{tx('عرض ترويجي', 'Sponsorisé')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-0.5">
                        <Lock className="w-3 h-3" />
                        <span>{tx('موقع محمي', 'Lieu protégé')}</span>
                      </span>
                    </div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-1 mb-1">
                      {promo.title}
                    </h2>
                    <div className="text-sm font-bold font-mono-num text-[#0A2E6E] dark:text-[#38BDF8]">
                      {formatMru(promo.price)} MRU
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. أحدث الإعلانات ونتائج البحث */}
      <section aria-label={tx('أحدث الإعلانات ونتائج البحث', 'Dernières annonces')} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
            {selectedCategory !== 'الكل' &&
            !searchQuery.trim() &&
            selectedType === 'الكل' &&
            selectedCondition === 'الكل' &&
            !minPrice.trim() &&
            !maxPrice.trim() &&
            !promotedOnly ? (
              selectedCategory === 'عقارات' ? (
                tx('إعلانات العقارات', 'Annonces Immobilier')
              ) : selectedCategory === 'السيارات' ? (
                tx('إعلانات المركبات والسيارات', 'Annonces Véhicules')
              ) : (
                tx(
                  `إعلانات ${selectedCategory}`,
                  `Annonces ${translateCategory(selectedCategory, 'fr')}`
                )
              )
            ) : hasActiveFilters ? (
              tx('نتائج التصفية والبحث', 'Résultats de la recherche')
            ) : (
              tx('أحدث الإعلانات', 'Dernières annonces')
            )}
          </h2>
          <div className="flex items-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-bold text-[#EA580C] dark:text-[#FB923C] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{tx('إلغاء الفلتر', 'Effacer le filtre')}</span>
              </button>
            )}
            <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-mono-num">
              {filteredAds.length} {tx('إعلان', 'annonce(s)')}
            </span>
          </div>
        </div>

        {loading ? (
          <div className={compactLayout ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4' : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'}>
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-slate-200 dark:bg-[#1E293B]" />
                <div className="p-5 space-y-3">
                  <div className="h-3 bg-slate-200 dark:bg-[#1E293B] rounded w-1/2" />
                  <div className="h-5 bg-slate-200 dark:bg-[#1E293B] rounded w-5/6" />
                  <div className="h-4 bg-slate-200 dark:bg-[#1E293B] rounded w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredAds.length === 0 ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-10 text-center">
            <p className="text-base font-semibold text-slate-800 dark:text-slate-100 mb-2">
              {ads.length === 0
                ? tx('لا توجد إعلانات منشورة حالياً', 'Aucune annonce publiée pour le moment')
                : tx(
                    'لا توجد إعلانات مطابقة لخيارات البحث الحالية',
                    'Aucune annonce ne correspond à vos critères actuels'
                  )}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
              {ads.length === 0
                ? tx(
                    'كن أول من ينشر إعلاناً حقيقياً مجانياً للبيع أو المبادلة في سوقك.',
                    'Soyez le premier à publier une annonce réelle gratuitement sur Soukak.'
                  )
                : tx(
                    'جرّب توسيع نطاق السعر أو تغيير الفئة أو مسح الفلاتر.',
                    'Essayez d’élargir la fourchette de prix, changer de catégorie ou effacer les filtres.'
                  )}
            </p>
            <div className="flex items-center justify-center gap-3">
              {ads.length > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#334155] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
                >
                  {tx('عرض جميع الإعلانات', 'Afficher toutes les annonces')}
                </button>
              )}
              <button
                type="button"
                onClick={onGoPublish}
                className="px-4 py-2.5 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer"
              >
                {tx('نشر إعلان جديد', 'Publier une annonce')}
              </button>
            </div>
          </div>
        ) : (
          <div className={compactLayout ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4' : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'}>
            {filteredAds.map((ad) => {
              const isOwnerOrAdmin = ad.ownerId === currentUid || isAdmin;
              const sellerStats = sellerRatingMap[ad.ownerId];
              const isVerifiedBlue = Boolean(sellersMap[ad.ownerId]?.isVerifiedBlue);
              const adCondition = ad.condition || 'مستعمل';
              const displayCategory = normalizeCategory(ad.category);

              return (
                <article
                  key={ad.id}
                  className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl overflow-hidden flex flex-col hover:border-[#005CE6]/40 dark:hover:border-[#38BDF8]/40 transition-colors"
                >
                  <div
                    onClick={() => openAdDetails(ad)}
                    className="aspect-[4/3] bg-slate-100 dark:bg-[#1E293B] relative overflow-hidden cursor-pointer"
                  >
                    <AdMediaPreview
                      mediaUrl={ad.mediaUrl}
                      mediaType={ad.mediaType}
                      alt={ad.title}
                      categoryLabel={translateCategory(displayCategory, lang)}
                      variant="card"
                    />

                    <button
                      type="button"
                      disabled={pendingFavoriteIds.has(ad.id)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(ad.id);
                      }}
                      aria-label={
                        favoriteIds.has(ad.id)
                          ? tx('إزالة من المفضلة', 'Retirer des favoris')
                          : tx('حفظ في المفضلة', 'Ajouter aux favoris')
                      }
                      title={
                        favoriteIds.has(ad.id)
                          ? tx('إزالة من المفضلة', 'Retirer des favoris')
                          : tx('حفظ في المفضلة', 'Ajouter aux favoris')
                      }
                      className={`absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-white/95 dark:bg-[#111827]/95 backdrop-blur-xs border shadow-sm flex items-center justify-center cursor-pointer transition-transform active:scale-95 disabled:opacity-60 ${
                        favoriteIds.has(ad.id)
                          ? 'border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/60'
                          : 'border-slate-200 dark:border-[#334155] hover:bg-white dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      <Heart
                        className={`w-4.5 h-4.5 transition-colors ${
                          favoriteIds.has(ad.id)
                            ? 'fill-red-600 text-red-600'
                            : 'text-slate-600 dark:text-slate-300 hover:text-red-600'
                        }`}
                      />
                    </button>

                    {ad.status === 'sold' && (
                      <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                        <span className="text-white text-sm font-bold tracking-wide px-4 py-1.5 border border-white/60 rounded-lg">
                          {tx('مباع / مكتمل', 'Vendu / Clôturé')}
                        </span>
                      </div>
                    )}
                    {ad.status === 'reserved' && (
                      <div className="absolute inset-0 bg-orange-950/35 flex items-center justify-center">
                        <span className="bg-[#FF6B00] text-white text-xs sm:text-sm font-bold tracking-wide px-3.5 py-1.5 rounded-lg shadow-sm">
                          {tx('محجوز حالياً', 'Réservé')}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-2 truncate">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {translateCategory(displayCategory, lang)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{translateCondition(adCondition, lang)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            ad.status === 'reserved'
                              ? 'text-[#EA580C] dark:text-[#FB923C]'
                              : ad.status === 'sold'
                              ? 'text-slate-600 dark:text-slate-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {translateAdStatus(ad.status, lang)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>{tx('موقع خاص', 'Lieu privé')}</span>
                        </span>
                      </div>

                      <h3
                        onClick={() => openAdDetails(ad)}
                        className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug mb-2 cursor-pointer hover:text-[#005CE6] dark:hover:text-[#38BDF8] line-clamp-2"
                      >
                        {ad.title}
                      </h3>

                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <div className="text-lg font-bold text-[#EA580C] dark:text-[#FB923C] font-mono-num">
                          {formatMru(ad.price)} <span className="text-xs font-semibold">MRU</span>
                        </div>
                        {ad.isPromoted && (
                          <span className="text-[11px] font-bold text-[#005CE6] dark:text-[#38BDF8]">
                            {tx('عرض مميز', 'En vedette')}
                          </span>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 mb-3">
                        {ad.description}
                      </p>

                      {/* سطر البائع وتاريخ النشر والتقييم */}
                      <button
                        type="button"
                        onClick={() => openSellerProfile(ad, false)}
                        className={`w-full py-2 border-t border-slate-100 dark:border-[#1E293B] flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 hover:text-[#005CE6] dark:hover:text-[#38BDF8] cursor-pointer gap-2 ${
                          isFr ? 'text-left' : 'text-right'
                        }`}
                      >
                        <div className="min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="font-semibold truncate inline-flex items-center gap-1 max-w-full">
                            <span className="truncate">
                              {tx('البائع:', 'Vendeur :')}{' '}
                              {ad.sellerName || tx('عضو في سوقك', 'Membre Soukak')}
                            </span>
                            {isVerifiedBlue && <BlueVerifiedBadge size="sm" />}
                          </span>
                          <span
                            aria-hidden="true"
                            className="text-slate-300 dark:text-slate-600"
                          >
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
                            <Calendar className="w-3 h-3 shrink-0" />
                            <span>{formatLocaleDate(ad.createdAt, lang)}</span>
                          </span>
                        </div>
                        <span className="flex items-center gap-1 font-mono-num shrink-0">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                          <span className="font-bold text-slate-800 dark:text-slate-100">
                            {sellerStats ? sellerStats.avg.toFixed(1) : tx('جديد', 'Nouveau')}
                          </span>
                          {sellerStats && (
                            <span className="text-slate-400 dark:text-slate-500">
                              ({sellerStats.count})
                            </span>
                          )}
                        </span>
                      </button>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center gap-2">
                      {ad.ownerId !== currentUid && cleanMauritanianPhone(ad.sellerPhone) ? (
                        <>
                          <a
                            href={buildSellerWhatsAppUrl({
                              phone: ad.sellerPhone,
                              adTitle: ad.title,
                              sellerName: ad.sellerName,
                              lang,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{tx('واتساب', 'WhatsApp')}</span>
                          </a>
                          <a
                            href={buildPhoneCallUrl(ad.sellerPhone)}
                            onClick={(e) => e.stopPropagation()}
                            className="py-2.5 px-3 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Phone className="w-3.5 h-3.5 shrink-0" />
                            <span>{tx('اتصال', 'Appeler')}</span>
                          </a>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openAdDetails(ad)}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>
                            {ad.ownerId === currentUid
                              ? tx('إعلاني', 'Mon annonce')
                              : tx('التواصل والتفاصيل', 'Voir les détails')}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openAdDetails(ad)}
                        className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-[#334155] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#1E293B] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {tx('التفاصيل', 'Détails')}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => openShareDialog(ad, e)}
                        aria-label={tx('مشاركة الإعلان', 'Partager l’annonce')}
                        title={tx('مشاركة الإعلان', 'Partager l’annonce')}
                        className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-[#334155] text-[#005CE6] dark:text-[#38BDF8] hover:bg-blue-50/70 dark:hover:bg-[#1E293B] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Share2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{tx('مشاركة', 'Partager')}</span>
                      </button>
                      {isOwnerOrAdmin && (
                        <button
                          type="button"
                          disabled={mutatingId === ad.id}
                          onClick={() => handleDeleteAd(ad)}
                          aria-label={tx('حذف الإعلان', 'Supprimer l’annonce')}
                          className="p-2.5 rounded-xl border border-slate-200 dark:border-[#334155] text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
        </>
      ) : (
        <section
          aria-label={tx('أفضل البائعين الموثوقين والأعلى تقييماً', 'Meilleurs vendeurs évalués')}
          className="space-y-5"
        >
          {/* رأس قسم أفضل البائعين + البحث والفلترة */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#1E293B]">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#FF6B00]/10 dark:bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FB923C] flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#F8FAFC]">
                    {tx('أفضل البائعين في سوقك', 'Meilleurs vendeurs sur Soukak')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      'ترتيب شفاف يعتمد على تقييمات المشترين الحقيقية وملفات البائعين الموثقة لتعزيز الثقة',
                      'Classement transparent basé sur les avis réels des acheteurs et les profils vérifiés'
                    )}
                  </p>
                </div>
              </div>

              <div className="text-xs font-bold text-[#0A2E6E] dark:text-[#38BDF8] font-mono-num whitespace-nowrap">
                {filteredTopSellers.rated.length}{' '}
                {tx('بائع مُقيّم', 'vendeur(s) évalué(s)')}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <div className="relative flex-1">
                <Search
                  className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                    isFr ? 'left-3.5' : 'right-3.5'
                  }`}
                />
                <input
                  type="search"
                  value={sellerSearchQuery}
                  onChange={(e) => setSellerSearchQuery(e.target.value)}
                  placeholder={tx(
                    'ابحث باسم البائع...',
                    'Rechercher par nom de vendeur...'
                  )}
                  aria-label={tx('البحث في قائمة أفضل البائعين', 'Rechercher parmi les vendeurs')}
                  className={`w-full min-h-[42px] py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-slate-50/70 dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-[#263348] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8] ${
                    isFr ? 'pl-10 pr-9' : 'pr-10 pl-9'
                  }`}
                />
                {sellerSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setSellerSearchQuery('')}
                    aria-label={tx('مسح البحث', 'Effacer')}
                    className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer ${
                      isFr ? 'right-3' : 'left-3'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setVerifiedSellersOnly((prev) => !prev)}
                className={`min-h-[42px] px-4 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  verifiedSellersOnly
                    ? 'bg-[#005CE6] text-white border-[#005CE6] dark:bg-[#0EA5E9] dark:text-slate-950 dark:border-[#0EA5E9]'
                    : 'bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 border-slate-300 dark:border-[#334155] hover:bg-slate-50 dark:hover:bg-[#263348]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{tx('حاملو الشارة الزرقاء فقط', 'Badge bleu uniquement')}</span>
              </button>
            </div>
          </div>

          {/* قائمة البائعين الأعلى تقييماً */}
          {filteredTopSellers.rated.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredTopSellers.rated.map((seller, index) => {
                const rank = index + 1;
                const isTopThree = rank <= 3;

                return (
                  <article
                    key={seller.uid}
                    className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#005CE6]/45 dark:hover:border-[#38BDF8]/45 transition-colors shadow-sm"
                  >
                    <div className="space-y-4">
                      {/* الصف العلوي: الرتبة + الصورة + الاسم + الشارة + الولاية */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar
                            src={seller.avatarUrl}
                            name={seller.displayName}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                                {seller.displayName}
                              </h3>
                              {seller.isVerifiedBlue && <BlueVerifiedBadge size="sm" />}
                            </div>
                            <div className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 mt-0.5 font-medium">
                              <Lock className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {tx('الوضع الخاص · موقع محمي', 'Mode privé · Lieu protégé')}
                              </span>
                            </div>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-1 rounded-lg text-xs font-bold font-mono-num shrink-0 ${
                            isTopThree
                              ? 'bg-[#FF6B00]/12 text-[#EA580C] dark:bg-[#FF6B00]/20 dark:text-[#FB923C]'
                              : 'bg-slate-100 text-slate-600 dark:bg-[#1E293B] dark:text-slate-300'
                          }`}
                        >
                          #{rank}
                        </span>
                      </div>

                      {/* مؤشرات الثقة والتقييم */}
                      <div className="bg-slate-50/80 dark:bg-[#0B1120]/60 border border-slate-200/80 dark:border-[#1E293B] rounded-xl p-3 grid grid-cols-3 gap-2 text-center">
                        <div>
                          <div className="flex items-center justify-center gap-1 text-sm font-bold font-mono-num text-slate-900 dark:text-[#F8FAFC]">
                            <Star className="w-3.5 h-3.5 fill-[#FF6B00] text-[#FF6B00]" />
                            <span>{seller.avgRating.toFixed(1)}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tx('من 5', 'sur 5')}
                          </div>
                        </div>

                        <div className="border-x border-slate-200 dark:border-[#1E293B]">
                          <div className="text-sm font-bold font-mono-num text-[#0A2E6E] dark:text-[#38BDF8]">
                            {seller.reviewCount}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tx('تقييم', 'avis')}
                            {seller.verifiedPurchaseCount > 0 && (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {' '}
                                ({seller.verifiedPurchaseCount} ✓)
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-[#F8FAFC]">
                            {seller.activeAdsCount}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tx('إعلان نشط', 'annonces')}
                          </div>
                        </div>
                      </div>

                      {/* أحدث تعليق موثق من المشترين */}
                      {seller.latestComment && (
                        <div className="rounded-xl bg-slate-50 dark:bg-[#1E293B]/60 border border-slate-100 dark:border-[#293548] p-3 space-y-1">
                          <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2 leading-relaxed">
                            “{seller.latestComment}”
                          </p>
                          {seller.latestBuyerName && (
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              — {seller.latestBuyerName}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* أزرار الإجراءات */}
                    <div className="pt-3 border-t border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSellerModalTarget({
                            sellerId: seller.uid,
                            fallbackName: seller.displayName,
                            fallbackWilaya: 'وضع خاص',
                            fallbackCity: 'موقع محمي',
                          })
                        }
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {tx('عرض الملف والتقييمات', 'Profil & avis')}
                      </button>

                      {seller.activeAdsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery(seller.displayName);
                            setHomeSectionTab('ads');
                          }}
                          className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#334155] text-[#EA580C] dark:text-[#FB923C] hover:bg-orange-50/70 dark:hover:bg-[#1E293B] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {tx('إعلاناته', 'Annonces')}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-8 text-center space-y-2">
              <Award className="w-8 h-8 mx-auto text-[#FF6B00] dark:text-[#FB923C]" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {topSellersData.ratedSellers.length === 0
                  ? tx(
                      'لا توجد تقييمات منشورة للبائعين حتى الآن',
                      'Aucun avis vendeur publié pour le moment'
                    )
                  : tx(
                      'لا يوجد بائعون مطابقون لخيارات البحث الحالية',
                      'Aucun vendeur ne correspond à votre recherche'
                    )}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {topSellersData.ratedSellers.length === 0
                  ? tx(
                      'بمجرد إضافة المشترين لتقييماتهم على البائعين، سيظهر ترتيب الأعلى تقييماً هنا تلقائياً.',
                      'Dès que les acheteurs publieront leurs avis, les vendeurs les mieux notés apparaîtront ici.'
                    )
                  : tx(
                      'جرّب تعديل كلمة البحث أو إلغاء فلتر الشارة الزرقاء.',
                      'Essayez de modifier votre recherche ou de désactiver le filtre badge bleu.'
                    )}
              </p>
            </div>
          )}

          {/* قسم البائعين المسجلين في المنصة (عند عدم وجود تقييمات كافية أو للاستكشاف) */}
          {filteredTopSellers.unrated.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                  {tx('بائعون موثوقون مسجلون في سوقك', 'Vendeurs inscrits sur Soukak')}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {filteredTopSellers.unrated.length}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTopSellers.unrated.slice(0, 9).map((seller) => (
                  <article
                    key={seller.uid}
                    className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        src={seller.avatarUrl}
                        name={seller.displayName}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                            {seller.displayName}
                          </span>
                          {seller.isVerifiedBlue && <BlueVerifiedBadge size="sm" />}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="truncate text-emerald-700 dark:text-emerald-400 font-medium">
                            {tx('الوضع الخاص · موقع محمي', 'Mode privé · Lieu protégé')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num shrink-0">
                            {seller.activeAdsCount} {tx('إعلان', 'annonce(s)')}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-[#1E293B]">
                      <button
                        type="button"
                        onClick={() =>
                          setSellerModalTarget({
                            sellerId: seller.uid,
                            fallbackName: seller.displayName,
                            fallbackWilaya: 'وضع خاص',
                            fallbackCity: 'موقع محمي',
                          })
                        }
                        className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-[#263348] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {tx('عرض الملف والتقييم', 'Voir profil & évaluer')}
                      </button>
                      {seller.activeAdsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery(seller.displayName);
                            setHomeSectionTab('ads');
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#334155] text-[#005CE6] dark:text-[#38BDF8] hover:bg-slate-50 dark:hover:bg-[#1E293B] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {tx('الإعلانات', 'Annonces')}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* نافذة تفاصيل الإعلان */}
      {activeAd && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setActiveAd(null)}
        >
          <div
            className="bg-white dark:bg-[#111827] w-full max-w-xl rounded-2xl overflow-hidden border border-slate-200 dark:border-[#293548] max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-[#1E293B]">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {translateCategory(normalizeCategory(activeAd.category), lang)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{translateCondition(activeAd.condition || 'مستعمل', lang)}</span>
                <span aria-hidden="true">·</span>
                <span>{translateListingType(activeAd.listingType, lang)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => openShareDialog(activeAd, e)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#005CE6] dark:text-[#38BDF8] hover:bg-blue-50/70 dark:hover:bg-[#263348] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{tx('مشاركة', 'Partager')}</span>
                </button>
                <button
                  type="button"
                  disabled={pendingFavoriteIds.has(activeAd.id)}
                  onClick={() => onToggleFavorite(activeAd.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    favoriteIds.has(activeAd.id)
                      ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/80'
                      : 'bg-white dark:bg-[#1E293B] border-slate-200 dark:border-[#334155] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#263348]'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      favoriteIds.has(activeAd.id)
                        ? 'fill-red-600 text-red-600'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <span>
                    {favoriteIds.has(activeAd.id)
                      ? tx('في المفضلة', 'En favoris')
                      : tx('حفظ', 'Sauvegarder')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveAd(null)}
                  aria-label={tx('إغلاق', 'Fermer')}
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {activeAd.mediaUrl && (
                <div className="aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#1E293B]">
                  <AdMediaPreview
                    mediaUrl={activeAd.mediaUrl}
                    mediaType={activeAd.mediaType}
                    alt={activeAd.title}
                    categoryLabel={translateCategory(normalizeCategory(activeAd.category), lang)}
                    variant="detail"
                  />
                </div>
              )}

              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">
                  {activeAd.title}
                </h3>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-[#1E293B]">
                  <div className="text-2xl font-bold text-[#EA580C] dark:text-[#FB923C] font-mono-num">
                    {formatMru(activeAd.price)} MRU
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                        (AD_STATUS_META[activeAd.status] || AD_STATUS_META.active).badgeClass
                      }`}
                    >
                      {tx('حالة الإعلان:', 'Statut :')} {translateAdStatus(activeAd.status, lang)}
                    </span>
                    <div className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                      <Lock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>{tx('موقع محمي', 'Lieu protégé')}</span>
                    </div>
                  </div>
                </div>
              </div>

              {(activeAd.ownerId === currentUid || isAdmin) && (
                  <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                        {tx('تحديث حالة الإعلان', 'Mettre à jour le statut')}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('اختر الحالة الحالية لبضاعتك', 'Choisissez la disponibilité')}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {AD_STATUS_LIST.map((st) => {
                        const meta = AD_STATUS_META[st];
                        const isCurrent = activeAd.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={mutatingId === activeAd.id}
                            onClick={() => handleUpdateAdStatus(activeAd, st)}
                            className={`py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                              isCurrent
                                ? meta.activeButtonClass
                                : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 border-slate-300 dark:border-[#334155] hover:bg-slate-50 dark:hover:bg-[#263348]'
                            }`}
                          >
                            {translateAdStatus(st, lang)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              <div>
                <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                  {tx('التفاصيل والمواصفات', 'Détails et description')}
                </h4>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {activeAd.description}
                </p>
              </div>

              {/* بطاقة البائع والتقييم داخل التفاصيل */}
              <div className="bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {tx('معلومات البائع', 'Informations vendeur')}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{activeAd.sellerName || tx('تاجر في سوقك', 'Vendeur Soukak')}</span>
                        {Boolean(sellersMap[activeAd.ownerId]?.isVerifiedBlue) && (
                          <BlueVerifiedBadge size="md" withLabel />
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 font-mono-num">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          {tx('نُشر في', 'Publiée le')} {formatLocaleDate(activeAd.createdAt, lang)}
                        </span>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs font-mono-num">
                    <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {sellerRatingMap[activeAd.ownerId]
                        ? sellerRatingMap[activeAd.ownerId].avg.toFixed(1)
                        : tx('بدون تقييم', 'Sans avis')}
                    </span>
                    {sellerRatingMap[activeAd.ownerId] && (
                      <span className="text-slate-500 dark:text-slate-400">
                        ({sellerRatingMap[activeAd.ownerId].count} {tx('مراجعة', 'avis')})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openSellerProfile(activeAd, false)}
                    className="flex-1 py-2 px-3 rounded-lg border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#263348] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-[#0A2E6E] dark:text-[#38BDF8]" />
                    <span>{tx('ملف البائع والمراجعات', 'Profil & avis')}</span>
                  </button>

                  {activeAd.ownerId !== currentUid && (
                    <button
                      type="button"
                      onClick={() => openSellerProfile(activeAd, true)}
                      className="flex-1 py-2 px-3 rounded-lg bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>{tx('إتمام الشراء وتقييم البائع', 'Évaluer le vendeur')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* خانة التواصل المباشر عبر واتساب أو الاتصال مع صاحب الإعلان */}
              {activeAd.ownerId === currentUid && !isGuest ? (
                <div className="bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#0A2E6E] dark:text-[#38BDF8] flex items-center gap-1.5">
                      <Phone className="w-4 h-4" />
                      <span>
                        {tx('رقم التواصل على هذا الإعلان (واتساب واتصال)', 'Numéro de contact (WhatsApp & Appel)')}
                      </span>
                    </div>
                    {cleanMauritanianPhone(activeAd.sellerPhone) && (
                      <span className="text-xs font-mono-num font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">
                        {formatMauritanianPhoneDisplay(activeAd.sellerPhone)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {cleanMauritanianPhone(activeAd.sellerPhone)
                      ? tx(
                          'يستطيع المشترون التواصل معك مباشرة عبر واتساب أو الاتصال على هذا الرقم.',
                          'Les acheteurs peuvent vous contacter directement par WhatsApp ou téléphone sur ce numéro.'
                        )
                      : tx(
                          'هذا الإعلان لا يحتوي على رقم تواصل بعد. أضف رقمك الموريتاني ليتمكن المشترون من مراسلتك عبر واتساب أو الاتصال بك.',
                          'Ajoutez votre numéro mauritanien pour recevoir les messages WhatsApp et appels des acheteurs.'
                        )}
                  </p>
                  {ownerPhoneMsg && (
                    <div
                      className={`p-2.5 rounded-lg text-xs font-semibold border ${
                        ownerPhoneMsg.type === 'ok'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                          : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
                      }`}
                    >
                      {ownerPhoneMsg.text}
                    </div>
                  )}
                  <form onSubmit={handleSaveAdSellerPhone} className="flex flex-wrap items-center gap-2">
                    <div className="flex-1 min-w-[180px] flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden bg-white dark:bg-[#111827] focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8]">
                      <input
                        type="tel"
                        inputMode="numeric"
                        dir="ltr"
                        maxLength={8}
                        value={ownerPhoneDraft}
                        onChange={(e) => setOwnerPhoneDraft(cleanPhoneInput(e.target.value))}
                        placeholder="36123456"
                        className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                      />
                      <span className="px-2.5 py-2 bg-slate-100 dark:bg-[#263348] text-slate-600 dark:text-slate-300 text-xs font-mono-num border-r border-slate-200 dark:border-[#334155]">
                        +222
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={savingOwnerPhone}
                      className="px-4 py-2 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer disabled:opacity-60"
                    >
                      {savingOwnerPhone
                        ? tx('جاري الحفظ...', 'Enregistrement...')
                        : tx('حفظ رقم التواصل', 'Enregistrer le numéro')}
                    </button>
                  </form>
                </div>
              ) : (
                <div className="bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                      <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        {tx('التواصل مع', 'Contacter')}{' '}
                        {activeAd.sellerName || tx('صاحب الإعلان', 'le vendeur')}
                      </span>
                    </div>
                    {cleanMauritanianPhone(activeAd.sellerPhone) && (
                      <span
                        className="text-xs font-mono-num font-bold text-slate-800 dark:text-slate-100"
                        dir="ltr"
                      >
                        {formatMauritanianPhoneDisplay(activeAd.sellerPhone)}
                      </span>
                    )}
                  </div>

                  {cleanMauritanianPhone(activeAd.sellerPhone) ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <a
                          href={buildSellerWhatsAppUrl({
                            phone: activeAd.sellerPhone,
                            adTitle: activeAd.title,
                            sellerName: activeAd.sellerName,
                            lang,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>{tx('تواصل عبر واتساب', 'Contacter sur WhatsApp')}</span>
                        </a>
                        <a
                          href={buildPhoneCallUrl(activeAd.sellerPhone)}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                        >
                          <Phone className="w-4 h-4 shrink-0" />
                          <span>
                            {tx(
                              `اتصال: ${cleanMauritanianPhone(activeAd.sellerPhone)}`,
                              `Appeler : ${cleanMauritanianPhone(activeAd.sellerPhone)}`
                            )}
                          </span>
                        </a>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {tx(
                          'تأكد من معاينة السلعة شخصياً في مكان عام آمن قبل إتمام أي دفع عبر بنكيلي أو سداد أو مصرفي.',
                          'Vérifiez toujours l’article en personne dans un lieu public sûr avant tout paiement.'
                        )}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {tx(
                        'لم يُضف صاحب هذا الإعلان رقم هاتف للتواصل المباشر بعد. يمكنك مراجعة ملف البائع أعلاه أو تصفح إعلانات أخرى.',
                        'Le vendeur n’a pas encore ajouté de numéro direct sur cette annonce.'
                      )}
                    </p>
                  )}
                </div>
              )}

              {/* نموذج الإبلاغ عن الإعلان للمالك */}
              {activeAd.ownerId !== currentUid && (
                <div className="pt-2 border-t border-slate-100 dark:border-[#1E293B] space-y-3">
                  {reportSent ? (
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 text-xs font-semibold">
                      {tx(
                        'تم إرسال البلاغ بنجاح إلى مالك التطبيق للمراجعة.',
                        'Signalement envoyé à l’administration pour examen.'
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (isGuest) {
                          onRequireAuth?.(
                            'login',
                            tx(
                              'سجّل دخولك أولاً للإبلاغ عن الإعلانات المخالفة.',
                              'Connectez-vous pour signaler une annonce.'
                            )
                          );
                          return;
                        }
                        setReportOpen(!reportOpen);
                        setReportError(null);
                      }}
                      className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline flex items-center gap-1.5 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>
                        {reportOpen
                          ? tx('إلغاء البلاغ', 'Annuler le signalement')
                          : tx('إبلاغ عن هذا الإعلان', 'Signaler cette annonce')}
                      </span>
                    </button>
                  )}

                  {reportOpen && (
                    <form
                      onSubmit={handleSubmitReport}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] space-y-3"
                    >
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          {tx('سبب البلاغ', 'Motif du signalement')}
                        </label>
                        <select
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                        >
                          {REPORT_REASONS.map((r) => (
                            <option key={r.value} value={r.value}>
                              {isFr ? r.labelFr : r.labelAr}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          {tx('تفاصيل المخالفة', 'Détails')}
                        </label>
                        <textarea
                          rows={2}
                          value={reportDetails}
                          onChange={(e) => setReportDetails(e.target.value)}
                          placeholder={tx(
                            'اشرح سبب البلاغ لمراجعة المالك...',
                            'Expliquez le problème pour examen...'
                          )}
                          maxLength={1000}
                          required
                          className="w-full px-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                        />
                      </div>
                      {reportError && (
                        <p className="text-xs text-red-700 dark:text-red-400 font-semibold">
                          {reportError}
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={reportSubmitting}
                        className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer disabled:opacity-60"
                      >
                        {reportSubmitting
                          ? tx('جاري الإرسال...', 'Envoi...')
                          : tx('إرسال البلاغ للمالك', 'Envoyer le signalement')}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {(activeAd.ownerId === currentUid || isAdmin) && (
                  <div className="flex items-center justify-end pt-2 border-t border-slate-100 dark:border-[#1E293B]">
                    <button
                      type="button"
                      disabled={mutatingId === activeAd.id}
                      onClick={() => handleDeleteAd(activeAd)}
                      className="py-2.5 px-4 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 text-xs font-bold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/80 cursor-pointer"
                    >
                      {tx('حذف الإعلان', 'Supprimer l’annonce')}
                    </button>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* نافذة ملف البائع والمراجعات */}
      {sellerModalTarget && (
        <SellerProfileModal
          sellerId={sellerModalTarget.sellerId}
          fallbackName={sellerModalTarget.fallbackName}
          fallbackWilaya={sellerModalTarget.fallbackWilaya}
          fallbackCity={sellerModalTarget.fallbackCity}
          currentUid={currentUid}
          currentUserName={currentUserName}
          reviews={reviews}
          isGuest={isGuest}
          onRequireAuth={onRequireAuth}
          adContext={sellerModalTarget.adContext}
          initialOpenReviewForm={sellerModalTarget.openReviewForm}
          onClose={() => setSellerModalTarget(null)}
        />
      )}

      {/* نافذة مشاركة الإعلان عبر Web Share API أو نسخ الرابط أو تطبيقات التواصل */}
      {shareTargetAd && (() => {
        const shareUrl = getAdShareUrl(shareTargetAd.id);
        const shareText = buildAdShareText(shareTargetAd);
        const whatsappShareHref = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;
        const facebookShareHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
        const telegramShareHref = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`;
        const isCopied = copiedAdId === shareTargetAd.id;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShareTargetAd(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="share-ad-dialog-title"
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#111827] w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#293548] overflow-hidden shadow-lg"
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-[#1E293B] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
                    <Share2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="share-ad-dialog-title"
                      className="text-sm sm:text-base font-bold text-[#0A2E6E] dark:text-[#38BDF8] truncate"
                    >
                      {tx('مشاركة الإعلان', 'Partager l’annonce')}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {shareTargetAd.title}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShareTargetAd(null)}
                  aria-label={tx('إغلاق', 'Fermer')}
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="p-3 rounded-xl bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                      {shareTargetAd.title}
                    </div>
                    <div className="text-xs font-bold font-mono-num text-[#EA580C] dark:text-[#FB923C] mt-0.5">
                      {formatMru(shareTargetAd.price)} MRU
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                    {translateCategory(normalizeCategory(shareTargetAd.category), lang)}
                  </span>
                </div>

                {canUseWebShare && (
                  <button
                    type="button"
                    onClick={() => void handleNativeWebShare(shareTargetAd)}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Share2 className="w-4 h-4 shrink-0" />
                    <span>
                      {tx(
                        'مشاركة مباشرة عبر تطبيقات الجهاز',
                        'Partager via les applications de l’appareil'
                      )}
                    </span>
                  </button>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {tx('رابط الإعلان', 'Lien direct de l’annonce')}
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B]">
                      <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        readOnly
                        dir="ltr"
                        value={shareUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full bg-transparent text-xs font-mono-num text-slate-700 dark:text-slate-200 focus:outline-none truncate"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyAdLink(shareTargetAd)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                        isCopied
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#FF6B00] hover:bg-[#EA580C] text-white'
                      }`}
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>
                        {isCopied ? tx('تم النسخ', 'Copié') : tx('نسخ الرابط', 'Copier')}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {tx('أو مشاركة سريعة عبر:', 'Ou partager directement sur :')}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <a
                      href={whatsappShareHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{tx('واتساب', 'WhatsApp')}</span>
                    </a>
                    <a
                      href={facebookShareHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{tx('فيسبوك', 'Facebook')}</span>
                    </a>
                    <a
                      href={telegramShareHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B5] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{tx('تيليجرام', 'Telegram')}</span>
                    </a>
                  </div>
                </div>

                {shareStatusMsg && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{shareStatusMsg}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
