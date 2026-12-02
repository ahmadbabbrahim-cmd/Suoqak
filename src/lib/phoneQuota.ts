import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';

const DUAL_ACCOUNT_EXCEPTION_PHONE = '47342496';

export function getMaxAccountsForPhone(phone: string): number {
  return phone === DUAL_ACCOUNT_EXCEPTION_PHONE ? 2 : 1;
}

export type ClaimPhoneResult =
  | { ok: true }
  | { ok: false; reason: 'limit_reached' | 'error'; message: string };

export async function claimPhoneQuota(
  uid: string,
  phone: string
): Promise<ClaimPhoneResult> {
  const quotaRef = doc(db, 'phoneQuotas', phone);

  try {
    const snap = await getDoc(quotaRef);
    if (!snap.exists()) {
      await setDoc(quotaRef, {
        phone,
        count: 1,
        slot1Uid: uid,
        updatedAt: serverTimestamp(),
      });
      return { ok: true };
    }

    const data = snap.data() as {
      slot1Uid?: string;
      slot2Uid?: string;
    };
    if (data.slot1Uid === uid || data.slot2Uid === uid) {
      return { ok: true };
    }

    if (phone === DUAL_ACCOUNT_EXCEPTION_PHONE && !data.slot2Uid) {
      await updateDoc(quotaRef, {
        slot2Uid: uid,
        count: 2,
        updatedAt: serverTimestamp(),
      });
      return { ok: true };
    }

    return {
      ok: false,
      reason: 'limit_reached',
      message:
        phone === DUAL_ACCOUNT_EXCEPTION_PHONE
          ? 'تم الوصول للحد الأقصى المسموح به لهذا الرقم (حسابان فقط).'
          : 'عذراً، هذا الرقم مرتبط بحساب آخر بالفعل. يُسمح بحساب واحد فقط لكل رقم هاتف.',
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'permission-denied') {
      if (phone === DUAL_ACCOUNT_EXCEPTION_PHONE) {
        try {
          await updateDoc(quotaRef, {
            slot2Uid: uid,
            count: 2,
            updatedAt: serverTimestamp(),
          });
          return { ok: true };
        } catch {
          return {
            ok: false,
            reason: 'limit_reached',
            message: 'تم الوصول للحد الأقصى المسموح به لهذا الرقم (حسابان فقط).',
          };
        }
      }
      return {
        ok: false,
        reason: 'limit_reached',
        message: 'عذراً، هذا الرقم مرتبط بحساب آخر بالفعل. يُسمح بحساب واحد فقط لكل رقم هاتف.',
      };
    }

    return {
      ok: false,
      reason: 'error',
      message: 'تعذر التحقق من صلاحية رقم الهاتف. حاول مرة أخرى.',
    };
  }
}

export async function releasePhoneQuota(uid: string, phone: string): Promise<void> {
  if (!phone) return;
  const quotaRef = doc(db, 'phoneQuotas', phone);
  try {
    const snap = await getDoc(quotaRef);
    if (!snap.exists()) return;
    const data = snap.data() as {
      count?: number;
      slot1Uid?: string;
      slot2Uid?: string;
    };

    if (data.count === 1 && data.slot1Uid === uid) {
      await deleteDoc(quotaRef);
      return;
    }

    if (data.count === 2 && data.slot2Uid === uid && data.slot1Uid) {
      await updateDoc(quotaRef, {
        count: 1,
        slot2Uid: deleteField(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (data.count === 2 && data.slot1Uid === uid && data.slot2Uid) {
      await updateDoc(quotaRef, {
        count: 1,
        slot1Uid: data.slot2Uid,
        slot2Uid: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // تجاهل أخطاء التحرير غير الحرجة
  }
}
