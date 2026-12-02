import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeftRight,
  Ban,
  Bell,
  ExternalLink,
  FileText,
  Heart,
  HelpCircle,
  Home,
  Link2,
  LogIn,
  LogOut,
  Plus,
  Settings,
  ShieldAlert,
  User as UserIcon,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  db,
  ensureFirestoreOnline,
  handleFirestoreError,
  OperationType,
  subscribeDocSafely,
  subscribeQuerySafely,
  testConnection,
} from './lib/firebase';
import { claimPhoneQuota } from './lib/phoneQuota';
import { syncAdFavoriteEngagement } from './lib/engagement';
import { rememberSavedAccount } from './lib/accountSwitcher';
import {
  getConnectedDeviceDocId,
  getOrCreateLocalDeviceId,
  logAccountActivity,
  registerOrTouchCurrentDevice,
} from './lib/security';
import {
  buildOutgoingCompanionUrl,
  buildSynchronousCompanionUrl,
  clearIncomingHandoff,
  DEFAULT_ECOSYSTEM_CONFIG,
  extractIncomingHandoffFromLocation,
  isAllowedCompanionOrigin,
  isRunningInIframe,
  linkCompanionAccountInFirestore,
  resolveCompanionDisplayName,
  resolveCompanionTargetUrl,
  sanitizeAppId,
  sanitizeHttpUrl,
  sanitizeMauritanianPhone,
  saveIncomingHandoff,
  verifyIncomingTokenWithServer,
} from './lib/ecosystem';
import {
  getBrowserNotificationPermission,
  isFcmOptedIn,
  markAllNotificationsRead,
  markNotificationRead,
  registerFcmDeviceToken,
  showBrowserPushNotification,
  subscribeToForegroundFcmMessages,
} from './lib/notifications';
import { formatLocaleTime } from './i18n/translations';
import type {
  AdEngagement,
  AdReport,
  AppTab,
  EcosystemConfig,
  EcosystemUserLink,
  FavoriteAd,
  IncomingEcosystemHandoff,
  MarketplaceAd,
  OrderOrSupport,
  RecoveryRequest,
  SearchSignal,
  SellerPublicProfile,
  SellerReview,
  UserNotification,
  UserProfile,
} from './types/marketplace';
import { AppSettingsProvider, useAppSettings } from './contexts/AppSettingsContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGateway } from './components/AuthGateway';
import { MarketplaceFeed } from './components/MarketplaceFeed';
import { FavoritesView } from './components/FavoritesView';
import { PublishAdView } from './components/PublishAdView';
import { OrdersSupportView } from './components/OrdersSupportView';
import { TechnicalSupportView } from './components/TechnicalSupportView';
import { ProfileView } from './components/ProfileView';
import { SettingsView } from './components/SettingsView';
import { AdminPanelView } from './components/AdminPanelView';
import { AdminConsoleV2 } from './components/AdminConsoleV2';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { UserAvatar } from './components/UserAvatar';
import { CompanionSwitcherModal } from './components/CompanionSwitcherModal';
import { PrivacySecurityModal } from './components/PrivacySecurityModal';

function playSoftNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 350);
  } catch {
    // ignore audio autoplay restrictions
  }
}

