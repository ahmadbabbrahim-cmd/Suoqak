import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  db,
  FIREBASE_PROJECT_ID,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  cleanPhoneInput,
  isValidMauritanianPhone,
  phoneToAuthEmail,
} from '../constants/marketplace';
import { claimPhoneQuota } from '../lib/phoneQuota';
import {
  buildSynchronousCompanionUrl,
  isRunningInIframe,
  linkCompanionAccountInFirestore,
  resolveCompanionTargetUrl,
} from '../lib/ecosystem';
import { useAppSettings } from '../contexts/AppSettingsContext';
import type { EcosystemConfig, IncomingEcosystemHandoff } from '../types/marketplace';
import { PrivacySecurityModal } from './PrivacySecurityModal';

interface AuthGatewayProps {
  pendingGoogleUser: User | null;
  initialMode?: 'login' | 'register';
  incomingHandoff?: IncomingEcosystemHandoff | null;
  companionConfig?: EcosystemConfig | null;
  onDismissHandoff?: () => void;
  onProfileCreated: () => void;
  onContinueAsGuest?: () => void;
}

const GoogleLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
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

export const AuthGateway: React.FC<AuthGatewayProps> = ({
  pendingGoogleUser,
  initialMode = 'login',
  incomingHandoff = null,
  companionConfig = null,
  onDismissHandoff,
  onProfileCreated,
  onContinueAsGuest,
}) => {
  const { isDark, toggleTheme, isFr, lang, toggleLang, tx } = useAppSettings();

  const [mode, setMode] = useState<'login' | 'register' | 'recovery'>(initialMode);
  const [identifier, setIdentifier] = useState(
    () => incomingHandoff?.phone || incomingHandoff?.email || ''
  );
  const [phone, setPhone] = useState(() => incomingHandoff?.phone || '');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [displayName, setDisplayName] = useState(
    () => incomingHandoff?.displayName || ''
  );
  const [loadingMethod, setLoadingMethod] = useState<
    'phone' | 'google' | 'profile' | 'recovery' | null
  >(null);
  const loading = loadingMethod !== null;
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [consoleHintProvider, setConsoleHintProvider] = useState<'google' | 'password' | null>(
    null
  );

  // حالة استرجاع الحساب / كلمة المرور
  const [recoveryTab, setRecoveryTab] = useState<'phone' | 'email'>('phone');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryPhone, setRecoveryPhone] = useState('');
  const [recoveryContact, setRecoveryContact] = useState('');
  const [recoveryHint, setRecoveryHint] = useState('');
  const [recoverySuccess, setRecoverySuccess] = useState<string | null>(null);

  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [locationPermission, setLocationPermission] = useState<
    'prompt' | 'requesting' | 'granted' | 'denied' | 'unsupported'
  >('prompt');

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocationPermission('unsupported');
      return;
    }

    let cancelled = false;
    let permStatus: PermissionStatus | null = null;

    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          if (cancelled) return;
          permStatus = status;
          if (status.state === 'granted') {
            setLocationPermission('granted');
          } else if (status.state === 'denied') {
            setLocationPermission('denied');
          } else {
            setLocationPermission('prompt');
          }
          status.onchange = () => {
            if (cancelled) return;
            if (status.state === 'granted') {
              setLocationPermission('granted');
            } else if (status.state === 'denied') {
              setLocationPermission('denied');
            } else {
              setLocationPermission('prompt');
            }
          };
        })
        .catch(() => {
          // Permissions API unavailable for geolocation in some browsers
        });
    }

    return () => {
      cancelled = true;
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, []);

  const requestLocationAccess = async (): Promise<boolean> => {
    if (locationPermission === 'granted') return true;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocationPermission('unsupported');
      setErrorMsg(
        tx(
          'متصفحك الحالي لا يدعم خدمة طلب إذن الموقع. يرجى استخدام متصفح حديث للسماح بالموقع وإنشاء الحساب.',
          'Votre navigateur ne prend pas en charge la géolocalisation requise pour créer un compte.'
        )
      );
      return false;
    }

    setLocationPermission('requesting');
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        () => {
          setLocationPermission('granted');
          resolve(true);
        },
        async (geoErr) => {
          if (geoErr.code === 1) {
            setLocationPermission('denied');
            resolve(false);
            return;
          }
          try {
            if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
              const perm = await navigator.permissions.query({
                name: 'geolocation' as PermissionName,
              });
              if (perm.state === 'granted') {
                setLocationPermission('granted');
                resolve(true);
                return;
              }
              setLocationPermission(perm.state === 'denied' ? 'denied' : 'prompt');
              resolve(false);
              return;
            }
          } catch {
            // ignore
          }
          setLocationPermission('prompt');
          resolve(false);
        },
        {
          enableHighAccuracy: false,
          timeout: 10000,
          maximumAge: 300000,
        }
      );
    });
  };

  const companionAppTitle =
    incomingHandoff?.sourceAppName ||
    companionConfig?.companionAppName ||
    tx('موري لايب', 'Mauri Live');

  const createProfileDoc = async (
    uid: string,
    cleanPhone: string,
    name: string,
    linkedVia: 'handoff' | 'google_sso' | 'manual' = 'manual'
  ) => {
    const finalName = (
      name.trim() || (isFr ? `Membre ${cleanPhone}` : `مستخدم ${cleanPhone}`)
    ).slice(0, 80);
    const userPath = `users/${uid}`;
    try {
      await setDoc(doc(db, 'users', uid), {
        uid,
        phone: cleanPhone,
        displayName: finalName,
        wilaya: 'وضع خاص',
        city: 'موقع محمي',
        activePackage: 'مجانية',
        trialStartAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    try {
      await setDoc(
        doc(db, 'sellers', uid),
        {
          uid,
          displayName: finalName,
          wilaya: 'وضع خاص',
          city: 'موقع محمي',
          isPublic: true,
          locationPrivate: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // مزامنة ملف البائع تتكرر تلقائياً بعد فتح التطبيق في App.tsx
    }

    if (incomingHandoff) {
      try {
        await linkCompanionAccountInFirestore({
          uid,
          companionAppId: incomingHandoff.sourceAppId,
          companionAppName: incomingHandoff.sourceAppName,
          companionAppUrl: incomingHandoff.returnUrl || companionConfig?.companionAppUrl,
          companionUid: incomingHandoff.companionUid,
          companionDisplayName: incomingHandoff.displayName || finalName,
          linkedVia,
          syncProfile: true,
        });
      } catch {
        // يُعاد ربطه تلقائياً عند تحميل الجلسة
      }
    }
  };

  const handlePhoneAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConsoleHintProvider(null);

    if (mode === 'login') {
      const rawId = identifier.trim();
      const isEmailLogin = rawId.includes('@');

      if (!isEmailLogin) {
        const cleaned = cleanPhoneInput(rawId);
        if (!isValidMauritanianPhone(cleaned)) {
          setErrorMsg(
            tx(
              'أدخل رقم هاتف موريتاني صحيحاً من 8 أرقام (يبدأ بـ 2 أو 3 أو 4) أو بريداً إلكترونياً.',
              'Entrez un numéro mauritanien valide à 8 chiffres (2, 3 ou 4) ou un e-mail.'
            )
          );
          return;
        }
      }
      if (password.length < 6) {
        setErrorMsg(
          tx(
            'يجب أن تكون كلمة المرور 6 أحرف أو أرقام على الأقل.',
            'Le mot de passe doit contenir au moins 6 caractères.'
          )
        );
        return;
      }

      setLoadingMethod('phone');
      try {
        if (isEmailLogin) {
          await signInWithEmailAndPassword(auth, rawId, password);
        } else {
          const cleaned = cleanPhoneInput(rawId);
          const primaryEmail = phoneToAuthEmail(cleaned, 1);
          try {
            await signInWithEmailAndPassword(auth, primaryEmail, password);
          } catch (firstErr: unknown) {
            const firstCode = (firstErr as { code?: string })?.code || '';
            if (
              cleaned === '47342496' &&
              (firstCode === 'auth/invalid-credential' ||
                firstCode === 'auth/wrong-password' ||
                firstCode === 'auth/user-not-found')
            ) {
              await signInWithEmailAndPassword(auth, phoneToAuthEmail(cleaned, 2), password);
            } else {
              throw firstErr;
            }
          }
        }
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (
          code === 'auth/operation-not-allowed' ||
          code === 'auth/admin-restricted-operation'
        ) {
          setConsoleHintProvider('password');
          setErrorMsg(
            tx(
              'الدخول برقم الهاتف غير متاح مؤقتاً لأن مزود (Email/Password) معطّل في Firebase، يمكنك الدخول فوراً عبر زر جوجل في الأعلى.',
              'La connexion par téléphone nécessite Email/Password dans Firebase. Utilisez Google ci-dessus.'
            )
          );
        } else if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          setErrorMsg(
            tx(
              'رقم الهاتف/البريد أو كلمة المرور غير صحيحة. تأكد من البيانات أو اضغط على "نسيت كلمة المرور؟".',
              'Numéro/e-mail ou mot de passe incorrect. Utilisez « Mot de passe oublié ? » si besoin.'
            )
          );
        } else if (code === 'auth/invalid-email') {
          setErrorMsg(
            tx(
              'صيغة البريد الإلكتروني غير صحيحة.',
              'Adresse e-mail invalide.'
            )
          );
        } else if (code === 'auth/user-disabled') {
          setErrorMsg(
            tx(
              'تم تعطيل هذا الحساب. يرجى التواصل مع إدارة التطبيق.',
              'Ce compte a été désactivé. Contactez l’administration.'
            )
          );
        } else if (code === 'auth/network-request-failed') {
          setErrorMsg(
            tx(
              'تعذر الاتصال بالشبكة. تأكد من اتصالك بالإنترنت وحاول مرة أخرى.',
              'Erreur réseau. Vérifiez votre connexion Internet.'
            )
          );
        } else if (code === 'auth/too-many-requests') {
          setErrorMsg(
            tx(
              'تمت محاولات دخول متكررة. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.',
              'Trop de tentatives. Veuillez patienter quelques instants.'
            )
          );
        } else {
          setErrorMsg(
            tx(
              `تعذر إتمام تسجيل الدخول (${code || 'unknown-error'}). تأكد من الاتصال وحاول مرة أخرى.`,
              `Connexion impossible (${code || 'unknown-error'}). Vérifiez votre connexion et réessayez.`
            )
          );
        }
      } finally {
        setLoadingMethod(null);
      }
      return;
    }

    // إنشاء حساب جديد
    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setErrorMsg(
        tx(
          'أدخل اسمك أو اسم متجرك (حرفان على الأقل).',
          'Entrez votre nom ou nom de boutique (au moins 2 caractères).'
        )
      );
      return;
    }
    const cleaned = cleanPhoneInput(phone);
    if (!isValidMauritanianPhone(cleaned)) {
      setErrorMsg(
        tx(
          'أدخل رقم هاتف موريتاني صحيحاً من 8 أرقام (يبدأ بـ 2 أو 3 أو 4، مثل 36123456).',
          'Entrez un numéro mauritanien valide à 8 chiffres (commençant par 2, 3 ou 4).'
        )
      );
      return;
    }
    if (password.length < 6) {
      setErrorMsg(
        tx(
          'يجب أن تكون كلمة المرور 6 أحرف أو أرقام على الأقل.',
          'Le mot de passe doit contenir au moins 6 caractères.'
        )
      );
      return;
    }
    if (!acceptedPrivacy) {
      setErrorMsg(
        tx(
          'يجب الموافقة على سياسة الخصوصية والأمان أولاً لتتمكن من إنشاء الحساب.',
          'Vous devez accepter la politique de confidentialité et sécurité pour créer un compte.'
        )
      );
      return;
    }

    let hasLocationPermission = locationPermission === 'granted';
    if (!hasLocationPermission) {
      hasLocationPermission = await requestLocationAccess();
    }
    if (!hasLocationPermission) {
      setErrorMsg(
        tx(
          'يجب منح إذن الوصول إلى الموقع أولاً لتتمكن من إنشاء حساب في سوقك.',
          'L’autorisation d’accès à la localisation est obligatoire pour créer un compte.'
        )
      );
      return;
    }

    setLoadingMethod('phone');
    const primaryEmail = phoneToAuthEmail(cleaned, 1);

    try {
      let cred;
      try {
        cred = await createUserWithEmailAndPassword(auth, primaryEmail, password);
      } catch (signupErr: unknown) {
        const signupCode = (signupErr as { code?: string })?.code || '';
        if (signupCode === 'auth/email-already-in-use' && cleaned === '47342496') {
          cred = await createUserWithEmailAndPassword(
            auth,
            phoneToAuthEmail(cleaned, 2),
            password
          );
        } else {
          throw signupErr;
        }
      }

      const quotaResult = await claimPhoneQuota(cred.user.uid, cleaned);
      if (!quotaResult.ok) {
        await cred.user.delete().catch(() => {});
        setErrorMsg(quotaResult.message);
        return;
      }

      await createProfileDoc(
        cred.user.uid,
        cleaned,
        displayName || (isFr ? `Vendeur ${cleaned}` : `تاجر ${cleaned}`),
        incomingHandoff ? 'handoff' : 'manual'
      );
      onProfileCreated();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/admin-restricted-operation'
      ) {
        setConsoleHintProvider('password');
        setErrorMsg(
          tx(
            'إنشاء الحساب بالهاتف معطّل حالياً لأن مزود (Email/Password) غير مفعّل، يمكنك الدخول فوراً عبر زر جوجل في الأعلى.',
            'L’inscription par téléphone nécessite Email/Password dans Firebase. Utilisez Google ci-dessus.'
          )
        );
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg(
          tx(
            cleaned === '47342496'
              ? 'تم الوصول للحد الأقصى المسموح به لهذا الرقم (حسابان فقط). اختر "تسجيل الدخول".'
              : 'رقم الهاتف هذا مسجل بحساب بالفعل. اختر "تسجيل الدخول" أو استرجع كلمة المرور.',
            'Ce numéro possède déjà un compte. Choisissez « Connexion » ou récupérez votre mot de passe.'
          )
        );
      } else if (code === 'auth/weak-password') {
        setErrorMsg(
          tx(
            'كلمة المرور ضعيفة جداً. اختر كلمة مرور أقوى من 6 أحرف على الأقل.',
            'Mot de passe trop faible (6 caractères minimum).'
          )
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg(
          tx(
            'تعذر الاتصال بالإنترنت. تحقق من الشبكة وحاول مرة أخرى.',
            'Erreur réseau. Vérifiez votre connexion Internet.'
          )
        );
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg(
          tx(
            'تمت محاولات كثيرة متتالية. يرجى الانتظار قليلاً ثم المحاولة.',
            'Trop de tentatives. Veuillez patienter un moment.'
          )
        );
      } else {
        setErrorMsg(
          tx(
            `تعذر إنشاء الحساب (${code || 'unknown-error'}). تأكد من الاتصال بالإنترنت وحاول مرة أخرى.`,
            `Impossible de créer le compte (${code || 'unknown-error'}). Vérifiez votre connexion.`
          )
        );
      }
    } finally {
      setLoadingMethod(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setRecoverySuccess(null);
    setConsoleHintProvider(null);

    if (mode === 'register') {
      if (!acceptedPrivacy) {
        setErrorMsg(
          tx(
            'يجب الموافقة على سياسة الخصوصية والأمان أولاً لإنشاء حساب عبر جوجل.',
            'Veuillez accepter la politique de confidentialité pour créer un compte avec Google.'
          )
        );
        return;
      }
      let hasLocationPermission = locationPermission === 'granted';
      if (!hasLocationPermission) {
        hasLocationPermission = await requestLocationAccess();
      }
      if (!hasLocationPermission) {
        setErrorMsg(
          tx(
            'يجب منح إذن الوصول إلى الموقع أولاً لإنشاء حساب جديد عبر جوجل.',
            'L’autorisation de localisation est requise pour créer un nouveau compte.'
          )
        );
        return;
      }
      try {
        window.sessionStorage.setItem('soukak_signup_consent_ok', '1');
      } catch {
        // ignore storage errors
      }
    } else {
      try {
        if (acceptedPrivacy && locationPermission === 'granted') {
          window.sessionStorage.setItem('soukak_signup_consent_ok', '1');
        } else {
          window.sessionStorage.removeItem('soukak_signup_consent_ok');
        }
      } catch {
        // ignore
      }
    }

    setLoadingMethod('google');
    try {
      googleProvider.setCustomParameters({
        prompt: 'select_account',
        ...(incomingHandoff?.email ? { login_hint: incomingHandoff.email } : {}),
      });
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg(
          tx(
            'تم إغلاق نافذة تسجيل الدخول عبر جوجل قبل إتمام الاختيار. أعد المحاولة واختر حسابك.',
            'La fenêtre Google a été fermée avant la fin. Réessayez et sélectionnez votre compte.'
          )
        );
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg(
          tx(
            'قام المتصفح بحظر النافذة المنبثقة لتسجيل الدخول عبر جوجل. اسمح بالنوافذ المنبثقة لهذا الموقع أو افتحه مباشرة في متصفح Chrome أو Safari.',
            'Le navigateur a bloqué la fenêtre pop-up Google. Autorisez les pop-ups ou ouvrez le site dans Chrome/Safari.'
          )
        );
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setErrorMsg(
          tx(
            `هذا النطاق (${host}) غير مضاف ضمن النطاقات المصرح بها في إعدادات Firebase Auth.`,
            `Ce domaine (${host}) n’est pas autorisé dans les paramètres Firebase Auth.`
          )
        );
      } else if (code === 'auth/operation-not-allowed') {
        setConsoleHintProvider('google');
        setErrorMsg(
          tx(
            'مزوّد تسجيل الدخول عبر جوجل غير مفعّل في إعدادات Firebase Authentication.',
            'Le fournisseur Google Sign-In n’est pas activé dans Firebase Authentication.'
          )
        );
      } else if (code === 'auth/account-exists-with-different-credential') {
        setErrorMsg(
          tx(
            'يوجد حساب مسجل بنفس البريد الإلكتروني بطريقة دخول أخرى. سجّل الدخول أولاً ثم اربط حساب جوجل من الإعدادات.',
            'Un compte existe déjà avec cet e-mail via une autre méthode. Connectez-vous puis liez Google dans Paramètres.'
          )
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg(
          tx(
            'تعذر الاتصال بخدمة جوجل. تحقق من اتصالك بالإنترنت وحاول مجدداً.',
            'Erreur réseau lors de la connexion Google. Vérifiez votre connexion.'
          )
        );
      } else if (code === 'auth/user-disabled') {
        setErrorMsg(
          tx(
            'تم تعطيل هذا الحساب. يرجى التواصل مع إدارة التطبيق.',
            'Ce compte a été désactivé.'
          )
        );
      } else {
        setErrorMsg(
          tx(
            `تعذر تسجيل الدخول عبر جوجل (${code || 'unknown-error'}). تأكد من السماح بالنوافذ المنبثقة وملفات الارتباط وحاول مجدداً.`,
            `Connexion Google impossible (${code || 'unknown-error'}). Autorisez les pop-ups et réessayez.`
          )
        );
      }
    } finally {
      setLoadingMethod(null);
    }
  };

  const handleEmailPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRecoverySuccess(null);

    const trimmedEmail = recoveryEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg(
        tx(
          'أدخل بريداً إلكترونياً صالحاً لاستلام رابط إعادة تعيين كلمة المرور.',
          'Entrez une adresse e-mail valide pour recevoir le lien de réinitialisation.'
        )
      );
      return;
    }

    setLoadingMethod('recovery');
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setRecoverySuccess(
        tx(
          `تم إرسال رابط استعادة كلمة المرور إلى ${trimmedEmail}. تفقد بريدك الوارد أو مجلد الرسائل غير المرغوب فيها.`,
          `Un lien de réinitialisation a été envoyé à ${trimmedEmail}. Vérifiez votre boîte de réception ou vos spams.`
        )
      );
      setRecoveryEmail('');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/user-not-found') {
        setErrorMsg(
          tx(
            'لا يوجد حساب مسجل بهذا البريد الإلكتروني. جرب طلب الاسترجاع برقم الهاتف أدناه أو الدخول بحساب Google.',
            'Aucun compte trouvé avec cet e-mail. Essayez la récupération par téléphone ou via Google.'
          )
        );
      } else if (code === 'auth/invalid-email') {
        setErrorMsg(
          tx('صيغة البريد الإلكتروني غير صحيحة.', 'Adresse e-mail invalide.')
        );
      } else {
        setErrorMsg(
          tx(
            'تعذر إرسال رسالة الاسترجاع حالياً. تأكد من الاتصال وحاول مجدداً.',
            'Impossible d’envoyer l’e-mail de réinitialisation pour le moment.'
          )
        );
      }
    } finally {
      setLoadingMethod(null);
    }
  };

  const handlePhoneRecoveryRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRecoverySuccess(null);

    const cleaned = cleanPhoneInput(recoveryPhone);
    if (!isValidMauritanianPhone(cleaned)) {
      setErrorMsg(
        tx(
          'أدخل رقم الهاتف الموريتاني المرتبط بحسابك (8 أرقام يبدأ بـ 2 أو 3 أو 4).',
          'Entrez le numéro mauritanien de votre compte (8 chiffres commençant par 2, 3 ou 4).'
        )
      );
      return;
    }

    const trimmedContact = recoveryContact.trim();
    if (trimmedContact.length < 4 || trimmedContact.length > 120) {
      setErrorMsg(
        tx(
          'أدخل وسيلة تواصل صالحة (رقم هاتف بديل أو بريد إلكتروني) للتواصل معك.',
          'Entrez un moyen de contact valide (numéro alternatif ou e-mail).'
        )
      );
      return;
    }

    const trimmedHint = recoveryHint.trim();
    if (trimmedHint.length < 3 || trimmedHint.length > 300) {
      setErrorMsg(
        tx(
          'اكتب الاسم المسجل في الحساب أو عنوان آخر إعلان لتأكيد ملكيتك.',
          'Indiquez le nom du compte ou le titre d’une annonce pour confirmer votre identité.'
        )
      );
      return;
    }

    setLoadingMethod('recovery');
    const path = 'recoveryRequests';
    try {
      await addDoc(collection(db, path), {
        phone: cleaned,
        contactMethod: trimmedContact,
        accountHint: trimmedHint,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRecoverySuccess(
        tx(
          'تم إرسال طلب استرجاع الحساب إلى مالك تطبيق سوقك بنجاح. سيتم التحقق من ملكية الرقم والتواصل معك عبر وسيلة التواصل المحددة.',
          'Votre demande de récupération a été envoyée au propriétaire de Soukak. Après vérification, vous serez contacté via le moyen indiqué.'
        )
      );
      setRecoveryPhone('');
      setRecoveryContact('');
      setRecoveryHint('');
    } catch (err) {
      setErrorMsg(
        tx(
          'تعذر إرسال الطلب حالياً. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.',
          'Impossible d’envoyer la demande actuellement. Vérifiez votre connexion.'
        )
      );
      console.error('Recovery request error:', err);
    } finally {
      setLoadingMethod(null);
    }
  };

  const handleCompleteGoogleProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingGoogleUser) return;
    setErrorMsg(null);

    const cleaned = cleanPhoneInput(phone);
    if (cleaned.length > 0 && !isValidMauritanianPhone(cleaned)) {
      setErrorMsg(
        tx(
          'إذا أدخلت رقم هاتف، يجب أن يكون موريتانياً صحيحاً من 8 أرقام (يبدأ بـ 2 أو 3 أو 4).',
          'Si vous saisissez un numéro, il doit contenir 8 chiffres (2, 3 ou 4).'
        )
      );
      return;
    }

    if (!acceptedPrivacy) {
      setErrorMsg(
        tx(
          'يجب الموافقة على سياسة الخصوصية والأمان أولاً لإتمام إنشاء الحساب.',
          'Vous devez accepter la politique de confidentialité pour créer votre compte.'
        )
      );
      return;
    }

    let hasLocationPermission = locationPermission === 'granted';
    if (!hasLocationPermission) {
      hasLocationPermission = await requestLocationAccess();
    }
    if (!hasLocationPermission) {
      setErrorMsg(
        tx(
          'يجب منح إذن الوصول إلى الموقع أولاً لتتمكن من إنشاء الحساب والدخول إلى سوقك.',
          'L’autorisation de localisation est requise pour finaliser la création du compte.'
        )
      );
      return;
    }

    const isOfficialOwner =
      pendingGoogleUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
      pendingGoogleUser.emailVerified === true;

    setLoadingMethod('profile');
    try {
      if (cleaned) {
        const quotaResult = await claimPhoneQuota(pendingGoogleUser.uid, cleaned);
        if (!quotaResult.ok && !isOfficialOwner) {
          setErrorMsg(quotaResult.message);
          return;
        }
      }

      const fallbackName =
        displayName.trim() ||
        pendingGoogleUser.displayName?.trim() ||
        pendingGoogleUser.email?.split('@')[0] ||
        tx('عضو في سوقك', 'Membre Soukak');

      await createProfileDoc(
        pendingGoogleUser.uid,
        cleaned,
        fallbackName,
        incomingHandoff ? 'handoff' : 'google_sso'
      );
      onProfileCreated();
    } catch (err: unknown) {
      const errDetail = err instanceof Error ? err.message : '';
      setErrorMsg(
        errDetail.includes('permission-denied')
          ? tx(
              'تعذر حفظ بيانات الحساب بسبب صلاحيات قاعدة البيانات. تحقق من الاسم وحاول مجدداً.',
              'Impossible d’enregistrer le profil (permissions). Vérifiez vos informations et réessayez.'
            )
          : tx(
              'تعذر إكمال إنشاء الحساب. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.',
              'Impossible de finaliser le compte. Vérifiez votre connexion.'
            )
      );
    } finally {
      setLoadingMethod(null);
    }
  };

  const quickToolbar = (
    <div className="flex items-center justify-end gap-2 mb-4">
      <button
        type="button"
        onClick={toggleLang}
        aria-label={tx('تبديل اللغة إلى الفرنسية', 'Passer en arabe')}
        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#293548] bg-slate-50 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer transition-colors"
      >
        <Globe className="w-3.5 h-3.5 text-[#005CE6] dark:text-[#38BDF8]" />
        <span>{isFr ? 'العربية' : 'FR'}</span>
      </button>
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={
          isDark
            ? tx('التبديل إلى الوضع النهاري', 'Passer en mode clair')
            : tx('التبديل إلى الوضع الليلي', 'Passer en mode sombre')
        }
        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#293548] bg-slate-50 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer transition-colors"
      >
        {isDark ? (
          <>
            <Sun className="w-3.5 h-3.5 text-[#FB923C]" />
            <span>{tx('نهاري', 'Clair')}</span>
          </>
        ) : (
          <>
            <Moon className="w-3.5 h-3.5 text-[#005CE6]" />
            <span>{tx('ليلي', 'Sombre')}</span>
          </>
        )}
      </button>
    </div>
  );

  const renderSignupRequirementsBlock = () => (
    <div className="space-y-3 pt-1">
      {/* 1. طلب إذن الوصول إلى الموقع */}
      <div
        className={`p-3.5 rounded-xl border transition-colors space-y-2.5 ${
          locationPermission === 'granted'
            ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70'
            : locationPermission === 'denied'
              ? 'bg-red-50/80 dark:bg-red-950/35 border-red-200 dark:border-red-900/70'
              : 'bg-[#F6F8FC] dark:bg-[#1E293B] border-slate-200 dark:border-[#334155]'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <MapPin
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                locationPermission === 'granted'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : locationPermission === 'denied'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-[#005CE6] dark:text-[#38BDF8]'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                {tx('إذن الوصول إلى الموقع *', 'Autorisation de localisation *')}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                {locationPermission === 'granted'
                  ? tx(
                      'تم السماح بالوصول إلى الموقع بنجاح. تبقى بيانات موقعك مخفية في الوضع الخاص.',
                      'Accès à la localisation accordé. Votre position reste privée.'
                    )
                  : locationPermission === 'denied'
                    ? tx(
                        'تم رفض إذن الموقع. فعّل إذن الموقع من إعدادات المتصفح ثم أعد المحاولة لتتمكن من إنشاء الحساب.',
                        'Accès refusé. Autorisez la localisation dans les paramètres du navigateur puis réessayez.'
                      )
                    : tx(
                        'مطلوب السماح بالوصول إلى الموقع للمتابعة وإنشاء الحساب (دون إظهار عنوانك للعامة).',
                        'Requis pour créer votre compte (votre position reste masquée au public).'
                      )}
              </p>
            </div>
          </div>

          {locationPermission === 'granted' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{tx('مفعّل', 'Autorisé')}</span>
            </span>
          )}
        </div>

        {locationPermission !== 'granted' && (
          <button
            type="button"
            disabled={loading || locationPermission === 'requesting'}
            onClick={() => {
              setErrorMsg(null);
              void requestLocationAccess();
            }}
            className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
          >
            {locationPermission === 'requesting' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{tx('جاري طلب إذن الموقع...', 'Demande en cours...')}</span>
              </>
            ) : (
              <>
                <MapPin className="w-3.5 h-3.5" />
                <span>
                  {locationPermission === 'denied'
                    ? tx('إعادة طلب إذن الموقع', 'Réessayer l’autorisation')
                    : tx('السماح بالوصول إلى الموقع', 'Autoriser la localisation')}
                </span>
              </>
            )}
          </button>
        )}
      </div>

      {/* 2. الموافقة الإلزامية على سياسة الخصوصية */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-[#334155] bg-[#F6F8FC] dark:bg-[#1E293B]">
        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={acceptedPrivacy}
            onChange={(e) => {
              setAcceptedPrivacy(e.target.checked);
              if (e.target.checked) setErrorMsg(null);
            }}
            className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#005CE6] focus:ring-[#005CE6] cursor-pointer shrink-0"
          />
          <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            {tx('أقرّ بقراءة والموافقة على ', 'J’ai lu et j’accepte la ')}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setPrivacyOpen(true);
              }}
              className="font-bold text-[#005CE6] dark:text-[#38BDF8] underline hover:opacity-80 cursor-pointer"
            >
              {tx('سياسة الخصوصية والأمان', 'Politique de confidentialité et sécurité')}
            </button>
            {tx(' لإنشاء حسابي في سوقك *', ' pour créer mon compte Soukak *')}
          </span>
        </label>
      </div>
    </div>
  );

  if (pendingGoogleUser) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#0B1120] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-6 sm:p-8 shadow-sm">
          {quickToolbar}
          <div className="flex items-center gap-3 mb-4">
            <img
              src="/assets/aistudio/IMG-20261120-WA1204_5c48e2e7.jpg"
              alt={tx('سوقك', 'Soukak')}
              className="w-11 h-11 rounded-xl object-cover shadow-xs shrink-0"
            />
            <div>
              <h1 className="text-xl font-bold text-[#005CE6] dark:text-[#38BDF8]">
                {tx('إكمال حسابك في سوقك', 'Finaliser votre compte Soukak')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'أكّد اسمك للدخول مباشرة إلى سوقك (يمكنك إضافة رقم هاتف اختيارياً)',
                  'Confirmez votre nom pour accéder à Soukak (numéro optionnel)'
                )}
              </p>
              {pendingGoogleUser.email && (
                <p className="text-[11px] font-mono-num text-emerald-800 dark:text-emerald-300 mt-1" dir="ltr">
                  {pendingGoogleUser.email}
                </p>
              )}
            </div>
          </div>

          <form onSubmit={handleCompleteGoogleProfile} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                {tx('الاسم أو اسم المتجر', 'Nom ou nom de boutique')}
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={
                  pendingGoogleUser.displayName ||
                  tx('مثال: محمد ولد أحمد', 'Ex : Mohamed Ould Ahmed')
                }
                maxLength={80}
                className="w-full px-3.5 py-3 border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                {tx('رقم الهاتف الموريتاني (اختياري)', 'Numéro mauritanien (optionnel)')}
              </label>
              <div className="flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8] bg-white dark:bg-[#1E293B]">
                <input
                  type="tel"
                  inputMode="numeric"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(cleanPhoneInput(e.target.value))}
                  placeholder="36123456"
                  maxLength={8}
                  className="w-full px-3.5 py-3 text-base font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                />
                <span className="px-3 py-3 bg-slate-100 dark:bg-[#263348] text-slate-600 dark:text-slate-300 text-sm font-mono-num border-r border-slate-200 dark:border-[#334155] select-none">
                  +222
                </span>
              </div>
            </div>

            {renderSignupRequirementsBlock()}

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300 text-xs leading-relaxed flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1 font-semibold">{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 font-bold text-sm hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
            >
              {loadingMethod === 'profile' && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {loadingMethod === 'profile'
                  ? tx('جاري حفظ البيانات...', 'Enregistrement...')
                  : tx('دخول إلى سوقك', 'Accéder à Soukak')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full py-2.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
            >
              {tx('تسجيل الخروج واستخدام حساب آخر', 'Se déconnecter et changer de compte')}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#0B1120] flex flex-col lg:flex-row">
      <div className="hidden lg:flex lg:w-5/12 bg-gradient-to-br from-[#0A2E6E] via-[#0B429B] to-[#005CE6] text-white p-12 flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5 mb-10">
            <img
              src="/assets/aistudio/IMG-20261120-WA1204_5c48e2e7.jpg"
              alt={tx('سوقك', 'Soukak')}
              className="w-12 h-12 rounded-2xl object-cover shadow-md border border-white/25"
            />
            <span className="text-2xl font-bold text-white tracking-tight">
              {tx('سوقك', 'Soukak')}
            </span>
          </div>

          <h1 className="text-4xl font-bold leading-snug text-white mb-5 max-w-md">
            {tx(
              'السوق الموريتاني الأول للبيع والشراء والمبادلات',
              'Le marché mauritanien pour acheter, vendre et troquer'
            )}
          </h1>
          <p className="text-blue-100 text-base leading-relaxed max-w-md">
            {tx(
              'انشر إعلانك في السيارات، العقارات، الإلكترونيات أو المبادلات خلال ثوانٍ، وتواصل مع البائعين مباشرة عبر واتساب أو الاتصال الهاتفي مع حماية خصوصية موقعك.',
              'Publiez votre annonce en quelques secondes et contactez les vendeurs directement par WhatsApp ou téléphone tout en protégeant votre position.'
            )}
          </p>
        </div>

        <div className="space-y-4 border-t border-white/15 pt-8 text-sm text-blue-100">
          <div className="flex items-center justify-between">
            <span>{tx('النشر والتصفح والتواصل عبر واتساب والهاتف', 'Publication, navigation et contact direct')}</span>
            <span className="font-mono-num text-[#FF9E44] font-semibold">
              {tx('مجاني 100%', '100% Gratuit')}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>{tx('التعامل الرسمي بالعملة الوطنية', 'Devise nationale officielle')}</span>
            <span className="font-mono-num text-[#FF9E44] font-semibold">MRU</span>
          </div>
          <div className="flex items-center justify-between">
            <span>{tx('حماية رقم الهاتف والموقع الجغرافي', 'Confidentialité numéro & position')}</span>
            <span className="text-[#FF9E44] font-semibold">
              {tx('خصوصية تامة', '100% Privé')}
            </span>
          </div>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-6 sm:p-8 shadow-sm">
          {quickToolbar}

          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <img
              src="/assets/aistudio/IMG-20261120-WA1204_5c48e2e7.jpg"
              alt={tx('سوقك', 'Soukak')}
              className="w-11 h-11 rounded-xl object-cover shadow-xs"
            />
            <div>
              <h1 className="text-xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                {tx('سوقك', 'Soukak')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'السوق الموريتاني للإعلانات والمبادلات',
                  'Marché mauritanien des annonces et du troc'
                )}
              </p>
            </div>
          </div>

          {mode === 'recovery' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setRecoverySuccess(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline cursor-pointer"
              >
                {isFr ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                <span>{tx('العودة إلى تسجيل الدخول', 'Retour à la connexion')}</span>
              </button>

              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-100 dark:bg-orange-950/50 text-[#EA580C] dark:text-[#FB923C] flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {tx('استرجاع الحساب وكلمة المرور', 'Récupération de compte')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      'اختر الطريقة المناسبة لاسترجاع حسابك بأمان',
                      'Choisissez une méthode sécurisée pour récupérer l’accès'
                    )}
                  </p>
                </div>
              </div>

              {/* تبديل طريقة الاسترجاع: برقم الهاتف أو بالبريد */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#1E293B] rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryTab('phone');
                    setErrorMsg(null);
                    setRecoverySuccess(null);
                  }}
                  className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    recoveryTab === 'phone'
                      ? 'bg-white dark:bg-[#293548] text-[#005CE6] dark:text-[#38BDF8] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tx('استرجاع برقم الهاتف', 'Par téléphone')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryTab('email');
                    setErrorMsg(null);
                    setRecoverySuccess(null);
                  }}
                  className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    recoveryTab === 'email'
                      ? 'bg-white dark:bg-[#293548] text-[#005CE6] dark:text-[#38BDF8] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tx('استرجاع عبر البريد', 'Par e-mail')}
                </button>
              </div>

              {recoveryTab === 'phone' ? (
                <form onSubmit={handlePhoneRecoveryRequest} className="space-y-3.5">
                  <div className="p-3 rounded-xl bg-blue-50/80 dark:bg-sky-950/30 border border-blue-200 dark:border-sky-900/60 text-xs text-blue-950 dark:text-sky-200 leading-relaxed">
                    {tx(
                      'إذا كنت قد ربطت حسابك سابقاً بحساب Google، يمكنك الدخول مباشرة عبر زر Google في الأسفل ثم تغيير كلمة المرور من ملفك الشخصي. أو أرسل طلب استرجاع لمالك التطبيق بالبيانات التالية:',
                      'Si vous avez lié Google à votre compte, reconnectez-vous avec Google ci-dessous puis modifiez votre mot de passe dans votre profil. Sinon, envoyez une demande de récupération :'
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                      {tx('رقم الهاتف المسجل في الحساب', 'Numéro de téléphone du compte')}
                    </label>
                    <div className="flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden bg-white dark:bg-[#1E293B] focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8]">
                      <input
                        type="tel"
                        inputMode="numeric"
                        dir="ltr"
                        value={recoveryPhone}
                        onChange={(e) => setRecoveryPhone(cleanPhoneInput(e.target.value))}
                        placeholder="36123456"
                        maxLength={8}
                        required
                        className="w-full px-3 py-2.5 text-sm font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                      />
                      <span className="px-3 py-2.5 bg-slate-100 dark:bg-[#263348] text-slate-600 dark:text-slate-300 text-xs font-mono-num border-r border-slate-200 dark:border-[#334155]">
                        +222
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                      {tx('وسيلة التواصل معك (واتساب / هاتف / بريد)', 'Moyen de contact (WhatsApp / tél / e-mail)')}
                    </label>
                    <input
                      type="text"
                      value={recoveryContact}
                      onChange={(e) => setRecoveryContact(e.target.value)}
                      placeholder={tx('مثال: واتساب 36123456 أو بريدك', 'Ex : WhatsApp 36123456 ou e-mail')}
                      maxLength={120}
                      required
                      className="w-full px-3 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                      {tx('معلومات تثبت ملكيتك للحساب', 'Preuve de propriété du compte')}
                    </label>
                    <textarea
                      rows={2}
                      value={recoveryHint}
                      onChange={(e) => setRecoveryHint(e.target.value)}
                      placeholder={tx(
                        'اذكر الاسم المسجل في الحساب، أو اسم آخر إعلان نشرته...',
                        'Nom du compte ou titre d’une annonce publiée...'
                      )}
                      maxLength={300}
                      required
                      className="w-full px-3 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                    />
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-900 dark:text-red-300 text-xs font-semibold flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {recoverySuccess && (
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-300 text-xs leading-relaxed flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{recoverySuccess}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 font-bold text-sm hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
                  >
                    {loadingMethod === 'recovery' && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {loadingMethod === 'recovery'
                        ? tx('جاري إرسال الطلب...', 'Envoi en cours...')
                        : tx('إرسال طلب استرجاع الحساب', 'Envoyer la demande de récupération')}
                    </span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleEmailPasswordReset} className="space-y-3.5">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {tx(
                      'أدخل البريد الإلكتروني المسجل في حسابك لإرسال رابط فوري لإعادة تعيين كلمة المرور.',
                      'Entrez l’adresse e-mail associée à votre compte pour recevoir un lien de réinitialisation.'
                    )}
                  </p>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                      {tx('البريد الإلكتروني', 'Adresse e-mail')}
                    </label>
                    <div className="relative flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden bg-white dark:bg-[#1E293B] focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8]">
                      <Mail className="w-4 h-4 text-slate-400 mx-3 shrink-0" />
                      <input
                        type="email"
                        dir="ltr"
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        placeholder="name@example.com"
                        required
                        className="w-full py-2.5 pr-3 text-sm bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                      />
                    </div>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-900 dark:text-red-300 text-xs font-semibold flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {recoverySuccess && (
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-300 text-xs leading-relaxed flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{recoverySuccess}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 font-bold text-sm hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
                  >
                    {loadingMethod === 'recovery' && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {loadingMethod === 'recovery'
                        ? tx('جاري الإرسال...', 'Envoi...')
                        : tx('إرسال رابط إعادة التعيين', 'Envoyer le lien de réinitialisation')}
                    </span>
                  </button>
                </form>
              )}

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-[#293548]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white dark:bg-[#111827] px-3 text-slate-400">
                    {tx('أو الاستعادة الفورية عبر Google', 'Ou récupération instantanée via Google')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full py-3 px-4 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-800 dark:text-[#F8FAFC] font-bold text-sm hover:bg-slate-50 dark:hover:bg-[#263348] transition-colors flex items-center justify-center gap-2.5 cursor-pointer min-h-[46px] disabled:opacity-60"
              >
                {loadingMethod === 'google' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#005CE6] dark:text-[#38BDF8]" />
                ) : (
                  <GoogleLogoIcon className="w-4 h-4" />
                )}
                <span>
                  {loadingMethod === 'google'
                    ? tx('جاري تسجيل الدخول عبر جوجل...', 'Connexion Google...')
                    : tx('تسجيل الدخول عبر جوجل', 'Se connecter avec Google')}
                </span>
              </button>
            </div>
          ) : (
            <>
              {incomingHandoff && (() => {
                const safeReturnUrl = resolveCompanionTargetUrl({
                  incomingHandoff,
                  ecosystemConfig: companionConfig,
                });
                const formattedReturnUrl = safeReturnUrl
                  ? buildSynchronousCompanionUrl({
                      targetUrl: safeReturnUrl,
                      companionUid: incomingHandoff.companionUid,
                      displayName: incomingHandoff.displayName,
                      phone: incomingHandoff.phone,
                    })
                  : '';
                const inIframe = isRunningInIframe();

                return (
                  <div className="mb-4 p-3.5 rounded-2xl bg-gradient-to-br from-blue-50 via-sky-50 to-indigo-50 dark:from-sky-950/60 dark:via-slate-900 dark:to-indigo-950/40 border border-[#005CE6]/30 dark:border-[#38BDF8]/35">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
                          <Link2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-[#0A2E6E] dark:text-[#38BDF8]">
                              {tx(
                                `تم التعرّف على حسابك من ${companionAppTitle}`,
                                `Compte reconnu depuis ${companionAppTitle}`
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                              <ShieldCheck className="w-3 h-3" />
                              {tx('مركز الحسابات', 'Accounts Center')}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                            {incomingHandoff.displayName
                              ? tx(
                                  `مرحباً ${incomingHandoff.displayName}! يمكنك المتابعة بنقرة واحدة عبر Google أو تأكيد بياناتك ليتم ربط التطبيقين تلقائياً.`,
                                  `Bienvenue ${incomingHandoff.displayName} ! Continuez via Google ou confirmez vos infos pour lier les deux apps.`
                                )
                              : tx(
                                  `تم استقبال جلستك القادمة من ${companionAppTitle}. أكمل الدخول ليتم ربط التطبيقين تلقائياً.`,
                                  `Session reçue depuis ${companionAppTitle}. Connectez-vous pour lier vos deux comptes.`
                                )}
                          </p>
                          {formattedReturnUrl && (
                            <a
                              href={formattedReturnUrl}
                              target={inIframe ? '_blank' : '_self'}
                              rel="noopener noreferrer"
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>
                                {tx(`العودة إلى ${companionAppTitle}`, `Retour vers ${companionAppTitle}`)}
                              </span>
                            </a>
                          )}
                        </div>
                      </div>
                      {onDismissHandoff && (
                        <button
                          type="button"
                          onClick={onDismissHandoff}
                          aria-label={tx('إخفاء', 'Masquer')}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="mb-5">
                <h2 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC] mb-1">
                  {mode === 'login'
                    ? tx('مرحباً بك في سوقك', 'Bienvenue sur Soukak')
                    : tx('إنشاء حساب جديد في سوقك', 'Créer un compte Soukak')}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {tx(
                    'اختر الدخول السريع عبر جوجل أو تصفح كضيف، أو استخدم رقم هاتفك',
                    'Connexion rapide avec Google, accès invité ou par numéro mauritanien'
                  )}
                </p>
              </div>

              {/* الدخول السريع البارز عبر جوجل + دخول الضيف قريب منه */}
              <div className="space-y-2.5 mb-5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="w-full py-3.5 px-4 rounded-xl border-2 border-[#005CE6]/30 dark:border-[#38BDF8]/45 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] font-bold text-sm shadow-xs hover:border-[#005CE6] dark:hover:border-[#38BDF8] hover:bg-blue-50/40 dark:hover:bg-[#263348] transition-all flex items-center justify-center gap-3 cursor-pointer min-h-[50px] disabled:opacity-60"
                >
                  {loadingMethod === 'google' ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#005CE6] dark:text-[#38BDF8] shrink-0" />
                  ) : (
                    <GoogleLogoIcon className="w-5 h-5 shrink-0" />
                  )}
                  <span>
                    {loadingMethod === 'google'
                      ? tx('جاري تسجيل الدخول عبر جوجل...', 'Connexion avec Google...')
                      : tx('تسجيل الدخول عبر جوجل', 'Se connecter avec Google')}
                  </span>
                </button>

                {onContinueAsGuest && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onContinueAsGuest}
                    className="w-full py-3 px-4 rounded-xl bg-orange-50/80 dark:bg-[#1E293B] border border-orange-200/80 dark:border-[#293548] text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm hover:bg-orange-100/70 dark:hover:bg-[#263348] transition-colors flex items-center justify-center gap-2 cursor-pointer min-h-[44px] disabled:opacity-60"
                  >
                    <Eye className="w-4 h-4 text-[#EA580C] dark:text-[#FB923C] shrink-0" />
                    <span>
                      {tx('تسجيل دخول ضيف (تصفح بدون حساب)', 'Continuer en tant qu’invité (sans compte)')}
                    </span>
                  </button>
                )}
              </div>

              {/* تنبيه واضح لأي خطأ مصادقة (جوجل أو الهاتف) */}
              {errorMsg && (
                <div
                  role="alert"
                  className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/45 border border-red-200 dark:border-red-900 text-red-900 dark:text-red-200 text-xs leading-relaxed space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    <p className="font-semibold flex-1">{errorMsg}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setConsoleHintProvider(null);
                      }}
                      aria-label={tx('إغلاق التنبيه', 'Fermer')}
                      className="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-200 p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {consoleHintProvider && (
                    <div className="text-red-800 dark:text-red-300 space-y-1 pt-1.5 border-t border-red-200/70 dark:border-red-900/70">
                      <p>
                        <a
                          href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline font-bold"
                        >
                          Firebase Console (Sign-in method)
                        </a>{' '}
                        <span className="font-mono-num font-bold">
                          {consoleHintProvider === 'google' ? 'Google' : 'Email/Password'}
                        </span>
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-[#293548]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white dark:bg-[#111827] px-3 text-slate-400">
                    {tx('أو برقم الهاتف وكلمة المرور', 'Ou par téléphone et mot de passe')}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#1E293B] rounded-xl mb-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                    setConsoleHintProvider(null);
                  }}
                  className={`py-2.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                    mode === 'login'
                      ? 'bg-white dark:bg-[#293548] text-[#005CE6] dark:text-[#38BDF8] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tx('تسجيل الدخول', 'Connexion')}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setMode('register');
                    setErrorMsg(null);
                    setConsoleHintProvider(null);
                  }}
                  className={`py-2.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                    mode === 'register'
                      ? 'bg-white dark:bg-[#293548] text-[#005CE6] dark:text-[#38BDF8] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tx('إنشاء حساب جديد', 'Créer un compte')}
                </button>
              </div>

              <form onSubmit={handlePhoneAuth} className="space-y-4">
                {mode === 'login' ? (
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                      {tx('رقم الهاتف أو البريد الإلكتروني', 'Téléphone ou e-mail')}
                    </label>
                    <div className="flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8] bg-white dark:bg-[#1E293B]">
                      <input
                        type="text"
                        dir="ltr"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={tx('36123456 أو البريد', '36123456 ou e-mail')}
                        required
                        className="w-full px-3.5 py-3 text-base font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                      />
                      {!identifier.includes('@') && (
                        <span className="px-3 py-3 bg-slate-100 dark:bg-[#263348] text-slate-600 dark:text-slate-300 text-sm font-mono-num border-r border-slate-200 dark:border-[#334155] select-none">
                          +222
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                        {tx('الاسم الكامل أو اسم المتجر', 'Nom complet ou boutique')}
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={tx('مثال: محمد ولد سالم', 'Ex : Mohamed Ould Salem')}
                        minLength={2}
                        maxLength={80}
                        required
                        className="w-full px-3.5 py-3 border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                        {tx('رقم الهاتف', 'Numéro de téléphone')}
                      </label>
                      <div className="flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8] bg-white dark:bg-[#1E293B]">
                        <input
                          type="tel"
                          inputMode="numeric"
                          dir="ltr"
                          value={phone}
                          onChange={(e) => setPhone(cleanPhoneInput(e.target.value))}
                          placeholder="36123456"
                          maxLength={8}
                          required
                          className="w-full px-3.5 py-3 text-base font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                        />
                        <span className="px-3 py-3 bg-slate-100 dark:bg-[#263348] text-slate-600 dark:text-slate-300 text-sm font-mono-num border-r border-slate-200 dark:border-[#334155] select-none">
                          +222
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {tx('كلمة المرور', 'Mot de passe')}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('recovery');
                          setErrorMsg(null);
                          setConsoleHintProvider(null);
                          setRecoverySuccess(null);
                          const cleaned = cleanPhoneInput(identifier);
                          if (isValidMauritanianPhone(cleaned)) {
                            setRecoveryPhone(cleaned);
                          } else if (identifier.includes('@')) {
                            setRecoveryEmail(identifier.trim());
                            setRecoveryTab('email');
                          }
                        }}
                        className="text-xs font-bold text-[#EA580C] dark:text-[#FB923C] hover:underline cursor-pointer"
                      >
                        {tx('نسيت كلمة المرور؟', 'Mot de passe oublié ?')}
                      </button>
                    )}
                  </div>
                  <div className="relative flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8] bg-white dark:bg-[#1E293B]">
                    <Lock className="w-4 h-4 text-slate-400 mx-3 shrink-0" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={tx(
                        'أدخل كلمة المرور (6 أحرف على الأقل)',
                        'Au moins 6 caractères'
                      )}
                      minLength={6}
                      required
                      className="w-full px-1 py-3 text-sm bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      aria-label={
                        showPass
                          ? tx('إخفاء كلمة المرور', 'Masquer')
                          : tx('إظهار كلمة المرور', 'Afficher')
                      }
                      className="px-3 py-3 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'register' && renderSignupRequirementsBlock()}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 font-bold text-sm hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors disabled:opacity-60 cursor-pointer min-h-[46px] flex items-center justify-center gap-2"
                >
                  {loadingMethod === 'phone' && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {loadingMethod === 'phone'
                      ? mode === 'login'
                        ? tx('جاري تسجيل الدخول...', 'Connexion...')
                        : tx('جاري إنشاء الحساب...', 'Création du compte...')
                      : mode === 'login'
                        ? tx('تسجيل الدخول', 'Se connecter')
                        : tx('إنشاء حساب والدخول للسوق', 'Créer le compte')}
                  </span>
                </button>
              </form>
            </>
          )}

          <div className="pt-3 border-t border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center justify-end gap-2 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline cursor-pointer"
            >
              {tx('سياسة الخصوصية والأمان', 'Politique de confidentialité et sécurité')}
            </button>
          </div>
        </div>
      </div>

      <PrivacySecurityModal
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        onAccept={
          mode === 'register' || Boolean(pendingGoogleUser)
            ? () => setAcceptedPrivacy(true)
            : undefined
        }
      />
    </div>
  );
};
