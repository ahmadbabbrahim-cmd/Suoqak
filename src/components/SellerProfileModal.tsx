import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, Lock, Star, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { SellerPublicProfile, SellerReview } from '../types/marketplace';
import { BlueVerifiedBadge } from './BlueVerifiedBadge';
import { UserAvatar } from './UserAvatar';
import { useAppSettings } from '../contexts/AppSettingsContext';
import { formatLocaleDate } from '../i18n/translations';

interface SellerProfileModalProps {
  sellerId: string;
  fallbackName: string;
  fallbackWilaya: string;
  fallbackCity: string;
  currentUid: string;
  currentUserName: string;
  reviews: SellerReview[];
  adContext?: { adId: string; adTitle: string } | null;
  initialOpenReviewForm?: boolean;
  isGuest?: boolean;
  onRequireAuth?: (mode: 'login' | 'register', reason?: string) => void;
  onClose: () => void;
}

export const SellerProfileModal: React.FC<SellerProfileModalProps> = ({
  sellerId,
  fallbackName,
  currentUid,
  currentUserName,
  reviews,
  adContext,
  initialOpenReviewForm = false,
  isGuest = false,
  onRequireAuth,
  onClose,
}) => {
  const { tx, lang } = useAppSettings();
  const [sellerInfo, setSellerInfo] = useState<SellerPublicProfile | null>(null);
  const [showReviewForm, setShowReviewForm] = useState(initialOpenReviewForm);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [purchaseConfirmed, setPurchaseConfirmed] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  useEffect(() => {
    let mounted = true;
    const loadSeller = async () => {
      try {
        const snap = await getDoc(doc(db, 'sellers', sellerId));
        if (mounted && snap.exists()) {
          setSellerInfo(snap.data() as SellerPublicProfile);
        }
      } catch {
        // Fallback cleanly if seller doc hasn't been synced yet
      }
    };
    loadSeller();
    return () => {
      mounted = false;
    };
  }, [sellerId]);

  const sellerReviews = useMemo(
    () => reviews.filter((r) => r.sellerId === sellerId),
    [reviews, sellerId]
  );

  const stats = useMemo(() => {
    if (sellerReviews.length === 0) {
      return { avg: 0, count: 0, breakdown: [0, 0, 0, 0, 0] };
    }
    const breakdown = [0, 0, 0, 0, 0];
    let sum = 0;
    for (const r of sellerReviews) {
      sum += r.rating;
      const idx = Math.min(5, Math.max(1, r.rating)) - 1;
      breakdown[idx] += 1;
    }
    return {
      avg: Number((sum / sellerReviews.length).toFixed(1)),
      count: sellerReviews.length,
      breakdown,
    };
  }, [sellerReviews]);

  const isSelf = sellerId === currentUid;

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (isGuest) {
      onRequireAuth?.(
        'login',
        tx(
          'سجّل الدخول أو أنشئ حساباً لإضافة تقييم ومراجعة للبائع.',
          'Connectez-vous pour publier un avis sur ce vendeur.'
        )
      );
      return;
    }
    if (isSelf) {
      setErrorMsg(tx('لا يمكنك تقييم حسابك الشخصي.', 'Vous ne pouvez pas évaluer votre propre compte.'));
      return;
    }
    const trimmed = comment.trim();
    if (trimmed.length < 5 || trimmed.length > 600) {
      setErrorMsg(
        tx(
          'اكتب تعليقاً واضحاً من 5 أحرف على الأقل.',
          'Écrivez un commentaire clair d’au moins 5 caractères.'
        )
      );
      return;
    }

    setSubmitting(true);
    const path = 'reviews';
    try {
      const payload: Record<string, unknown> = {
        sellerId,
        buyerId: currentUid,
        buyerName: currentUserName || 'مشتري في سوقك',
        rating,
        comment: trimmed,
        purchaseVerified: purchaseConfirmed,
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (adContext?.adId) payload.adId = adContext.adId;
      if (adContext?.adTitle) payload.adTitle = adContext.adTitle.slice(0, 140);

      await addDoc(collection(db, path), payload);
      setComment('');
      setRating(5);
      setShowReviewForm(false);
      setSubmittedNotice(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  const displayName = sellerInfo?.displayName || fallbackName || tx('تاجر في سوقك', 'Vendeur Soukak');
  const isVerifiedBlue = Boolean(sellerInfo?.isVerifiedBlue);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#111827] w-full max-w-xl rounded-2xl border border-slate-200 dark:border-[#293548] max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              src={sellerInfo?.avatarUrl}
              name={displayName}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8] truncate">
                  {displayName}
                </h2>
                {isVerifiedBlue && <BlueVerifiedBadge size="md" withLabel />}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                <Lock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold truncate">
                  {tx(
                    'الموقع في الوضع الخاص (محمي عن العامة)',
                    'Localisation en mode privé (masquée au public)'
                  )}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('إغلاق ملف البائع', 'Fermer le profil du vendeur')}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {/* ملخص التقييم */}
          <div className="bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="text-center min-w-[72px]">
                <div className="text-3xl font-bold text-[#0A2E6E] dark:text-[#38BDF8] font-mono-num">
                  {stats.count > 0 ? stats.avg.toFixed(1) : '—'}
                </div>
                <div className="flex items-center justify-center gap-0.5 mt-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`w-3.5 h-3.5 ${
                        n <= Math.round(stats.avg)
                          ? 'fill-amber-500 text-amber-500'
                          : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  ))}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
                  {stats.count} {tx('مراجعة', 'avis')}
                </div>
              </div>

              <div className="flex-1 space-y-1 min-w-[160px]">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = stats.breakdown[star - 1];
                  const pct = stats.count > 0 ? Math.round((count / stats.count) * 100) : 0;
                  return (
                    <div key={star} className="flex items-center gap-2 text-xs">
                      <span className="font-mono-num w-3 text-slate-600 dark:text-slate-300">
                        {star}
                      </span>
                      <div className="flex-1 h-2 bg-slate-200 dark:bg-[#334155] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#FF6B00] rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono-num w-6 text-end text-slate-500 dark:text-slate-400">
                        {count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {!isSelf && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (isGuest) {
                      onRequireAuth?.(
                        'login',
                        tx(
                          'سجّل الدخول أو أنشئ حساباً لإضافة تقييم ومراجعة للبائع.',
                          'Connectez-vous pour évaluer ce vendeur.'
                        )
                      );
                      return;
                    }
                    setShowReviewForm(!showReviewForm);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors cursor-pointer"
                >
                  {showReviewForm
                    ? tx('إخفاء نموذج التقييم', 'Masquer l’avis')
                    : tx('إتمام الشراء وتقييم البائع', 'Évaluer le vendeur')}
                </button>
              </div>
            )}
          </div>

          {submittedNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {tx(
                  'تم نشر تقييمك ومراجعتك بنجاح في صفحة البائع.',
                  'Votre avis a été publié sur le profil du vendeur.'
                )}
              </span>
            </div>
          )}

          {/* نموذج إضافة تقييم ومراجعة */}
          {showReviewForm && !isSelf && (
            <form
              onSubmit={handleSubmitReview}
              className="border border-slate-200 dark:border-[#334155] rounded-xl p-4 space-y-4 bg-white dark:bg-[#1E293B]"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tx('تأكيد التعامل وترك مراجعة للبائع', 'Confirmer l’achat et laisser un avis')}
                </h3>
                {adContext?.adTitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {tx('بخصوص الإعلان:', 'Concernant :')} {adContext.adTitle}
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={purchaseConfirmed}
                  onChange={(e) => setPurchaseConfirmed(e.target.checked)}
                  className="rounded border-slate-300 dark:border-[#334155] accent-[#005CE6] dark:accent-[#38BDF8]"
                />
                <span>
                  {tx(
                    'أؤكد إتمام عملية الشراء أو المبادلة مع هذا البائع',
                    'Je confirme avoir conclu cet achat ou troc avec ce vendeur'
                  )}
                </span>
              </label>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  {tx('اختر التقييم بالنجوم', 'Note en étoiles')}
                </span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      aria-label={`${star} ${tx('نجوم', 'étoiles')}`}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-6 h-6 transition-colors ${
                          star <= rating
                            ? 'fill-amber-500 text-amber-500'
                            : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300 ms-2 font-mono-num">
                    {rating} / 5
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  {tx('تعليقك حول تجربة الشراء أو التواصل', 'Votre commentaire sur la transaction')}
                </label>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={tx(
                    'اكتب تجربتك بكل أمانة لمساعدة باقي المشترين...',
                    'Partagez votre expérience honnêtement pour aider les acheteurs...'
                  )}
                  maxLength={600}
                  required
                  className="w-full px-3 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300 text-xs font-semibold">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? tx('جاري النشر...', 'Publication...')
                  : tx('نشر التقييم والمراجعة', 'Publier l’avis')}
              </button>
            </form>
          )}

          {/* قائمة المراجعات */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              {tx('مراجعات المشترين', 'Avis des acheteurs')} ({sellerReviews.length})
            </h3>
            {sellerReviews.length === 0 ? (
              <div className="p-6 rounded-xl border border-slate-200 dark:border-[#334155] text-center text-sm text-slate-500 dark:text-slate-400">
                {tx(
                  'لا توجد مراجعات مسجلة لهذا البائع بعد. كن أول من يقيّمه بعد التعامل!',
                  'Aucun avis pour ce vendeur pour le moment. Soyez le premier à l’évaluer !'
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                {sellerReviews.map((rev) => {
                  const dateLabel = formatLocaleDate(rev.createdAt, lang);

                  return (
                    <div key={rev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {rev.buyerName}
                          </span>
                          {rev.purchaseVerified && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600"
                              >
                                ·
                              </span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                {tx('تعامل مؤكد', 'Achat vérifié')}
                              </span>
                            </>
                          )}
                        </div>
                        <span className="text-xs text-slate-400 dark:text-slate-500 font-mono-num">
                          {dateLabel}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`w-3.5 h-3.5 ${
                              n <= rev.rating
                                ? 'fill-amber-500 text-amber-500'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        ))}
                      </div>

                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {rev.comment}
                      </p>
                      {rev.adTitle && (
                        <p className="text-xs text-slate-400 dark:text-slate-500">
                          {tx('الإعلان:', 'Annonce :')} {rev.adTitle}
                        </p>
                      )}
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
};