function SoukakApp() {
  const { tx, lang, isFr, soundAlerts } = useAppSettings();
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [sharedAdIdToOpen, setSharedAdIdToOpen] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const adParam = new URLSearchParams(window.location.search).get('ad')?.trim();
    return adParam || null;
  });
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(new URLSearchParams(window.location.search).get('ad')?.trim());
  });
  const [authPrompt, setAuthPrompt] = useState<{
    mode: 'login' | 'register';
    reason: string;
  } | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [autoProvisioningGoogle, setAutoProvisioningGoogle] = useState(false);
  const googleAutoProvisionedRef = useRef<Set<string>>(new Set());

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [firestoreAds, setFirestoreAds] = useState<MarketplaceAd[]>([]);
  const [adsLoading, setAdsLoading] = useState(true);
  const [firestoreReviews, setFirestoreReviews] = useState<SellerReview[]>([]);
  const [orders, setOrders] = useState<OrderOrSupport[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [sellersMap, setSellersMap] = useState<Record<string, SellerPublicProfile>>({});
  const [favorites, setFavorites] = useState<FavoriteAd[]>([]);
  const [pendingFavoriteIds, setPendingFavoriteIds] = useState<Set<string>>(new Set());
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminAllAds, setAdminAllAds] = useState<MarketplaceAd[]>([]);
  const [adminAllReviews, setAdminAllReviews] = useState<SellerReview[]>([]);
  const [ownerReports, setOwnerReports] = useState<AdReport[]>([]);
  const [ownerRecoveryRequests, setOwnerRecoveryRequests] = useState<RecoveryRequest[]>([]);
  const [adminSearchSignals, setAdminSearchSignals] = useState<SearchSignal[]>([]);
  const [myAdEngagements, setMyAdEngagements] = useState<AdEngagement[]>([]);
  const [mySearchSignals, setMySearchSignals] = useState<SearchSignal[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [toastNotif, setToastNotif] = useState<{
    id?: string;
    title: string;
    body: string;
    conversationId?: string;
  } | null>(null);
  const [ecosystemConfig, setEcosystemConfig] = useState<EcosystemConfig | null>(null);
  const [ecosystemLink, setEcosystemLink] = useState<EcosystemUserLink | null>(null);
  const [incomingHandoff, setIncomingHandoff] = useState<IncomingEcosystemHandoff | null>(null);
  const [companionSwitcherOpen, setCompanionSwitcherOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [bannerPreparedUrl, setBannerPreparedUrl] = useState<string>('');
  const syncedSellerKeyRef = useRef<string | null>(null);
  const knownNotifIdsRef = useRef<Set<string> | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const ecosystemUrlRef = useRef<string | undefined>(undefined);
  const lastAutoLinkedKeyRef = useRef<string | null>(null);
  const loginLoggedUidRef = useRef<string | null>(null);
  const profilePhoneRef = useRef('');
  const langRef = useRef(lang);

  useEffect(() => {
    profilePhoneRef.current = profile?.phone || '';
  }, [profile?.phone]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const authUid = authUser?.uid || '';
  const hasProfile = Boolean(profile);
  const isGuest = !authUser && isGuestMode;
  const isAuthenticated = Boolean(authUid && hasProfile);

  const isOwner = Boolean(
    authUser?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
      authUser?.emailVerified === true
  );
  const isAdmin = isOwner;
  const isBannedAccount = Boolean(profile?.isBanned && !isOwner);
  const hasMarketplaceAccess = (isAuthenticated && !isBannedAccount) || isGuest;

  const requestAuth = (
    mode: 'login' | 'register' = 'login',
    reason?: string
  ) => {
    setAuthPrompt({
      mode,
      reason:
        reason ||
        tx(
          'سجّل دخولك أو أنشئ حساباً مجانياً للاستفادة من هذه الميزة والتواصل مع البائعين.',
          'Connectez-vous ou créez un compte gratuit pour utiliser cette fonctionnalité.'
        ),
    });
  };

  const proceedToAuth = (mode: 'login' | 'register') => {
    setAuthPrompt(null);
    setAuthInitialMode(mode);
    setIsGuestMode(false);
    setActiveTab('home');
  };

  const showToastAlert = (payload: {
    id?: string;
    title: string;
    body: string;
    conversationId?: string;
  }) => {
    setToastNotif(payload);
    if (soundAlerts) {
      playSoftNotificationChime();
    }
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastNotif(null);
    }, 6500);
  };

  const openTab = (tab: AppTab) => {
    if (isGuest && tab !== 'home' && tab !== 'tech_support') {
      const reasonMap: Partial<Record<AppTab, string>> = {
        add: tx('سجّل دخولك أولاً لنشر إعلان جديد.', 'Connectez-vous pour publier une annonce.'),
        favorites: tx('سجّل دخولك لحفظ وتصفح إعلاناتك المفضلة.', 'Connectez-vous pour voir vos favoris.'),
        support: tx('سجّل دخولك لمتابعة الطلبات والاستفسارات.', 'Connectez-vous pour gérer vos demandes.'),
        profile: tx('سجّل دخولك لإدارة حسابك وإعلاناتك.', 'Connectez-vous pour gérer votre profil.'),
        settings: tx('سجّل دخولك لتخصيص إعدادات الحساب والأمان.', 'Connectez-vous pour accéder aux paramètres.'),
      };
      requestAuth('login', reasonMap[tab]);
      return;
    }
    setNotifMenuOpen(false);
    setActiveTab(tab);
    if (tab === 'console') {
      if (window.location.hash !== '#console') {
        window.history.replaceState(null, '', '#console');
      }
    } else if (window.location.hash === '#console' || window.location.hash === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  useEffect(() => {
    const syncHash = () => {
      if (window.location.hash === '#console') {
        setActiveTab('console');
      } else if (window.location.hash === '#admin') {
        setActiveTab('admin');
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  useEffect(() => {
    ecosystemUrlRef.current = ecosystemConfig?.companionAppUrl;
  }, [ecosystemConfig?.companionAppUrl]);

  // استقبال إشارات التعرّف التلقائي من التطبيق الشقيق (عبر الرابط أو postMessage كما في مركز حسابات ميتا)
  useEffect(() => {
    const { handoff, token } = extractIncomingHandoffFromLocation();
    if (handoff) {
      setIncomingHandoff(handoff);
    }
    if (token) {
      void verifyIncomingTokenWithServer(token).then((verified) => {
        if (!verified) return;
        setIncomingHandoff((prev) => {
          const merged: IncomingEcosystemHandoff = {
            sourceAppId: verified.sourceAppId || prev?.sourceAppId || 'mauri_live',
            sourceAppName: prev?.sourceAppName || DEFAULT_ECOSYSTEM_CONFIG.companionAppName,
            companionUid: verified.companionUid || prev?.companionUid,
            displayName: verified.displayName || prev?.displayName,
            phone: verified.phone || prev?.phone,
            email: verified.email || prev?.email,
            avatarUrl: prev?.avatarUrl,
            returnUrl: prev?.returnUrl,
            verifiedToken: true,
            receivedAt: prev?.receivedAt || Date.now(),
          };
          saveIncomingHandoff(merged);
          return merged;
        });
      });
    }

    const handleEcosystemMessage = (event: MessageEvent) => {
      if (!isAllowedCompanionOrigin(event.origin, ecosystemUrlRef.current)) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.type !== 'SOUKAK_ECOSYSTEM_HANDOFF') return;

      const nextHandoff: IncomingEcosystemHandoff = {
        sourceAppId: sanitizeAppId(
          typeof data.sourceAppId === 'string' ? data.sourceAppId : 'mauri_live'
        ),
        sourceAppName:
          typeof data.sourceAppName === 'string' && data.sourceAppName.trim()
            ? data.sourceAppName.trim().slice(0, 80)
            : DEFAULT_ECOSYSTEM_CONFIG.companionAppName,
        companionUid:
          typeof data.uid === 'string' && data.uid.trim()
            ? data.uid.trim().slice(0, 128)
            : undefined,
        displayName:
          typeof data.displayName === 'string' && data.displayName.trim()
            ? data.displayName.trim().slice(0, 80)
            : undefined,
        phone: sanitizeMauritanianPhone(typeof data.phone === 'string' ? data.phone : undefined),
        email:
          typeof data.email === 'string' && data.email.includes('@')
            ? data.email.trim().slice(0, 120)
            : undefined,
        avatarUrl: sanitizeHttpUrl(typeof data.avatarUrl === 'string' ? data.avatarUrl : '') || undefined,
        returnUrl:
          sanitizeHttpUrl(typeof data.returnUrl === 'string' ? data.returnUrl : '') ||
          sanitizeHttpUrl(event.origin) ||
          undefined,
        verifiedToken: false,
        receivedAt: Date.now(),
      };

      saveIncomingHandoff(nextHandoff);
      setIncomingHandoff(nextHandoff);

      if (typeof data.ecosystemToken === 'string' && data.ecosystemToken.trim()) {
        void verifyIncomingTokenWithServer(data.ecosystemToken.trim()).then((verified) => {
          if (!verified) return;
          setIncomingHandoff((prev) => {
            if (!prev) return prev;
            const upgraded: IncomingEcosystemHandoff = {
              ...prev,
              ...verified,
              verifiedToken: true,
            };
            saveIncomingHandoff(upgraded);
            return upgraded;
          });
        });
      }
    };

    window.addEventListener('message', handleEcosystemMessage);
    return () => window.removeEventListener('message', handleEcosystemMessage);
  }, []);

  // الاستماع لإعدادات التطبيق الشقيق (متاح للقراءة المفردة الآمنة حتى قبل تسجيل الدخول)
  useEffect(() => {
    return subscribeDocSafely(
      doc(db, 'ecosystemConfig', 'companion'),
      (snap) => {
        if (snap.exists()) {
          setEcosystemConfig(snap.data() as EcosystemConfig);
        } else {
          setEcosystemConfig(null);
        }
      }
    );
  }, []);

  useEffect(() => {
    const resolvedUrl = resolveCompanionTargetUrl({
      ecosystemLink,
      incomingHandoff,
      ecosystemConfig,
    });
    if (!resolvedUrl) {
      setBannerPreparedUrl('');
      return;
    }

    let cancelled = false;
    setBannerPreparedUrl(
      buildSynchronousCompanionUrl({
        targetUrl: resolvedUrl,
        uid: profile?.uid,
        displayName: profile?.displayName,
        phone: profile?.phone,
        companionUid: ecosystemLink?.companionUid || incomingHandoff?.companionUid,
      })
    );

    if (profile?.uid) {
      void buildOutgoingCompanionUrl({
        targetUrl: resolvedUrl,
        targetAppId:
          incomingHandoff?.sourceAppId ||
          ecosystemLink?.companionAppId ||
          ecosystemConfig?.companionAppId ||
          'mauri_live',
        uid: profile.uid,
        displayName: profile.displayName,
        phone: profile.phone,
        email: authUser?.email || undefined,
        companionUid: ecosystemLink?.companionUid || incomingHandoff?.companionUid,
      }).then((signed) => {
        if (!cancelled && signed) {
          setBannerPreparedUrl(signed);
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [
    ecosystemLink,
    incomingHandoff,
    ecosystemConfig,
    profile?.uid,
    profile?.displayName,
    profile?.phone,
    authUser?.email,
  ]);

  useEffect(() => {
    testConnection();
    const handleOnline = () => {
      ensureFirestoreOnline().then(() => {
        testConnection();
      });
    };
    window.addEventListener('online', handleOnline);

    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        syncedSellerKeyRef.current = null;
        knownNotifIdsRef.current = null;
        loginLoggedUidRef.current = null;
        setProfile(null);
        setProfileReady(true);
        setFirestoreAds([]);
        setFirestoreReviews([]);
        setOrders([]);
        setSellersMap({});
        setFavorites([]);
        setPendingFavoriteIds(new Set());
        setAdminUsers([]);
        setAdminAllAds([]);
        setAdminAllReviews([]);
        setOwnerReports([]);
        setOwnerRecoveryRequests([]);
        setAdminSearchSignals([]);
        setMyAdEngagements([]);
        setMySearchSignals([]);
        setNotifications([]);
        setNotifMenuOpen(false);
        setEcosystemLink(null);
        lastAutoLinkedKeyRef.current = null;
      } else {
        setIsGuestMode(false);
        setAuthPrompt(null);
        setProfileReady(false);
      }
    });
    return () => {
      window.removeEventListener('online', handleOnline);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!authUid) return;
    const currentUser = authUser;
    if (!currentUser) return;
    const userPath = `users/${authUid}`;
    return subscribeDocSafely(
      doc(db, 'users', authUid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          setAuthInitialMode('login');
          rememberSavedAccount(data, currentUser);
          const avatarSig = data.avatarUrl ? String(data.avatarUrl.length) : '';
          const syncKey = `${authUid}:${data.phone || ''}:${data.displayName || ''}:${avatarSig}:${isOwner ? '1' : '0'}`;
          if (syncedSellerKeyRef.current !== syncKey) {
            syncedSellerKeyRef.current = syncKey;
            if (data.phone) {
              claimPhoneQuota(authUid, data.phone).catch(() => {});
            }
            // Ensure public storefront profile exists without exposing private user location/city
            if (!data.isBanned) {
              setDoc(
                doc(db, 'sellers', authUid),
                {
                  uid: authUid,
                  displayName: data.displayName || 'تاجر في سوقك',
                  wilaya: 'وضع خاص',
                  city: 'موقع محمي',
                  ...(data.avatarUrl ? { avatarUrl: data.avatarUrl } : {}),
                  isPublic: true,
                  locationPrivate: true,
                  ...(isOwner
                    ? {
                        isVerifiedBlue: true,
                        verifiedAt: serverTimestamp(),
                      }
                    : {}),
                  updatedAt: serverTimestamp(),
                },
                { merge: true }
              ).catch(() => {});
            }
          }
        } else {
          setProfile(null);
        }
        setProfileReady(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, userPath);
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUid, isOwner]);

  // إتمام دخول مستخدم Google مباشرة فقط بعد تأكيد إذن الموقع والموافقة على سياسة الخصوصية
  useEffect(() => {
    if (!authUser || !profileReady || profile) return;
    const isGoogleUser = authUser.providerData?.some((p) => p.providerId === 'google.com');
    if (!isGoogleUser) return;

    let hasSignupConsent = false;
    try {
      hasSignupConsent = window.sessionStorage.getItem('soukak_signup_consent_ok') === '1';
      if (hasSignupConsent) {
        window.sessionStorage.removeItem('soukak_signup_consent_ok');
      }
    } catch {
      hasSignupConsent = false;
    }
    if (!hasSignupConsent) return;
    if (googleAutoProvisionedRef.current.has(authUser.uid)) return;

    googleAutoProvisionedRef.current.add(authUser.uid);
    let cancelled = false;
    setAutoProvisioningGoogle(true);

    const resolvedName = (
      incomingHandoff?.displayName?.trim() ||
      authUser.displayName?.trim() ||
      authUser.email?.split('@')[0] ||
      'عضو في سوقك'
    ).slice(0, 80);

    const run = async () => {
      try {
        await setDoc(doc(db, 'users', authUser.uid), {
          uid: authUser.uid,
          phone: '',
          displayName: resolvedName,
          wilaya: 'وضع خاص',
          city: 'موقع محمي',
          activePackage: 'مجانية',
          trialStartAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(
          doc(db, 'sellers', authUser.uid),
          {
            uid: authUser.uid,
            displayName: resolvedName,
            wilaya: 'وضع خاص',
            city: 'موقع محمي',
            isPublic: true,
            locationPrivate: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(() => {});
      } catch {
        // Fallback screen in AuthGateway handles manual retry if needed
      } finally {
        if (!cancelled) {
          setAutoProvisioningGoogle(false);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [authUser, profileReady, profile, incomingHandoff?.displayName]);

  useEffect(() => {
    if (!authUid || !hasProfile) {
      setEcosystemLink(null);
      return;
    }
    return subscribeDocSafely(
      doc(db, 'ecosystemLinks', authUid),
      (snap) => {
        if (snap.exists()) {
          setEcosystemLink(snap.data() as EcosystemUserLink);
        } else {
          setEcosystemLink(null);
        }
      }
    );
  }, [authUid, hasProfile]);

  // ربط وتحديث حساب المستخدم تلقائياً في مركز الحسابات عند قدومه من التطبيق الشقيق
  useEffect(() => {
    if (!authUser || !profile || !incomingHandoff) return;
    if (ecosystemConfig?.enabled === false || ecosystemConfig?.allowAutoHandoff === false) return;

    const autoKey = `${authUser.uid}:${incomingHandoff.sourceAppId}:${incomingHandoff.receivedAt}`;
    if (lastAutoLinkedKeyRef.current === autoKey) return;
    lastAutoLinkedKeyRef.current = autoKey;

    void linkCompanionAccountInFirestore({
      uid: authUser.uid,
      companionAppId: incomingHandoff.sourceAppId,
      companionAppName:
        ecosystemConfig?.companionAppName ||
        incomingHandoff.sourceAppName ||
        DEFAULT_ECOSYSTEM_CONFIG.companionAppName,
      companionAppUrl: incomingHandoff.returnUrl || ecosystemConfig?.companionAppUrl,
      companionUid: incomingHandoff.companionUid,
      companionDisplayName: incomingHandoff.displayName || profile.displayName,
      linkedVia: 'handoff',
      syncProfile: true,
    }).catch(() => {});
  }, [
    authUser,
    profile,
    incomingHandoff,
    ecosystemConfig?.enabled,
    ecosystemConfig?.allowAutoHandoff,
    ecosystemConfig?.companionAppName,
    ecosystemConfig?.companionAppUrl,
  ]);

  // تسجيل الجهاز الحالي ضمن الأجهزة المتصلة + تدوين سجل الدخول + مراقبة الفصل عن بُعد
  useEffect(() => {
    if (!authUid || !hasProfile) return;
    let cancelled = false;
    let unsubDevice: (() => void) | null = null;
    let wasSeenActive = false;

    const deviceId = getOrCreateLocalDeviceId();
    const deviceDocRef = doc(db, 'connectedDevices', getConnectedDeviceDocId(authUid, deviceId));

    const initDevice = async () => {
      const ok = await registerOrTouchCurrentDevice(authUid);
      if (cancelled) return;

      if (ok && loginLoggedUidRef.current !== authUid) {
        loginLoggedUidRef.current = authUid;
        try {
          const sessionKey = `soukak_login_logged_${authUid}`;
          if (!sessionStorage.getItem(sessionKey)) {
            sessionStorage.setItem(sessionKey, '1');
            const currentLang = langRef.current;
            void logAccountActivity({
              uid: authUid,
              action: 'login',
              title:
                currentLang === 'fr'
                  ? 'Connexion active au compte Soukak'
                  : 'تسجيل دخول نشط إلى حساب سوقك',
              details: profilePhoneRef.current ? `+222 ${profilePhoneRef.current}` : undefined,
            });
          }
        } catch {
          // ignore sessionStorage restrictions
        }
      }

      unsubDevice = subscribeDocSafely(
        deviceDocRef,
        (snap) => {
          if (snap.exists() && snap.data()?.status !== 'revoked') {
            wasSeenActive = true;
          } else if (wasSeenActive) {
            void signOut(auth).catch(() => {});
          }
        }
      );
    };

    void initDevice();

    return () => {
      cancelled = true;
      if (unsubDevice) unsubDevice();
    };
  }, [authUid, hasProfile]);

  useEffect(() => {
    if (!hasMarketplaceAccess) return;
    setAdsLoading(true);
    const adsQuery = query(collection(db, 'ads'), where('isPublic', '==', true));
    return subscribeQuerySafely(
      adsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MarketplaceAd, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setFirestoreAds(list);
        setAdsLoading(false);
      },
      (err) => {
        setAdsLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'ads');
      }
    );
  }, [hasMarketplaceAccess]);

  useEffect(() => {
    if (!hasMarketplaceAccess) return;
    const reviewsQuery = query(collection(db, 'reviews'), where('isPublic', '==', true));
    return subscribeQuerySafely(
      reviewsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SellerReview, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setFirestoreReviews(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reviews');
      }
    );
  }, [hasMarketplaceAccess]);

  useEffect(() => {
    if (!authUid || !hasProfile) return;
    setOrdersLoading(true);
    const ordersQuery = isAdmin
      ? collection(db, 'orders')
      : query(collection(db, 'orders'), where('userId', '==', authUid));

    return subscribeQuerySafely(
      ordersQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderOrSupport, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setOrders(list);
        setOrdersLoading(false);
      },
      (err) => {
        setOrdersLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );
  }, [authUid, hasProfile, isAdmin]);

  useEffect(() => {
    if (!hasMarketplaceAccess) return;
    const sellersQuery = query(collection(db, 'sellers'), where('isPublic', '==', true));
    return subscribeQuerySafely(
      sellersQuery,
      (snap) => {
        const nextMap: Record<string, SellerPublicProfile> = {};
        for (const d of snap.docs) {
          nextMap[d.id] = d.data() as SellerPublicProfile;
        }
        setSellersMap(nextMap);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'sellers');
      }
    );
  }, [hasMarketplaceAccess]);

  useEffect(() => {
    if (!authUid || !hasProfile || !isOwner) return;
    const currentSeller = sellersMap[authUid];
    if (currentSeller && currentSeller.isVerifiedBlue !== true) {
      updateDoc(doc(db, 'sellers', authUid), {
        isVerifiedBlue: true,
        verifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  }, [authUid, hasProfile, isOwner, sellersMap]);

  useEffect(() => {
    if (!authUid || !hasProfile) {
      setFavorites([]);
      return;
    }
    const favQuery = query(
      collection(db, 'favorites'),
      where('userId', '==', authUid)
    );
    return subscribeQuerySafely(
      favQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FavoriteAd, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tB - tA;
        });
        setFavorites(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'favorites');
      }
    );
  }, [authUid, hasProfile]);

  useEffect(() => {
    if (!authUid || !hasProfile) {
      setMyAdEngagements([]);
      setMySearchSignals([]);
      return;
    }

    const engQuery = query(
      collection(db, 'adEngagements'),
      where('adOwnerId', '==', authUid)
    );
    const unsubEng = subscribeQuerySafely(
      engQuery,
      (snap) => {
        setMyAdEngagements(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdEngagement, 'id'>),
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'adEngagements');
      }
    );

    const sigQuery = query(
      collection(db, 'searchSignals'),
      where('sellerId', '==', authUid)
    );
    const unsubSig = subscribeQuerySafely(
      sigQuery,
      (snap) => {
        setMySearchSignals(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SearchSignal, 'id'>),
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'searchSignals');
      }
    );

    return () => {
      unsubEng();
      unsubSig();
    };
  }, [authUid, hasProfile]);

  useEffect(() => {
    if (!authUid || !hasProfile || !isOwner) {
      setAdminUsers([]);
      setAdminAllAds([]);
      setAdminAllReviews([]);
      setOwnerReports([]);
      setOwnerRecoveryRequests([]);
      setAdminSearchSignals([]);
      return;
    }

    const unsubUsers = subscribeQuerySafely(
      collection(db, 'users'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          uid: d.id,
          ...(d.data() as Omit<UserProfile, 'uid'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setAdminUsers(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    );

    const unsubAllAds = subscribeQuerySafely(
      collection(db, 'ads'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MarketplaceAd, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setAdminAllAds(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'ads');
      }
    );

    const unsubAllReviews = subscribeQuerySafely(
      collection(db, 'reviews'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SellerReview, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setAdminAllReviews(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reviews');
      }
    );

    const unsubReports = subscribeQuerySafely(
      collection(db, 'reports'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AdReport, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setOwnerReports(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reports');
      }
    );

    const unsubSignals = subscribeQuerySafely(
      collection(db, 'searchSignals'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SearchSignal, 'id'>),
        }));
        setAdminSearchSignals(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'searchSignals');
      }
    );

    const unsubRecovery = subscribeQuerySafely(
      collection(db, 'recoveryRequests'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RecoveryRequest, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setOwnerRecoveryRequests(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'recoveryRequests');
      }
    );

    return () => {
      unsubUsers();
      unsubAllAds();
      unsubAllReviews();
      unsubReports();
      unsubSignals();
      unsubRecovery();
    };
  }, [authUid, hasProfile, isOwner]);

  // اشتراك إشعارات الرسائل الجديدة واستفسارات الإعلانات + FCM
  useEffect(() => {
    if (!authUid || !hasProfile) {
      setNotifications([]);
      knownNotifIdsRef.current = null;
      return;
    }

    const notifQuery = query(
      collection(db, 'userNotifications'),
      where('recipientId', '==', authUid)
    );
    const unsubNotifs = subscribeQuerySafely(
      notifQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UserNotification, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tB - tA;
        });
        setNotifications(list);

        if (knownNotifIdsRef.current === null) {
          knownNotifIdsRef.current = new Set(list.map((item) => item.id));
          return;
        }

        const newlyArrivedUnread = list.filter(
          (item) => !item.isRead && !knownNotifIdsRef.current?.has(item.id)
        );
        for (const item of list) {
          knownNotifIdsRef.current.add(item.id);
        }

        if (newlyArrivedUnread.length > 0) {
          const latest = newlyArrivedUnread[0];
          showToastAlert({
            id: latest.id,
            title: latest.title,
            body: latest.body,
            conversationId: latest.conversationId,
          });
          if (isFcmOptedIn() && getBrowserNotificationPermission() === 'granted') {
            void showBrowserPushNotification({
              title: latest.title,
              body: latest.body,
              conversationId: latest.conversationId,
            });
          }
        }
      }
    );

    if (isFcmOptedIn() && getBrowserNotificationPermission() === 'granted') {
      void registerFcmDeviceToken(authUid, { requestPermission: false });
    }

    const unsubFcmForeground = subscribeToForegroundFcmMessages((payload) => {
      showToastAlert({
        title: payload.title,
        body: payload.body,
        conversationId: payload.conversationId,
      });
    });

    return () => {
      unsubNotifs();
      unsubFcmForeground();
    };
  }, [authUid, hasProfile]);

  const combinedAds = useMemo(
    () => firestoreAds.filter((ad) => !sellersMap[ad.ownerId]?.isBanned),
    [firestoreAds, sellersMap]
  );

  const combinedReviews = firestoreReviews;

  const myOrders = useMemo(() => {
    if (!authUser) return [];
    return orders.filter((o) => o.userId === authUser.uid);
  }, [orders, authUser]);

  const myAds = useMemo(() => {
    if (!authUser) return [];
    return firestoreAds.filter((a) => a.ownerId === authUser.uid);
  }, [firestoreAds, authUser]);

  const mySellerReviews = useMemo(() => {
    if (!authUser) return [];
    return firestoreReviews.filter((r) => r.sellerId === authUser.uid);
  }, [firestoreReviews, authUser]);

  const ownerOpenReportsCount = useMemo(() => {
    const openReports = ownerReports.filter((r) => r.status === 'open' || r.status === 'reviewing').length;
    const openRecoveries = ownerRecoveryRequests.filter(
      (r) => r.status === 'pending' || r.status === 'reviewing'
    ).length;
    return openReports + openRecoveries;
  }, [ownerReports, ownerRecoveryRequests]);

  const favoriteIds = useMemo(() => {
    return new Set(favorites.map((f) => f.adId));
  }, [favorites]);

  const favoriteAds = useMemo(() => {
    const adMap = new Map(combinedAds.map((ad) => [ad.id, ad]));
    const list: MarketplaceAd[] = [];
    for (const fav of favorites) {
      const ad = adMap.get(fav.adId);
      if (ad) list.push(ad);
    }
    return list;
  }, [favorites, combinedAds]);


  const unreadNotificationsCount = useMemo(() => {
    return notifications.filter((n) => !n.isRead).length;
  }, [notifications]);

  const handleToggleFavorite = async (adId: string) => {
    if (isGuest || !authUser) {
      requestAuth(
        'login',
        tx('سجّل دخولك أولاً لحفظ الإعلانات في المفضلة.', 'Connectez-vous pour enregistrer vos favoris.')
      );
      return;
    }
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(adId)) return;
    const favId = `${authUser.uid}_${adId}`;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(favId)) return;

    setPendingFavoriteIds((prev) => {
      const next = new Set(prev);
      next.add(adId);
      return next;
    });

    const favRef = doc(db, 'favorites', favId);
    const favPath = `favorites/${favId}`;
    const alreadySaved = favoriteIds.has(adId);

    try {
      if (alreadySaved) {
        await deleteDoc(favRef);
      } else {
        await setDoc(favRef, {
          userId: authUser.uid,
          adId,
          createdAt: serverTimestamp(),
        });
      }
      const targetAd = combinedAds.find((ad) => ad.id === adId);
      void syncAdFavoriteEngagement(targetAd, authUser.uid, !alreadySaved);
    } catch (err) {
      handleFirestoreError(
        err,
        alreadySaved ? OperationType.DELETE : OperationType.CREATE,
        favPath
      );
    } finally {
      setPendingFavoriteIds((prev) => {
        const next = new Set(prev);
        next.delete(adId);
        return next;
      });
    }
  };

  if (!authReady || (authUser && (!profileReady || autoProvisioningGoogle))) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#0B1120] flex items-center justify-center p-6 transition-colors">
        <div className="text-center space-y-3">
          <img
            src="/assets/aistudio/IMG-20261120-WA1204_5c48e2e7.jpg"
            alt={tx('سوقك', 'Soukak')}
            className="w-16 h-16 rounded-2xl mx-auto shadow-md object-cover"
          />
          <div className="text-2xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
            {tx('سوقك', 'Soukak')}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tx('جاري تجهيز السوق...', 'Préparation du marché...')}
          </p>
        </div>
      </div>
    );
  }

  if (!authUser && !isGuestMode) {
    return (
      <AuthGateway
        pendingGoogleUser={null}
        initialMode={authInitialMode}
        incomingHandoff={incomingHandoff}
        companionConfig={ecosystemConfig}
        onDismissHandoff={() => {
          clearIncomingHandoff();
          setIncomingHandoff(null);
        }}
        onContinueAsGuest={() => {
          setIsGuestMode(true);
          setActiveTab('home');
        }}
        onProfileCreated={() => {
          setAuthInitialMode('login');
          setIsGuestMode(false);
        }}
      />
    );
  }

  if (authUser && !profile) {
    return (
      <AuthGateway
        pendingGoogleUser={authUser}
        incomingHandoff={incomingHandoff}
        companionConfig={ecosystemConfig}
        onDismissHandoff={() => {
          clearIncomingHandoff();
          setIncomingHandoff(null);
        }}
        onProfileCreated={() => setActiveTab('home')}
      />
    );
  }

  if (authUser && profile && isBannedAccount) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-red-200 dark:border-red-900/70 rounded-2xl p-6 sm:p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/70 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <Ban className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-red-700 dark:text-red-400">
            {tx('تم حظر هذا الحساب من قبل الإدارة', 'Ce compte a été suspendu')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {tx(
              `حساب «${profile.displayName}»${profile.phone ? ` (+222 ${profile.phone})` : ''} موقوف حالياً عن النشر والتفاعل داخل تطبيق سوقك.`,
              `Le compte « ${profile.displayName} »${profile.phone ? ` (+222 ${profile.phone})` : ''} est actuellement suspendu sur Soukak.`
            )}
          </p>
          {profile.banReason && (
            <div className="p-3.5 rounded-xl bg-red-50/80 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-900 dark:text-red-200 text-start leading-relaxed">
              <div className="font-bold mb-0.5">{tx('سبب الحظر:', 'Motif de la suspension :')}</div>
              <div>{profile.banReason}</div>
            </div>
          )}
          <div className="pt-2 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-[#334155] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E293B] flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{tx('تسجيل الخروج', 'Se déconnecter')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] pb-24 md:pb-12 transition-colors">
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-[#0A2E6E] dark:bg-[#0F172A] text-white border-b border-blue-950/20 dark:border-[#293548]">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-6">
          <button
            type="button"
            onClick={() => openTab('home')}
            className="flex items-center gap-2 text-xl font-bold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/assets/aistudio/IMG-20261120-WA1204_5c48e2e7.jpg"
              alt={tx('سوقك', 'Soukak')}
              className="w-8 h-8 rounded-lg object-cover shadow-xs"
            />
            <span>{tx('سوقك', 'Soukak')}</span>
          </button>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-blue-100">
            <button
              type="button"
              onClick={() => openTab('home')}
              className={`whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer ${
                activeTab === 'home' ? 'text-[#FF9E44] font-bold' : ''
              }`}
            >
              {tx('الرئيسية', 'Accueil')}
            </button>
            <button
              type="button"
              onClick={() => openTab('favorites')}
              className={`whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'favorites' ? 'text-[#FF9E44] font-bold' : ''
              }`}
            >
              <Heart
                className={`w-3.5 h-3.5 ${
                  favoriteAds.length > 0 ? 'fill-red-500 text-red-500' : ''
                }`}
              />
              <span>{tx('المفضلة', 'Favoris')}</span>
              {favoriteAds.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-num leading-none">
                  {favoriteAds.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => openTab('add')}
              className={`whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer ${
                activeTab === 'add' ? 'text-[#FF9E44] font-bold' : ''
              }`}
            >
              {tx('نشر إعلان', 'Publier')}
            </button>
            <button
              type="button"
              onClick={() => openTab('support')}
              className={`whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer ${
                activeTab === 'support' ? 'text-[#FF9E44] font-bold' : ''
              }`}
            >
              {tx('الطلبات', 'Demandes')}
            </button>
            <button
              type="button"
              onClick={() => openTab('tech_support')}
              className={`whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer ${
                activeTab === 'tech_support' ? 'text-[#FF9E44] font-bold' : ''
              }`}
            >
              {tx('المساعدة', 'Aide')}
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => openTab('console')}
                className={`whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'console' ? 'text-[#FF9E44] font-bold' : ''
                }`}
              >
                <span>{tx('لوحة المالك', 'Administration')}</span>
                {ownerOpenReportsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-num leading-none">
                    {ownerOpenReportsCount}
                  </span>
                )}
              </button>
            )}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {ecosystemConfig?.enabled !== false && (() => {
              const mauriName = resolveCompanionDisplayName({
                ecosystemLink,
                incomingHandoff,
                ecosystemConfig,
              });
              const isMauriLinked = Boolean(profile && (ecosystemLink || incomingHandoff));
              return (
                <button
                  type="button"
                  onClick={() => setCompanionSwitcherOpen(true)}
                  aria-label={tx(`مركز الحسابات · ربط ${mauriName}`, `Centre de comptes · ${mauriName}`)}
                  title={tx(`مركز الحسابات · ربط ${mauriName}`, `Centre de comptes · ${mauriName}`)}
                  className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#FF6B00]/90 hover:bg-[#FF6B00] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors shadow-xs"
                >
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden lg:inline">
                    {isMauriLinked
                      ? tx(`${mauriName} · مربوط ✓`, `${mauriName} · Lié ✓`)
                      : tx(`ربط بـ ${mauriName}`, `Lier à ${mauriName}`)}
                  </span>
                  <span className="hidden sm:inline lg:hidden">{mauriName}</span>
                </button>
              );
            })()}
            {isGuest ? (
              <>
                <span className="hidden sm:inline-flex items-center px-2 py-1 rounded-md bg-white/10 text-[11px] font-semibold text-blue-100">
                  {tx('وضع الضيف', 'Mode invité')}
                </span>
                <PWAInstallButton variant="header" showFallbackHint />
                <button
                  type="button"
                  onClick={() => proceedToAuth('login')}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#FF6B00] text-white text-xs font-bold hover:bg-[#EA580C] transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{tx('دخول', 'Connexion')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => proceedToAuth('register')}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/10 border border-white/25 text-white text-xs font-bold hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#FF9E44]" />
                  <span className="hidden xs:inline">{tx('حساب جديد', 'S’inscrire')}</span>
                </button>
              </>
            ) : (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifMenuOpen((prev) => !prev)}
                    aria-label={tx('الإشعارات', 'Notifications')}
                    title={tx('الإشعارات', 'Notifications')}
                    className={`relative p-2 rounded-lg border text-xs font-bold flex items-center justify-center cursor-pointer transition-colors ${
                      notifMenuOpen
                        ? 'bg-[#FF6B00] text-white border-[#FF6B00]'
                        : 'bg-white/10 border-white/20 text-white hover:bg-white/20'
                    }`}
                  >
                    <Bell className="w-4 h-4" />
                    {unreadNotificationsCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-num flex items-center justify-center leading-none">
                        {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                      </span>
                    )}
                  </button>

                  {notifMenuOpen && (
                    <div
                      className={`absolute top-full mt-2 w-80 max-w-[90vw] bg-white dark:bg-[#111827] text-slate-900 dark:text-[#F8FAFC] border border-slate-200 dark:border-[#293548] rounded-2xl shadow-xl overflow-hidden z-50 ${
                        isFr ? 'right-0' : 'left-0'
                      }`}
                    >
                      <div className="px-4 py-3 border-b border-slate-100 dark:border-[#1E293B] flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#005CE6] dark:text-[#38BDF8]">
                          {tx('الإشعارات والتنبيهات', 'Notifications')}
                        </span>
                        <div className="flex items-center gap-2">
                          {unreadNotificationsCount > 0 && (
                            <button
                              type="button"
                              onClick={() => void markAllNotificationsRead(notifications)}
                              className="text-[11px] font-bold text-[#005CE6] dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              {tx('تعليم الكل كمقروء', 'Tout marquer lu')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setNotifMenuOpen(false)}
                            aria-label={tx('إغلاق', 'Fermer')}
                            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                          <Bell className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
                          <p>
                            {tx(
                              'لا توجد إشعارات جديدة حتى الآن.',
                              'Aucune notification pour le moment.'
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setNotifMenuOpen(false);
                              openTab('settings');
                            }}
                            className="text-[11px] font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline cursor-pointer"
                          >
                            {tx('إعدادات إشعارات المتصفح (FCM)', 'Paramètres Push (FCM)')}
                          </button>
                        </div>
                      ) : (
                        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E293B]">
                          {notifications.slice(0, 15).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setNotifMenuOpen(false);
                                if (!item.isRead) {
                                  void markNotificationRead(item.id);
                                }
                                openTab('support');
                              }}
                              className={`w-full px-4 py-3 text-start hover:bg-slate-50 dark:hover:bg-[#1E293B] transition-colors cursor-pointer space-y-1 ${
                                !item.isRead ? 'bg-blue-50/60 dark:bg-sky-950/20' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC] truncate flex items-center gap-1.5">
                                  {!item.isRead && (
                                    <span className="w-2 h-2 rounded-full bg-[#FF6B00] shrink-0" />
                                  )}
                                  <span className="truncate">{item.title}</span>
                                </span>
                                <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                                  {formatLocaleTime(item.createdAt, lang)}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                                {item.body}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openTab('settings')}
                  aria-label={tx('الإعدادات', 'Paramètres')}
                  title={tx('الإعدادات', 'Paramètres')}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    activeTab === 'settings'
                      ? 'bg-[#FF6B00] text-white border-[#FF6B00]'
                      : 'bg-white/10 border-white/20 text-white hover:bg-white/20'
                  }`}
                >
                  <Settings
                    className={`w-3.5 h-3.5 ${
                      activeTab === 'settings' ? 'text-white' : 'text-[#FF9E44]'
                    }`}
                  />
                  <span className="hidden sm:inline">{tx('الإعدادات', 'Paramètres')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => openTab('favorites')}
                  aria-label={tx('الإعلانات المفضلة', 'Annonces favorites')}
                  className={`md:hidden px-2 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    activeTab === 'favorites'
                      ? 'bg-red-600 border-red-500 text-white'
                      : 'bg-white/10 border-white/20 text-white hover:bg-white/15'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      favoriteAds.length > 0 && activeTab !== 'favorites'
                        ? 'fill-red-500 text-red-500'
                        : ''
                    }`}
                  />
                  {favoriteAds.length > 0 && (
                    <span className="font-mono-num text-[11px] leading-none">
                      {favoriteAds.length}
                    </span>
                  )}
                </button>
                <PWAInstallButton variant="header" showFallbackHint />
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => openTab('console')}
                    aria-label={tx('لوحة تحكم المالك', "Console d'administration")}
                    className="md:hidden px-2 py-1.5 rounded-lg bg-white/10 border border-[#FF9E44]/50 text-[#FF9E44] text-[11px] font-bold flex items-center gap-1 hover:bg-white/15 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span className="hidden xs:inline">{tx('المالك', 'Admin')}</span>
                    {ownerOpenReportsCount > 0 && (
                      <span className="px-1 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-mono-num leading-none">
                        {ownerOpenReportsCount}
                      </span>
                    )}
                  </button>
                )}
                {profile && (
                  <button
                    type="button"
                    onClick={() => openTab('profile')}
                    className="px-2 sm:px-3 py-1 rounded-lg bg-white text-[#0A2E6E] dark:bg-[#1E293B] dark:text-[#F8FAFC] border border-white/30 dark:border-[#334155] text-xs font-bold font-mono-num whitespace-nowrap shrink-0 hover:bg-blue-50 dark:hover:bg-[#263348] transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <UserAvatar
                      src={profile.avatarUrl}
                      name={profile.displayName}
                      size="xs"
                      className="border-[#005CE6]/30"
                    />
                    <span className="max-w-[110px] truncate">
                      {profile.phone || profile.displayName}
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {incomingHandoff && ecosystemConfig?.enabled !== false && (
          <div className="mb-5 bg-gradient-to-r from-[#0A2E6E]/5 to-[#005CE6]/10 dark:from-[#0F172A] dark:to-[#1E293B] border border-[#005CE6]/25 dark:border-[#38BDF8]/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[#0A2E6E] dark:text-[#38BDF8] flex items-center gap-1.5 flex-wrap">
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {tx(
                      `تم التعرّف على حسابك القادم من ${incomingHandoff.sourceAppName}`,
                      `Compte reconnu depuis ${incomingHandoff.sourceAppName}`
                    )}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  {profile
                    ? tx(
                        `مرحبًا ${profile.displayName} — حسابك في سوقك مربوط الآن تلقائياً عبر مركز الحسابات.`,
                        `Bienvenue ${profile.displayName} — vos comptes sont liés automatiquement.`
                      )
                    : tx(
                        `سجّل دخولك أو أنشئ حساباً لربطه تلقائياً بحساب ${incomingHandoff.sourceAppName}.`,
                        `Connectez-vous pour finaliser la liaison avec ${incomingHandoff.sourceAppName}.`
                      )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {bannerPreparedUrl ? (
                <a
                  href={bannerPreparedUrl}
                  target={isRunningInIframe() ? '_blank' : '_self'}
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {tx(`الدخول إلى ${incomingHandoff.sourceAppName}`, `Accéder à ${incomingHandoff.sourceAppName}`)}
                  </span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setCompanionSwitcherOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center gap-1.5 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>
                    {tx(
                      `ربط مع ${incomingHandoff.sourceAppName}`,
                      `Lier à ${incomingHandoff.sourceAppName}`
                    )}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearIncomingHandoff();
                  setIncomingHandoff(null);
                }}
                aria-label={tx('إخفاء التنبيه', 'Fermer')}
                className="p-2 rounded-xl border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#111827] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {isGuest && (
          <div className="mb-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
              <strong className="text-[#005CE6] dark:text-[#38BDF8]">
                {tx('أنت تتصفح السوق كضيف', 'Navigation en mode invité')}
              </strong>{' '}
              —{' '}
              {tx(
                'يمكنك البحث وتصفح كل الإعلانات بحرية. سجّل دخولك أو أنشئ حساباً مجانياً للتواصل المباشر مع البائعين أو نشر إعلان.',
                'Parcourez les annonces librement. Connectez-vous pour contacter les vendeurs ou publier une annonce.'
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => proceedToAuth('login')}
                className="px-3.5 py-2 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer"
              >
                {tx('تسجيل الدخول', 'Se connecter')}
              </button>
              <button
                type="button"
                onClick={() => proceedToAuth('register')}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#293548] text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
              >
                {tx('حساب جديد', 'Créer un compte')}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'home' && (
          <MarketplaceFeed
            ads={combinedAds}
            reviews={combinedReviews}
            firestoreReviews={firestoreReviews}
            sellersMap={sellersMap}
            loading={adsLoading}
            currentUid={authUser?.uid || ''}
            currentUserName={profile?.displayName || ''}
            currentUserPhone={profile?.phone || ''}
            isAdmin={isAdmin}
            isGuest={isGuest}
            onRequireAuth={requestAuth}
            favoriteIds={favoriteIds}
            pendingFavoriteIds={pendingFavoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onGoFavorites={() => openTab('favorites')}
            onGoPublish={() => openTab('add')}
            externalAdToOpen={sharedAdIdToOpen}
            onExternalAdOpened={() => {
              setSharedAdIdToOpen(null);
              if (typeof window !== 'undefined') {
                const url = new URL(window.location.href);
                if (url.searchParams.has('ad')) {
                  url.searchParams.delete('ad');
                  window.history.replaceState({}, '', url.toString());
                }
              }
            }}
          />
        )}

        {authUser && profile && activeTab === 'favorites' && (
          <FavoritesView
            favoriteAds={favoriteAds}
            favoriteIds={favoriteIds}
            pendingFavoriteIds={pendingFavoriteIds}
            reviews={combinedReviews}
            sellersMap={sellersMap}
            currentUid={authUser.uid}
            currentUserName={profile.displayName}
            onToggleFavorite={handleToggleFavorite}
            onBackToMarket={() => openTab('home')}
          />
        )}

        {authUser && profile && activeTab === 'add' && (
          <PublishAdView
            currentUid={authUser.uid}
            sellerName={profile.displayName}
            userPhone={profile.phone}
            activePackage={profile.activePackage}
            onSuccess={() => openTab('home')}
          />
        )}

        {authUser && profile && activeTab === 'support' && (
          <OrdersSupportView
            currentUid={authUser.uid}
            userPhone={profile.phone}
            orders={myOrders}
            loading={ordersLoading}
          />
        )}

        {activeTab === 'tech_support' && (
          <TechnicalSupportView
            userPhone={profile?.phone || ''}
            isGuest={isGuest}
            onGoOrders={() => openTab('support')}
            onBackToMarket={() => openTab('home')}
          />
        )}

        {authUser && profile && activeTab === 'profile' && (
          <ProfileView
            profile={profile}
            userAds={myAds}
            sellerReviews={mySellerReviews}
            adEngagements={myAdEngagements}
            searchSignals={mySearchSignals}
            isVerifiedBlue={Boolean(sellersMap[authUser.uid]?.isVerifiedBlue) || isOwner}
            isOwner={isOwner}
            favoritesCount={favoriteAds.length}
            ecosystemConfig={ecosystemConfig}
            ecosystemLink={ecosystemLink}
            incomingHandoff={incomingHandoff}
            onGoFavorites={() => openTab('favorites')}
            onGoPublish={() => openTab('add')}
            onGoSettings={() => openTab('settings')}
            onGoConsole={() => openTab('console')}
            onSwitchToRegister={() => setAuthInitialMode('register')}
            onOpenCompanionSwitcher={() => setCompanionSwitcherOpen(true)}
          />
        )}

        {authUser && profile && activeTab === 'settings' && (
          <SettingsView
            profile={profile}
            userAds={myAds}
            favorites={favorites}
            isOwner={isOwner}
            ecosystemConfig={ecosystemConfig}
            ecosystemLink={ecosystemLink}
            incomingHandoff={incomingHandoff}
            onGoConsole={() => openTab('console')}
            onOpenPrivacyPolicy={() => setPrivacyModalOpen(true)}
            onSwitchToRegister={() => setAuthInitialMode('register')}
            onBackToProfile={() => openTab('profile')}
            onBackToMarket={() => openTab('home')}
          />
        )}

        {authUser && profile && activeTab === 'admin' && (
          <AdminPanelView onBackToMarket={() => openTab('home')} />
        )}

        {authUser && profile && activeTab === 'console' && (
          <AdminConsoleV2
            isOwner={isOwner}
            allOrders={orders}
            allAds={adminAllAds}
            allUsers={adminUsers}
            allReviews={adminAllReviews}
            allReports={ownerReports}
            allRecoveryRequests={ownerRecoveryRequests}
            sellersMap={sellersMap}
            allSearchSignals={adminSearchSignals}
            ecosystemConfig={ecosystemConfig}
            onBackToMarket={() => openTab('home')}
          />
        )}

        <footer className="mt-10 pt-5 border-t border-slate-200 dark:border-[#293548] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {tx('سوقك · السوق الموريتاني في الوضع الخاص المحمي', 'Soukak · Marché mauritanien en mode privé')}
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setPrivacyModalOpen(true)}
              className="font-bold text-[#005CE6] dark:text-[#38BDF8] hover:underline cursor-pointer"
            >
              {tx('سياسة الخصوصية والأمان', 'Confidentialité et sécurité')}
            </button>
            {ecosystemConfig?.enabled !== false && (
              <button
                type="button"
                onClick={() => setCompanionSwitcherOpen(true)}
                className="font-bold text-[#EA580C] dark:text-[#FB923C] hover:underline cursor-pointer"
              >
                {tx('مركز الحسابات · ربط موري لايب', 'Centre de comptes · Mauri Live')}
              </button>
            )}
          </div>
        </footer>
      </main>

      {/* تنبيه منبثق للإشعارات الواردة أثناء استخدام التطبيق */}
      {toastNotif && (
        <div
          className={`fixed top-18 sm:top-20 z-50 max-w-sm w-[92vw] bg-white dark:bg-[#111827] border border-[#005CE6]/25 dark:border-[#38BDF8]/40 rounded-2xl shadow-lg p-3.5 flex items-start gap-3 ${
            isFr ? 'right-4' : 'left-4'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (toastNotif.id) {
                void markNotificationRead(toastNotif.id);
              }
              setToastNotif(null);
              openTab('support');
            }}
            className="flex-1 min-w-0 text-start cursor-pointer"
          >
            <div className="text-xs font-bold text-[#005CE6] dark:text-[#38BDF8] truncate">
              {toastNotif.title}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
              {toastNotif.body}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setToastNotif(null)}
            aria-label={tx('إغلاق الإشعار', 'Fermer')}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* نافذة مطالبة الضيف بتسجيل الدخول عند محاولة استخدام ميزة تتطلب حساباً */}
      {authPrompt && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAuthPrompt(null)}
        >
          <div
            className="bg-white dark:bg-[#111827] w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#293548] p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#005CE6] dark:text-[#38BDF8]">
                  {tx('تسجيل الدخول مطلوب', 'Connexion requise')}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {authPrompt.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthPrompt(null)}
                aria-label={tx('إغلاق', 'Fermer')}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => proceedToAuth('login')}
                className={`min-h-[42px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  authPrompt.mode === 'login'
                    ? 'bg-[#005CE6] dark:bg-[#0EA5E9] text-white dark:text-slate-950 hover:bg-[#004BB8] dark:hover:bg-[#38BDF8]'
                    : 'border border-slate-300 dark:border-[#293548] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E293B]'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>{tx('تسجيل الدخول', 'Se connecter')}</span>
              </button>
              <button
                type="button"
                onClick={() => proceedToAuth('register')}
                className={`min-h-[42px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  authPrompt.mode === 'register'
                    ? 'bg-[#FF6B00] text-white hover:bg-[#EA580C]'
                    : 'border border-slate-300 dark:border-[#293548] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E293B]'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span>{tx('إنشاء حساب مجاني', 'Créer un compte')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAuthPrompt(null)}
              className="w-full py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              {tx('متابعة التصفح كضيف', 'Continuer en tant qu’invité')}
            </button>
          </div>
        </div>
      )}


      <CompanionSwitcherModal
        open={companionSwitcherOpen}
        onClose={() => setCompanionSwitcherOpen(false)}
        profile={profile}
        ecosystemConfig={ecosystemConfig}
        ecosystemLink={ecosystemLink}
        incomingHandoff={incomingHandoff}
        isOwner={isOwner}
        onOpenConsole={() => openTab('console')}
        onRequireAuth={proceedToAuth}
      />

      <PrivacySecurityModal
        open={privacyModalOpen}
        onClose={() => setPrivacyModalOpen(false)}
      />

      <OfflineIndicator />

      <nav
        aria-label={tx('التنقل السفلي', 'Navigation inférieure')}
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-md border-t border-slate-200 dark:border-[#293548] px-2 flex items-center justify-around"
      >
        <button
          type="button"
          onClick={() => openTab('profile')}
          className={`flex flex-col items-center justify-center min-w-[48px] min-h-[44px] text-[11px] font-semibold cursor-pointer ${
            activeTab === 'profile'
              ? 'text-[#005CE6] dark:text-[#38BDF8]'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <UserIcon className="w-5 h-5 mb-0.5" />
          <span>{tx('حسابي', 'Compte')}</span>
        </button>

        <button
          type="button"
          onClick={() => openTab('support')}
          className={`flex flex-col items-center justify-center min-w-[48px] min-h-[44px] text-[11px] font-semibold cursor-pointer ${
            activeTab === 'support'
              ? 'text-[#005CE6] dark:text-[#38BDF8]'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <FileText className="w-5 h-5 mb-0.5" />
          <span>{tx('الطلبات', 'Demandes')}</span>
        </button>

        <button
          type="button"
          onClick={() => openTab('add')}
          aria-label={tx('نشر إعلان جديد', 'Publier une nouvelle annonce')}
          className="w-12 h-12 -mt-5 rounded-full bg-[#FF6B00] hover:bg-[#EA580C] text-white flex items-center justify-center shadow-md cursor-pointer transition-colors"
        >
          <Plus className="w-6 h-6" />
        </button>

        <button
          type="button"
          onClick={() => openTab('tech_support')}
          className={`flex flex-col items-center justify-center min-w-[48px] min-h-[44px] text-[11px] font-semibold cursor-pointer ${
            activeTab === 'tech_support'
              ? 'text-[#005CE6] dark:text-[#38BDF8]'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <HelpCircle className="w-5 h-5 mb-0.5" />
          <span>{tx('المساعدة', 'Aide')}</span>
        </button>

        <button
          type="button"
          onClick={() => openTab('home')}
          className={`flex flex-col items-center justify-center min-w-[48px] min-h-[44px] text-[11px] font-semibold cursor-pointer ${
            activeTab === 'home'
              ? 'text-[#005CE6] dark:text-[#38BDF8]'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Home className="w-5 h-5 mb-0.5" />
          <span>{tx('الرئيسية', 'Accueil')}</span>
        </button>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppSettingsProvider>
        <SoukakApp />
      </AppSettingsProvider>
    </ErrorBoundary>
  );
}
