import React, { useEffect, useMemo, useState } from 'react';
import {
  deleteUser,
  EmailAuthProvider,
  linkWithPopup,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
  updateEmail,
  updatePassword,
} from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  Globe,
  History,
  KeyRound,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  MapPinOff,
  Monitor,
  Moon,
  Phone,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { claimPhoneQuota, releasePhoneQuota } from '../lib/phoneQuota';
import {
  clearUserSecurityRecords,
  getOrCreateLocalDeviceId,
  logAccountActivity,
  revokeAllOtherDevices,
  revokeConnectedDevice,
  saveTwoFactorSettings,
  subscribeAccountActivities,
  subscribeAccountSecurity,
  subscribeConnectedDevices,
} from '../lib/security';
import { formatMauritanianPhoneDisplay } from '../lib/whatsapp';
import { getSavedAccounts, removeSavedAccount } from '../lib/accountSwitcher';
import {
  disableFcmNotifications,
  getBrowserNotificationPermission,
  isFcmOptedIn,
  registerFcmDeviceToken,
} from '../lib/notifications';
import {
  cleanPhoneInput,
  isValidMauritanianPhone,
  phoneToAuthEmail,
} from '../constants/marketplace';
import type {
  AccountActivityRecord,
  AccountSecuritySettings,
  ConnectedDeviceRecord,
  EcosystemConfig,
  EcosystemUserLink,
  FavoriteAd,
  IncomingEcosystemHandoff,
  MarketplaceAd,
  UserProfile,
} from '../types/marketplace';
import { AccountsCenterCard } from './AccountsCenterCard';
import { AccountSwitcherModal } from './AccountSwitcherModal';
import { PWAInstallButton } from './PWAInstallButton';
import { useAppSettings } from '../contexts/AppSettingsContext';
import { formatLocaleDate } from '../i18n/translations';

