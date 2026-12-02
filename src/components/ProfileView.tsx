import React, { useEffect, useMemo, useRef, useState } from 'react';
import { signOut } from 'firebase/auth';
import { deleteField, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ArrowLeftRight,
  Camera,
  Check,
  Heart,
  ImagePlus,
  Lock,
  LogOut,
  Pencil,
  Settings,
  Shield,
  Star,
  Trash2,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  compressAvatarToDataUrl,
  formatMru,
} from '../constants/marketplace';
import { getSavedAccounts } from '../lib/accountSwitcher';
import { resolveCompanionDisplayName } from '../lib/ecosystem';
import type {
  AdEngagement,
  EcosystemConfig,
  EcosystemUserLink,
  IncomingEcosystemHandoff,
  MarketplaceAd,
  SearchSignal,
  SellerReview,
  UserProfile,
} from '../types/marketplace';
import { PWAInstallButton } from './PWAInstallButton';
import { BlueVerifiedBadge } from './BlueVerifiedBadge';
import { SellerPerformanceSection } from './SellerPerformanceSection';
import { UserAvatar } from './UserAvatar';
import { AccountSwitcherModal } from './AccountSwitcherModal';
import { AccountsCenterCard } from './AccountsCenterCard';
import { useAppSettings } from '../contexts/AppSettingsContext';
import {
  formatLocaleDate,
  translateAdStatus,
  translateCategory,
  translateCondition,
} from '../i18n/translations';

