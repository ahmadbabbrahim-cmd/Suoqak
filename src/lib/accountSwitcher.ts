import { GoogleAuthProvider, type User } from 'firebase/auth';
import type { UserProfile } from '../types/marketplace';

export type SavedAccountAuthType = 'phone' | 'google' | 'email';

export interface SavedAccountEntry {
  uid: string;
  phone: string;
  displayName: string;
  avatarUrl?: string;
  authType: SavedAccountAuthType;
  authEmail?: string;
  lastUsedAt: number;
}

const STORAGE_KEY = 'soukak_saved_accounts_v1';
const MAX_SAVED_ACCOUNTS = 8;

export function detectAccountAuthInfo(user: User | null): {
  authType: SavedAccountAuthType;
  authEmail?: string;
} {
  if (!user) return { authType: 'phone' };
  const hasGoogle = user.providerData?.some((p) => p.providerId === 'google.com');
  const googleEmail = user.providerData?.find((p) => p.providerId === 'google.com')?.email;
  if (hasGoogle) {
    return {
      authType: 'google',
      authEmail: googleEmail || user.email || undefined,
    };
  }
  if (user.email && !user.email.endsWith('@soukak.mr')) {
    return {
      authType: 'email',
      authEmail: user.email,
    };
  }
  return {
    authType: 'phone',
    authEmail: user.email || undefined,
  };
}

export function getSavedAccounts(): SavedAccountEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedAccountEntry =>
          Boolean(item) &&
          typeof item.uid === 'string' &&
          typeof item.phone === 'string' &&
          typeof item.displayName === 'string'
      )
      .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  } catch {
    return [];
  }
}

function persistSavedAccounts(entries: SavedAccountEntry[]): SavedAccountEntry[] {
  const sorted = [...entries]
    .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))
    .slice(0, MAX_SAVED_ACCOUNTS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // في حال امتلاء التخزين المحلي بسبب صور كثيرة، نحفظ القائمة بدون الصور الإضافية
    try {
      const stripped = sorted.map((entry) => ({ ...entry, avatarUrl: undefined }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // تجاهل
    }
  }
  return sorted;
}

export function rememberSavedAccount(
  profile: UserProfile,
  firebaseUser: User | null
): SavedAccountEntry[] {
  const { authType, authEmail } = detectAccountAuthInfo(firebaseUser);
  const existing = getSavedAccounts().filter((item) => item.uid !== profile.uid);
  const nextEntry: SavedAccountEntry = {
    uid: profile.uid,
    phone: profile.phone,
    displayName: profile.displayName || profile.phone,
    avatarUrl: profile.avatarUrl || undefined,
    authType,
    authEmail,
    lastUsedAt: Date.now(),
  };
  return persistSavedAccounts([nextEntry, ...existing]);
}

export function removeSavedAccount(uid: string): SavedAccountEntry[] {
  const filtered = getSavedAccounts().filter((item) => item.uid !== uid);
  return persistSavedAccounts(filtered);
}

export function createSwitchGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = { prompt: 'select_account' };
  if (loginHint && !loginHint.endsWith('@soukak.mr')) {
    params.login_hint = loginHint;
  }
  provider.setCustomParameters(params);
  return provider;
}
