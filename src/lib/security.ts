import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  limit,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  subscribeDocSafely,
  subscribeQuerySafely,
} from './firebase';
import type {
  AccountActivityAction,
  AccountActivityRecord,
  AccountSecuritySettings,
  ConnectedDeviceRecord,
} from '../types/marketplace';

const LOCAL_DEVICE_ID_KEY = 'soukak_local_device_id_v1';

export function getOrCreateLocalDeviceId(): string {
  if (typeof window === 'undefined') return 'server_web';
  try {
    const existing = localStorage.getItem(LOCAL_DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const nextId = `dev_${randomPart}`.slice(0, 64);
    localStorage.setItem(LOCAL_DEVICE_ID_KEY, nextId);
    return nextId;
  } catch {
    return `dev_${Date.now().toString(36)}`.slice(0, 64);
  }
}

export function detectDeviceMetadata(): {
  deviceId: string;
  deviceName: string;
  platform: string;
  browser: string;
} {
  const deviceId = getOrCreateLocalDeviceId();
  if (typeof navigator === 'undefined') {
    return {
      deviceId,
      deviceName: 'Web Browser',
      platform: 'Web',
      browser: 'Browser',
    };
  }

  const ua = navigator.userAgent || '';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let platform = 'Web';
  if (/iPhone/i.test(ua)) platform = 'iPhone (iOS)';
  else if (/iPad/i.test(ua)) platform = 'iPadOS';
  else if (/Android/i.test(ua)) platform = 'Android';
  else if (/Windows/i.test(ua)) platform = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) platform = 'macOS';
  else if (/Linux/i.test(ua)) platform = 'Linux';

  const deviceName = `${browser} · ${platform}`.slice(0, 100);
  return { deviceId, deviceName, platform, browser };
}

export function getConnectedDeviceDocId(uid: string, deviceId: string): string {
  return `${uid}_${deviceId}`.slice(0, 128);
}

export async function registerOrTouchCurrentDevice(uid: string): Promise<boolean> {
  if (!uid) return false;
  const meta = detectDeviceMetadata();
  const docId = getConnectedDeviceDocId(uid, meta.deviceId);
  const deviceRef = doc(db, 'connectedDevices', docId);

  try {
    await setDoc(deviceRef, {
      uid,
      deviceId: meta.deviceId,
      deviceName: meta.deviceName,
      platform: meta.platform,
      browser: meta.browser,
      status: 'active',
      createdAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
    });
    return true;
  } catch {
    try {
      await updateDoc(deviceRef, {
        deviceName: meta.deviceName,
        platform: meta.platform,
        browser: meta.browser,
        status: 'active',
        lastActiveAt: serverTimestamp(),
      });
      return true;
    } catch {
      return false;
    }
  }
}

export async function revokeConnectedDevice(
  uid: string,
  deviceDocId: string,
  deviceLabel?: string
): Promise<void> {
  if (!uid || !deviceDocId) return;
  try {
    await deleteDoc(doc(db, 'connectedDevices', deviceDocId));
    await logAccountActivity({
      uid,
      action: 'device_revoked',
      title: 'فصل جهاز متصل بالحساب',
      details: deviceLabel ? `تم تسجيل الخروج من: ${deviceLabel}` : undefined,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `connectedDevices/${deviceDocId}`);
    throw err;
  }
}

export async function revokeAllOtherDevices(
  uid: string,
  devices: ConnectedDeviceRecord[]
): Promise<number> {
  const currentDeviceId = getOrCreateLocalDeviceId();
  const others = devices.filter((d) => d.deviceId !== currentDeviceId);
  if (others.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const dev of others) {
      batch.delete(doc(db, 'connectedDevices', dev.id));
    }
    await batch.commit();
    await logAccountActivity({
      uid,
      action: 'device_revoked',
      title: 'تسجيل الخروج من جميع الأجهزة الأخرى',
      details: `تم فصل ${others.length} جهاز/متصفح آخر`,
    });
    return others.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'connectedDevices');
    throw err;
  }
}

export async function logAccountActivity(params: {
  uid: string;
  action: AccountActivityAction;
  title: string;
  details?: string;
}): Promise<void> {
  if (!params.uid) return;
  const meta = detectDeviceMetadata();
  const payload: Record<string, unknown> = {
    uid: params.uid,
    action: params.action,
    title: params.title.trim().slice(0, 140),
    deviceLabel: meta.deviceName.slice(0, 120),
    createdAt: serverTimestamp(),
  };
  if (params.details && params.details.trim()) {
    payload.details = params.details.trim().slice(0, 240);
  }
  try {
    await addDoc(collection(db, 'accountActivities'), payload);
  } catch {
    // non-fatal audit logging
  }
}

export async function saveTwoFactorSettings(params: {
  uid: string;
  enabled: boolean;
  phone: string;
}): Promise<void> {
  const cleanPhone = params.phone.replace(/\D/g, '').slice(-8);
  const securityRef = doc(db, 'accountSecurity', params.uid);
  const payload: Record<string, unknown> = {
    uid: params.uid,
    twoFactorEnabled: params.enabled,
    twoFactorMethod: 'sms',
    twoFactorPhone: cleanPhone,
    updatedAt: serverTimestamp(),
  };
  if (params.enabled) {
    payload.twoFactorVerifiedAt = serverTimestamp();
  }

  try {
    await setDoc(securityRef, payload, { merge: true });
    await logAccountActivity({
      uid: params.uid,
      action: params.enabled ? 'two_factor_enabled' : 'two_factor_disabled',
      title: params.enabled
        ? 'تفعيل التحقق بخطوتين (2FA) عبر SMS'
        : 'إيقاف التحقق بخطوتين (2FA) عبر SMS',
      details: cleanPhone ? `الرقم المرتبط: +222 ${cleanPhone}` : undefined,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `accountSecurity/${params.uid}`);
    throw err;
  }
}

export function subscribeAccountSecurity(
  uid: string,
  onData: (settings: AccountSecuritySettings | null) => void
): () => void {
  if (!uid) {
    onData(null);
    return () => {};
  }
  return subscribeDocSafely(
    doc(db, 'accountSecurity', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as AccountSecuritySettings);
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `accountSecurity/${uid}`);
    }
  );
}

export function subscribeConnectedDevices(
  uid: string,
  onData: (devices: ConnectedDeviceRecord[]) => void
): () => void {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'connectedDevices'),
    where('uid', '==', uid),
    limit(20)
  );
  return subscribeQuerySafely(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ConnectedDeviceRecord, 'id'>),
      }));
      list.sort((a, b) => {
        const tA = a.lastActiveAt ? a.lastActiveAt.toMillis() : Date.now();
        const tB = b.lastActiveAt ? b.lastActiveAt.toMillis() : Date.now();
        return tB - tA;
      });
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'connectedDevices');
    }
  );
}

export function subscribeAccountActivities(
  uid: string,
  onData: (activities: AccountActivityRecord[]) => void
): () => void {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'accountActivities'),
    where('uid', '==', uid),
    limit(40)
  );
  return subscribeQuerySafely(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AccountActivityRecord, 'id'>),
      }));
      list.sort((a, b) => {
        const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
        const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
        return tB - tA;
      });
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'accountActivities');
    }
  );
}

export async function clearUserSecurityRecords(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'accountSecurity', uid)).catch(() => {});
    const [devSnap, actSnap] = await Promise.all([
      getDocs(query(collection(db, 'connectedDevices'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'accountActivities'), where('uid', '==', uid))),
    ]);
    await Promise.all([
      ...devSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})),
      ...actSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})),
    ]);
  } catch {
    // best-effort account cleanup
  }
}
