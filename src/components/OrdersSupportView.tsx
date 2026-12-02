import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { ChevronDown, ChevronUp, Lock, Send } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cleanPhoneInput, isValidMauritanianPhone } from '../constants/marketplace';
import type { OrderOrSupport } from '../types/marketplace';
import { useAppSettings } from '../contexts/AppSettingsContext';
import { formatLocaleDate } from '../i18n/translations';

interface OrdersSupportViewProps {
  currentUid: string;
  userPhone: string;
  orders: OrderOrSupport[];
  loading: boolean;
}

export const OrdersSupportView: React.FC<OrdersSupportViewProps> = ({
  currentUid,
  userPhone,
  orders,
  loading,
}) => {
  const { tx, lang } = useAppSettings();
  const [contactPhone, setContactPhone] = useState(userPhone);
  const [supportType, setSupportType] = useState('استفسار عام');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [openReplies, setOpenReplies] = useState<Record<string, boolean>>({});

  const statusLabels: Record<OrderOrSupport['status'], { text: string; tone: string }> = {
    pending: {
      text: tx('قيد المعالجة', 'En attente'),
      tone: 'text-[#EA580C] dark:text-[#FB923C]',
    },
    approved: {
      text: tx('مقبول ومفعل', 'Approuvé et actif'),
      tone: 'text-emerald-700 dark:text-emerald-400',
    },
    rejected: {
      text: tx('مرفوض', 'Rejeté'),
      tone: 'text-red-700 dark:text-red-400',
    },
    replied: {
      text: tx('تم الرد', 'Répondu'),
      tone: 'text-slate-800 dark:text-slate-200',
    },
  };

  const handleSubmitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleaned = cleanPhoneInput(contactPhone);
    if (!isValidMauritanianPhone(cleaned)) {
      setErrorMsg(
        tx(
          'أدخل رقم هاتف موريتاني صحيحاً من 8 أرقام.',
          'Entrez un numéro mauritanien valide à 8 chiffres.'
        )
      );
      return;
    }
    const trimmedMsg = message.trim();
    if (trimmedMsg.length < 3 || trimmedMsg.length > 1000) {
      setErrorMsg(
        tx(
          'يجب أن تكون رسالة الاستفسار بين 3 و1000 حرف.',
          'Le message doit contenir entre 3 et 1000 caractères.'
        )
      );
      return;
    }

    setSubmitting(true);
    const path = 'orders';
    try {
      await addDoc(collection(db, path), {
        userId: currentUid,
        userPhone,
        transferPhone: cleaned,
        orderKind: 'support',
        title: `استفسار: ${supportType}`,
        message: trimmedMsg,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMessage('');
      setSuccessMsg(
        tx(
          'تم إرسال استفسارك للمشرف بنجاح، وسيتم الرد عليك في أقل من 24 ساعة.',
          'Votre demande a été envoyée avec succès. Réponse sous 24 heures.'
        )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleReply = (id: string) => {
    setOpenReplies((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* نموذج تقديم استفسار */}
      <section className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6 self-start">
        <h1 className="text-lg sm:text-xl font-bold text-[#0A2E6E] dark:text-[#38BDF8] mb-1">
          {tx('تقديم طلب أو استفسار', 'Envoyer une demande ou question')}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-5">
          {tx(
            'أرسل طلبك أو استفسارك لإدارة سوقك وتابع الردود هنا',
            'Envoyez votre demande ou question à l’équipe Soukak et suivez les réponses ici'
          )}
        </p>

        <form onSubmit={handleSubmitSupport} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
              {tx('رقم الهاتف للتواصل', 'Téléphone de contact')}
            </label>
            <input
              type="tel"
              inputMode="numeric"
              dir="ltr"
              value={contactPhone}
              onChange={(e) => setContactPhone(cleanPhoneInput(e.target.value))}
              placeholder="36123456"
              maxLength={8}
              required
              className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm font-mono-num text-left bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
              {tx('نوع الطلب', 'Type de demande')}
            </label>
            <select
              value={supportType}
              onChange={(e) => setSupportType(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            >
              <option value="استفسار عام">{tx('استفسار عام', 'Question générale')}</option>
              <option value="مشكلة تقنية">{tx('مشكلة تقنية', 'Problème technique')}</option>
              <option value="توثيق الحساب">
                {tx('طلب مراجعة وتوثيق الحساب', 'Demande de vérification du compte')}
              </option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
              {tx('تفاصيل الاستفسار', 'Détails de la demande')}
            </label>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={tx(
                'اكتب رسالتك للمشرف هنا...',
                'Écrivez votre message à l’administration ici...'
              )}
              maxLength={1000}
              required
              className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 text-xs font-semibold">
              {successMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 font-bold text-sm hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            <span>
              {submitting
                ? tx('جاري الإرسال...', 'Envoi en cours...')
                : tx('إرسال للمشرف', 'Envoyer au support')}
            </span>
          </button>
        </form>
      </section>

      {/* سجل الطلبات والردود */}
      <section className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-6">
        <h2 className="text-lg sm:text-xl font-bold text-[#0A2E6E] dark:text-[#38BDF8] mb-1">
          {tx('سجل طلباتك واستفساراتك', 'Historique de vos demandes')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-5">
          {tx(
            'تظهر هنا طلباتك واستفساراتك المرسلة لإدارة سوقك الخاصة بحسابك فقط',
            'Vos demandes et réponses de l’administration privées à votre compte'
          )}
        </p>

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-24 rounded-xl bg-slate-100 dark:bg-[#1E293B] animate-pulse"
              />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="border border-slate-200 dark:border-[#334155] rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {tx(
              'ليس لديك أي استفسارات أو طلبات مسجلة حتى الآن.',
              'Vous n’avez aucune demande enregistrée pour le moment.'
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E293B]">
            {orders.map((order) => {
              const statusMeta = statusLabels[order.status];
              const isReplyOpen = Boolean(openReplies[order.id]);
              const dateLabel = formatLocaleDate(order.createdAt, lang, tx('الآن', 'À l’instant'));

              return (
                <div key={order.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {order.title}
                    </h3>
                    <div className="flex items-center gap-2 text-xs">
                      <span className={`font-bold ${statusMeta.tone}`}>{statusMeta.text}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                        {dateLabel}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300">{order.message}</p>

                  {order.receiptImage && (
                    <div className="pt-1">
                      <img
                        src={order.receiptImage}
                        alt={tx('إيصال التحويل', 'Reçu de transfert')}
                        className="h-28 rounded-lg border border-slate-200 dark:border-[#334155] object-cover"
                      />
                    </div>
                  )}

                  {order.adminReply && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => toggleReply(order.id)}
                        className="w-full py-2.5 px-3.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-between hover:bg-slate-200/70 dark:hover:bg-[#263348] transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 text-[#005CE6] dark:text-[#38BDF8]" />
                          <span>
                            {tx(
                              'هناك رد من المشرف (اضغط لإظهار الرسالة)',
                              'Réponse de l’administrateur (cliquer pour afficher)'
                            )}
                          </span>
                        </span>
                        {isReplyOpen ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                      {isReplyOpen && (
                        <div className="mt-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200 text-sm leading-relaxed">
                          <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-1">
                            {tx('رد إدارة سوقك:', 'Réponse de l’équipe Soukak :')}
                          </div>
                          {order.adminReply}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      </div>
    </div>
  );
};
