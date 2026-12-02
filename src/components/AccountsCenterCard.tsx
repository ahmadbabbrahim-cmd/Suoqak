import React, { useEffect, useState } from 'react';
import { linkWithPopup } from 'firebase/auth';
import { deleteDoc, doc } from 'firebase/firestore';
import {
  ArrowLeftRight,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  MessagesSquare,
  Phone,
  ShieldCheck,
  Unlink,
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
} from '../lib/ecosystem';
import { cleanPhoneInput, isValidMauritanianPhone } from '../constants/marketplace';
import { useAppSettings } from '../contexts/AppSettingsContext';
import type {
  EcosystemConfig,
  EcosystemUserLink,
  IncomingEcosystemHandoff,
  UserProfile,
} from '../types/marketplace';

interface AccountsCenterCardProps {
  profile: UserProfile;
  ecosystemConfig?: EcosystemConfig | null;
  ecosystemLink?: EcosystemUserLink | null;
  incomingHandoff?: IncomingEcosystemHandoff | null;
  isOwner?: boolean;
  onGoConsole?: () => void;
}

export const AccountsCenterCard: React.FC<AccountsCenterCardProps> = ({
  profile,
  ecosystemConfig = null,
  ecosystemLink = null,
  incomingHandoff = null,
  isOwner = false,
  onGoConsole,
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
  const resolvedAppUrl = resolveCompanionTargetUrl({
    ecosystemLink,
    incomingHandoff,
    ecosystemConfig,
  });

  const [showLinkLogin, setShowLinkLogin] = useState(false);
  const [mauriHandle, setMauriHandle] = useState(
    ecosystemLink?.companionDisplayName || incomingHandoff?.displayName || profile.displayName
  );
  const [mauriPhone, setMauriPhone] = useState(profile.phone || '');
  const [syncProfile, setSyncProfile] = useState(ecosystemLink?.syncProfile ?? true);
  const [busy, setBusy] = useState<'save' | 'google' | 'unlink' | null>(null);
  const [preparedLaunchUrl, setPreparedLaunchUrl] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const inIframe = isRunningInIframe();

  useEffect(() => {
    setMauriHandle(
      ecosystemLink?.companionDisplayName || incomingHandoff?.displayName || profile.displayName
    );
    setMauriPhone(profile.phone || '');
    setSyncProfile(ecosystemLink?.syncProfile ?? true);
  }, [
    profile.displayName,
    profile.phone,
    ecosystemLink?.companionDisplayName,
    ecosystemLink?.syncProfile,
    incomingHandoff?.displayName,
  ]);

  useEffect(() => {
    if (!resolvedAppUrl) {
      setPreparedLaunchUrl('');
      return;
    }

    let cancelled = false;
    setPreparedLaunchUrl(
      buildSynchronousCompanionUrl({
        targetUrl: resolvedAppUrl,
        uid: profile.uid,
        displayName: profile.displayName,
        phone: profile.phone,
        companionUid: ecosystemLink?.companionUid || incomingHandoff?.companionUid,
      })
    );

    void buildOutgoingCompanionUrl({
      targetUrl: resolvedAppUrl,
      targetAppId: resolvedAppId,
      uid: profile.uid,
      displayName: profile.displayName,
      phone: profile.phone,
      email: auth.currentUser?.email || undefined,
      companionUid: ecosystemLink?.companionUid || incomingHandoff?.companionUid,
    }).then((signed) => {
      if (!cancelled && signed) {
        setPreparedLaunchUrl(signed);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    resolvedAppUrl,
    resolvedAppId,
    profile.uid,
    profile.displayName,
    profile.phone,
    ecosystemLink?.companionUid,
    incomingHandoff?.companionUid,
  ]);

  const isLinked = Boolean(ecosystemLink || incomingHandoff);

  const handleGoogleQuickLink = async () => {
    setStatusMsg(null);
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    setBusy('google');
    try {
      const hasGoogle = currentUser.providerData.some((p) => p.providerId === 'google.com');
      let googleName = currentUser.displayName || profile.displayName;
      if (!hasGoogle) {
        try {
          const cred = await linkWithPopup(currentUser, googleProvider);
          googleName = cred.user.displayName || googleName;
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code || '';
          if (code === 'auth/credential-already-in-use') {
            setStatusMsg({
              type: 'err',
              text: tx(
                'حساب Google هذا مرتبط بحساب آخر. اربط باسم الحساب ورقم الهاتف أدناه.',
                'Ce compte Google est déjà utilisé. Utilisez la liaison ci-dessous.'
              ),
            });
            setShowLinkLogin(true);
            return;
          }
          if (code === 'auth/popup-closed-by-user') return;
          throw err;
        }
      }

      await linkCompanionAccountInFirestore({
        uid: profile.uid,
        companionAppId: resolvedAppId,
        companionAppName: resolvedAppName,
        companionAppUrl: resolvedAppUrl,
        companionUid: ecosystemLink?.companionUid || `ml_google_${currentUser.uid.slice(0, 24)}`,
        companionDisplayName: googleName,
        linkedVia: 'google_sso',
        syncProfile: true,
      });

      setShowLinkLogin(false);
      setStatusMsg({
        type: 'ok',
        text: tx(
          `تم ربط سوقك بـ ${resolvedAppName} عبر Google بنجاح.`,
          `Soukak a été lié à ${resolvedAppName} via Google.`
        ),
      });
    } catch {
      setStatusMsg({
        type: 'err',
        text: tx('تعذر الربط عبر Google، حاول بالاسم ورقم الهاتف.', 'Échec de liaison Google.'),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const trimmedHandle = mauriHandle.trim().slice(0, 80);
    if (trimmedHandle.length < 2) {
      setStatusMsg({
        type: 'err',
        text: tx(
          `أدخل اسم حسابك في ${resolvedAppName} (حرفين على الأقل).`,
          `Saisissez un nom valide pour ${resolvedAppName}.`
        ),
      });
      return;
    }

    const cleanPhone = cleanPhoneInput(mauriPhone || profile.phone);
    if (mauriPhone.trim() && !isValidMauritanianPhone(cleanPhone)) {
      setStatusMsg({
        type: 'err',
        text: tx(
          'أدخل رقم هاتف موريتاني صحيح من 8 أرقام.',
          'Saisissez un numéro mauritanien valide à 8 chiffres.'
        ),
      });
      return;
    }

    setBusy('save');
    const path = `ecosystemLinks/${profile.uid}`;
    try {
      await linkCompanionAccountInFirestore({
        uid: profile.uid,
        companionAppId: resolvedAppId,
        companionAppName: resolvedAppName,
        companionAppUrl: resolvedAppUrl,
        companionUid:
          ecosystemLink?.companionUid ||
          incomingHandoff?.companionUid ||
          `ml_${cleanPhone || profile.uid.slice(0, 16)}`,
        companionDisplayName: trimmedHandle,
        linkedVia: ecosystemLink?.linkedVia || (incomingHandoff ? 'handoff' : 'manual'),
        syncProfile,
      });
      setShowLinkLogin(false);
      setStatusMsg({
        type: 'ok',
        text: tx(
          `تم ربط حساب "${trimmedHandle}" في ${resolvedAppName} بنجاح كما في مركز حسابات ميتا.`,
          `Compte "${trimmedHandle}" lié avec succès.`
        ),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusy(null);
    }
  };

  const handleToggleSync = async () => {
    const nextSync = !syncProfile;
    setSyncProfile(nextSync);
    setStatusMsg(null);
    try {
      await linkCompanionAccountInFirestore({
        uid: profile.uid,
        companionAppId: resolvedAppId,
        companionAppName: resolvedAppName,
        companionAppUrl: resolvedAppUrl,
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
    if (!ecosystemLink) return;
    setBusy('unlink');
    setStatusMsg(null);
    const path = `ecosystemLinks/${profile.uid}`;
    try {
      await deleteDoc(doc(db, 'ecosystemLinks', profile.uid));
      setStatusMsg({
        type: 'ok',
        text: tx(
          `تم فك ربط ${resolvedAppName} من مركز الحسابات.`,
          `${resolvedAppName} a été dissocié de votre compte.`
        ),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      aria-label={tx(`مركز الحسابات · ربط ${resolvedAppName}`, `Centre de comptes · ${resolvedAppName}`)}
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 space-y-5 transition-colors"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1E293B]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8] flex items-center gap-2">
              <Link2 className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8]" />
              <span>
                {tx(`مركز الحسابات (ربط سوقك بـ ${resolvedAppName})`, `Centre de comptes · ${resolvedAppName}`)}
              </span>
            </h2>
            <span
              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                isLinked
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70'
                  : 'bg-blue-50 dark:bg-sky-950/50 text-[#005CE6] dark:text-[#38BDF8] border border-blue-200 dark:border-sky-800/60'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {isLinked
                  ? tx('مربوط تلقائياً ✓', 'Lié automatiquement ✓')
                  : tx('جاهز للربط', 'Prêt à lier')}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {ecosystemConfig?.companionTagline ||
              tx(
                `اربط حسابك في سوقك بحسابك في ${resolvedAppName} تماماً مثل واتساب مع إنستغرام وفيسبوك للتعرّف التلقائي ومزامنة الهوية.`,
                `Liez votre compte Soukak à ${resolvedAppName} comme WhatsApp avec Instagram et Facebook.`
              )}
          </p>
        </div>

        {isOwner && onGoConsole && (
          <button
            type="button"
            onClick={onGoConsole}
            className="min-h-[38px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-xs font-bold text-[#0A2E6E] dark:text-[#38BDF8] hover:bg-slate-100 dark:hover:bg-[#263348] cursor-pointer whitespace-nowrap"
          >
            {tx('ضبط تكامل موري لايب (المالك)', 'Configurer Mauri Live (Admin)')}
          </button>
        )}
      </div>

      {/* بطاقة الهوية الموحدة بين التطبيقين */}
      <div className="p-4 rounded-2xl bg-[#F6F8FC] dark:bg-[#0B1120]/70 border border-slate-200 dark:border-[#293548] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center shrink-0">
            <img
              src="/assets/aistudio/IMG-20261120-WA1204_5c48e2e7.jpg"
              alt={tx('سوقك', 'Soukak')}
              className="w-11 h-11 rounded-xl object-cover border-2 border-white dark:border-[#111827] shadow-xs"
            />
            <span className="-mx-1.5 z-10 w-6 h-6 rounded-full bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center border-2 border-white dark:border-[#111827]">
              <ArrowLeftRight className="w-3 h-3" />
            </span>
            <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#FF6B00] to-[#005CE6] text-white flex items-center justify-center border-2 border-white dark:border-[#111827] shadow-xs">
              <MessagesSquare className="w-5 h-5" />
            </span>
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
              {tx('سوقك', 'Soukak')} ⇄ {resolvedAppName}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                {isLinked
                  ? ecosystemLink?.companionDisplayName ||
                    incomingHandoff?.displayName ||
                    profile.displayName
                  : profile.displayName}
              </span>
              {profile.phone && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num" dir="ltr">
                    +222 {profile.phone}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isLinked ? (
            <button
              type="button"
              onClick={() => setShowLinkLogin((prev) => !prev)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                {showLinkLogin
                  ? tx('إغلاق', 'Fermer')
                  : tx(`ربط حساب ${resolvedAppName}`, `Lier ${resolvedAppName}`)}
              </span>
            </button>
          ) : (
            <>
              {resolvedAppUrl && preparedLaunchUrl && (
                <a
                  href={preparedLaunchUrl}
                  target={inIframe ? '_blank' : '_self'}
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{tx(`الدخول إلى ${resolvedAppName}`, `Accéder à ${resolvedAppName}`)}</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowLinkLogin((prev) => !prev)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#263348] cursor-pointer whitespace-nowrap"
              >
                {showLinkLogin
                  ? tx('إغلاق', 'Fermer')
                  : tx(`تبديل حساب ${resolvedAppName}`, 'Changer le compte')}
              </button>
            </>
          )}
        </div>
      </div>

      {/* خيار المزامنة الموحدة كما في مركز حسابات ميتا */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={syncProfile}
            onChange={handleToggleSync}
            className="rounded border-slate-300 dark:border-[#334155] accent-[#005CE6] dark:accent-[#38BDF8]"
          />
          <span>
            {tx(
              `تفعيل التعرّف التلقائي ومزامنة الاسم والهوية مع ${resolvedAppName}`,
              `Activer la reconnaissance et synchronisation avec ${resolvedAppName}`
            )}
          </span>
        </label>

        {ecosystemLink && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleUnlink}
            className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-60"
          >
            <Unlink className="w-3.5 h-3.5" />
            <span>{tx('فك الربط', 'Dissocier')}</span>
          </button>
        )}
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

      {showLinkLogin && (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] space-y-3">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleGoogleQuickLink}
            className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-[#111827] border border-slate-300 dark:border-[#334155] text-slate-900 dark:text-[#F8FAFC] text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#0F172A] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy === 'google' && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#005CE6]" />}
            <span>
              {tx(`الربط والدخول إلى ${resolvedAppName} عبر Google`, `Lier ${resolvedAppName} via Google`)}
            </span>
          </button>

          <form onSubmit={handleLinkSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tx(`اسم حسابك في ${resolvedAppName}`, `Nom du compte ${resolvedAppName}`)}
                </label>
                <input
                  type="text"
                  value={mauriHandle}
                  onChange={(e) => setMauriHandle(e.target.value)}
                  maxLength={80}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tx('رقم الهاتف المرتبط (+222)', 'Numéro associé (+222)')}
                </label>
                <div className="flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden bg-white dark:bg-[#111827]">
                  <Phone className="w-3.5 h-3.5 text-slate-400 mx-2 shrink-0" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    value={mauriPhone}
                    onChange={(e) => setMauriPhone(cleanPhoneInput(e.target.value))}
                    placeholder="36123456"
                    maxLength={8}
                    className="w-full px-2 py-2 text-xs sm:text-sm font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy !== null}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {busy === 'save' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {busy === 'save'
                  ? tx('جاري الربط...', 'Liaison...')
                  : tx(`تسجيل الدخول وربط ${resolvedAppName}`, `Lier ${resolvedAppName}`)}
              </span>
            </button>
          </form>
        </div>
      )}
    </section>
  );
};
