import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { MarketplaceAd } from '../types/marketplace';

const recordedSessionViews = new Set<string>();
const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function formatLocalDayKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function recordAdView(
  ad: MarketplaceAd,
  viewerId: string
): Promise<void> {
  if (
    !viewerId ||
    !ad.id ||
    !ad.ownerId ||
    ad.ownerId === viewerId ||
    !VALID_ID_RE.test(ad.id) ||
    !VALID_ID_RE.test(ad.ownerId) ||
    !VALID_ID_RE.test(viewerId)
  ) {
    return;
  }

  const dayKey = formatLocalDayKey();
  const docId = `view_${ad.id}_${viewerId}_${dayKey}`;
  if (!VALID_ID_RE.test(docId) || recordedSessionViews.has(docId)) {
    return;
  }
  recordedSessionViews.add(docId);

  try {
    const ref = doc(db, 'adEngagements', docId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) return;

    await setDoc(ref, {
      adId: ad.id,
      adTitle: (ad.title || 'إعلان').trim().slice(0, 140),
      adOwnerId: ad.ownerId,
      actorId: viewerId,
      kind: 'view',
      dayKey,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Allow retry if transient offline failure occurred
    recordedSessionViews.delete(docId);
  }
}

export async function syncAdFavoriteEngagement(
  ad: MarketplaceAd | undefined,
  actorId: string,
  isSaving: boolean
): Promise<void> {
  if (
    !actorId ||
    !ad ||
    !ad.id ||
    !ad.ownerId ||
    ad.ownerId === actorId ||
    !VALID_ID_RE.test(ad.id) ||
    !VALID_ID_RE.test(ad.ownerId) ||
    !VALID_ID_RE.test(actorId)
  ) {
    return;
  }

  const docId = `fav_${ad.id}_${actorId}`;
  if (!VALID_ID_RE.test(docId)) return;

  try {
    const ref = doc(db, 'adEngagements', docId);
    if (isSaving) {
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        await setDoc(ref, {
          adId: ad.id,
          adTitle: (ad.title || 'إعلان').trim().slice(0, 140),
          adOwnerId: ad.ownerId,
          actorId,
          kind: 'favorite',
          dayKey: formatLocalDayKey(),
          createdAt: serverTimestamp(),
        });
      }
    } else {
      await deleteDoc(ref);
    }
  } catch {
    // Silent non-blocking sync
  }
}
