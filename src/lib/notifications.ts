import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getMessaging, getToken, isSupported, onMessage, type MessagePayload } from 'firebase/messaging';
import { app, db } from './firebase';
import type { UserNotification } from '../types/marketplace';

const FCM_PREF_STORAGE_KEY = 'soukak_fcm_enabled_v1';
const FCM_VAPID_KEY = (import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();

export interface ForegroundNotificationPayload {
  title: string;
  body: string;
  conversationId?: string;
  adId?: string;
  kind?: string;
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isFcmOptedIn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(FCM_PREF_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function setFcmOptInStorage(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FCM_PREF_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

async function getFcmServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return undefined;
  }
  try {
    return await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope',
    });
  } catch {
    return undefined;
  }
}

export async function registerFcmDeviceToken(
  uid: string,
  options?: { requestPermission?: boolean }
): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  token: string | null;
  hasVapidKey: boolean;
}> {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    return {
      ok: false,
      permission: getBrowserNotificationPermission(),
      token: null,
      hasVapidKey: Boolean(FCM_VAPID_KEY),
    };
  }

  let permission = getBrowserNotificationPermission();
  if (permission === 'default' && options?.requestPermission) {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = getBrowserNotificationPermission();
    }
  }

  if (permission === 'denied') {
    setFcmOptInStorage(false);
    return {
      ok: false,
      permission,
      token: null,
      hasVapidKey: Boolean(FCM_VAPID_KEY),
    };
  }

  let fcmToken: string | null = null;
  const swRegistration = await getFcmServiceWorkerRegistration();

  try {
    const supported = await isSupported();
    if (supported && permission === 'granted' && FCM_VAPID_KEY) {
      const messaging = getMessaging(app);
      fcmToken = await getToken(messaging, {
        vapidKey: FCM_VAPID_KEY,
        serviceWorkerRegistration: swRegistration,
      });
    }
  } catch {
    fcmToken = null;
  }

  const tokenDocId = `${uid}_web`.slice(0, 128);
  const storedToken = fcmToken || `web_realtime_${uid}`.slice(0, 1024);

  try {
    const tokenRef = doc(db, 'fcmTokens', tokenDocId);
    const snap = await getDoc(tokenRef);
    if (!snap.exists()) {
      await setDoc(tokenRef, {
        userId: uid,
        token: storedToken,
        platform: 'web',
        enabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(tokenRef, {
        token: storedToken,
        enabled: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // ignore Firestore token sync errors if offline
  }

  setFcmOptInStorage(true);
  return {
    ok: true,
    permission,
    token: fcmToken,
    hasVapidKey: Boolean(FCM_VAPID_KEY),
  };
}

export async function disableFcmNotifications(uid: string): Promise<void> {
  setFcmOptInStorage(false);
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return;
  const tokenDocId = `${uid}_web`.slice(0, 128);
  try {
    const tokenRef = doc(db, 'fcmTokens', tokenDocId);
    const snap = await getDoc(tokenRef);
    if (snap.exists()) {
      await updateDoc(tokenRef, {
        enabled: false,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // ignore
  }
}

export function subscribeToForegroundFcmMessages(
  onReceive: (payload: ForegroundNotificationPayload) => void
): () => void {
  let active = true;
  let unsubscribeFcm: (() => void) | null = null;

  isSupported()
    .then((supported) => {
      if (!active || !supported) return;
      const messaging = getMessaging(app);
      unsubscribeFcm = onMessage(messaging, (payload: MessagePayload) => {
        const title =
          payload.notification?.title || payload.data?.title || 'سوقك · Soukak';
        const body =
          payload.notification?.body ||
          payload.data?.body ||
          'لديك إشعار جديد في سوقك.';
        onReceive({
          title,
          body,
          conversationId: payload.data?.conversationId,
          adId: payload.data?.adId,
          kind: payload.data?.kind,
        });
      });
    })
    .catch(() => {
      // messaging unsupported in this browser context
    });

  return () => {
    active = false;
    if (unsubscribeFcm) {
      unsubscribeFcm();
    }
  };
}

export async function showBrowserPushNotification(params: {
  title: string;
  body: string;
  conversationId?: string;
}): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const reg = await getFcmServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(params.title, {
        body: params.body,
        icon: '/soukak-icon-192.png',
        badge: '/soukak-icon-192.png',
        tag: params.conversationId
          ? `soukak-alert-${params.conversationId}`
          : 'soukak-notification',
        data: {
          url: '/',
          conversationId: params.conversationId || '',
        },
      });
      return;
    }

    new Notification(params.title, {
      body: params.body,
      icon: '/soukak-icon-192.png',
    });
  } catch {
    // ignore browser notification restrictions
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  if (!notificationId || !/^[a-zA-Z0-9_-]{1,128}$/.test(notificationId)) return;
  try {
    await updateDoc(doc(db, 'userNotifications', notificationId), {
      isRead: true,
    });
  } catch {
    // ignore
  }
}

export async function markAllNotificationsRead(
  notifications: UserNotification[]
): Promise<void> {
  const unread = notifications.filter((n) => !n.isRead);
  if (unread.length === 0) return;
  await Promise.all(
    unread.map((item) =>
      updateDoc(doc(db, 'userNotifications', item.id), { isRead: true }).catch(() => {})
    )
  );
}
