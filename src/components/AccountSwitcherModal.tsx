import React, { useEffect, useState } from 'react';
import { signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowLeftRight,
  Check,
  Eye,
  EyeOff,
  LogIn,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  createSwitchGoogleProvider,
  getSavedAccounts,
  removeSavedAccount,
  type SavedAccountEntry,
} from '../lib/accountSwitcher';
import {
  cleanPhoneInput,
  isValidMauritanianPhone,
  phoneToAuthEmail,
} from '../constants/marketplace';
import type { UserProfile } from '../types/marketplace';
import { UserAvatar } from './UserAvatar';
import { useAppSettings } from '../contexts/AppSettingsContext';

interface AccountSwitcherModalProps {
  open: boolean;
  currentProfile: UserProfile;
  onClose: () => void;
  onCreateNewAccount: () => Promise<void> | void;
}

export const AccountSwitcherModal: React.FC<AccountSwitcherModalProps> = ({
  open,
  currentProfile,
  onClose,
  onCreateNewAccount,
}) => {
  const { tx, isFr } = useAppSettings();
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountEntry[]>([]);
  const [selectedPromptUid, setSelectedPromptUid] = useState<string | null>(null);
  const [quickPassword, setQuickPassword] = useState('');
  const [showQuickPass, setShowQuickPass] = useState(false);

  const [showOtherForm, setShowOtherForm] = useState(false);
  const [otherIdentifier, setOtherIdentifier] = useState('');
  const [otherPassword, setOtherPassword] = useState('');
  const [showOtherPass, setShowOtherPass] = useState(false);

  const [switching, setSwitching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSavedAccounts(getSavedAccounts());
    setSelectedPromptUid(null);
    setQuickPassword('');
    setShowOtherForm(false);
    setOtherIdentifier('');
    setOtherPassword('');
    setErrorMsg(null);
  }, [open, currentProfile.uid]);

  if (!open) return null;

  const otherAccounts = savedAccounts.filter((acc) => acc.uid !== currentProfile.uid);

  const signInWithIdentifier = async (rawId: string, pass: string) => {
    const trimmed = rawId.trim();
    if (trimmed.includes('@')) {
      await signInWithEmailAndPassword(auth, trimmed, pass);
      return;
    }

    const cleaned = cleanPhoneInput(trimmed);
    if (!isValidMauritanianPhone(cleaned)) {
      throw new Error('invalid-identifier');
    }

    const primaryEmail = phoneToAuthEmail(cleaned, 1);
    try {
      await signInWithEmailAndPassword(auth, primaryEmail, pass);
    } catch (firstErr: unknown) {
      const firstCode = (firstErr as { code?: string })?.code || '';
      if (
        cleaned === '47342496' &&
        (firstCode === 'auth/invalid-credential' ||
          firstCode === 'auth/wrong-password' ||
          firstCode === 'auth/user-not-found')
      ) {
        await signInWithEmailAndPassword(auth, phoneToAuthEmail(cleaned, 2), pass);
      } else {
        throw firstErr;
      }
    }
  };

  const mapAuthError = (err: unknown): string => {
    if (err instanceof Error && err.message === 'invalid-identifier') {
      return tx(
        'أدخل رقم هاتف موريتاني صحيحاً من 8 أرقام (يبدأ بـ 2 أو 3 أو 4) أو بريداً إلكترونياً.',
        'Entrez un numéro mauritanien valide à 8 chiffres ou un e-mail.'
      );
    }
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return tx(
        'كلمة المرور أو بيانات الحساب غير صحيحة.',
        'Mot de passe ou identifiants incorrects.'
      );
    }
    if (code === 'auth/too-many-requests') {
      return tx(
        'محاولات كثيرة متتالية. يرجى الانتظار قليلاً ثم المحاولة.',
        'Trop de tentatives. Veuillez patienter un instant.'
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return tx(
        'تم إغلاق نافذة اختيار حساب Google قبل إتمام التبديل.',
        'La fenêtre de sélection Google a été fermée.'
      );
    }
    if (code === 'auth/popup-blocked') {
      return tx(
        'حظر المتصفح النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.',
        'Le navigateur a bloqué la fenêtre pop-up Google.'
      );
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return tx(
        `هذا النطاق (${host}) غير مصرح به في Firebase Auth.`,
        `Ce domaine (${host}) n’est pas autorisé dans Firebase Auth.`
      );
    }
    if (code === 'auth/operation-not-allowed') {
      return tx(
        'تسجيل الدخول عبر Google غير مفعّل في إعدادات Firebase Auth.',
        'Google Sign-In n’est pas activé dans Firebase Auth.'
      );
    }
    return tx(
      `تعذر تبديل الحساب حالياً (${code || 'unknown-error'}). تأكد من الاتصال وحاول مجدداً.`,
      `Impossible de changer de compte pour le moment (${code || 'unknown-error'}).`
    );
  };

  const handleSwitchGoogle = async (loginHint?: string) => {
    setErrorMsg(null);
    setSwitching(true);
    try {
      const provider = createSwitchGoogleProvider(loginHint);
      await signInWithPopup(auth, provider);
      onClose();
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setSwitching(false);
    }
  };

  const handleSavedAccountClick = async (acc: SavedAccountEntry) => {
    setErrorMsg(null);
    if (acc.authType === 'google') {
      await handleSwitchGoogle(acc.authEmail);
      return;
    }
    setShowOtherForm(false);
    setQuickPassword('');
    setSelectedPromptUid((prev) => (prev === acc.uid ? null : acc.uid));
  };

  const handleSavedPasswordSubmit = async (e: React.FormEvent, acc: SavedAccountEntry) => {
    e.preventDefault();
    setErrorMsg(null);
    if (quickPassword.length < 6) {
      setErrorMsg(
        tx(
          'يجب أن تكون كلمة المرور 6 أحرف على الأقل.',
          'Le mot de passe doit contenir au moins 6 caractères.'
        )
      );
      return;
    }
    setSwitching(true);
    try {
      const id = acc.authType === 'email' && acc.authEmail ? acc.authEmail : acc.phone;
      await signInWithIdentifier(id, quickPassword);
      onClose();
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setSwitching(false);
    }
  };

  const handleOtherLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!otherIdentifier.trim()) {
      setErrorMsg(
        tx(
          'أدخل رقم الهاتف أو البريد الإلكتروني للحساب الآخر.',
          'Entrez le numéro de téléphone ou l’e-mail de l’autre compte.'
        )
      );
      return;
    }
    if (otherPassword.length < 6) {
      setErrorMsg(
        tx(
          'يجب أن تكون كلمة المرور 6 أحرف على الأقل.',
          'Le mot de passe doit contenir au moins 6 caractères.'
        )
      );
      return;
    }
    setSwitching(true);
    try {
      await signInWithIdentifier(otherIdentifier, otherPassword);
      onClose();
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setSwitching(false);
    }
  };

  const handleForgetAccount = (uid: string) => {
    const updated = removeSavedAccount(uid);
    setSavedAccounts(updated);
    if (selectedPromptUid === uid) {
      setSelectedPromptUid(null);
      setQuickPassword('');
    }
  };

  const handleStartNewAccount = async () => {
    setErrorMsg(null);
    setSwitching(true);
    try {
      await onCreateNewAccount();
      await signOut(auth);
      onClose();
    } catch {
      setErrorMsg(
        tx(
          'تعذر الخروج لفتح صفحة إنشاء حساب جديد.',
          'Impossible d’ouvrir la création d’un nouveau compte.'
        )
      );
      setSwitching(false);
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
        aria-labelledby="account-switcher-title"
        className="bg-white dark:bg-[#111827] w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#293548] overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* الرأس */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="account-switcher-title"
                className="text-base font-bold text-[#0A2E6E] dark:text-[#38BDF8] truncate"
              >
                {tx('تبديل الحساب', 'Changer de compte')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {tx(
                  'تنقّل بين حساباتك أو سجّل الدخول بحساب آخر',
                  'Basculez entre vos comptes ou connectez-en un autre'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tx('إغلاق نافذة تبديل الحساب', 'Fermer')}
            className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* الحساب النشط حالياً */}
          <div>
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-2">
              {tx('الحساب النشط حالياً', 'Compte actif')}
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-[#005CE6]/25 dark:border-[#38BDF8]/35 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  src={currentProfile.avatarUrl}
                  name={currentProfile.displayName}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                    {currentProfile.displayName}
                  </div>
                  <div
                    className="text-xs font-mono-num text-slate-500 dark:text-slate-400"
                    dir="ltr"
                  >
                    {currentProfile.phone ? `+222 ${currentProfile.phone}` : tx('حساب Google', 'Compte Google')}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                <Check className="w-3.5 h-3.5" />
                <span>{tx('نشط', 'Actif')}</span>
              </span>
            </div>
          </div>

          {/* الحسابات الأخرى المسجلة على هذا الجهاز */}
          {otherAccounts.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {tx('حسابات محفوظة على هذا الجهاز', 'Comptes enregistrés sur cet appareil')}
              </div>

              <div className="space-y-2">
                {otherAccounts.map((acc) => {
                  const isPromptOpen = selectedPromptUid === acc.uid;
                  return (
                    <div
                      key={acc.uid}
                      className="rounded-xl border border-slate-200 dark:border-[#293548] bg-white dark:bg-[#111827] overflow-hidden"
                    >
                      <div className="p-3 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={switching}
                          onClick={() => handleSavedAccountClick(acc)}
                          className={`flex-1 min-w-0 flex items-center gap-3 cursor-pointer ${
                            isFr ? 'text-left' : 'text-right'
                          } disabled:opacity-60`}
                        >
                          <UserAvatar
                            src={acc.avatarUrl}
                            name={acc.displayName}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                              {acc.displayName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                              {acc.phone && (
                                <>
                                  <span className="font-mono-num" dir="ltr">
                                    +222 {acc.phone}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              <span>
                                {acc.authType === 'google'
                                  ? tx('Google', 'Google')
                                  : tx('كلمة المرور', 'Mot de passe')}
                              </span>
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={switching}
                          onClick={() => handleForgetAccount(acc.uid)}
                          aria-label={tx('إزالة من القائمة', 'Retirer de la liste')}
                          title={tx('إزالة من القائمة', 'Retirer de la liste')}
                          className="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {isPromptOpen && acc.authType !== 'google' && (
                        <form
                          onSubmit={(e) => handleSavedPasswordSubmit(e, acc)}
                          className="px-3 pb-3 pt-2 border-t border-slate-100 dark:border-[#1E293B] bg-slate-50 dark:bg-[#1E293B] space-y-2.5"
                        >
                          <div className="relative">
                            <input
                              type={showQuickPass ? 'text' : 'password'}
                              value={quickPassword}
                              onChange={(e) => setQuickPassword(e.target.value)}
                              placeholder={tx(
                                `أدخل كلمة مرور ${acc.displayName}...`,
                                `Mot de passe de ${acc.displayName}...`
                              )}
                              autoFocus
                              required
                              minLength={6}
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowQuickPass(!showQuickPass)}
                              aria-label={tx('إظهار كلمة المرور', 'Afficher')}
                              className="absolute inset-y-0 end-2.5 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showQuickPass ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          <button
                            type="submit"
                            disabled={switching}
                            className="w-full min-h-[40px] py-2 px-3 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer disabled:opacity-60"
                          >
                            {switching
                              ? tx('جاري التبديل...', 'Changement...')
                              : tx('تأكيد والتبديل لهذا الحساب', 'Basculer vers ce compte')}
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {/* التبديل عبر تسجيل الدخول بحساب آخر أو Google */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-[#1E293B]">
            <button
              type="button"
              disabled={switching}
              onClick={() => handleSwitchGoogle()}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-800 dark:text-[#F8FAFC] text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#263348] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
              <span>{tx('التبديل عبر حساب Google', 'Changer via Google')}</span>
            </button>

            <button
              type="button"
              disabled={switching}
              onClick={() => {
                setShowOtherForm((prev) => !prev);
                setSelectedPromptUid(null);
                setErrorMsg(null);
              }}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-300 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-800 dark:text-[#F8FAFC] text-xs font-bold hover:bg-slate-100 dark:hover:bg-[#263348] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-4 h-4 text-[#FF6B00] dark:text-[#FB923C]" />
              <span>
                {showOtherForm
                  ? tx('إخفاء نموذج الدخول بحساب آخر', 'Masquer le formulaire')
                  : tx('الدخول برقم هاتف أو بريد آخر', 'Se connecter avec un autre numéro')}
              </span>
            </button>

            {showOtherForm && (
              <form
                onSubmit={handleOtherLoginSubmit}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tx('رقم الهاتف (8 أرقام) أو البريد الإلكتروني', 'Numéro (8 chiffres) ou e-mail')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={otherIdentifier}
                    onChange={(e) => setOtherIdentifier(e.target.value)}
                    placeholder="36123456"
                    required
                    className="w-full px-3 py-2 bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm font-mono-num text-left focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tx('كلمة المرور', 'Mot de passe')}
                  </label>
                  <div className="relative">
                    <input
                      type={showOtherPass ? 'text' : 'password'}
                      value={otherPassword}
                      onChange={(e) => setOtherPassword(e.target.value)}
                      placeholder="••••••"
                      minLength={6}
                      required
                      className="w-full px-3 py-2 bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOtherPass(!showOtherPass)}
                      aria-label={tx('إظهار كلمة المرور', 'Afficher')}
                      className="absolute inset-y-0 end-2.5 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showOtherPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={switching}
                  className="w-full min-h-[42px] py-2.5 px-4 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer disabled:opacity-60"
                >
                  {switching
                    ? tx('جاري تبديل الحساب...', 'Connexion en cours...')
                    : tx('تبديل إلى هذا الحساب', 'Basculer vers ce compte')}
                </button>
              </form>
            )}

            <button
              type="button"
              disabled={switching}
              onClick={handleStartNewAccount}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#005CE6]/10 dark:bg-[#0EA5E9]/15 text-[#005CE6] dark:text-[#38BDF8] text-xs font-bold hover:bg-[#005CE6]/15 dark:hover:bg-[#0EA5E9]/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              <span>{tx('إنشاء حساب جديد', 'Créer un nouveau compte')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