interface ProfileViewProps {
  profile: UserProfile;
  userAds: MarketplaceAd[];
  sellerReviews: SellerReview[];
  adEngagements: AdEngagement[];
  searchSignals: SearchSignal[];
  isVerifiedBlue?: boolean;
  isOwner: boolean;
  favoritesCount: number;
  ecosystemConfig?: EcosystemConfig | null;
  ecosystemLink?: EcosystemUserLink | null;
  incomingHandoff?: IncomingEcosystemHandoff | null;
  onGoFavorites: () => void;
  onGoPublish: () => void;
  onGoSettings: () => void;
  onGoConsole: () => void;
  onSwitchToRegister: () => void;
  onOpenCompanionSwitcher?: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  userAds,
  sellerReviews,
  adEngagements,
  searchSignals,
  isVerifiedBlue = false,
  isOwner,
  favoritesCount,
  ecosystemConfig = null,
  ecosystemLink = null,
  incomingHandoff = null,
  onGoFavorites,
  onGoPublish,
  onGoSettings,
  onGoConsole,
  onSwitchToRegister,
  onOpenCompanionSwitcher,
}) => {
  const { lang, tx } = useAppSettings();

  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [savedAccountsCount, setSavedAccountsCount] = useState(() => getSavedAccounts().length);

  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setSavedAccountsCount(getSavedAccounts().length);
  }, [profile.uid, profile.displayName, profile.avatarUrl]);

  const ratingStats = useMemo(() => {
    if (sellerReviews.length === 0) return { avg: 0, count: 0 };
    const sum = sellerReviews.reduce((acc, r) => acc + r.rating, 0);
    return {
      avg: Number((sum / sellerReviews.length).toFixed(1)),
      count: sellerReviews.length,
    };
  }, [sellerReviews]);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg(tx('يرجى اختيار ملف صورة صالح.', 'Veuillez choisir une image valide.'));
      return;
    }

    setErrorMsg(null);
    setAvatarNotice(null);
    setAvatarBusy(true);

    const userPath = `users/${profile.uid}`;
    try {
      const compressedAvatar = await compressAvatarToDataUrl(file);
      await updateDoc(doc(db, 'users', profile.uid), {
        avatarUrl: compressedAvatar,
        updatedAt: serverTimestamp(),
      });

      await setDoc(
        doc(db, 'sellers', profile.uid),
        {
          uid: profile.uid,
          displayName: profile.displayName,
          wilaya: 'وضع خاص',
          city: 'موقع محمي',
          avatarUrl: compressedAvatar,
          isPublic: true,
          locationPrivate: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setAvatarNotice(
        tx('تم تحديث صورة البروفايل بنجاح.', 'Photo de profil mise à jour avec succès.')
      );
      setTimeout(() => setAvatarNotice(null), 2600);
    } catch (err) {
      if (err instanceof Error && !err.message.includes('operationType')) {
        setErrorMsg(err.message);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!profile.avatarUrl || avatarBusy) return;
    setErrorMsg(null);
    setAvatarNotice(null);
    setAvatarBusy(true);

    const userPath = `users/${profile.uid}`;
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        avatarUrl: deleteField(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(
        doc(db, 'sellers', profile.uid),
        {
          uid: profile.uid,
          displayName: profile.displayName,
          wilaya: 'وضع خاص',
          city: 'موقع محمي',
          avatarUrl: deleteField(),
          isPublic: true,
          locationPrivate: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setAvatarNotice(
        tx('تمت إزالة صورة البروفايل.', 'Photo de profil supprimée.')
      );
      setTimeout(() => setAvatarNotice(null), 2400);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(false);

    const trimmedName = displayName.trim();
    if (trimmedName.length < 1 || trimmedName.length > 80) {
      setErrorMsg(tx('أدخل اسماً صالحاً.', 'Veuillez saisir un nom valide.'));
      return;
    }

    setSaving(true);
    const userPath = `users/${profile.uid}`;
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        displayName: trimmedName,
        wilaya: 'وضع خاص',
        city: 'موقع محمي',
        updatedAt: serverTimestamp(),
      });

      await setDoc(
        doc(db, 'sellers', profile.uid),
        {
          uid: profile.uid,
          displayName: trimmedName,
          wilaya: 'وضع خاص',
          city: 'موقع محمي',
          ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
          isPublic: true,
          locationPrivate: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setEditing(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  const showBlueBadge = isVerifiedBlue || isOwner;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* شريط تبديل الحساب في أعلى صفحة حسابي */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 transition-colors">
        <div className="flex items-center gap-3 min-w-0">
          <UserAvatar
            src={profile.avatarUrl}
            name={profile.displayName}
            size="sm"
          />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
              {profile.displayName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
              <span className="font-mono-num" dir="ltr">
                {profile.phone ? `+222 ${profile.phone}` : tx('حساب جوجل', 'Compte Google')}
              </span>
              {savedAccountsCount > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#EA580C] dark:text-[#FB923C]">
                    {tx(
                      `${savedAccountsCount} حسابات على الجهاز`,
                      `${savedAccountsCount} comptes sur l’appareil`
                    )}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenCompanionSwitcher && ecosystemConfig?.enabled !== false && (() => {
            const mauriName = resolveCompanionDisplayName({
              ecosystemLink,
              incomingHandoff,
              ecosystemConfig,
            });
            return (
              <button
                type="button"
                onClick={onOpenCompanionSwitcher}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#EA580C] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>
                  {ecosystemLink || incomingHandoff
                    ? tx(`${mauriName} · مربوط ✓`, `${mauriName} · Lié ✓`)
                    : tx(`ربط بـ ${mauriName}`, `Lier à ${mauriName}`)}
                </span>
              </button>
            );
          })()}
          <button
            type="button"
            onClick={() => {
              setSavedAccountsCount(getSavedAccounts().length);
              setSwitcherOpen(true);
            }}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{tx('تبديل الحساب', 'Changer de compte')}</span>
          </button>
        </div>
      </div>

      {/* بطاقة الملف الشخصي */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 transition-colors">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-[#1E293B]">
          <div className="flex items-start gap-4 min-w-0">
            {/* صورة البروفايل مع زر اختيار أو تصوير صورة */}
            <div className="relative shrink-0">
              <UserAvatar
                src={profile.avatarUrl}
                name={profile.displayName}
                size="xl"
              />
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => avatarFileInputRef.current?.click()}
                aria-label={
                  profile.avatarUrl
                    ? tx('تغيير صورة البروفايل', 'Changer la photo de profil')
                    : tx('إضافة صورة بروفايل', 'Ajouter une photo de profil')
                }
                title={
                  profile.avatarUrl
                    ? tx('تغيير صورة البروفايل', 'Changer la photo de profil')
                    : tx('إضافة صورة بروفايل', 'Ajouter une photo de profil')
                }
                className="absolute -bottom-1 -end-1 w-8 h-8 rounded-full bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 border-2 border-white dark:border-[#111827] flex items-center justify-center shadow-xs hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>

              <input
                ref={avatarFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarSelected}
                className="hidden"
              />
              <input
                ref={avatarCameraInputRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handleAvatarSelected}
                className="hidden"
              />
            </div>

            <div className="min-w-0">
              <div
                className={`flex items-center gap-2 text-xs font-semibold mb-1 ${
                  isOwner
                    ? 'text-[#005CE6] dark:text-[#38BDF8]'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>
                  {isOwner
                    ? tx(
                        'حساب مالك تطبيق سوقك · صفحة موثقة ومعتمدة',
                        'Compte propriétaire Soukak · Page certifiée et approuvée'
                      )
                    : tx('حساب مفعل ومحمي', 'Compte vérifié et protégé')}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                  {profile.displayName}
                </h1>
                {showBlueBadge && <BlueVerifiedBadge size="md" withLabel />}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-400 mt-1">
                {profile.phone ? (
                  <span className="font-mono-num font-bold text-slate-900 dark:text-[#F8FAFC]" dir="ltr">
                    +222 {profile.phone}
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {tx('حساب Google (بدون رقم هاتف بعد)', 'Compte Google (sans numéro)')}
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {tx(
                      'الموقع في الوضع الخاص · محمي ومخفي عن الجميع',
                      'Localisation en mode privé · Masquée au public'
                    )}
                  </span>
                </span>
              </div>

              {/* أزرار سريعة لإضافة/تغيير أو إزالة صورة البروفايل */}
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => avatarFileInputRef.current?.click()}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#334155] bg-[#F6F8FC] dark:bg-[#1E293B] text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#005CE6] dark:text-[#38BDF8]" />
                  <span>
                    {avatarBusy
                      ? tx('جاري حفظ الصورة...', 'Enregistrement...')
                      : profile.avatarUrl
                        ? tx('تغيير صورة البروفايل', 'Changer la photo')
                        : tx('إضافة صورة بروفايل', 'Ajouter une photo')}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => avatarCameraInputRef.current?.click()}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#1E293B] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{tx('التقاط صورة', 'Prendre une photo')}</span>
                </button>

                {profile.avatarUrl && (
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={handleRemoveAvatar}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-950/60 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tx('إزالة الصورة', 'Supprimer')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onGoSettings}
              className="px-3.5 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{tx('الإعدادات', 'Paramètres')}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing(!editing)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#334155] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B] flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{editing ? tx('إلغاء', 'Annuler') : tx('تعديل البيانات', 'Modifier')}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs font-bold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/80 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{tx('خروج', 'Déconnexion')}</span>
            </button>
          </div>
        </div>

        {(savedNotice || avatarNotice) && (
          <div className="mt-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>
              {avatarNotice || tx('تم تحديث بيانات حسابك بنجاح.', 'Profil mis à jour avec succès.')}
            </span>
          </div>
        )}

        {errorMsg && !editing && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {editing && (
          <form
            onSubmit={handleSaveProfile}
            className="mt-5 space-y-4 pb-5 border-b border-slate-100 dark:border-[#1E293B]"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {tx('رقم الهاتف', 'Téléphone')}
                  </label>
                  <button
                    type="button"
                    onClick={onGoSettings}
                    className="text-[11px] font-bold text-[#EA580C] dark:text-[#FB923C] hover:underline cursor-pointer"
                  >
                    {tx('تغيير من الإعدادات', 'Changer dans Paramètres')}
                  </button>
                </div>
                <input
                  type="tel"
                  dir="ltr"
                  value={profile.phone || tx('بدون رقم بعد', 'Aucun numéro')}
                  readOnly
                  disabled
                  className="w-full px-3 py-2.5 bg-slate-100 dark:bg-[#0F172A] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-[#334155] rounded-xl text-sm font-mono-num text-left cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tx('الاسم أو اسم المتجر', 'Nom ou boutique')}
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={80}
                  required
                  className="w-full px-3 py-2.5 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>
              <div className="sm:col-span-2 p-3 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-300 font-medium">
                <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>
                  {tx(
                    'الوضع الخاص للموقع مفعّل دائماً: تم حذف خانات المدن والولايات لحماية خصوصيتك.',
                    'Mode privé activé en permanence : les villes et wilayas sont désactivées pour votre confidentialité.'
                  )}
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300 text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer"
            >
              {saving ? tx('جاري الحفظ...', 'Enregistrement...') : tx('حفظ التعديلات', 'Enregistrer')}
            </button>
          </form>
        )}

        {/* ملخص الوضع المجاني */}
        <div className="pt-5">
          <div className="p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155]">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {tx('وضع التطبيق والعضوية', 'Statut et abonnement')}
            </div>
            <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">
              {tx('مجاني بالكامل 100%', '100% Gratuit')}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tx(
                'جميع ميزات النشر والتصفح والتواصل عبر واتساب والهاتف مجانية بالكامل',
                'Publication, navigation et contact WhatsApp/téléphone gratuits'
              )}
            </p>
          </div>
        </div>

        {/* اختصار قائمة الإعلانات المفضلة الخاصة */}
        <div className="mt-4 p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
              <Heart className="w-5 h-5 fill-red-600 dark:fill-red-400" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                {tx(
                  `الإعلانات المفضلة الخاصة بك (${favoritesCount})`,
                  `Vos annonces favorites (${favoritesCount})`
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'اعرض جميع الإعلانات التي قمت بحفظها بأيقونة القلب',
                  'Retrouvez toutes les annonces enregistrées'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoFavorites}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#263348] shrink-0 cursor-pointer"
          >
            {tx('فتح المفضلة', 'Ouvrir')}
          </button>
        </div>
        {/* اختصار الإعدادات (رقم الهاتف، الأمان، اللغة، المظهر، إزالة الحساب) */}
        <div className="mt-4 p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FF6B00] text-white flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                {tx('إعدادات الحساب والتطبيق', 'Paramètres du compte et de l’application')}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'تغيير رقم الهاتف، الأمان وكلمة المرور، لغة التطبيق، المظهر، أو إزالة الحساب',
                  'Numéro de téléphone, sécurité, langue, apparence ou suppression du compte'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoSettings}
            className="px-3.5 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] shrink-0 cursor-pointer"
          >
            {tx('فتح الإعدادات', 'Ouvrir les paramètres')}
          </button>
        </div>
      </section>

      {/* قسم أدائي - رسوم بيانية لمشاهدات وتفاعلات الإعلانات عبر Recharts */}
      <SellerPerformanceSection
        userAds={userAds}
        adEngagements={adEngagements}
        sellerReviews={sellerReviews}
        searchSignals={searchSignals}
        onGoPublish={onGoPublish}
      />

      {/* تقييم البائع والمراجعات في الصفحة الشخصية */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 space-y-4 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1E293B]">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
              {tx('تقييم البائع ومراجعات المشترين', 'Note du vendeur et avis clients')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                'يظهر متوسط تقييمك وتعليقات المشترين في صفحة ملفك أمام زوار سوقك',
                'Votre note moyenne et les avis apparaissent sur votre profil vendeur'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] rounded-xl px-4 py-2">
            <Star className="w-5 h-5 fill-amber-500 text-amber-500" />
            <span className="text-lg font-bold font-mono-num text-[#0A2E6E] dark:text-[#38BDF8]">
              {ratingStats.count > 0 ? ratingStats.avg.toFixed(1) : '—'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
              ({ratingStats.count} {tx('مراجعة', 'avis')})
            </span>
          </div>
        </div>

        {sellerReviews.length === 0 ? (
          <div className="p-6 rounded-xl border border-slate-200 dark:border-[#334155] text-center text-sm text-slate-500 dark:text-slate-400">
            {tx(
              'لا توجد مراجعات من المشترين على حسابك حتى الآن. عند إتمام المبيعات سيتمكن المشترون من تقييم تجربتهم معك.',
              'Aucun avis reçu pour le moment. Les acheteurs pourront vous noter après leurs achats.'
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E293B]">
            {sellerReviews.map((rev) => {
              const dateLabel = formatLocaleDate(rev.createdAt, lang);
              return (
                <div key={rev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {rev.buyerName}
                    </span>
                    <span className="text-slate-400 font-mono-num">{dateLabel}</span>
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
                    <p className="text-xs text-slate-400">
                      {tx('الإعلان:', 'Annonce :')} {rev.adTitle}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* إعلانات المستخدم الخاصة */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 transition-colors">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
            {tx(`إعلاناتي المنشورة (${userAds.length})`, `Mes annonces (${userAds.length})`)}
          </h2>
          <button
            type="button"
            onClick={onGoPublish}
            className="text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline cursor-pointer"
          >
            {tx('+ نشر إعلان جديد', '+ Publier une annonce')}
          </button>
        </div>

        {userAds.length === 0 ? (
          <div className="p-6 rounded-xl border border-slate-200 dark:border-[#334155] text-center text-sm text-slate-500 dark:text-slate-400">
            {tx(
              'لم تنشر أي إعلان بعد. أضف إعلانك الأول الآن مجاناً.',
              'Vous n’avez pas encore publié d’annonce. Ajoutez la première gratuitement.'
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E293B]">
            {userAds.map((ad) => (
              <div key={ad.id} className="py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                    {ad.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 flex-wrap">
                    <span>{translateCategory(ad.category, lang)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{translateCondition(ad.condition || 'مستعمل', lang)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-[#EA580C] dark:text-[#FB923C] font-semibold">
                      {formatMru(ad.price)} MRU
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{translateAdStatus(ad.status, lang)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* مركز الحسابات والربط مع التطبيق الشقيق (مثل ميتا) */}
      <AccountsCenterCard
        profile={profile}
        ecosystemConfig={ecosystemConfig}
        ecosystemLink={ecosystemLink}
        incomingHandoff={incomingHandoff}
        isOwner={isOwner}
        onGoConsole={onGoConsole}
      />

      {/* بوابة المالك الحصرية - لا تظهر للمستخدمين العاديين */}
      {isOwner && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 transition-colors">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
              {tx('لوحة تحكم المالك وتثبيت التطبيق', 'Console propriétaire et installation')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                'دخول سريع لإدارة التطبيق والبلاغات وطلبات الاسترجاع أو تثبيت سوقك كتطبيق على هاتفك',
                'Accès rapide aux signalements, demandes de récupération et statistiques'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PWAInstallButton variant="subtle" showFallbackHint />
            <button
              type="button"
              onClick={onGoConsole}
              className="px-4 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors shrink-0 cursor-pointer"
            >
              {tx('فتح لوحة المالك', 'Ouvrir la console')}
            </button>
          </div>
        </section>
      )}

      <AccountSwitcherModal
        open={switcherOpen}
        currentProfile={profile}
        onClose={() => setSwitcherOpen(false)}
        onCreateNewAccount={onSwitchToRegister}
      />
    </div>
  );
};
