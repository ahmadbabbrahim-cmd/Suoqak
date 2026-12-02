import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import type {
  EcosystemConfig,
  EcosystemLinkedVia,
  EcosystemUserLink,
  IncomingEcosystemHandoff,
} from '../types/marketplace';

export const SOUKAK_APP_ID = 'soukak';
export const SOUKAK_APP_NAME = 'سوقك | Soukak';
export const DEFAULT_SOUKAK_PUBLIC_URL =
  'https://ais-pre-irja7qhslx6iwlvtoixvbp-654815552869.europe-west3.run.app';
const HANDOFF_STORAGE_KEY = 'soukak_ecosystem_handoff_v1';
const COMPANION_URL_STORAGE_KEY = 'soukak_companion_url_v1';
const COMPANION_NAME_STORAGE_KEY = 'soukak_companion_name_v1';

export const DEFAULT_ECOSYSTEM_CONFIG: Omit<EcosystemConfig, 'updatedAt' | 'updatedBy'> = {
  enabled: true,
  companionAppId: 'mauri_live',
  companionAppName: 'موري لايب',
  companionAppUrl: '',
  companionTagline: 'ربط موحّد لملفك الشخصي ودخول مشترك بين سوقك وموري لايب كما في مركز حسابات ميتا',
  allowAutoHandoff: true,
};

export function sanitizeHttpUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeAppId(raw?: string | null, fallback = 'mauri_live'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 64);
  if (cleaned === 'entertainment_chat') return 'mauri_live';
  return cleaned || fallback;
}

