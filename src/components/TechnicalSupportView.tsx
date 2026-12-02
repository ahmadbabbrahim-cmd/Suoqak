import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Headphones,
  HelpCircle,
  MessageCircle,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  buildSupportWhatsAppUrl,
  SUPPORT_WHATSAPP_LOCAL,
} from '../lib/whatsapp';
import { useAppSettings } from '../contexts/AppSettingsContext';

interface TechnicalSupportViewProps {
  userPhone?: string;
  isGuest?: boolean;
  onGoOrders: () => void;
  onBackToMarket: () => void;
}

type FaqCategory = 'all' | 'account' | 'ads' | 'contact';

interface FaqItem {
  id: string;
  category: Exclude<FaqCategory, 'all'>;
  questionAr: string;
  questionFr: string;
  answerAr: string;
  answerFr: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-contact-seller',
    category: 'contact',
    questionAr: 'كيف أتواصل مع صاحب الإعلان للشراء أو الاستفسار؟',
    questionFr: 'Comment contacter le vendeur pour acheter ou poser une question ?',
    answerAr:
      'تم اعتماد التواصل المباشر الأسرع عبر الهاتف: افتح أي إعلان وستجد أزرار «واتساب» و«اتصال هاتفي» للتواصل مباشرة مع البائع على رقمه الموريتاني دون وسطاء أو تأخير.',
    answerFr:
      'Le contact direct est privilégié : ouvrez n’importe quelle annonce et utilisez les boutons « WhatsApp » ou « Appeler » pour joindre le vendeur directement.',
  },
  {
    id: 'faq-support-whatsapp',
    category: 'contact',
    questionAr: 'كيف أتواصل مع الدعم الفني عند وجود مشكلة عاجلة؟',
    questionFr: 'Comment joindre le support technique en cas de problème urgent ?',
    answerAr: `يمكنك مراسلة الدعم الفني لسوقك مباشرة عبر واتساب على الرقم ${SUPPORT_WHATSAPP_LOCAL} أو إرسال طلب أو استفسار مكتوب من خانة «الطلبات».`,
    answerFr: `Contactez le support technique Soukak directement sur WhatsApp au ${SUPPORT_WHATSAPP_LOCAL} ou envoyez une demande écrite via l’onglet « Demandes ».`,
  },
  {
    id: 'faq-private-location',
    category: 'account',
    questionAr: 'لماذا لا تظهر أسماء المدن أو الولايات في الإعلانات؟',
    questionFr: 'Pourquoi les villes et wilayas n’apparaissent-elles pas sur les annonces ?',
    answerAr:
      'لحماية خصوصية جميع المستخدمين، يعمل سوقك في «الوضع الخاص المحمي» ولا يعرض المدن أو الولايات أو المواقع الجغرافية في البطاقات العامة. يتم الاتفاق على موقع التسليم مباشرة بين البائع والمشتري عند التواصل.',
    answerFr:
      'Pour protéger la vie privée des membres, Soukak fonctionne en « Mode Privé » et masque les villes et wilayas publiquement. Le lieu de remise est convenu directement lors de l’échange.',
  },
  {
    id: 'faq-2fa-devices',
    category: 'account',
    questionAr: 'كيف أفعّل التحقق بخطوتين (2FA) وأتحكم في الأجهزة المتصلة؟',
    questionFr: 'Comment activer la 2FA et gérer mes appareils connectés ?',
    answerAr:
      'انتقل إلى الإعدادات ثم قسم «الأمان والخصوصية». يمكنك هناك تفعيل التحقق بخطوتين عبر الرسائل النصية (SMS) بعد تأكيد كلمة المرور أو حساب Google، ومراقبة الأجهزة المتصلة وفصل أي جهاز فوراً، والاطلاع على سجل نشاط حسابك.',
    answerFr:
      'Allez dans Paramètres > Sécurité et confidentialité. Vous pourrez activer la validation par SMS, vérifier ou déconnecter les appareils liés et consulter l’historique d’activité.',
  },
  {
    id: 'faq-publish-edit-phone',
    category: 'ads',
    questionAr: 'كيف أنشر إعلاناً جديداً أو أحدّث رقم التواصل الخاص بإعلاني؟',
    questionFr: 'Comment publier une annonce ou modifier le numéro de contact ?',
    answerAr:
      'اضغط على زر «نشر إعلان» (+) وأدخل العنوان والسعر بالعملة الموريتانية (MRU) والصور أو الفيديو القصير ورقم الهاتف. كما يمكنك تحديث رقم التواصل الخاص بإعلانك في أي وقت من داخل تفاصيل الإعلان نفسه.',
    answerFr:
      'Appuyez sur « Publier » (+), renseignez le titre, le prix en MRU, vos médias et votre téléphone. Vous pouvez aussi modifier le numéro directement depuis la fiche de votre annonce.',
  },
  {
    id: 'faq-troc-value',
    category: 'ads',
    questionAr: 'ما هي إعلانات المبادلة وكيف أحدد السعر المناسب؟',
    questionFr: 'Comment fonctionnent les annonces de troc et l’estimation de prix ?',
    answerAr:
      'يمكنك اختيار نوع الإعلان «مبادلة» أو «بيع أو مبادلة» عند النشر. اذكر حالة السلعة بوضوح (جديدة أو مستعملة) وحدد السعر التقريبي بالأوقية الجديدة (MRU) لتسهيل المقارنة والاتفاق مع الطرف الآخر.',
    answerFr:
      'Choisissez « Troc » ou « Vente ou Troc » lors de la publication, précisez l’état du bien (neuf ou occasion) et indiquez une estimation claire en MRU.',
  },
  {
    id: 'faq-account-recovery',
    category: 'account',
    questionAr: 'ماذا أفعل إذا نسيت كلمة المرور أو فقدت الوصول لحسابي؟',
    questionFr: 'Que faire en cas d’oubli de mot de passe ou de perte d’accès ?',
    answerAr: `من صفحة تسجيل الدخول اضغط على «استعادة الحساب» لإرسال طلب مراجعة للإدارة، أو تواصل مباشرة مع الدعم الفني عبر واتساب على الرقم ${SUPPORT_WHATSAPP_LOCAL} لمساعدتك في التحقق من ملكية الحساب.`,
    answerFr: `Depuis l’écran de connexion, utilisez « Récupération de compte » ou contactez directement le support WhatsApp au ${SUPPORT_WHATSAPP_LOCAL}.`,
  },
  {
    id: 'faq-mauri-live',
    category: 'account',
    questionAr: 'كيف أربط حسابي في سوقك مع تطبيق موري لايب (Mauri Live)؟',
    questionFr: 'Comment lier mon compte Soukak à Mauri Live ?',
    answerAr:
      'افتح «مركز الحسابات» من الشريط العلوي أو من ملفك الشخصي أو الإعدادات، واضغط على «ربط الحساب» لحفظ الارتباط والانتقال السلس بين التطبيقين.',
    answerFr:
      'Ouvrez le « Centre de comptes » depuis l’en-tête, votre profil ou les paramètres pour associer vos deux comptes et basculer facilement.',
  },
];

