import React, { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  FileText,
  Laptop,
  Link2,
  MapPinOff,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useAppSettings } from '../contexts/AppSettingsContext';

interface PrivacySecurityModalProps {
  open: boolean;
  onClose: () => void;
  onAccept?: () => void;
}

export const PrivacySecurityModal: React.FC<PrivacySecurityModalProps> = ({
  open,
  onClose,
  onAccept,
}) => {
  const { tx } = useAppSettings();
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const sections = [
    {
      id: 'commitment',
      icon: ShieldCheck,
      accent: 'text-[#005CE6] dark:text-[#38BDF8] bg-blue-50 dark:bg-sky-950/50 border-blue-200 dark:border-sky-800/60',
      title: tx('1. التزام سوقك بالخصوصية والأمان', '1. Engagement de confidentialité et sécurité'),
      body: tx(
        'تُبنى منصة سوقك (Soukak) على مبدأ تقليل جمع البيانات وحماية الهوية الرقمية للمستخدمين في موريتانيا. نجمع فقط المعلومات الضرورية لتشغيل الحساب ونشر الإعلانات والتواصل المباشر مع البائعين، ولا نبيع أو نشارك بياناتك الشخصية مع جهات إعلانية أو وسطاء خارجيين.',
        'Soukak repose sur la minimisation des données et la protection de votre identité numérique. Nous collectons uniquement les données nécessaires au compte, aux annonces et au contact direct avec les vendeurs, sans aucune revente à des tiers.'
      ),
    },
    {
      id: 'private-mode',
      icon: MapPinOff,
      accent: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60',
      title: tx('2. الوضع الخاص وحماية الموقع الجغرافي', '2. Mode privé et protection géographique'),
      body: tx(
        'يُفعّل سوقك "الوضع الخاص للموقع" افتراضياً وبشكل دائم لجميع الحسابات والإعلانات: لا يُطلب منك إدخال اسم مدينتك أو ولايتك، وتُحجب البيانات الجغرافية الدقيقة ويظهر الإعلان للعامة بوسم "موقع محمي" فقط، حفاظاً على سلامتك وخصوصيتك عند البيع أو المبادلة.',
        'Soukak active le « Mode privé » par défaut sur tous les comptes et annonces : aucune ville ou wilaya n’est requise ou affichée publiquement, remplacée par le statut « Localisation protégée ».'
      ),
    },
    {
      id: 'two-factor-devices',
      icon: Smartphone,
      accent: 'text-[#0A2E6E] dark:text-[#38BDF8] bg-slate-100 dark:bg-[#1E293B] border-slate-200 dark:border-[#334155]',
      title: tx('3. التحقق بخطوتين (2FA) عبر SMS وإدارة الأجهزة وسجل النشاط', '3. Double authentification SMS (2FA), appareils et journal d’activité'),
      body: tx(
        'يتيح لك قسم "الأمان والخصوصية" في الإعدادات تفعيل التحقق بخطوتين (2FA) عبر الرسائل النصية على رقمك الموريتاني (+222)، ومراقبة قائمة الأجهزة والمتصفحات المتصلة بحسابك وفصل أي جهاز غير معروف فوراً، إلى جانب الاطلاع على سجل زمني موثّق لجميع الأنشطة الأمنية وتغييرات الحساب.',
        'La section « Sécurité et confidentialité » des Paramètres permet d’activer la 2FA par SMS sur votre numéro (+222), de gérer ou déconnecter les appareils liés à votre compte et de consulter l’historique chronologique de vos actions.'
      ),
    },
    {
      id: 'mauri-live',
      icon: Link2,
      accent: 'text-[#FF6B00] bg-orange-50 dark:bg-orange-950/35 border-orange-200 dark:border-orange-900/50',
      title: tx('4. مركز الحسابات والربط مع موري لايب (Mauri Live)', '4. Centre de comptes et liaison avec Mauri Live'),
      body: tx(
        'الربط بين حسابك في سوقك وحسابك في موري لايب عبر مركز الحسابات اختياري بالكامل ويعمل بأسلوب مركز حسابات ميتا (WhatsApp ↔ Instagram ↔ Facebook). عند موافقتك على الربط ومزامنة الملف، تُستخدم رموز تحقق موقّعة رقمياً بخوارزمية HMAC-SHA256 وبصلاحية زمنية محدودة (15 دقيقة). يمكنك إيقاف المزامنة أو فك ربط حساب موري لايب في أي لحظة بنقرة واحدة.',
        'La liaison entre Soukak et Mauri Live via le Centre de comptes est entièrement facultative (sur le modèle Meta). Lorsqu’elle est activée, les échanges utilisent des jetons signés HMAC-SHA256 à durée limitée (15 min). Vous pouvez suspendre la synchronisation ou dissocier le compte à tout moment.'
      ),
    },
    {
      id: 'phone-rules',
      icon: Phone,
      accent: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-900/60',
      title: tx('5. التواصل عبر واتساب والهاتف وحماية بيانات الحساب', '5. Contact WhatsApp/téléphone et protection des données'),
      body: tx(
        'عند نشر إعلان في سوقك، يظهر رقم التواصل الخاص بالإعلان لتمكين المشترين الجادين من مراسلتك مباشرة عبر واتساب أو الاتصال الهاتفي دون وسطاء. في المقابل، تبقى بيانات حسابك الخاصة وسجل أمانك وأجهزتك المتصلة محمية بقواعد وصول صارمة (Firestore Security Rules) تمنع أي مستخدم آخر من الوصول إليها أو تعديلها.',
        'Lors de la publication d’une annonce, le numéro de contact permet aux acheteurs de vous joindre directement via WhatsApp ou appel téléphonique. Vos données privées de compte, appareils connectés et journaux de sécurité restent strictement protégés par les règles Firestore.'
      ),
    },
    {
      id: 'anti-fraud',
      icon: ShieldAlert,
      accent: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60',
      title: tx('6. النزاهة ومكافحة الاحتيال', '6. Intégrité et lutte anti-fraude'),
      body: tx(
        'نوفر نظام بلاغات فوري لأي إعلان مشبوه أو سلوك احتيالي، كما تتوفر خانة «المساعدة» داخل التطبيق لأي استفسار. ننصح دائماً بمعاينة السلع أو التحقق من اتفاق المبادلة قبل تحويل أي مبالغ مالية.',
        'Un système de signalement immédiat est disponible pour toute annonce suspecte, ainsi que l’onglet « Aide » dans l’application. Vérifiez toujours les articles avant tout paiement.'
      ),
    },
    {
      id: 'rights',
      icon: Database,
      accent: 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#1E293B] border-slate-200 dark:border-[#334155]',
      title: tx('7. حقوقك الكاملة: التصدير والتعديل والحذف', '7. Vos droits : exportation, modification et suppression'),
      body: tx(
        'يحق لك في أي وقت من خلال تبويب الإعدادات: (أ) تعديل اسمك الظاهر ورقم هاتفك وكلمة مرورك، (ب) تفعيل أو إيقاف 2FA وإدارة الأجهزة المتصلة، (ج) تصدير نسخة كاملة من بياناتك بصيغة JSON، (د) فك ربط حساب Google أو موري لايب، (هـ) إزالة حسابك وجميع بياناتك وإعلاناتك نهائياً.',
        'À tout moment depuis les Paramètres, vous pouvez : modifier votre nom/téléphone/mot de passe, gérer la 2FA et vos appareils, exporter vos données en JSON, dissocier Google ou Mauri Live, ou supprimer définitivement votre compte.'
      ),
    },
  ];

  const handleCopySummary = async () => {
    const text = sections.map((s) => `${s.title}\n${s.body}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tx('سياسة الخصوصية والأمان في سوقك', 'Politique de confidentialité et sécurité')}
        className="w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0A2E6E] dark:bg-[#0F172A] text-white flex items-center justify-between gap-3 border-b border-blue-950/20 dark:border-[#293548]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#FF9E44]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold truncate">
                {tx('سياسة الخصوصية والأمان في سوقك', 'Politique de confidentialité et de sécurité')}
              </h2>
              <p className="text-[11px] text-blue-100 truncate">
                {tx(
                  'ميثاق حماية البيانات، الوضع الخاص، التحقق 2FA، إدارة الأجهزة وسجل النشاط',
                  'Protection des données, mode privé, 2FA SMS, appareils et historique'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tx('إغلاق', 'Fermer')}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Badges summary */}
        <div className="px-5 py-3 bg-[#F6F8FC] dark:bg-[#0B1120] border-b border-slate-200 dark:border-[#293548] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
              <MapPinOff className="w-3.5 h-3.5" />
              <span>{tx('الوضع الخاص مفعّل دائماً', 'Mode privé permanent')}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-sky-950/50 text-[#005CE6] dark:text-[#38BDF8] border border-blue-200 dark:border-sky-800/60">
              <Laptop className="w-3.5 h-3.5" />
              <span>{tx('2FA SMS + أجهزة وسجل نشاط', '2FA SMS + Appareils & Activité')}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? tx('تم النسخ', 'Copié') : tx('نسخ السياسة', 'Copier')}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3.5 overflow-y-auto">
          {sections.map((sec) => {
            const Icon = sec.icon;
            return (
              <section
                key={sec.id}
                className="p-4 rounded-2xl border border-slate-200 dark:border-[#293548] bg-white dark:bg-[#0F172A]/70 space-y-2"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${sec.accent}`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {sec.title}
                  </h3>
                </div>
                <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {sec.body}
                </p>
              </section>
            );
          })}

          <div className="p-3.5 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 flex items-start gap-2.5 text-xs text-red-900 dark:text-red-300">
            <Trash2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {tx(
                'لإزالة حسابك بالكامل أو تصدير نسخة من بياناتك في أي وقت، توجه إلى تبويب الإعدادات ← الأمان والخصوصية أو إزالة الحساب نهائياً.',
                'Pour supprimer votre compte ou exporter vos données à tout moment, rendez-vous dans Paramètres ← Sécurité et confidentialité.'
              )}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#F6F8FC] dark:bg-[#0B1120] border-t border-slate-200 dark:border-[#293548] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {tx('آخر تحديث: ميثاق الأمان الموحّد — سوقك × موري لايب', 'Mise à jour : Charte Soukak × Mauri Live')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#263348] cursor-pointer"
            >
              {tx('إغلاق', 'Fermer')}
            </button>
            {onAccept && (
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{tx('موافق على سياسة الخصوصية', 'Accepter la politique')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