export function sanitizeMauritanianPhone(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const digits = raw.replace(/\D/g, '');
  if (/^[234]\d{7}$/.test(digits)) return digits;
  if (digits.startsWith('222') && /^[234]\d{7}$/.test(digits.slice(3))) {
    return digits.slice(3);
  }
  return undefined;
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getStoredCompanionUrl(): string {
  try {
    return sanitizeHttpUrl(localStorage.getItem(COMPANION_URL_STORAGE_KEY));
  } catch {
    return '';
  }
}

export function saveStoredCompanionUrl(url?: string | null): string {
  const safe = sanitizeHttpUrl(url);
  try {
    if (safe) {
      localStorage.setItem(COMPANION_URL_STORAGE_KEY, safe);
    } else {
      localStorage.removeItem(COMPANION_URL_STORAGE_KEY);
    }
  } catch {
    // ignore storage limits
  }
  return safe;
}

export function getStoredCompanionName(): string {
  try {
    const raw = localStorage.getItem(COMPANION_NAME_STORAGE_KEY)?.trim() || '';
    if (!raw || raw === 'تطبيق الترفيه والمحادثة' || raw === 'التطبيق الشقيق') {
      return '';
    }
    return raw.slice(0, 80);
  } catch {
    return '';
  }
}

export function saveStoredCompanionName(name?: string | null): void {
  try {
    const clean = (name || '').trim().slice(0, 80);
    if (clean) {
      localStorage.setItem(COMPANION_NAME_STORAGE_KEY, clean);
    }
  } catch {
    // ignore
  }
}

export function resolveCompanionDisplayName(sources: {
  ecosystemLink?: EcosystemUserLink | null;
  incomingHandoff?: IncomingEcosystemHandoff | null;
  ecosystemConfig?: EcosystemConfig | null;
}): string {
  const candidates = [
    sources.ecosystemLink?.companionAppName,
    sources.incomingHandoff?.sourceAppName,
    sources.ecosystemConfig?.companionAppName,
    getStoredCompanionName(),
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (
      trimmed &&
      trimmed !== 'تطبيق الترفيه والمحادثة' &&
      trimmed !== 'التطبيق الشقيق' &&
      trimmed !== 'entertainment_chat'
    ) {
      return trimmed.slice(0, 80);
    }
  }
  return DEFAULT_ECOSYSTEM_CONFIG.companionAppName;
}

export function resolveCompanionTargetUrl(sources: {
  ecosystemLink?: EcosystemUserLink | null;
  incomingHandoff?: IncomingEcosystemHandoff | null;
  ecosystemConfig?: EcosystemConfig | null;
}): string {
  return (
    sanitizeHttpUrl(sources.ecosystemLink?.companionAppUrl) ||
    sanitizeHttpUrl(sources.incomingHandoff?.returnUrl) ||
    sanitizeHttpUrl(sources.ecosystemConfig?.companionAppUrl) ||
    getStoredCompanionUrl()
  );
}

export function loadIncomingHandoff(): IncomingEcosystemHandoff | null {
  try {
    const raw = sessionStorage.getItem(HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IncomingEcosystemHandoff;
    if (!parsed || typeof parsed.sourceAppId !== 'string' || !parsed.sourceAppId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveIncomingHandoff(handoff: IncomingEcosystemHandoff): void {
  try {
    sessionStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(handoff));
    if (handoff.returnUrl) {
      saveStoredCompanionUrl(handoff.returnUrl);
    }
    if (handoff.sourceAppName) {
      saveStoredCompanionName(handoff.sourceAppName);
    }
  } catch {
    // ignore storage limits
  }
}

export function clearIncomingHandoff(): void {
  try {
    sessionStorage.removeItem(HANDOFF_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function getCombinedSearchParams(): URLSearchParams {
  const merged = new URLSearchParams(window.location.search);
  const hash = window.location.hash;
  if (hash && hash.includes('?')) {
    const hashQuery = hash.slice(hash.indexOf('?') + 1);
    const hashParams = new URLSearchParams(hashQuery);
    hashParams.forEach((val, key) => {
      if (!merged.has(key)) merged.set(key, val);
    });
  }
  return merged;
}

function getSafeExternalReferrerUrl(): string {
  try {
    const safeRef = sanitizeHttpUrl(document.referrer);
    if (!safeRef) return '';
    const refUrl = new URL(safeRef);
    if (refUrl.origin === window.location.origin) return '';
    const host = refUrl.hostname.toLowerCase();
    const ignoredHosts = [
      'google.com',
      'accounts.google.com',
      'aistudio.google.com',
      'firebaseapp.com',
      'web.app',
      'bing.com',
      'duckduckgo.com',
      'yahoo.com',
    ];
    if (
      ignoredHosts.some((ignored) => host === ignored || host.endsWith(`.${ignored}`)) &&
      !host.includes('run.app')
    ) {
      return '';
    }
    return safeRef;
  } catch {
    return '';
  }
}

const HANDOFF_QUERY_KEYS = [
  'from',
  'source',
  'source_app',
  'app',
  'app_name',
  'companion_uid',
  'uid',
  'user_id',
  'name',
  'display_name',
  'username',
  'phone',
  'email',
  'avatar',
  'return_url',
  'ecosystem_token',
];

export function extractIncomingHandoffFromLocation(): {
  handoff: IncomingEcosystemHandoff | null;
  token: string | null;
} {
  try {
    const params = getCombinedSearchParams();
    const rawSource =
      params.get('from') ||
      params.get('source') ||
      params.get('source_app') ||
      params.get('app');
    const token = params.get('ecosystem_token')?.trim() || null;
    const companionUid =
      params.get('companion_uid') || params.get('uid') || params.get('user_id') || '';
    const appNameParam = params.get('app_name') || '';
    const rawReturnUrl = sanitizeHttpUrl(params.get('return_url'));
    const safeReferrer = getSafeExternalReferrerUrl();

    const storedCompanion = getStoredCompanionUrl();
    const referrerMatchesKnownCompanion = Boolean(
      safeReferrer &&
        storedCompanion &&
        (() => {
          try {
            return new URL(safeReferrer).origin === new URL(storedCompanion).origin;
          } catch {
            return false;
          }
        })()
    );

    if (!rawSource && !token && !companionUid && !appNameParam && !rawReturnUrl && !referrerMatchesKnownCompanion) {
      return { handoff: loadIncomingHandoff(), token: null };
    }

    const sourceAppId = sanitizeAppId(rawSource || 'mauri_live');
    const sourceAppName =
      appNameParam.trim().slice(0, 80) ||
      getStoredCompanionName() ||
      (sourceAppId === 'mauri_live' ? 'موري لايب' : sourceAppId);
    const displayName = (
      params.get('name') ||
      params.get('display_name') ||
      params.get('username') ||
      ''
    )
      .trim()
      .slice(0, 80);
    const phone = sanitizeMauritanianPhone(params.get('phone'));
    const rawEmail = (params.get('email') || '').trim().slice(0, 120);
    const email = rawEmail.includes('@') ? rawEmail : undefined;
    const avatarUrl = sanitizeHttpUrl(params.get('avatar'));
    const returnUrl = rawReturnUrl || safeReferrer || storedCompanion || '';

    const handoff: IncomingEcosystemHandoff = {
      sourceAppId,
      sourceAppName,
      companionUid: companionUid.trim().slice(0, 128) || undefined,
      displayName: displayName || undefined,
      phone,
      email,
      avatarUrl: avatarUrl || undefined,
      returnUrl: returnUrl || undefined,
      verifiedToken: false,
      receivedAt: Date.now(),
    };

    saveIncomingHandoff(handoff);

    // Clean handoff query parameters from the URL bar cleanly without reloading
    const cleanUrl = new URL(window.location.href);
    let urlChanged = false;
    for (const key of HANDOFF_QUERY_KEYS) {
      if (cleanUrl.searchParams.has(key)) {
        cleanUrl.searchParams.delete(key);
        urlChanged = true;
      }
    }
    if (urlChanged) {
      window.history.replaceState({}, document.title, cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }

    return { handoff, token };
  } catch {
    return { handoff: loadIncomingHandoff(), token: null };
  }
}

export async function verifyIncomingTokenWithServer(
  token: string
): Promise<Partial<IncomingEcosystemHandoff> | null> {
  try {
    const res = await fetch('/api/ecosystem/verify-handoff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      valid?: boolean;
      payload?: {
        iss?: string;
        uid?: string;
        displayName?: string;
        phone?: string;
        email?: string;
        companionUid?: string;
      };
    };
    if (!data.valid || !data.payload) return null;
    return {
      sourceAppId: sanitizeAppId(data.payload.iss || 'mauri_live'),
      companionUid: data.payload.companionUid || data.payload.uid,
      displayName: data.payload.displayName,
      phone: sanitizeMauritanianPhone(data.payload.phone),
      email: data.payload.email,
      verifiedToken: true,
    };
  } catch {
    return null;
  }
}

export function isAllowedCompanionOrigin(origin: string, companionAppUrl?: string): boolean {
  if (!origin) return false;
  if (origin === window.location.origin) return true;
  const safeUrl = sanitizeHttpUrl(companionAppUrl) || getStoredCompanionUrl();
  if (!safeUrl) return false;
  try {
    return new URL(safeUrl).origin === origin;
  } catch {
    return false;
  }
}

export async function linkCompanionAccountInFirestore(params: {
  uid: string;
  companionAppId: string;
  companionAppName: string;
  companionAppUrl?: string;
  companionUid?: string;
  companionDisplayName?: string;
  linkedVia: EcosystemLinkedVia;
  syncProfile?: boolean;
}): Promise<void> {
  const linkRef = doc(db, 'ecosystemLinks', params.uid);
  const existingSnap = await getDoc(linkRef);

  const safeAppId = sanitizeAppId(params.companionAppId);
  const safeAppName = params.companionAppName.trim().slice(0, 80) || 'موري لايب';
  const safeUrl = sanitizeHttpUrl(params.companionAppUrl);
  const safeCompanionUid = params.companionUid?.trim().slice(0, 128) || '';
  const safeCompanionName = params.companionDisplayName?.trim().slice(0, 80) || '';

  if (safeUrl) {
    saveStoredCompanionUrl(safeUrl);
  }
  saveStoredCompanionName(safeAppName);

  const mutableFields: Record<string, unknown> = {
    companionAppId: safeAppId,
    companionAppName: safeAppName,
    linkedVia: params.linkedVia,
    syncProfile: params.syncProfile ?? true,
    updatedAt: serverTimestamp(),
  };

  if (safeUrl) mutableFields.companionAppUrl = safeUrl;
  if (safeCompanionUid) mutableFields.companionUid = safeCompanionUid;
  if (safeCompanionName) mutableFields.companionDisplayName = safeCompanionName;

  if (existingSnap.exists()) {
    await updateDoc(linkRef, mutableFields);
  } else {
    await setDoc(linkRef, {
      uid: params.uid,
      ...mutableFields,
      linkedAt: serverTimestamp(),
    });
  }
}

export function buildSynchronousCompanionUrl(params: {
  targetUrl: string;
  uid?: string;
  displayName?: string;
  phone?: string;
  companionUid?: string;
  signedToken?: string;
}): string {
  const safeTarget = sanitizeHttpUrl(params.targetUrl);
  if (!safeTarget) return '';

  const url = new URL(safeTarget);
  url.searchParams.set('from', SOUKAK_APP_ID);
  url.searchParams.set('app_name', SOUKAK_APP_NAME);
  if (typeof window !== 'undefined' && window.location.origin) {
    url.searchParams.set('return_url', window.location.origin);
  }
  if (params.uid) {
    url.searchParams.set('soukak_uid', params.uid);
  }
  if (params.displayName) {
    url.searchParams.set('name', params.displayName.slice(0, 80));
  }
  if (params.phone) {
    url.searchParams.set('phone', params.phone);
  }
  if (params.companionUid) {
    url.searchParams.set('companion_uid', params.companionUid);
  }
  url.searchParams.set('accounts_center', params.uid ? 'verified' : 'guest');
  if (params.signedToken) {
    url.searchParams.set('ecosystem_token', params.signedToken);
  }
  return url.toString();
}

export async function buildOutgoingCompanionUrl(params: {
  targetUrl: string;
  targetAppId?: string;
  uid?: string;
  displayName?: string;
  phone?: string;
  email?: string;
  companionUid?: string;
}): Promise<string> {
  const safeTarget = sanitizeHttpUrl(params.targetUrl);
  if (!safeTarget) return '';

  let signedToken: string | undefined;

  if (params.uid) {
    try {
      const res = await fetch('/api/ecosystem/handoff-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: params.uid,
          displayName: params.displayName || '',
          phone: params.phone,
          email: params.email,
          targetAppId: params.targetAppId || 'mauri_live',
          companionUid: params.companionUid,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { token?: string };
        if (data.token) {
          signedToken = data.token;
        }
      }
    } catch {
      // Graceful fallback with basic handoff params if offline
    }
  }

  return buildSynchronousCompanionUrl({
    targetUrl: safeTarget,
    uid: params.uid,
    displayName: params.displayName,
    phone: params.phone,
    companionUid: params.companionUid,
    signedToken,
  });
}

export function navigateToCompanionApp(url: string): void {
  const safe = sanitizeHttpUrl(url);
  if (!safe || typeof window === 'undefined' || typeof document === 'undefined') return;

  if (isRunningInIframe()) {
    const anchor = document.createElement('a');
    anchor.href = safe;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return;
  }

  window.location.assign(safe);
}

export function buildCompanionProfileButtonCode(
  soukakBaseUrl = DEFAULT_SOUKAK_PUBLIC_URL,
  companionAppId = 'mauri_live',
  companionAppName = 'موري لايب'
): { urlTemplate: string; jsxSnippet: string } {
  const base = sanitizeHttpUrl(soukakBaseUrl) || DEFAULT_SOUKAK_PUBLIC_URL;
  const cleanBase = base.replace(/\/$/, '');
  const safeId = sanitizeAppId(companionAppId);
  const urlTemplate = `${cleanBase}/?from=${encodeURIComponent(safeId)}&app_name=${encodeURIComponent(
    companionAppName
  )}&uid=USER_ID&name=USER_NAME&phone=USER_PHONE&email=USER_EMAIL&return_url=${encodeURIComponent(
    'https://YOUR_MAURI_LIVE_URL/profile'
  )}`;

  const jsxSnippet = `// ضع هذا الكود في زر "ربط / الانتقال إلى سوقك" داخل الملف الشخصي في موري لايب:
const soukakUrl = new URL('${cleanBase}');
soukakUrl.searchParams.set('from', '${safeId}');
soukakUrl.searchParams.set('app_name', '${companionAppName}');
soukakUrl.searchParams.set('uid', currentUser.uid);
soukakUrl.searchParams.set('name', currentUser.displayName || '');
if (currentUser.phone) soukakUrl.searchParams.set('phone', currentUser.phone);
if (currentUser.email) soukakUrl.searchParams.set('email', currentUser.email);
soukakUrl.searchParams.set('return_url', window.location.origin + '/profile');
// داخل نافذة المعاينة (iframe) نفتح في لسان جديد لتجنب حظر الإطارات:
const inIframe = window.self !== window.top;
if (inIframe) {
  const a = document.createElement('a');
  a.href = soukakUrl.toString();
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.click();
} else {
  window.location.assign(soukakUrl.toString());
}`;

  return { urlTemplate, jsxSnippet };
}