export const TechnicalSupportView: React.FC<TechnicalSupportViewProps> = ({
  userPhone = '',
  isGuest = false,
  onGoOrders,
  onBackToMarket,
}) => {
  const { tx, lang } = useAppSettings();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FaqCategory>('all');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    'faq-contact-seller': true,
    'faq-support-whatsapp': true,
  });

  const categories: Array<{ id: FaqCategory; label: string }> = [
    { id: 'all', label: tx('كل الأسئلة', 'Toutes') },
    { id: 'contact', label: tx('الدعم والتواصل', 'Contact & Support') },
    { id: 'ads', label: tx('الإعلانات والمبادلات', 'Annonces & Troc') },
    { id: 'account', label: tx('الحساب والأمان', 'Compte & Sécurité') },
  ];

  const filteredFaqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = `${item.questionAr} ${item.answerAr} ${item.questionFr} ${item.answerFr}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [searchQuery, selectedCategory]);

  const toggleFaq = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* بطاقة الدعم الفني الرئيسية */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Headphones className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl sm:text-2xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                {tx('المساعدة', 'Aide')}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {tx(
                  'تواصل مباشرة مع فريق الدعم الفني لسوقك عبر واتساب أو أرسل طلباً أو استفساراً مكتوباً، أو تصفح الإجابات السريعة لأكثر الأسئلة شيوعاً.',
                  'Contactez directement notre équipe technique sur WhatsApp, envoyez une demande écrite ou consultez nos réponses aux questions fréquentes.'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToMarket}
            className="self-start md:self-center px-4 py-2 rounded-xl border border-slate-200 dark:border-[#334155] text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B] transition-colors cursor-pointer whitespace-nowrap"
          >
            {tx('العودة للسوق', 'Retour au marché')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2">
          <a
            href={buildSupportWhatsAppUrl({ lang, userPhone })}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[54px] px-4 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-3 transition-colors"
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold">
                {tx('مراسلة الدعم عبر واتساب', 'Écrire sur WhatsApp')}
              </div>
              <div className="text-sm font-bold font-mono-num" dir="ltr">
                +222 {SUPPORT_WHATSAPP_LOCAL}
              </div>
            </div>
          </a>

          <button
            type="button"
            onClick={onGoOrders}
            className="min-h-[54px] px-4 py-3.5 rounded-xl border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#263348] flex items-center gap-3 text-start transition-colors cursor-pointer"
          >
            <FileText className="w-5 h-5 shrink-0 text-[#005CE6] dark:text-[#38BDF8]" />
            <div className="min-w-0">
              <div className="text-xs font-bold">
                {isGuest
                  ? tx('سجّل الدخول لإرسال طلب مكتوب', 'Connexion pour envoyer une demande')
                  : tx('إرسال طلب أو استفسار مكتوب', 'Envoyer une demande ou question écrite')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {tx('الانتقال إلى صفحة الطلبات', 'Ouvrir l’onglet Demandes')}
              </div>
            </div>
          </button>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-[#1E293B] flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8] shrink-0" />
          <span>
            {tx(
              'فريق سوقك لا يطلب منك أبداً كلمة المرور أو رموز التحقق السرية عبر واتساب أو الهاتف.',
              'L’équipe Soukak ne vous demandera jamais votre mot de passe ou code secret.'
            )}
          </span>
        </div>
      </section>

      {/* قسم الأسئلة الشائعة */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8] shrink-0" />
            <h2 className="text-lg sm:text-xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
              {tx('الأسئلة الشائعة', 'Questions fréquentes (FAQ)')}
            </h2>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tx('ابحث في الأسئلة...', 'Rechercher une question...')}
              className="w-full ps-9 pe-3 py-2 border border-slate-300 dark:border-[#334155] rounded-xl text-xs sm:text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#1E293B] rounded-xl w-fit max-w-full">
          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-[#0F172A] text-[#0A2E6E] dark:text-[#38BDF8] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {filteredFaqs.length === 0 ? (
          <div className="p-8 rounded-xl border border-slate-200 dark:border-[#334155] text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {tx(
                'لم يتم العثور على سؤال مطابق لبحثك.',
                'Aucune question ne correspond à votre recherche.'
              )}
            </p>
            <a
              href={buildSupportWhatsAppUrl({
                lang,
                userPhone,
                topic: searchQuery.trim() || undefined,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>
                {tx(`اسأل الدعم الفني على واتساب (${SUPPORT_WHATSAPP_LOCAL})`, `Demander sur WhatsApp (${SUPPORT_WHATSAPP_LOCAL})`)}
              </span>
            </a>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E293B] border border-slate-200 dark:border-[#293548] rounded-xl overflow-hidden">
            {filteredFaqs.map((item) => {
              const isOpen = Boolean(openIds[item.id]);
              return (
                <div key={item.id} className="bg-white dark:bg-[#111827]">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleFaq(item.id)}
                    className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-start hover:bg-slate-50 dark:hover:bg-[#1E293B]/60 transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] leading-snug">
                      {tx(item.questionAr, item.questionFr)}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 sm:px-5 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {tx(item.answerAr, item.answerFr)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