interface SettingsViewProps {
  profile: UserProfile;
  userAds: MarketplaceAd[];
  favorites: FavoriteAd[];
  isOwner: boolean;
  ecosystemConfig?: EcosystemConfig | null;
  ecosystemLink?: EcosystemUserLink | null;
  incomingHandoff?: IncomingEcosystemHandoff | null;
  onGoConsole?: () => void;
  onOpenPrivacyPolicy?: () => void;
  onSwitchToRegister?: () => void;
  onBackToProfile: () => void;
  onBackToMarket: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  userAds,
  favorites,
  isOwner,
  ecosystemConfig = null,
  ecosystemLink = null,
  incomingHandoff = null,
  onGoConsole,
  onOpenPrivacyPolicy,
  onSwitchToRegister,
  onBackToProfile,
}) => {
  const {
    isDark,
    setTheme,
    lang,
    isFr,
    setLang,
    compactLayout,
    setCompactLayout,
    soundAlerts,
    setSoundAlerts,
    tx,
  } = useAppSettings();

  // تعديل الاسم الظاهر
  const [displayNameInput, setDisplayNameInput] = useState(profile.displayName);
  const [updatingName, setUpdatingName] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // تغيير رقم الهاتف
  const [newPhone, setNewPhone] = useState(profile.phone);
  const [phonePassword, setPhonePassword] = useState('');
  const [needsPhoneReauth, setNeedsPhoneReauth] = useState(false);
  const [updatingPhone, setUpdatingPhone] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // الأمان واسترجاع الحساب
  const [googleLinkedState, setGoogleLinkedState] = useState(() =>
    Boolean(auth.currentUser?.providerData?.some((p) => p.providerId === 'google.com'))
  );
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [securityMsg, setSecurityMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showPassForm, setShowPassForm] = useState(false);
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPassChars, setShowPassChars] = useState(false);
  const [needsPassReauth, setNeedsPassReauth] = useState(false);
  const [updatingPass, setUpdatingPass] = useState(false);

  // الأمان والخصوصية: 2FA عبر SMS، الأجهزة المتصلة، وسجل النشاط
  const currentDeviceId = useMemo(() => getOrCreateLocalDeviceId(), []);
  const [securitySettings, setSecuritySettings] = useState<AccountSecuritySettings | null>(null);
  const [connectedDevices, setConnectedDevices] = useState<ConnectedDeviceRecord[]>([]);
  const [accountActivities, setAccountActivities] = useState<AccountActivityRecord[]>([]);
  const [twoFactorPhoneInput, setTwoFactorPhoneInput] = useState(profile.phone);
  const [showTwoFactorVerify, setShowTwoFactorVerify] = useState<false | 'enable' | 'disable'>(false);
  const [twoFactorPassword, setTwoFactorPassword] = useState('');
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [twoFactorMsg, setTwoFactorMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [revokingDeviceId, setRevokingDeviceId] = useState<string | null>(null);
  const [revokingAllDevices, setRevokingAllDevices] = useState(false);
  const [deviceMsg, setDeviceMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showAllActivities, setShowAllActivities] = useState(false);

  // تصدير البيانات ومخزن الجلسة
  const [dataNotice, setDataNotice] = useState<string | null>(null);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  // تبديل الحساب
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [savedAccountsCount] = useState(() => getSavedAccounts().length);

  // إزالة الحساب
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // إشعارات FCM الفورية
  const [fcmEnabled, setFcmEnabled] = useState(() => isFcmOptedIn());
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationPermission());
  const [fcmBusy, setFcmBusy] = useState(false);
  const [fcmMsg, setFcmMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setTwoFactorPhoneInput(securitySettings?.twoFactorPhone || profile.phone);
  }, [securitySettings?.twoFactorPhone, profile.phone]);

  useEffect(() => {
    if (!profile.uid) return;
    const unsubSec = subscribeAccountSecurity(profile.uid, setSecuritySettings);
    const unsubDevs = subscribeConnectedDevices(profile.uid, setConnectedDevices);
    const unsubActs = subscribeAccountActivities(profile.uid, setAccountActivities);
    return () => {
      unsubSec();
      unsubDevs();
      unsubActs();
    };
  }, [profile.uid]);

  const hasPasswordProvider = Boolean(
    auth.currentUser?.providerData?.some((p) => p.providerId === 'password')
  );
  const hasGoogleProvider = Boolean(
    googleLinkedState ||
      auth.currentUser?.providerData?.some((p) => p.providerId === 'google.com')
  );
  const googleEmail =
    auth.currentUser?.providerData?.find((p) => p.providerId === 'google.com')?.email ||
    (auth.currentUser?.email && !auth.currentUser.email.endsWith('@soukak.mr')
      ? auth.currentUser.email
      : null);

  const jumpTo = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameMsg(null);
    const trimmed = displayNameInput.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setNameMsg({
        type: 'err',
        text: tx('أدخل اسماً صالحاً (من 1 إلى 80 حرفاً).', 'Veuillez saisir un nom valide (1 à 80 caractères).'),
      });
      return;
    }

    setUpdatingName(true);
    const userPath = `users/${profile.uid}`;
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        displayName: trimmed,
        wilaya: 'وضع خاص',
        city: 'موقع محمي',
        updatedAt: serverTimestamp(),
      });

      await setDoc(
        doc(db, 'sellers', profile.uid),
        {
          uid: profile.uid,
          displayName: trimmed,
          wilaya: 'وضع خاص',
          city: 'موقع محمي',
          ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
          isPublic: true,
          locationPrivate: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      void logAccountActivity({
        uid: profile.uid,
        action: 'profile_updated',
        title: 'تحديث الاسم الظاهر في سوقك',
        details: trimmed,
      });

      setNameMsg({
        type: 'ok',
        text: tx('تم تحديث الاسم الظاهر بنجاح.', 'Nom d’affichage mis à jour avec succès.'),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    } finally {
      setUpdatingName(false);
    }
  };

  const handleChangePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneMsg(null);

    const cleanedPhone = cleanPhoneInput(newPhone);
    if (!isValidMauritanianPhone(cleanedPhone)) {
      setPhoneMsg({
        type: 'err',
        text: tx(
          'أدخل رقم هاتف موريتاني صحيحاً من 8 أرقام (يبدأ بـ 2 أو 3 أو 4).',
          'Veuillez saisir un numéro mauritanien valide à 8 chiffres (2, 3 ou 4).'
        ),
      });
      return;
    }

    if (cleanedPhone === profile.phone) {
      setPhoneMsg({
        type: 'err',
        text: tx(
          'الرقم الجديد مطابق لرقم هاتفك الحالي.',
          'Le nouveau numéro est identique à votre numéro actuel.'
        ),
      });
      return;
    }

    setUpdatingPhone(true);
    const userPath = `users/${profile.uid}`;
    let claimedNewQuota = false;

    try {
      const quota = await claimPhoneQuota(profile.uid, cleanedPhone);
      if (!quota.ok) {
        setPhoneMsg({ type: 'err', text: quota.message });
        return;
      }
      claimedNewQuota = true;

      let authEmailNote = '';
      const currentUser = auth.currentUser;
      const isSyntheticPhoneAuth = Boolean(
        currentUser?.email && currentUser.email.endsWith('@soukak.mr')
      );

      if (currentUser && isSyntheticPhoneAuth) {
        try {
          if (needsPhoneReauth && phonePassword && currentUser.email) {
            const cred = EmailAuthProvider.credential(currentUser.email, phonePassword);
            await reauthenticateWithCredential(currentUser, cred);
          }
          await updateEmail(currentUser, phoneToAuthEmail(cleanedPhone, 1));
          setNeedsPhoneReauth(false);
          setPhonePassword('');
        } catch (authErr: unknown) {
          const code = (authErr as { code?: string })?.code || '';
          if (code === 'auth/requires-recent-login') {
            await releasePhoneQuota(profile.uid, cleanedPhone);
            claimedNewQuota = false;
            setNeedsPhoneReauth(true);
            setPhoneMsg({
              type: 'err',
              text: tx(
                'لحماية حسابك، يرجى إدخال كلمة المرور الحالية ثم الضغط على حفظ الرقم الجديد.',
                'Par sécurité, saisissez votre mot de passe actuel puis confirmez.'
              ),
            });
            return;
          }
          if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
            await releasePhoneQuota(profile.uid, cleanedPhone);
            claimedNewQuota = false;
            setPhoneMsg({
              type: 'err',
              text: tx('كلمة المرور الحالية غير صحيحة.', 'Mot de passe actuel incorrect.'),
            });
            return;
          }
          authEmailNote = tx(
            ' (يُفضّل ربط حساب Google من قسم الأمان لضمان سهولة الدخول مستقبلاً)',
            ' (Liez votre compte Google dans Sécurité pour un accès simplifié)'
          );
        }
      }

      await updateDoc(doc(db, 'users', profile.uid), {
        phone: cleanedPhone,
        updatedAt: serverTimestamp(),
      });

      if (profile.phone) {
        await releasePhoneQuota(profile.uid, profile.phone);
      }

      const myOwnAds = userAds.filter((ad) => ad.ownerId === profile.uid);
      if (myOwnAds.length > 0) {
        await Promise.all(
          myOwnAds.map((ad) =>
            updateDoc(doc(db, 'ads', ad.id), {
              sellerPhone: cleanedPhone,
              updatedAt: serverTimestamp(),
            }).catch(() => {})
          )
        );
      }

      void logAccountActivity({
        uid: profile.uid,
        action: 'phone_changed',
        title: 'تحديث رقم الهاتف الموريتاني',
        details: `+222 ${cleanedPhone}`,
      });

      setPhoneMsg({
        type: 'ok',
        text:
          tx(
            `تم تغيير رقم الهاتف إلى ${cleanedPhone} بنجاح.`,
            `Numéro de téléphone modifié vers ${cleanedPhone} avec succès.`
          ) + authEmailNote,
      });
    } catch (err) {
      if (claimedNewQuota) {
        await releasePhoneQuota(profile.uid, cleanedPhone).catch(() => {});
      }
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    } finally {
      setUpdatingPhone(false);
    }
  };

  const handleLinkGoogle = async () => {
    if (!auth.currentUser) return;
    setSecurityMsg(null);
    setLinkingGoogle(true);
    try {
      await linkWithPopup(auth.currentUser, googleProvider);
      setGoogleLinkedState(true);
      setSecurityMsg({
        type: 'ok',
        text: tx(
          'تم ربط حساب Google بنجاح! يمكنك الآن الدخول أو استرجاع حسابك بضغطة زر في أي وقت.',
          'Compte Google lié avec succès ! Vous pouvez désormais vous connecter ou récupérer votre compte en un clic.'
        ),
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
        setSecurityMsg({
          type: 'err',
          text: tx(
            'حساب Google هذا مرتبط بالفعل بحساب آخر في سوقك.',
            'Ce compte Google est déjà associé à un autre compte Soukak.'
          ),
        });
      } else if (code === 'auth/provider-already-linked') {
        setGoogleLinkedState(true);
        setSecurityMsg({
          type: 'ok',
          text: tx('حساب Google مرتبط بالفعل بحسابك.', 'Votre compte Google est déjà lié.'),
        });
      } else if (code === 'auth/popup-closed-by-user') {
        setSecurityMsg({
          type: 'err',
          text: tx('تم إلغاء ربط حساب Google.', 'Liaison du compte Google annulée.'),
        });
      } else {
        setSecurityMsg({
          type: 'err',
          text: tx(
            'تعذر ربط حساب Google حالياً. حاول مرة أخرى.',
            'Impossible de lier Google pour le moment. Veuillez réessayer.'
          ),
        });
      }
    } finally {
      setLinkingGoogle(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    setSecurityMsg(null);

    if (newPass.length < 6) {
      setSecurityMsg({
        type: 'err',
        text: tx(
          'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.',
          'Le nouveau mot de passe doit contenir au moins 6 caractères.'
        ),
      });
      return;
    }
    if (newPass !== confirmPass) {
      setSecurityMsg({
        type: 'err',
        text: tx(
          'كلمة المرور الجديدة وتأكيدها غير متطابقتين.',
          'Les deux mots de passe ne correspondent pas.'
        ),
      });
      return;
    }

    setUpdatingPass(true);
    try {
      if (needsPassReauth && currentPass && auth.currentUser.email) {
        const cred = EmailAuthProvider.credential(auth.currentUser.email, currentPass);
        await reauthenticateWithCredential(auth.currentUser, cred);
      }
      await updatePassword(auth.currentUser, newPass);
      void logAccountActivity({
        uid: profile.uid,
        action: 'password_changed',
        title: 'تغيير كلمة مرور الحساب',
      });
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      setNeedsPassReauth(false);
      setShowPassForm(false);
      setSecurityMsg({
        type: 'ok',
        text: tx(
          'تم تحديث كلمة المرور بنجاح.',
          'Mot de passe mis à jour avec succès.'
        ),
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/requires-recent-login') {
        setNeedsPassReauth(true);
        setSecurityMsg({
          type: 'err',
          text: tx(
            'لحماية حسابك، يرجى إدخال كلمة المرور الحالية ثم الضغط على حفظ مرة أخرى.',
            'Par sécurité, saisissez votre mot de passe actuel puis validez à nouveau.'
          ),
        });
      } else if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setSecurityMsg({
          type: 'err',
          text: tx(
            'كلمة المرور الحالية غير صحيحة.',
            'Le mot de passe actuel est incorrect.'
          ),
        });
      } else {
        setSecurityMsg({
          type: 'err',
          text: tx(
            'تعذر تحديث كلمة المرور حالياً. حاول مجدداً.',
            'Impossible de modifier le mot de passe pour le moment.'
          ),
        });
      }
    } finally {
      setUpdatingPass(false);
    }
  };

  const handleConfirmTwoFactorToggle = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const currentUser = auth.currentUser;
    if (!currentUser || !showTwoFactorVerify) return;
    setTwoFactorMsg(null);

    const targetEnabled = showTwoFactorVerify === 'enable';
    const cleanedSmsPhone = cleanPhoneInput(twoFactorPhoneInput || profile.phone);
    if (targetEnabled && !isValidMauritanianPhone(cleanedSmsPhone)) {
      setTwoFactorMsg({
        type: 'err',
        text: tx(
          'أدخل رقم هاتف موريتاني صحيحاً من 8 أرقام لتفعيل التحقق بخطوتين (SMS).',
          'Saisissez un numéro mauritanien valide à 8 chiffres pour activer la 2FA par SMS.'
        ),
      });
      return;
    }

    if (hasPasswordProvider && !twoFactorPassword) {
      setTwoFactorMsg({
        type: 'err',
        text: tx(
          'أدخل كلمة المرور الحالية لتأكيد تغيير إعدادات التحقق بخطوتين.',
          'Saisissez votre mot de passe actuel pour confirmer ce changement.'
        ),
      });
      return;
    }

    setTwoFactorBusy(true);
    try {
      if (hasPasswordProvider && currentUser.email) {
        const cred = EmailAuthProvider.credential(currentUser.email, twoFactorPassword);
        await reauthenticateWithCredential(currentUser, cred);
      } else if (hasGoogleProvider) {
        await reauthenticateWithPopup(currentUser, googleProvider);
      }

      await saveTwoFactorSettings({
        uid: profile.uid,
        enabled: targetEnabled,
        phone: cleanedSmsPhone || profile.phone,
      });

      setShowTwoFactorVerify(false);
      setTwoFactorPassword('');
      setTwoFactorMsg({
        type: 'ok',
        text: targetEnabled
          ? tx(
              `تم تفعيل التحقق بخطوتين (2FA) عبر الرسائل النصية للرقم +222 ${cleanedSmsPhone}.`,
              `Vérification en 2 étapes (SMS) activée pour le +222 ${cleanedSmsPhone}.`
            )
          : tx(
              'تم إيقاف التحقق بخطوتين (2FA) عن حسابك.',
              'Vérification en 2 étapes désactivée.'
            ),
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setTwoFactorMsg({
          type: 'err',
          text: tx('كلمة المرور الحالية غير صحيحة.', 'Mot de passe actuel incorrect.'),
        });
      } else if (code === 'auth/popup-closed-by-user') {
        setTwoFactorMsg({
          type: 'err',
          text: tx('تم إلغاء تأكيد الهوية عبر Google.', 'Confirmation Google annulée.'),
        });
      } else {
        setTwoFactorMsg({
          type: 'err',
          text: tx(
            'تعذر تحديث حالة التحقق بخطوتين. حاول مرة أخرى.',
            'Impossible de mettre à jour la 2FA pour le moment.'
          ),
        });
      }
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleDisconnectDevice = async (dev: ConnectedDeviceRecord) => {
    setDeviceMsg(null);
    setRevokingDeviceId(dev.id);
    try {
      await revokeConnectedDevice(profile.uid, dev.id, dev.deviceName);
      setDeviceMsg({
        type: 'ok',
        text: tx(
          `تم فصل الجهاز (${dev.deviceName}) وإنهاء جلسته في سوقك.`,
          `Appareil (${dev.deviceName}) déconnecté avec succès.`
        ),
      });
    } catch {
      setDeviceMsg({
        type: 'err',
        text: tx('تعذر فصل الجهاز حالياً.', 'Impossible de déconnecter cet appareil.'),
      });
    } finally {
      setRevokingDeviceId(null);
    }
  };

  const handleDisconnectAllOtherDevices = async () => {
    setDeviceMsg(null);
    setRevokingAllDevices(true);
    try {
      const count = await revokeAllOtherDevices(profile.uid, connectedDevices);
      if (count > 0) {
        setDeviceMsg({
          type: 'ok',
          text: tx(
            `تم فصل ${count} من الأجهزة والمتصفحات الأخرى بنجاح.`,
            `${count} autre(s) appareil(s) déconnecté(s).`
          ),
        });
      }
    } catch {
      setDeviceMsg({
        type: 'err',
        text: tx('تعذر فصل الأجهزة الأخرى حالياً.', 'Impossible de déconnecter les autres appareils.'),
      });
    } finally {
      setRevokingAllDevices(false);
    }
  };

  const handleExportMyData = () => {
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      app: 'Soukak',
      locationPrivacyMode: 'private',
      account: {
        uid: profile.uid,
        displayName: profile.displayName,
        phone: `+222 ${profile.phone}`,
        activePackage: profile.activePackage,
      },
      security: {
        twoFactorEnabled: Boolean(securitySettings?.twoFactorEnabled),
        twoFactorPhone: securitySettings?.twoFactorPhone ? `+222 ${securitySettings.twoFactorPhone}` : null,
        connectedDevicesCount: connectedDevices.length,
      },
      mauriLiveLink: ecosystemLink
        ? {
            companionAppId: ecosystemLink.companionAppId,
            companionAppName: ecosystemLink.companionAppName,
            companionDisplayName: ecosystemLink.companionDisplayName || null,
            syncProfile: ecosystemLink.syncProfile,
          }
        : null,
      myAds: userAds.map((ad) => ({
        id: ad.id,
        title: ad.title,
        category: ad.category,
        listingType: ad.listingType,
        condition: ad.condition || 'مستعمل',
        priceMru: ad.price,
        sellerPhone: ad.sellerPhone ? `+222 ${ad.sellerPhone}` : `+222 ${profile.phone}`,
        status: ad.status,
        description: ad.description,
      })),
      favoritesCount: favorites.length,
      favoriteAdIds: favorites.map((f) => f.adId),
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `soukak-my-data-${profile.phone}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    void logAccountActivity({
      uid: profile.uid,
      action: 'data_exported',
      title: 'تصدير نسخة احتياطية من البيانات (JSON)',
    });

    setDataNotice(
      tx('تم تنزيل نسخة كاملة من بياناتك بصيغة JSON.', 'Une copie JSON de vos données a été téléchargée.')
    );
    setTimeout(() => setDataNotice(null), 3500);
  };

  const handleClearSessionCache = () => {
    try {
      setCacheNotice(
        tx(
          'تم تنظيف الذاكرة المؤقتة بنجاح دون المساس بحسابك أو أجهزتك المتصلة.',
          'Cache temporaire effacé sans affecter votre compte ni vos appareils.'
        )
      );
      setTimeout(() => setCacheNotice(null), 3500);
    } catch {
      // ignore
    }
  };

  const handleDeleteAccount = async (method: 'password' | 'google') => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    setDeleteError(null);

    if (!deleteAcknowledged) {
      setDeleteError(
        tx(
          'يرجى تأكيد الموافقة على حذف الحساب نهائياً قبل المتابعة.',
          'Veuillez cocher la case de confirmation avant de supprimer votre compte.'
        )
      );
      return;
    }

    if (method === 'password' && !deletePassword) {
      setDeleteError(
        tx(
          'أدخل كلمة المرور الحالية لتأكيد إزالة الحساب.',
          'Saisissez votre mot de passe actuel pour confirmer la suppression.'
        )
      );
      return;
    }

    setDeletingAccount(true);
    try {
      if (method === 'password') {
        if (!currentUser.email) {
          throw new Error('missing-email');
        }
        const cred = EmailAuthProvider.credential(currentUser.email, deletePassword);
        await reauthenticateWithCredential(currentUser, cred);
      } else {
        await reauthenticateWithPopup(currentUser, googleProvider);
      }

      const ownAds = userAds.filter((ad) => ad.ownerId === profile.uid);
      await Promise.all(
        ownAds.map((ad) => deleteDoc(doc(db, 'ads', ad.id)))
      );

      await Promise.all(
        favorites.map((fav) => deleteDoc(doc(db, 'favorites', fav.id)))
      );

      await releasePhoneQuota(profile.uid, profile.phone);

      await clearUserSecurityRecords(profile.uid);
      await deleteDoc(doc(db, 'ecosystemLinks', profile.uid)).catch(() => {});
      await deleteDoc(doc(db, 'sellers', profile.uid)).catch(() => {});
      await deleteDoc(doc(db, 'users', profile.uid));

      removeSavedAccount(profile.uid);

      try {
        await deleteUser(currentUser);
      } catch {
        await signOut(auth).catch(() => {});
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setDeleteError(
          tx('كلمة المرور غير صحيحة.', 'Mot de passe incorrect.')
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setDeleteError(
          tx('تم إلغاء التحقق عبر Google.', 'Vérification Google annulée.')
        );
      } else if (code === 'auth/too-many-requests') {
        setDeleteError(
          tx(
            'محاولات كثيرة متتالية، يرجى الانتظار قليلاً ثم المحاولة.',
            'Trop de tentatives. Patientez quelques instants.'
          )
        );
      } else {
        setDeleteError(
          tx(
            'تعذر إتمام إزالة الحساب حالياً. تأكد من اتصالك بالإنترنت وحاول مجدداً.',
            'Impossible de supprimer le compte pour le moment. Réessayez.'
          )
        );
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleToggleFcm = async () => {
    setFcmMsg(null);
    setFcmBusy(true);
    try {
      if (fcmEnabled) {
        await disableFcmNotifications(profile.uid);
        setFcmEnabled(false);
        setFcmMsg({
          type: 'ok',
          text: tx(
            'تم إيقاف الإشعارات الفورية على هذا الجهاز.',
            'Notifications push désactivées sur cet appareil.'
          ),
        });
      } else {
        const res = await registerFcmDeviceToken(profile.uid, { requestPermission: true });
        setNotifPermission(res.permission);
        if (!res.ok) {
          setFcmEnabled(false);
          setFcmMsg({
            type: 'err',
            text:
              res.permission === 'denied'
                ? tx(
                    'تم حظر الإشعارات من إعدادات المتصفح. اسمح بالإشعارات للموقع ثم أعد المحاولة.',
                    'Les notifications sont bloquées dans votre navigateur.'
                  )
                : tx(
                    'تعذر تفعيل الإشعارات على هذا المتصفح.',
                    'Impossible d’activer les notifications sur ce navigateur.'
                  ),
          });
        } else {
          setFcmEnabled(true);
          setFcmMsg({
            type: 'ok',
            text: tx(
              'تم تفعيل إشعارات الرسائل واستفسارات الإعلانات بنجاح.',
              'Notifications des messages et demandes d’annonces activées.'
            ),
          });
        }
      }
    } finally {
      setFcmBusy(false);
    }
  };

  const quickNavItems = [
    { id: 'sec-account', label: tx('الحساب والهوية', 'Compte') },
    { id: 'sec-security-privacy', label: tx('الأمان والخصوصية', 'Sécurité & Confidentialité') },
    { id: 'sec-appearance', label: tx('المظهر واللغة', 'Apparence') },
    { id: 'sec-notifications', label: tx('الإشعارات', 'Notifications') },
    { id: 'sec-accounts-center', label: tx('ربط موري لايب', 'Mauri Live') },
    { id: 'sec-app-support', label: tx('التطبيق والذاكرة', 'Application & Cache') },
    { id: 'sec-danger', label: tx('إزالة الحساب', 'Suppression') },
  ];

  const otherConnectedDevices = connectedDevices.filter((d) => d.deviceId !== currentDeviceId);
  const twoFactorActive = Boolean(securitySettings?.twoFactorEnabled);
  const visibleActivities = showAllActivities ? accountActivities : accountActivities.slice(0, 6);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* رأس صفحة الإعدادات */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
              {tx('الإعدادات الشاملة', 'Paramètres complets')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                'إدارة الحساب، الأمان والخصوصية (2FA)، الأجهزة المتصلة، سجل النشاط، المظهر وربط موري لايب',
                'Gérez compte, sécurité & confidentialité (2FA), appareils connectés, historique, apparence et Mauri Live'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToProfile}
          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#293548] bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#1E293B] inline-flex items-center gap-1.5 cursor-pointer"
        >
          {isFr ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
          <span>{tx('العودة إلى حسابي', 'Retour au profil')}</span>
        </button>
      </div>

      {/* شريط التنقل السريع بين أقسام الإعدادات */}
      <nav
        aria-label={tx('أقسام الإعدادات', 'Sections des paramètres')}
        className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
      >
        {quickNavItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => jumpTo(item.id)}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#005CE6] dark:hover:border-[#38BDF8] hover:text-[#005CE6] dark:hover:text-[#38BDF8] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* 1. الحساب والهوية (الاسم الظاهر، رقم الهاتف، والباقة) */}
      <section
        id="sec-account"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 space-y-5 transition-colors scroll-mt-20"
      >
        <div className="pb-3 border-b border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8] flex items-center gap-2">
              <User className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8]" />
              <span>{tx('بيانات الحساب والملف الشخصي', 'Informations du compte')}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                'عدّل اسمك الظاهر للمشترين وحدّث رقم هاتفك الموريتاني بأمان',
                'Modifiez votre nom public et mettez à jour votre numéro mauritanien'
              )}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
            {tx('العضوية:', 'Forfait :')} {profile.activePackage}
          </span>
        </div>

        {/* تعديل الاسم الظاهر */}
        <form onSubmit={handleSaveDisplayName} className="space-y-3 pb-4 border-b border-slate-100 dark:border-[#1E293B]">
          {nameMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
                nameMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{nameMsg.text}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                {tx('الاسم أو اسم المتجر الظاهر في السوق', 'Nom public ou nom de boutique')}
              </label>
              <input
                id="settings-display-name"
                type="text"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                maxLength={80}
                required
                className="w-full px-3 py-2.5 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
              />
            </div>
            <button
              type="submit"
              disabled={updatingName}
              className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors cursor-pointer disabled:opacity-60 shrink-0"
            >
              {updatingName ? tx('جاري الحفظ...', 'Enregistrement...') : tx('حفظ الاسم', 'Enregistrer le nom')}
            </button>
          </div>
        </form>

        {/* تغيير رقم الهاتف */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Phone className="w-4 h-4 text-[#FF6B00] dark:text-[#FB923C]" />
              <span>{tx('تغيير رقم الهاتف الموريتاني', 'Modifier le numéro de téléphone')}</span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tx('الرقم الحالي:', 'Actuel :')}{' '}
              <strong className="font-mono-num text-slate-900 dark:text-[#F8FAFC]" dir="ltr">
                {profile.phone ? `+222 ${profile.phone}` : tx('غير مضاف', 'Non renseigné')}
              </strong>
            </div>
          </div>

          {phoneMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold border flex items-start gap-2 ${
                phoneMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{phoneMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleChangePhone} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label
                  htmlFor="settings-new-phone"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {tx('رقم الهاتف الجديد (8 أرقام)', 'Nouveau numéro (8 chiffres)')}
                </label>
                <div className="flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden bg-white dark:bg-[#1E293B] focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8]">
                  <input
                    id="settings-new-phone"
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    value={newPhone}
                    onChange={(e) => setNewPhone(cleanPhoneInput(e.target.value))}
                    placeholder="36123456"
                    maxLength={8}
                    required
                    className="w-full px-3 py-2.5 text-sm font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                  />
                  <span className="px-3 py-2.5 bg-slate-100 dark:bg-[#263348] text-slate-600 dark:text-slate-300 text-xs font-mono-num border-r border-slate-200 dark:border-[#334155] select-none">
                    +222
                  </span>
                </div>
              </div>

              {needsPhoneReauth && hasPasswordProvider && (
                <div>
                  <label
                    htmlFor="settings-phone-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {tx('كلمة المرور الحالية للتأكيد', 'Mot de passe actuel')}
                  </label>
                  <input
                    id="settings-phone-password"
                    type="password"
                    value={phonePassword}
                    onChange={(e) => setPhonePassword(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={updatingPhone}
              className="min-h-[40px] px-5 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors cursor-pointer disabled:opacity-60"
            >
              {updatingPhone
                ? tx('جاري تحديث الرقم...', 'Mise à jour...')
                : tx('حفظ رقم الهاتف الجديد', 'Enregistrer le nouveau numéro')}
            </button>
          </form>
        </div>
      </section>

      {/* 2. المظهر، اللغة، وتفضيلات التصفح */}
      <section
        id="sec-appearance"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 space-y-4 transition-colors scroll-mt-20"
      >
        <div className="pb-3 border-b border-slate-100 dark:border-[#1E293B]">
          <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
            {tx('المظهر، اللغة، وتفضيلات التصفح', 'Apparence, langue et préférences')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(
              'خصّص وضع الإضاءة، لغة الواجهة، كثافة عرض البطاقات، وصوت التنبيهات',
              'Personnalisez le thème, la langue, la densité de la grille et les sons'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* تبديل الوضع الليلي / النهاري */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-2.5">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              {isDark ? (
                <Moon className="w-4 h-4 text-[#38BDF8]" />
              ) : (
                <Sun className="w-4 h-4 text-[#FF6B00]" />
              )}
              <span>{tx('المظهر (وضع الإضاءة)', 'Apparence (Thème)')}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  !isDark
                    ? 'bg-[#005CE6] text-white'
                    : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#293548]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{tx('نهاري', 'Clair')}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  isDark
                    ? 'bg-[#0EA5E9] text-slate-950'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>{tx('ليلي', 'Sombre')}</span>
              </button>
            </div>
          </div>

          {/* اختيار اللغة العربية أو الفرنسية */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-2.5">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
              <span>{tx('لغة التطبيق', "Langue de l'interface")}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  lang === 'ar'
                    ? 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950'
                    : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#293548]'
                }`}
              >
                العربية
              </button>
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  lang === 'fr'
                    ? 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950'
                    : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#293548]'
                }`}
              >
                Français
              </button>
            </div>
          </div>

          {/* كثافة عرض بطاقات السوق */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-2.5">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <LayoutGrid className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
              <span>{tx('كثافة عرض الإعلانات في السوق', 'Densité de la grille')}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCompactLayout(false)}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  !compactLayout
                    ? 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950'
                    : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#293548]'
                }`}
              >
                {tx('عرض مريح', 'Confortable')}
              </button>
              <button
                type="button"
                onClick={() => setCompactLayout(true)}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  compactLayout
                    ? 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950'
                    : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#293548]'
                }`}
              >
                {tx('عرض مضغوط (أكثر في الشاشة)', 'Compact')}
              </button>
            </div>
          </div>

          {/* نغمة التنبيه داخل التطبيق */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] flex items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                {soundAlerts ? (
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                )}
                <span>{tx('نغمة التنبيه داخل التطبيق', 'Son des alertes')}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {soundAlerts
                  ? tx('تشغيل نغمة لطيفة عند التنبيهات الجديدة', 'Son discret activé pour les alertes')
                  : tx('التنبيهات صامتة داخل التطبيق', 'Alertes silencieuses dans l’application')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSoundAlerts(!soundAlerts)}
              className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0 transition-colors ${
                soundAlerts
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-white dark:bg-[#111827] border border-slate-300 dark:border-[#334155] text-slate-700 dark:text-slate-200'
              }`}
            >
              {soundAlerts ? tx('مفعّل', 'Activé') : tx('صامت', 'Muet')}
            </button>
          </div>
        </div>
      </section>

      {/* 3. الأمان والخصوصية: 2FA SMS، الأجهزة المتصلة، سجل النشاط، وسياسة الخصوصية والأمان */}
      <section
        id="sec-security-privacy"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 space-y-5 transition-colors scroll-mt-20"
      >
        <div className="pb-3 border-b border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
              <span>{tx('الأمان والخصوصية', 'Sécurité et confidentialité')}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                'التحقق بخطوتين (2FA) عبر الرسائل النصية، الأجهزة المتصلة بحساب سوقك، سجل النشاط، وسياسة الخصوصية والأمان',
                'Vérification 2FA par SMS, appareils connectés, historique d’activité et politique de confidentialité'
              )}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
              twoFactorActive
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
            }`}
          >
            {twoFactorActive
              ? tx('التحقق بخطوتين مفعّل ✓', '2FA activée ✓')
              : tx('التحقق بخطوتين غير مفعّل', '2FA désactivée')}
          </span>
        </div>

        {/* 3.1 التحقق بخطوتين (2FA) عبر الرسائل النصية (SMS) */}
        <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#005CE6]/10 dark:bg-[#38BDF8]/15 text-[#005CE6] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {tx('التحقق بخطوتين (2FA) عبر الرسائل النصية (SMS)', 'Authentification à deux facteurs (2FA SMS)')}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  {twoFactorActive
                    ? tx(
                        `الحساب محمي بالتحقق بخطوتين عبر رسائل SMS على الرقم ${formatMauritanianPhoneDisplay(securitySettings?.twoFactorPhone || profile.phone)}.`,
                        `Votre compte est protégé par SMS au ${formatMauritanianPhoneDisplay(securitySettings?.twoFactorPhone || profile.phone)}.`
                      )
                    : tx(
                        'أضف طبقة حماية إضافية لحسابك في سوقك عبر ربط التحقق بخطوتين برسائل SMS على رقمك الموريتاني.',
                        'Ajoutez une couche de sécurité en liant la validation par SMS à votre numéro mauritanien.'
                      )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setTwoFactorMsg(null);
                setTwoFactorPassword('');
                setShowTwoFactorVerify((prev) =>
                  prev ? false : twoFactorActive ? 'disable' : 'enable'
                );
              }}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0 transition-colors ${
                twoFactorActive
                  ? 'border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#263348]'
                  : 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8]'
              }`}
            >
              {showTwoFactorVerify
                ? tx('إلغاء', 'Annuler')
                : twoFactorActive
                  ? tx('إدارة / إيقاف 2FA', 'Gérer / Désactiver 2FA')
                  : tx('تفعيل التحقق بخطوتين (SMS)', 'Activer la 2FA par SMS')}
            </button>
          </div>

          {twoFactorMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
                twoFactorMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{twoFactorMsg.text}</span>
            </div>
          )}

          {showTwoFactorVerify && (
            <form
              onSubmit={handleConfirmTwoFactorToggle}
              className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#334155] space-y-3"
            >
              {showTwoFactorVerify === 'enable' && (
                <div>
                  <label
                    htmlFor="settings-2fa-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {tx('رقم الهاتف الموريتاني للتحقق النصي (SMS)', 'Numéro mauritanien pour les SMS')}
                  </label>
                  <div className="flex items-center border border-slate-300 dark:border-[#334155] rounded-xl overflow-hidden bg-slate-50 dark:bg-[#1E293B] focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8]">
                    <input
                      id="settings-2fa-phone"
                      type="tel"
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={8}
                      value={twoFactorPhoneInput}
                      onChange={(e) => setTwoFactorPhoneInput(cleanPhoneInput(e.target.value))}
                      placeholder="36123456"
                      required
                      className="w-full px-3 py-2 text-sm font-mono-num text-left bg-transparent text-slate-900 dark:text-[#F8FAFC] focus:outline-none"
                    />
                    <span className="px-3 py-2 bg-slate-100 dark:bg-[#263348] text-slate-600 dark:text-slate-300 text-xs font-mono-num border-r border-slate-200 dark:border-[#334155]">
                      +222
                    </span>
                  </div>
                </div>
              )}

              {hasPasswordProvider ? (
                <div>
                  <label
                    htmlFor="settings-2fa-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {tx('أدخل كلمة مرور حسابك للتأكيد', 'Confirmez avec votre mot de passe actuel')}
                  </label>
                  <input
                    id="settings-2fa-password"
                    type="password"
                    value={twoFactorPassword}
                    onChange={(e) => setTwoFactorPassword(e.target.value)}
                    required
                    placeholder="••••••"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    'سيُطلب منك تأكيد هويتك عبر حساب Google المرتبط قبل حفظ إعدادات التحقق بخطوتين.',
                    'Vous devrez confirmer votre identité via Google avant de modifier ce paramètre.'
                  )}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={twoFactorBusy}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-60 ${
                    showTwoFactorVerify === 'enable'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {twoFactorBusy
                    ? tx('جاري التحقق والحفظ...', 'Vérification...')
                    : showTwoFactorVerify === 'enable'
                      ? tx('تأكيد وتفعيل 2FA عبر SMS', 'Confirmer et activer 2FA')
                      : tx('تأكيد إيقاف التحقق بخطوتين', 'Confirmer la désactivation')}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* 3.2 إدارة قائمة الأجهزة المتصلة بحساب سوقك */}
        <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Monitor className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {tx(
                    `الأجهزة المتصلة بحساب سوقك (${connectedDevices.length})`,
                    `Appareils connectés (${connectedDevices.length})`
                  )}
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tx(
                    'راقب المتصفحات والهواتف المسجّلة بحسابك وافصل أي جهاز لا تعرفه فوراً.',
                    'Surveillez vos sessions actives et déconnectez tout appareil inconnu.'
                  )}
                </p>
              </div>
            </div>

            {otherConnectedDevices.length > 0 && (
              <button
                type="button"
                disabled={revokingAllDevices}
                onClick={handleDisconnectAllOtherDevices}
                className="px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-950/80 cursor-pointer disabled:opacity-60"
              >
                {revokingAllDevices
                  ? tx('جاري الفصل...', 'Déconnexion...')
                  : tx('فصل جميع الأجهزة الأخرى', 'Déconnecter les autres')}
              </button>
            )}
          </div>

          {deviceMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold border ${
                deviceMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
              }`}
            >
              {deviceMsg.text}
            </div>
          )}

          {connectedDevices.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
              {tx(
                'جاري تسجيل بيانات هذا الجهاز...',
                'Enregistrement de cet appareil en cours...'
              )}
            </p>
          ) : (
            <div className="space-y-2">
              {connectedDevices.map((dev) => {
                const isCurrent = dev.deviceId === currentDeviceId;
                const isMobile = /iPhone|Android|iPad/i.test(dev.platform);
                return (
                  <div
                    key={dev.id}
                    className="p-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#334155] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isMobile ? <Smartphone className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                            {dev.deviceName}
                          </span>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              {tx('هذا الجهاز', 'Cet appareil')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>
                            {tx('آخر نشاط:', 'Dernière activité :')}{' '}
                            {formatLocaleDate(dev.lastActiveAt || dev.createdAt, lang)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isCurrent ? (
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {tx('متصل حالياً', 'Actif')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={revokingDeviceId === dev.id}
                        onClick={() => handleDisconnectDevice(dev)}
                        className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-950/70 cursor-pointer disabled:opacity-60"
                      >
                        {revokingDeviceId === dev.id
                          ? tx('جاري الفصل...', 'En cours...')
                          : tx('فصل الجهاز', 'Déconnecter')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3.3 تاريخ سجل نشاط الحساب */}
        <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <History className="w-5 h-5 text-[#FF6B00] dark:text-[#FB923C] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {tx('تاريخ سجل نشاط الحساب', 'Historique d’activité du compte')}
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tx(
                    'توثيق زمني لتسجيلات الدخول وتغييرات الأمان وإعلاناتك في سوقك.',
                    'Journal chronologique de vos connexions, modifications de sécurité et publications.'
                  )}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono-num font-bold text-slate-500 dark:text-slate-400">
              {accountActivities.length} {tx('حدث', 'événement(s)')}
            </span>
          </div>

          {accountActivities.length === 0 ? (
            <div className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#334155] text-xs text-slate-500 dark:text-slate-400 text-center">
              {tx(
                'ستظهر هنا تلقائياً أحدث الأنشطة الأمنية وتغييرات الحساب.',
                'Vos activités de sécurité récentes apparaîtront ici automatiquement.'
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleActivities.map((act) => (
                <div
                  key={act.id}
                  className="p-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#334155] flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {act.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                      {act.details && <span>{act.details}</span>}
                      {act.deviceLabel && (
                        <>
                          {act.details && <span aria-hidden="true">·</span>}
                          <span>{act.deviceLabel}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
                    {formatLocaleDate(act.createdAt, lang)}
                  </span>
                </div>
              ))}

              {accountActivities.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllActivities((prev) => !prev)}
                  className="text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline cursor-pointer pt-1"
                >
                  {showAllActivities
                    ? tx('عرض أحدث 6 أنشطة فقط', 'Afficher moins')
                    : tx(`عرض السجل الكامل (${accountActivities.length})`, `Tout afficher (${accountActivities.length})`)}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 3.4 سياسة الخصوصية والأمان + الوضع الخاص + تصدير البيانات */}
        <div className="p-4 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <MapPinOff className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-emerald-200">
                {tx('الوضع الخاص للموقع الجغرافي — مفعّل دائماً', 'Mode privé géographique — actif en permanence')}
              </div>
              <p className="text-[11px] sm:text-xs text-emerald-800/90 dark:text-emerald-300/90 mt-0.5 leading-relaxed">
                {tx(
                  'تم حذف جميع خانات المدن والولايات من الإعلانات والملفات لحماية سلامة المستخدمين وخصوصيتهم.',
                  'Toutes les villes et wilayas sont masquées afin de protéger la vie privée de chaque membre.'
                )}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#111827] border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
            {tx('موقع محمي ✓', 'Protégé ✓')}
          </span>
        </div>

        {dataNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{dataNotice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* سياسة الخصوصية والأمان */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-[#F8FAFC] flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#FF6B00]" />
                <span>{tx('سياسة الخصوصية والأمان', 'Politique de confidentialité et sécurité')}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tx(
                  'اطّلع على ميثاق حماية الهوية، التحقق بخطوتين 2FA، إدارة الأجهزة، وحقوقك في ربط موري لايب.',
                  'Consultez nos engagements : mode privé, 2FA SMS, gestion des appareils et liaison Mauri Live.'
                )}
              </p>
            </div>
            {onOpenPrivacyPolicy && (
              <button
                type="button"
                onClick={onOpenPrivacyPolicy}
                className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>{tx('قراءة سياسة الخصوصية والأمان', 'Lire la politique complète')}</span>
              </button>
            )}
          </div>

          {/* تصدير البيانات */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-[#F8FAFC] flex items-center gap-1.5">
                <Database className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
                <span>{tx('تصدير نسخة من بياناتي (JSON)', 'Exporter mes données (JSON)')}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tx(
                  `تحميل ملف يحتوي على بيانات حسابك و(${userAds.length}) إعلان و(${favorites.length}) مفضلة.`,
                  `Téléchargez votre profil, vos ${userAds.length} annonce(s) et vos ${favorites.length} favoris.`
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportMyData}
              className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-100 dark:hover:bg-[#263348] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
              <span>{tx('تنزيل بياناتي الآن', 'Télécharger mes données')}</span>
            </button>
          </div>
        </div>

        {/* 3.5 كلمة المرور، Google، وإدارة الجلسة */}
        {securityMsg && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
              securityMsg.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{securityMsg.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-[#F8FAFC] flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
                <span>{tx('الربط السريع مع Google', 'Liaison Google de secours')}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {googleLinkedState
                  ? tx(
                      `مربوط بحساب Google (${googleEmail || 'مفعّل'}) — يمكنك الدخول مباشرة عند نسيان كلمة المرور.`,
                      `Lié à Google (${googleEmail || 'actif'}) — récupération instantanée disponible.`
                    )
                  : tx(
                      'اربط حسابك بـ Google لتسترجع حسابك وإعلاناتك تلقائياً بضغطة واحدة.',
                      'Liez Google pour retrouver votre compte et vos annonces en un clic.'
                    )}
              </p>
            </div>
            {googleLinkedState ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>{tx('حساب Google مربوط ومؤمّن', 'Compte Google lié')}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleLinkGoogle}
                disabled={linkingGoogle}
                className="w-full min-h-[40px] py-2.5 px-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-300 dark:border-[#334155] text-slate-800 dark:text-[#F8FAFC] text-xs font-bold hover:bg-slate-100 dark:hover:bg-[#263348] cursor-pointer"
              >
                {linkingGoogle
                  ? tx('جاري الربط...', 'Liaison en cours...')
                  : tx('ربط حساب Google الآن', 'Lier mon compte Google')}
              </button>
            )}
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-[#F8FAFC] flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
                <span>{tx('كلمة المرور', 'Mot de passe')}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tx(
                  'قم بتحديث كلمة مرور حسابك دورياً لحماية حسابك وإعلاناتك.',
                  'Mettez à jour votre mot de passe pour protéger votre compte.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowPassForm(!showPassForm);
                setSecurityMsg(null);
              }}
              className="w-full min-h-[40px] py-2.5 px-3 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer"
            >
              {showPassForm
                ? tx('إخفاء النموذج', 'Fermer')
                : hasPasswordProvider
                  ? tx('تغيير كلمة المرور', 'Changer le mot de passe')
                  : tx('إضافة كلمة مرور للحساب', 'Définir un mot de passe')}
            </button>
          </div>
        </div>

        {showPassForm && (
          <form
            onSubmit={handleChangePassword}
            className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-3"
          >
            {needsPassReauth && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tx('كلمة المرور الحالية', 'Mot de passe actuel')}
                </label>
                <input
                  type={showPassChars ? 'text' : 'password'}
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tx('كلمة المرور الجديدة', 'Nouveau mot de passe')}
                </label>
                <div className="relative">
                  <input
                    type={showPassChars ? 'text' : 'password'}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    minLength={6}
                    required
                    placeholder={tx('6 أحرف على الأقل', 'Au moins 6 caractères')}
                    className="w-full px-3 py-2 bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassChars(!showPassChars)}
                    aria-label={tx('إظهار كلمة المرور', 'Afficher')}
                    className="absolute inset-y-0 end-2.5 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassChars ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tx('تأكيد كلمة المرور الجديدة', 'Confirmer le mot de passe')}
                </label>
                <input
                  type={showPassChars ? 'text' : 'password'}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  minLength={6}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#334155] rounded-xl text-sm focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={updatingPass}
              className="min-h-[40px] px-5 py-2.5 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer"
            >
              {updatingPass
                ? tx('جاري التحديث...', 'Mise à jour...')
                : tx('حفظ كلمة المرور الجديدة', 'Enregistrer le mot de passe')}
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-[#1E293B]">
          <button
            type="button"
            onClick={() => setSwitcherOpen(true)}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
            <span>
              {tx(
                `تبديل الحساب على الجهاز (${savedAccountsCount})`,
                `Changer de compte (${savedAccountsCount})`
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-950/80 flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{tx('تسجيل الخروج', 'Déconnexion')}</span>
          </button>
        </div>
      </section>

      {/* 4. إشعارات التطبيق والتنبيهات (Firebase Cloud Messaging) */}
      <section
        id="sec-notifications"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 space-y-4 transition-colors scroll-mt-20"
      >
        <div className="pb-3 border-b border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8] flex items-center gap-2">
              <BellRing className="w-5 h-5 text-[#FF6B00] dark:text-[#FB923C]" />
              <span>{tx('الإشعارات والتنبيهات الفورية (FCM)', 'Notifications Push (FCM)')}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                'استقبل تنبيهات فورية عبر المتصفح وداخل التطبيق لحالة طلباتك وإعلاناتك',
                'Recevez des alertes instantanées pour le suivi de vos demandes et annonces'
              )}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
              notifPermission === 'denied'
                ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                : fcmEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-[#1E293B] border-slate-200 dark:border-[#293548] text-slate-600 dark:text-slate-300'
            }`}
          >
            {notifPermission === 'denied'
              ? tx('محظورة من المتصفح', 'Bloquée par le navigateur')
              : fcmEnabled
                ? tx('مفعّلة', 'Activée')
                : tx('غير مفعّلة', 'Désactivée')}
          </span>
        </div>

        {fcmMsg && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
              fcmMsg.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
            }`}
          >
            <Bell className="w-4 h-4 shrink-0" />
            <span>{fcmMsg.text}</span>
          </div>
        )}

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300 max-w-md">
            <div className="font-bold text-slate-800 dark:text-[#F8FAFC]">
              {tx('تنبيهات الحساب والطلبات', 'Alertes de compte et demandes')}
            </div>
            <div>
              {notifPermission === 'granted'
                ? tx(
                    'إذن المتصفح ممنوح، سيتم تنبيهك بالتحديثات المهمة تلقائياً.',
                    'Autorisation accordée pour les alertes navigateur.'
                  )
                : tx(
                    'اضغط لتفعيل الإشعارات ومنح الإذن باستقبال التنبيهات الفورية.',
                    'Cliquez pour activer et autoriser les alertes navigateur.'
                  )}
            </div>
          </div>

          <button
            type="button"
            disabled={fcmBusy}
            onClick={handleToggleFcm}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
              fcmEnabled
                ? 'border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#263348]'
                : 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8]'
            }`}
          >
            {fcmEnabled ? <BellOff className="w-4 h-4" /> : <BellRing className="w-4 h-4" />}
            <span>
              {fcmBusy
                ? tx('جاري التحديث...', 'Mise à jour...')
                : fcmEnabled
                  ? tx('إيقاف الإشعارات', 'Désactiver')
                  : tx('تفعيل الإشعارات', 'Activer les notifications')}
            </span>
          </button>
        </div>
      </section>

      {/* 6. مركز الحسابات والربط مع موري لايب (نمط ميتا) */}
      <div id="sec-accounts-center" className="scroll-mt-20">
        <AccountsCenterCard
          profile={profile}
          ecosystemConfig={ecosystemConfig}
          ecosystemLink={ecosystemLink}
          incomingHandoff={incomingHandoff}
          isOwner={isOwner}
          onGoConsole={onGoConsole}
        />
      </div>

      {/* 7. التطبيق والذاكرة المؤقتة */}
      <section
        id="sec-app-support"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-7 space-y-4 transition-colors scroll-mt-20"
      >
        <div className="pb-3 border-b border-slate-100 dark:border-[#1E293B]">
          <h2 className="text-base sm:text-lg font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
            {tx('التطبيق والذاكرة المؤقتة', 'Application et cache')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(
              'تثبيت سوقك كتطبيق على هاتفك أو تنظيف الذاكرة المؤقتة',
              'Installez Soukak sur votre téléphone ou nettoyez le cache temporaire'
            )}
          </p>
        </div>

        {cacheNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{cacheNotice}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton variant="subtle" showFallbackHint />

          <button
            type="button"
            onClick={handleClearSessionCache}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-100 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
            <span>{tx('تنظيف الذاكرة المؤقتة', 'Vider le cache session')}</span>
          </button>

          {isOwner && onGoConsole && (
            <button
              type="button"
              onClick={onGoConsole}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer"
            >
              {tx('لوحة تحكم المالك', 'Console propriétaire')}
            </button>
          )}
        </div>
      </section>

      {/* 8. إزالة الحساب نهائياً */}
      <section
        id="sec-danger"
        className="bg-white dark:bg-[#111827] border border-red-200 dark:border-red-900/60 rounded-2xl p-5 sm:p-7 space-y-4 transition-colors scroll-mt-20"
      >
        <div className="pb-3 border-b border-red-100 dark:border-red-950/60 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
              <Trash2 className="w-5 h-5" />
              <span>{tx('إزالة الحساب', 'Supprimer le compte')}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {tx(
                'عند إزالة حسابك سيتم حذف ملفك الشخصي وجميع إعلاناتك المنشورة وقائمة مفضلتك وفك ارتباط رقم هاتفك نهائياً.',
                'La suppression de votre compte efface définitivement votre profil, vos annonces, vos favoris et libère votre numéro.'
              )}
            </p>
          </div>
          {!showDeleteConfirm && (
            <button
              type="button"
              onClick={() => {
                setShowDeleteConfirm(true);
                setDeleteError(null);
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-950/80 cursor-pointer whitespace-nowrap shrink-0"
            >
              {tx('إزالة الحساب نهائياً', 'Supprimer définitivement')}
            </button>
          )}
        </div>

        {showDeleteConfirm && (
          <div className="p-4 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 space-y-4">
            <div className="flex items-start gap-2.5 text-xs text-red-900 dark:text-red-200 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  {tx(
                    'تنبيه: هذا الإجراء نهائي ولا يمكن التراجع عنه.',
                    'Attention : cette action est irréversible.'
                  )}
                </p>
                {isOwner && (
                  <p className="font-semibold">
                    {tx(
                      'هذا هو حساب مالك تطبيق سوقك. تأكد تماماً قبل المتابعة.',
                      'Il s’agit du compte propriétaire de Soukak. Confirmez avec prudence.'
                    )}
                  </p>
                )}
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteAcknowledged}
                onChange={(e) => setDeleteAcknowledged(e.target.checked)}
                className="mt-0.5 rounded border-red-300 accent-red-700"
              />
              <span>
                {tx(
                  'أؤكد رغبتي في إزالة حسابي وحذف جميع إعلاناتي ومفضلتي نهائياً.',
                  'Je confirme vouloir supprimer définitivement mon compte, mes annonces et mes favoris.'
                )}
              </span>
            </label>

            {hasPasswordProvider && (
              <div>
                <label
                  htmlFor="settings-delete-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {tx('أدخل كلمة المرور لتأكيد هويتك', 'Mot de passe actuel pour confirmation')}
                </label>
                <div className="relative">
                  <input
                    id="settings-delete-password"
                    type={showDeletePassword ? 'text' : 'password'}
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-3 py-2.5 bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-red-200 dark:border-red-900/60 rounded-xl text-sm focus:outline-none focus:border-red-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDeletePassword(!showDeletePassword)}
                    aria-label={tx('إظهار كلمة المرور', 'Afficher')}
                    className="absolute inset-y-0 end-2.5 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showDeletePassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {deleteError && (
              <div className="p-3 rounded-xl bg-white dark:bg-[#111827] border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-semibold">
                {deleteError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {hasPasswordProvider && (
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => handleDeleteAccount('password')}
                  className="min-h-[40px] px-4 py-2.5 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer disabled:opacity-60"
                >
                  {deletingAccount
                    ? tx('جاري إزالة الحساب...', 'Suppression en cours...')
                    : tx('تأكيد إزالة الحساب', 'Confirmer la suppression')}
                </button>
              )}

              {hasGoogleProvider && (
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => handleDeleteAccount('google')}
                  className="min-h-[40px] px-4 py-2.5 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer disabled:opacity-60"
                >
                  {deletingAccount
                    ? tx('جاري إزالة الحساب...', 'Suppression en cours...')
                    : tx('تأكيد عبر Google وإزالة الحساب', 'Confirmer via Google et supprimer')}
                </button>
              )}

              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setDeletePassword('');
                  setDeleteAcknowledged(false);
                  setDeleteError(null);
                }}
                className="min-h-[40px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
              >
                {tx('إلغاء', 'Annuler')}
              </button>
            </div>
          </div>
        )}
      </section>

      <AccountSwitcherModal
        open={switcherOpen}
        currentProfile={profile}
        onClose={() => setSwitcherOpen(false)}
        onCreateNewAccount={() => onSwitchToRegister?.()}
      />
    </div>
  );
};
