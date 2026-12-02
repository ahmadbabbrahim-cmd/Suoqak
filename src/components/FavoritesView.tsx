import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Heart,
  Lock,
  MessageCircle,
  Phone,
  Search,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import { recordAdView } from '../lib/engagement';
import {
  buildPhoneCallUrl,
  buildSellerWhatsAppUrl,
  formatMauritanianPhoneDisplay,
} from '../lib/whatsapp';
import { AD_STATUS_META, formatMru } from '../constants/marketplace';
import type {
  MarketplaceAd,
  SellerPublicProfile,
  SellerReview,
} from '../types/marketplace';
import { BlueVerifiedBadge } from './BlueVerifiedBadge';
import { SellerProfileModal } from './SellerProfileModal';
import { AdMediaPreview } from './AdMediaPreview';
import { useAppSettings } from '../contexts/AppSettingsContext';
import {
  translateAdStatus,
  translateCategory,
  translateCondition,
  translateListingType,
} from '../i18n/translations';

interface FavoritesViewProps {
  favoriteAds: MarketplaceAd[];
  favoriteIds: Set<string>;
  pendingFavoriteIds: Set<string>;
  reviews: SellerReview[];
  sellersMap: Record<string, SellerPublicProfile>;
  currentUid: string;
  currentUserName: string;
  onToggleFavorite: (adId: string) => void;
  onBackToMarket: () => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  favoriteAds,
  favoriteIds,
  pendingFavoriteIds,
  reviews,
  sellersMap,
  currentUid,
  currentUserName,
  onToggleFavorite,
  onBackToMarket,
}) => {
  const { tx, lang, isFr } = useAppSettings();
  const [searchTerm, setSearchTerm] = useState('');
  const [activeAd, setActiveAd] = useState<MarketplaceAd | null>(null);
  const [sellerModalTarget, setSellerModalTarget] = useState<{
    sellerId: string;
    fallbackName: string;
    fallbackWilaya: string;
    fallbackCity: string;
    adContext?: { adId: string; adTitle: string } | null;
    openReviewForm?: boolean;
  } | null>(null);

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

  const filteredFavorites = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return favoriteAds;
    return favoriteAds.filter(
      (ad) =>
        ad.title.toLowerCase().includes(q) ||
        ad.description.toLowerCase().includes(q) ||
        (ad.sellerName || '').toLowerCase().includes(q) ||
        ad.category.toLowerCase().includes(q)
    );
  }, [favoriteAds, searchTerm]);

  const openAdDetails = (ad: MarketplaceAd) => {
    setActiveAd(ad);
    void recordAdView(ad, currentUid);
  };

  const openSellerProfile = (ad: MarketplaceAd, openReviewForm = false) => {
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
    <div className="space-y-6">
      {/* رأس صفحة الإعلانات المفضلة */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Heart className="w-5 h-5 fill-red-600 text-red-600" />
            <h1 className="text-xl sm:text-2xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
              {tx('الإعلانات المفضلة', 'Annonces favorites')}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-bold font-mono-num">
              {favoriteAds.length}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              {tx(
                'قائمة خاصة بك لا تظهر لأي مستخدم آخر، للوصول السريع لإعلاناتك المحفوظة',
                'Liste privée visible uniquement par vous pour accéder rapidement à vos coups de cœur'
              )}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToMarket}
          className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <ArrowRight className={`w-4 h-4 ${isFr ? 'rotate-180' : ''}`} />
          <span>{tx('العودة إلى السوق', 'Retour au marché')}</span>
        </button>
      </section>

      {/* شريط البحث داخل المفضلة */}
      {favoriteAds.length > 0 && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-3.5 sm:p-4">
          <div className="relative">
            <Search
              className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                isFr ? 'left-3.5' : 'right-3.5'
              }`}
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={tx(
                'ابحث داخل إعلاناتك المفضلة...',
                'Rechercher dans vos favoris...'
              )}
              className={`w-full py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-slate-50/70 dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-[#263348] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8] ${
                isFr ? 'pl-10 pr-9' : 'pr-10 pl-9'
              }`}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label={tx('مسح البحث', 'Effacer la recherche')}
                className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer ${
                  isFr ? 'right-3' : 'left-3'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* قائمة البطاقات المحفوظة أو الحالة الفارغة */}
      {favoriteAds.length === 0 ? (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-10 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-red-50 dark:bg-red-950/50 border border-red-100 dark:border-red-900/60 flex items-center justify-center text-red-600 dark:text-red-400">
            <Heart className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              {tx('قائمة المفضلة فارغة حالياً', 'Votre liste de favoris est vide')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              {tx(
                'اضغط على أيقونة القلب على أي إعلان يعجبك في السوق لحفظه هنا والرجوع إليه لاحقاً بسهولة.',
                'Appuyez sur le cœur sur n’importe quelle annonce pour l’enregistrer ici et la retrouver facilement.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToMarket}
            className="px-5 py-2.5 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer"
          >
            {tx('تصفح إعلانات سوقك', 'Parcourir Soukak')}
          </button>
        </section>
      ) : filteredFavorites.length === 0 ? (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {tx(
              `لا توجد إعلانات محفوظة تطابق بحثك «${searchTerm}»`,
              `Aucun favori ne correspond à « ${searchTerm} »`
            )}
          </p>
          <button
            type="button"
            onClick={() => setSearchTerm('')}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-[#334155] text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
          >
            {tx('عرض كل المفضلة', 'Afficher tous les favoris')}
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredFavorites.map((ad) => {
            const sellerStats = sellerRatingMap[ad.ownerId];
            const isVerifiedBlue = Boolean(sellersMap[ad.ownerId]?.isVerifiedBlue);
            const adCondition = ad.condition || 'مستعمل';
            const isMutating = pendingFavoriteIds.has(ad.id);

            return (
              <article
                key={ad.id}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl overflow-hidden flex flex-col hover:border-slate-300 dark:hover:border-[#334155] transition-colors"
              >
                <div
                  onClick={() => openAdDetails(ad)}
                  className="aspect-[4/3] bg-slate-100 dark:bg-[#1E293B] relative overflow-hidden cursor-pointer"
                >
                  <AdMediaPreview
                    mediaUrl={ad.mediaUrl}
                    mediaType={ad.mediaType}
                    alt={ad.title}
                    categoryLabel={translateCategory(ad.category, lang)}
                    variant="card"
                  />

                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(ad.id);
                    }}
                    aria-label={tx('إزالة من المفضلة', 'Retirer des favoris')}
                    title={tx('إزالة من المفضلة', 'Retirer des favoris')}
                    className="absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-white/95 dark:bg-[#111827]/95 backdrop-blur-xs border border-red-200 dark:border-red-900/60 shadow-sm flex items-center justify-center cursor-pointer hover:bg-red-50 dark:hover:bg-red-950/60 transition-transform active:scale-95 disabled:opacity-60"
                  >
                    <Heart className="w-4.5 h-4.5 fill-red-600 text-red-600" />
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
                        {translateCategory(ad.category, lang)}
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

                    <h2
                      onClick={() => openAdDetails(ad)}
                      className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug mb-2 cursor-pointer hover:text-[#005CE6] dark:hover:text-[#38BDF8] line-clamp-2"
                    >
                      {ad.title}
                    </h2>

                    <div className="text-lg font-bold text-[#EA580C] dark:text-[#FB923C] font-mono-num mb-2">
                      {formatMru(ad.price)} <span className="text-xs font-semibold">MRU</span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 mb-3">
                      {ad.description}
                    </p>

                    <button
                      type="button"
                      onClick={() => openSellerProfile(ad, false)}
                      className={`w-full py-2 border-t border-slate-100 dark:border-[#1E293B] flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 hover:text-[#005CE6] dark:hover:text-[#38BDF8] cursor-pointer gap-2 ${
                        isFr ? 'text-left' : 'text-right'
                      }`}
                    >
                      <span className="font-semibold truncate inline-flex items-center gap-1 min-w-0">
                        <span className="truncate">
                          {tx('البائع:', 'Vendeur :')}{' '}
                          {ad.sellerName || tx('عضو في سوقك', 'Membre Soukak')}
                        </span>
                        {isVerifiedBlue && <BlueVerifiedBadge size="sm" />}
                      </span>
                      <span className="flex items-center gap-1 font-mono-num shrink-0">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {sellerStats ? sellerStats.avg.toFixed(1) : tx('جديد', 'Nouveau')}
                        </span>
                      </span>
                    </button>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center gap-2">
                    {ad.ownerId !== currentUid && ad.sellerPhone ? (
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
                          className="flex-1 min-w-[104px] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{tx('واتساب', 'WhatsApp')}</span>
                        </a>
                        <a
                          href={buildPhoneCallUrl(ad.sellerPhone)}
                          className="py-2.5 px-3 rounded-xl bg-[#005CE6] hover:bg-[#004BB8] dark:bg-[#0EA5E9] dark:hover:bg-[#38BDF8] text-white dark:text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{tx('اتصال', 'Appeler')}</span>
                        </a>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openAdDetails(ad)}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>
                          {ad.ownerId === currentUid
                            ? tx('إعلاني', 'Mon annonce')
                            : tx('عرض التفاصيل', 'Voir détails')}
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
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* نافذة تفاصيل الإعلان المفضل */}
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
                  {translateCategory(activeAd.category, lang)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{translateCondition(activeAd.condition || 'مستعمل', lang)}</span>
                <span aria-hidden="true">·</span>
                <span>{translateListingType(activeAd.listingType, lang)}</span>
              </div>
              <div className="flex items-center gap-2">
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
                    categoryLabel={translateCategory(activeAd.category, lang)}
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

              <div>
                <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                  {tx('التفاصيل والمواصفات', 'Détails et description')}
                </h4>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {activeAd.description}
                </p>
              </div>

              <div className="bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {tx('معلومات البائع', 'Informations vendeur')}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <span>{activeAd.sellerName || tx('تاجر في سوقك', 'Vendeur Soukak')}</span>
                      {Boolean(sellersMap[activeAd.ownerId]?.isVerifiedBlue) && (
                        <BlueVerifiedBadge size="md" withLabel />
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSellerProfile(activeAd, false)}
                    className="py-2 px-3 rounded-lg border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-[#005CE6] dark:text-[#38BDF8]" />
                    <span>{tx('ملف البائع', 'Profil vendeur')}</span>
                  </button>
                </div>

                {activeAd.sellerPhone ? (
                  <div className="pt-2 border-t border-slate-200 dark:border-[#334155] space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>{tx('رقم صاحب الإعلان:', 'Numéro du vendeur :')}</span>
                      <span className="font-mono-num font-bold text-slate-900 dark:text-[#F8FAFC]" dir="ltr">
                        {formatMauritanianPhoneDisplay(activeAd.sellerPhone)}
                      </span>
                    </div>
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
                        className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>{tx('تواصل عبر واتساب', 'Contacter sur WhatsApp')}</span>
                      </a>
                      <a
                        href={buildPhoneCallUrl(activeAd.sellerPhone)}
                        className="py-2.5 px-4 rounded-xl bg-[#005CE6] hover:bg-[#004BB8] dark:bg-[#0EA5E9] dark:hover:bg-[#38BDF8] text-white dark:text-slate-950 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        <Phone className="w-4 h-4" />
                        <span>{tx('اتصال على الرقم', 'Appeler le vendeur')}</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-200 dark:border-[#334155] text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      'لم يُرفق رقم هاتف في هذا الإعلان السابق.',
                      'Aucun numéro de téléphone n’est joint à cette annonce.'
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {sellerModalTarget && (
        <SellerProfileModal
          sellerId={sellerModalTarget.sellerId}
          fallbackName={sellerModalTarget.fallbackName}
          fallbackWilaya={sellerModalTarget.fallbackWilaya}
          fallbackCity={sellerModalTarget.fallbackCity}
          currentUid={currentUid}
          currentUserName={currentUserName}
          reviews={reviews}
          adContext={sellerModalTarget.adContext}
          initialOpenReviewForm={sellerModalTarget.openReviewForm}
          onClose={() => setSellerModalTarget(null)}
        />
      )}
    </div>
  );
};
