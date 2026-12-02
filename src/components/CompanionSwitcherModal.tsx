import React, { useEffect, useState } from 'react';
import { linkWithPopup, signInWithPopup } from 'firebase/auth';
import { deleteDoc, doc } from 'firebase/firestore';
import {
  ArrowLeftRight,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  LogIn,
  MessagesSquare,
  Phone,
  Settings,
  ShieldCheck,
  Unlink,
  UserCheck,
  X,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildOutgoingCompanionUrl,
  buildSynchronousCompanionUrl,
  DEFAULT_ECOSYSTEM_CONFIG,
  getStoredCompanionName,
  isRunningInIframe,
  linkCompanionAccountInFirestore,
  resolveCompanionDisplayName,
  resolveCompanionTargetUrl,
  sanitizeAppId,
  sanitizeHttpUrl,
} from '../lib/ecosystem';
import { cleanPhoneInput, isValidMauritanianPhone } from '../constants/marketplace';
import { useAppSettings } from '../contexts/AppSettingsContext';
import type {
  EcosystemConfig,
  EcosystemUserLink,
  IncomingEcosystemHandoff,
  UserProfile,
} from '../types/marketplace';

interface CompanionSwitcherModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  ecosystemConfig?: EcosystemConfig | null;
  ecosystemLink?: EcosystemUserLink | null;
  incomingHandoff?: IncomingEcosystemHandoff | null;
  isOwner?: boolean;
  onOpenConsole?: () => void;
  onRequireAuth?: (mode: 'login' | 'register', reason?: string) => void;
  onCompanionConfigUpdated?: () => void;
}

const GoogleMiniIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const CompanionSwitcherModal: React.FC<CompanionSwitcherModalProps> = ({
  open,
  onClose,
  profile,
  ecosystemConfig = null,
  ecosystemLink = null,
  incomingHandoff = null,
  isOwner = false,
  onOpenConsole,
  onRequireAuth,
  onCompanionConfigUpdated,
}) => {
  const { tx } = useAppSettings();

  const resolvedAppId = sanitizeAppId(
    ecosystemLink?.companionAppId ||
      incomingHandoff?.sourceAppId ||
      ecosystemConfig?.companionAppId ||
      DEFAULT_ECOSYSTEM_CONFIG.companionAppId
  );

  const resolvedAppName = resolveCompanionDisplayName({
    ecosystemLink,
    incomingHandoff,
    ecosystemConfig,
  });

  const resolvedUrl = resolveCompanionTargetUrl({
    ecosystemLink,
    incomingHandoff,
    ecosystemConfig,
  });

  const effectiveUrl = sanitizeHttpUrl(resolvedUrl);
  const inIframe = isRunningInIframe();
  const isLinked = Boolean(profile && (ecosystemLink || incomingHandoff));

  const [mauriHandle, setMauriHandle] = useState('');
  const [mauriPhone, setMauriPhone] = useState('');
  const [syncProfile, setSyncProfile] = useState(ecosystemLink?.syncProfile ?? true);
  const [showSwitchAccountForm, setShowSwitchAccountForm] = useState(false);
  const [busyMode, setBusyMode] = useState<'google' | 'account' | 'unlink' | null>(null);
  const [preparedLaunchUrl, setPreparedLaunchUrl] = useState<string>('');
  const [preparingToken, setPreparingToken] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setMauriHandle(
      ecosystemLink?.companionDisplayName ||
        incomingHandoff?.displayName ||
        profile?.displayName ||
        ''
    );
    setMauriPhone(profile?.phone || incomingHandoff?.phone || '');
    setSyncProfile(ecosystemLink?.syncProfile ?? true);
    setShowSwitchAccountForm(false);
    setStatusMsg(null);
  }, [
    open,
    profile?.uid,
    profile?.displayName,
    profile?.phone,
    ecosystemLink?.companionDisplayName,
    ecosystemLink?.syncProfile,
    incomingHandoff?.displayName,
    incomingHandoff?.phone,
  ]);

  useEffect(() => {
    if (!open || !effectiveUrl) {
      setPreparedLaunchUrl('');
      return;
    }

    let cancelled = false;
    const syncFallback = buildSynchronousCompanionUrl({
      targetUrl: effectiveUrl,
      uid: profile?.uid,
      displayName: profile?.displayName,
      phone: profile?.phone,
      companionUid: ecosystemLink?.companionUid || incomingHandoff?.companionUid,
    });
    setPreparedLaunchUrl(syncFallback);

    if (profile?.uid) {
      setPreparingToken(true);
      void buildOutgoingCompanionUrl({
        targetUrl: effectiveUrl,
        targetAppId: resolvedAppId,
        uid: profile.uid,
        displayName: profile.displayName,
        phone: profile.phone,
        email: auth.currentUser?.email || undefined,
        companionUid: ecosystemLink?.companionUid || incomingHandoff?.companionUid,
      })
        .then((signed) => {
          if (!cancelled && signed) {
            setPreparedLaunchUrl(signed);
          }
        })
        .finally(() => {
          if (!cancelled) setPreparingToken(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    open,
    effectiveUrl,
    resolvedAppId,
    profile?.uid,
    profile?.displayName,
    profile?.phone,
    ecosystemLink?.companionUid,
    incomingHandoff?.companionUid,
  ]);

  if (!open) return null;

  const handleGoogleSignInOrLink = async () => {
    setStatusMsg(null);
    setBusyMode('google');
    try {
      if (!profile) {
        await signInWithPopup(auth, googleProvider);
        onClose();
        return;
      }

      const currentUser = auth.currentUser;
      if (!currentUser) {
        setStatusMsg({
          type: 'err',
          text: tx('يرجى تسجيل الدخول أولاً.', 'Veuillez vous connecter d’abord.'),
        });
        return;
      }

      const alreadyHasGoogle = currentUser.providerData.some((p) => p.providerId === 'google.com');
      let googleDisplayName = currentUser.displayName || profile.displayName;
      let googleUid = currentUser.uid;

      if (!alreadyHasGoogle) {
        try {
          const cred = await linkWithPopup(currentUser, googleProvider);
          googleDisplayName = cred.user.displayName || googleDisplayName;
          googleUid = cred.user.uid;
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code || '';
          if (code === 'auth/credential-already-in-use') {
            setStatusMsg({
              type: 'err',
              text: tx(
                'حساب Google هذا مرتبط بحساب آخر. جرّب ربط حساب موري لايب باسم المستخدم ورقم الهاتف أدناه.',
                'Ce compte Google est déjà utilisé. Utilisez la connexion par nom/téléphone ci-dessous.'
              ),
            });
            return;
          }
          if (code === 'auth/popup-closed-by-user') {
            return;
          }
          throw err;
        }
      }

      await linkCompanionAccountInFirestore({
        uid: profile.uid,
        companionAppId: resolvedAppId,
        companionAppName: resolvedAppName,
        companionAppUrl: effectiveUrl,
        companionUid: ecosystemLink?.companionUid || `ml_google_${googleUid.slice(0, 24)}`,
        companionDisplayName: googleDisplayName,
        linkedVia: 'google_sso',
        syncProfile: true,
      });

      setShowSwitchAccountForm(false);
      onCompanionConfigUpdated?.();
      setStatusMsg({
        type: 'ok',
        text: tx(
          `تم ربط حسابك في سوقك بحساب ${resolvedAppName} عبر Google بنجاح كما في مركز حسابات ميتا.`,
          `Votre compte Soukak est maintenant lié à ${resolvedAppName} via Google.`
        ),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('operationType')) return;
      setStatusMsg({
        type: 'err',
        text: tx(
          'تعذر إتمام الربط عبر Google. حاول مرة أخرى أو استخدم تسجيل الدخول بحساب موري لايب.',
          'Impossible de finaliser la liaison Google. Réessayez ou utilisez vos identifiants Mauri Live.'
        ),
      });
    } finally {
      setBusyMode(null);
    }
  };

  const handleLinkMauriLiveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setStatusMsg(null);

    const cleanHandle = mauriHandle.trim().slice(0, 80);
    if (cleanHandle.length < 2) {
      setStatusMsg({
        type: 'err',
        text: tx(
          'أدخل اسم المستخدم أو معرّف حسابك في موري لايب (حرفين على الأقل).',
          'Saisissez votre nom d’utilisateur Mauri Live (au moins 2 caractères).'
        ),
      });
      return;
    }

    const cleanPhone = cleanPhoneInput(mauriPhone || profile.phone);
    if (mauriPhone.trim() && !isValidMauritanianPhone(cleanPhone)) {
      setStatusMsg({
        type: 'err',
        text: tx(
          'أدخل رقم هاتف موريتاني صحيح من 8 أرقام يبدأ بـ 2 أو 3 أو 4.',
          'Saisissez un numéro mauritanien valide à 8 chiffres (2, 3 ou 4).'
        ),
      });
      return;
    }

    setBusyMode('account');
    const path = `ecosystemLinks/${profile.uid}`;
    try {
      const generatedCompanionId =
        ecosystemLink?.companionUid ||
        incomingHandoff?.companionUid ||
        `ml_${cleanPhone || profile.uid.slice(0, 16)}`;

      await linkCompanionAccountInFirestore({
        uid: profile.uid,
        companionAppId: resolvedAppId,
        companionAppName: resolvedAppName,
        companionAppUrl: effectiveUrl,
        companionUid: generatedCompanionId,
        companionDisplayName: cleanHandle,
        linkedVia: incomingHandoff ? 'handoff' : 'manual',
        syncProfile,
      });

      setShowSwitchAccountForm(false);
      onCompanionConfigUpdated?.();
      setStatusMsg({
        type: 'ok',
        text: tx(
          `تم تسجيل الدخول وربط حساب "${cleanHandle}" في ${resolvedAppName} بحسابك في سوقك بنجاح.`,
          `Compte "${cleanHandle}" sur ${resolvedAppName} lié avec succès à Soukak.`
        ),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyMode(null);
    }
  };

  const handleToggleSync = async () => {
    if (!profile) return;
    const nextSync = !syncProfile;
    setSyncProfile(nextSync);
    try {
      await linkCompanionAccountInFirestore({
        uid: profile.uid,
        companionAppId: resolvedAppId,
        companionAppName: resolvedAppName,
        companionAppUrl: effectiveUrl,
        companionUid: ecosystemLink?.companionUid || incomingHandoff?.companionUid,
        companionDisplayName:
          ecosystemLink?.companionDisplayName ||
          incomingHandoff?.displayName ||
          profile.displayName,
        linkedVia: ecosystemLink?.linkedVia || (incomingHandoff ? 'handoff' : 'manual'),
        syncProfile: nextSync,
      });
    } catch {
      setSyncProfile(!nextSync);
    }
  };

  const handleUnlink = async () => {
    if (!profile || !ecosystemLink) return;
    setBusyMode('unlink');
    setStatusMsg(null);
    const path = `ecosystemLinks/${profile.uid}`;
    try {
      await deleteDoc(doc(db, 'ecosystemLinks', profile.uid));
      setShowSwitchAccountForm(false);
      onCompanionConfigUpdated?.();
      setStatusMsg({
        type: 'ok',
        text: tx(
          `تم فك ربط حساب ${resolvedAppName} من مركز الحسابات.`,
          `Le compte ${resolvedAppName} a été dissocié du Centre de comptes.`
        ),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tx(`مركز الحسابات · ربط سوقك بـ ${resolvedAppName}`, 'Centre de comptes')}
        className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0A2E6E] dark:bg-[#0F172A] text-white flex items-center justify-between gap-3 border-b border-blue-950/20 dark:border-[#293548]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4 text-[#FF9E44]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {tx(`مركز الحسابات · ربط ${resolvedAppName}`, `Centre de comptes · ${resolvedAppName}`)}
              </h2>
              <p className="text-[11px] text-blue-100 truncate">
                {tx(
                  `ربط موحّد بين سوقك و${resolvedAppName} كما في واتساب وفيسبوك وإنستغرام`,
                  `Liaison unifiée entre Soukak et ${resolvedAppName} (style Meta)`
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tx('إغلاق', 'Fermer')}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* البطاقة المرئية لربط الحسابين (نمط مركز حسابات ميتا) */}
          <div className="p-4 rounded-2xl bg-[#F6F8FC] dark:bg-[#0B1120]/70 border border-slate-200 dark:border-[#293548] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center shrink-0">
                <img
                  src="/assets/aistudio/IMG-20261120-WA1204_5c48e2e7.jpg"
                  alt={tx('سوقك', 'Soukak')}
                  className="w-11 h-11 rounded-xl object-cover border-2 border-white dark:border-[#111827]"
                />
                <span className="-mx-2 z-10 w-6 h-6 rounded-full bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center border-2 border-white dark:border-[#111827]">
                  <ArrowLeftRight className="w-3 h-3" />
                </span>
                <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#FF6B00] to-[#005CE6] text-white flex items-center justify-center border-2 border-white dark:border-[#111827]">
                  <MessagesSquare className="w-5 h-5" />
                </span>
              </div>

              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                  {tx('سوقك', 'Soukak')} ⇄ {resolvedAppName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {isLinked
                    ? `${ecosystemLink?.companionDisplayName || incomingHandoff?.displayName || profile?.displayName} · +222 ${profile?.phone}`
                    : profile
                      ? `${profile.displayName} · +222 ${profile.phone}`
                      : tx('سجّل الدخول لربط حسابك بين التطبيقين', 'Connectez-vous pour lier vos comptes')}
                </div>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold shrink-0 ${
                isLinked
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-[#1E293B] border-slate-200 dark:border-[#334155] text-slate-600 dark:text-slate-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isLinked ? tx('مربوط ✓', 'Lié ✓') : tx('غير مربوط', 'Non lié')}</span>
            </span>
          </div>

          {statusMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg.text}</span>
            </div>
          )}

          {/* حالة الضيف: شاشة اختيار تسجيل الدخول في سوقك أو موري لايب للربط */}
          {!profile ? (
            <div className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155]">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {tx(
                    `تسجيل الدخول والربط مع ${resolvedAppName}`,
                    `Connexion et liaison avec ${resolvedAppName}`
                  )}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tx(
                    `اختر طريقة تسجيل الدخول للمتابعة وربط حسابك تلقائياً بين سوقك و${resolvedAppName} تماماً مثل واتساب وإنستغرام وفيسبوك:`,
                    `Choisissez comment vous connecter pour lier automatiquement votre profil entre Soukak et ${resolvedAppName} :`
                  )}
                </p>
              </div>

              <button
                type="button"
                disabled={busyMode !== null}
                onClick={handleGoogleSignInOrLink}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-300 dark:border-[#334155] text-slate-900 dark:text-[#F8FAFC] text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#0F172A] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {busyMode === 'google' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#005CE6]" />
                ) : (
                  <GoogleMiniIcon />
                )}
                <span>
                  {tx(
                    `المتابعة عبر Google (ربط موحّد مع ${resolvedAppName})`,
                    `Continuer avec Google (liaison ${resolvedAppName})`
                  )}
                </span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequireAuth?.(
                      'login',
                      tx(
                        `سجّل دخولك الآن لربط حسابك في سوقك مع ${resolvedAppName}.`,
                        `Connectez-vous pour lier votre compte Soukak à ${resolvedAppName}.`
                      )
                    );
                  }}
                  className="min-h-[42px] px-4 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{tx('دخول بحساب سوقك', 'Connexion Soukak')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequireAuth?.(
                      'register',
                      tx(
                        `أنشئ حساباً مجانياً لربطه فوراً مع ${resolvedAppName}.`,
                        `Créez un compte pour le lier à ${resolvedAppName}.`
                      )
                    );
                  }}
                  className="min-h-[42px] px-4 py-2.5 rounded-xl bg-[#FF6B00] hover:bg-[#EA580C] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{tx('تسجيل حساب جديد للربط', 'Créer un compte lié')}</span>
                </button>
              </div>
            </div>
          ) : isLinked && !showSwitchAccountForm ? (
            /* حالة الحساب مربوط بالفعل */
            <div className="space-y-3.5">
              <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {tx(
                        `حسابك مربوط مع ${resolvedAppName} في مركز الحسابات`,
                        `Votre compte est lié à ${resolvedAppName}`
                      )}
                    </span>
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white dark:bg-[#111827] border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300">
                    {ecosystemLink?.linkedVia === 'google_sso'
                      ? 'Google SSO'
                      : incomingHandoff
                        ? tx('تعرّف تلقائي', 'Auto-détecté')
                        : tx('ربط موحّد', 'Compte lié')}
                  </span>
                </div>
                <p className="text-xs text-emerald-800/90 dark:text-emerald-200/90">
                  {tx('الحساب المربوط:', 'Compte lié :')}{' '}
                  <strong>
                    {ecosystemLink?.companionDisplayName ||
                      incomingHandoff?.displayName ||
                      profile.displayName}
                  </strong>
                </p>
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncProfile}
                  onChange={handleToggleSync}
                  className="rounded border-slate-300 dark:border-[#334155] accent-[#005CE6] dark:accent-[#38BDF8]"
                />
                <span>
                  {tx(
                    `تفعيل التعرّف التلقائي ومزامنة الاسم والهوية مع ${resolvedAppName}`,
                    `Synchroniser automatiquement votre profil avec ${resolvedAppName}`
                  )}
                </span>
              </label>

              {effectiveUrl && preparedLaunchUrl && (
                <a
                  href={preparedLaunchUrl}
                  target={inIframe ? '_blank' : '_self'}
                  rel="noopener noreferrer"
                  onClick={() => onClose()}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-sm font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center justify-center gap-2 transition-colors shadow-xs"
                >
                  {preparingToken ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <ExternalLink className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {tx(
                      `الدخول إلى ${resolvedAppName} بالحساب المربوط`,
                      `Accéder à ${resolvedAppName} avec ce compte`
                    )}
                  </span>
                </a>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSwitchAccountForm(true)}
                  className="text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline cursor-pointer"
                >
                  {tx(`تبديل حساب ${resolvedAppName} المربوط`, `Changer le compte ${resolvedAppName}`)}
                </button>

                {ecosystemLink && (
                  <button
                    type="button"
                    disabled={busyMode !== null}
                    onClick={handleUnlink}
                    className="text-xs font-bold text-red-600 dark:text-red-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>{tx('فك الربط', 'Dissocier')}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* حالة مسجّل دخول ويريد ربط حساب موري لايب: تسجيل الدخول والربط مباشرة (بدون رابط أو اسم تطبيق) */
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {tx(
                      `تسجيل الدخول في ${resolvedAppName} وربطه بسوقك`,
                      `Se connecter à ${resolvedAppName} et lier à Soukak`
                    )}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {tx(
                      `اربط حسابك في ${resolvedAppName} مع سوقك كما في واتساب مع إنستغرام وفيسبوك دون الحاجة لإعادة إدخال بياناتك مستقبلاً.`,
                      `Liez votre compte ${resolvedAppName} à Soukak comme WhatsApp avec Instagram et Facebook.`
                    )}
                  </p>
                </div>

                {/* خيار 1: Google SSO الموحّد */}
                <button
                  type="button"
                  disabled={busyMode !== null}
                  onClick={handleGoogleSignInOrLink}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-300 dark:border-[#334155] text-slate-900 dark:text-[#F8FAFC] text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#0F172A] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {busyMode === 'google' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#005CE6]" />
                  ) : (
                    <GoogleMiniIcon />
                  )}
                  <span>
                    {tx(
                      `الربط السريع والدخول إلى ${resolvedAppName} عبر Google`,
                      `Lier et accéder à ${resolvedAppName} via Google`
                    )}
                  </span>
                </button>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200 dark:border-[#334155]" />
                  </div>
                  <div className="relative flex justify-center text-[11px]">
                    <span className="bg-slate-50 dark:bg-[#1E293B] px-2.5 text-slate-500 dark:text-slate-400">
                      {tx(`أو تسجيل الدخول بحساب ${resolvedAppName}`, `Ou identifiants ${resolvedAppName}`)}
                    </span>
                  </div>
                </div>

                {/* خيار 2: اسم المستخدم / رقم الهاتف في موري لايب */}
                <form onSubmit={handleLinkMauriLiveCredentials} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {tx(`اسم حسابك في ${resolvedAppName}`, `Nom du compte ${resolvedAppName}`)}
                    </label>
                    <input
                      type="text"
                      value={mauriHandle}
                      onChange={(e) => setMauriHandle(e.target.value)}
                      placeholder={profile.displayName}
                      maxLength={80}
                      required
                      className="w-full px-3 py-2.5 bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {tx('رقم الهاتف المرتبط (موريتانيا)', 'Numéro de téléphone associé')}
                    </label>
                    <div className="flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden bg-white dark:bg-[#111827] focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8]">
                      <Phone className="w-4 h-4 text-slate-400 mx-2.5 shrink-0" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        dir="ltr"
                        value={mauriPhone}
                        onChange={(e) => setMauriPhone(cleanPhoneInput(e.target.value))}
                        placeholder="36123456"
                        maxLength={8}
                        className="w-full px-2 py-2.5 text-sm font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                      />
                      <span className="px-3 py-2.5 bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 text-xs font-mono-num border-r border-slate-200 dark:border-[#334155] select-none">
                        +222
                      </span>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncProfile}
                      onChange={(e) => setSyncProfile(e.target.checked)}
                      className="rounded border-slate-300 dark:border-[#334155] accent-[#005CE6] dark:accent-[#38BDF8]"
                    />
                    <span>
                      {tx('مزامنة بيانات البروفايل بين التطبيقين', 'Synchroniser le profil entre les deux apps')}
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={busyMode !== null}
                      className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {busyMode === 'account' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Link2 className="w-4 h-4" />
                      )}
                      <span>
                        {busyMode === 'account'
                          ? tx('جاري الربط...', 'Liaison en cours...')
                          : tx(`تسجيل الدخول وربط ${resolvedAppName}`, `Lier ${resolvedAppName}`)}
                      </span>
                    </button>

                    {isLinked && showSwitchAccountForm && (
                      <button
                        type="button"
                        onClick={() => setShowSwitchAccountForm(false)}
                        className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#334155] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#111827] cursor-pointer"
                      >
                        {tx('إلغاء', 'Annuler')}
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* اختصار للمالك فقط لضبط رابط الخادم الخارجي من لوحة التحكم */}
          {isOwner && onOpenConsole && (
            <div className="pt-2 border-t border-slate-100 dark:border-[#1E293B] flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {tx('إدارة المالك فقط:', 'Administration :')}
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenConsole();
                }}
                className="text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>{tx('ضبط رابط موري لايب وكود التكامل في لوحة المالك', 'Configurer Mauri Live (Console)')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
