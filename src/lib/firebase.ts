import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  setLogLevel,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
  type QuerySnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const app = initializeApp(firebaseConfig);

if (typeof window !== 'undefined') {
  setLogLevel('silent');
}

function createFirestoreInstance(): Firestore {
  if (typeof window === 'undefined') {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 8 },
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export const ADMIN_EMAIL = 'ahmadbabbrahim@gmail.com';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  const message = error instanceof Error ? error.message : String(error);
  return (
    code === 'unavailable' ||
    message.includes('the client is offline') ||
    message.includes('Failed to get document because the client is offline') ||
    message.includes('Could not reach Cloud Firestore backend') ||
    message.includes("Backend didn't respond")
  );
}

export function isTargetIdCollisionError(error: unknown): boolean {
  if (!error) return false;
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes('Target ID already exists') ||
    message.includes('already exists')
  );
}

export async function ensureFirestoreOnline(): Promise<void> {
  try {
    await enableNetwork(db);
  } catch {
    // تجاهل في حال عدم توفر الشبكة مؤقتاً
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function subscribeDocSafely<T = DocumentData>(
  ref: DocumentReference<T>,
  onNext: (snap: DocumentSnapshot<T>) => void,
  onFatalError?: (err: unknown) => void
): () => void {
  let disposed = false;
  let retryTimer: number | null = null;
  let unsub: (() => void) | null = null;
  let attempts = 0;

  const attach = () => {
    if (disposed) return;
    unsub = onSnapshot(
      ref,
      (snap) => {
        attempts = 0;
        onNext(snap);
      },
      (err) => {
        if (disposed) return;
        if (isFirestoreUnavailableError(err)) {
          return;
        }
        if (isTargetIdCollisionError(err) && attempts < 3) {
          attempts += 1;
          const prevUnsub = unsub;
          unsub = null;
          try {
            prevUnsub?.();
          } catch {
            // ignore cleanup errors
          }
          retryTimer = window.setTimeout(attach, 250 * attempts);
          return;
        }
        onFatalError?.(err);
      }
    );
  };

  attach();

  return () => {
    disposed = true;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
    }
    try {
      unsub?.();
    } catch {
      // ignore cleanup errors
    }
  };
}

export function subscribeQuerySafely<T = DocumentData>(
  q: Query<T>,
  onNext: (snap: QuerySnapshot<T>) => void,
  onFatalError?: (err: unknown) => void
): () => void {
  let disposed = false;
  let retryTimer: number | null = null;
  let unsub: (() => void) | null = null;
  let attempts = 0;

  const attach = () => {
    if (disposed) return;
    unsub = onSnapshot(
      q,
      (snap) => {
        attempts = 0;
        onNext(snap);
      },
      (err) => {
        if (disposed) return;
        if (isFirestoreUnavailableError(err)) {
          return;
        }
        if (isTargetIdCollisionError(err) && attempts < 3) {
          attempts += 1;
          const prevUnsub = unsub;
          unsub = null;
          try {
            prevUnsub?.();
          } catch {
            // ignore cleanup errors
          }
          retryTimer = window.setTimeout(attach, 250 * attempts);
          return;
        }
        onFatalError?.(err);
      }
    );
  };

  attach();

  return () => {
    disposed = true;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
    }
    try {
      unsub?.();
    } catch {
      // ignore cleanup errors
    }
  };
}

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (isFirestoreUnavailableError(error)) {
      console.warn('Firestore connection check: client is currently offline.');
      return false;
    }
    return true;
  }
}
