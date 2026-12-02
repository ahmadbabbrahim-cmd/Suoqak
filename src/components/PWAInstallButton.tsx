import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useAppSettings } from '../contexts/AppSettingsContext';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'subtle' | 'header';
  showFallbackHint?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'primary',
  showFallbackHint = false,
}) => {
  const { tx, isFr } = useAppSettings();
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isInIframe,
    isDevPreview,
    publicInstallUrl,
    installStatus,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // إذا تعلّق المتصفح على "جاري التنزيل..." بعد الضغط على التثبيت، افتح دليل الحل البديل تلقائياً
  useEffect(() => {
    if (installStatus === 'stalled') {
      setShowGuide(true);
    }
  }, [installStatus]);

  if (isInstalled) {
    return null;
  }

  const shouldOpenGuideDirectly = !isInstallable || isInIframe || isDevPreview;

  const handleAction = async () => {
    if (shouldOpenGuideDirectly) {
      setShowGuide(true);
      return;
    }
    await install();
  };

  if (!isInstallable && !isIOS && !showFallbackHint && !isInIframe && !isDevPreview) {
    return null;
  }

  const handleCopyInstallUrl = () => {
    const urlToCopy = publicInstallUrl || window.location.origin;
    navigator.clipboard.writeText(urlToCopy);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const buttonClass =
    variant === 'header'
      ? 'px-2.5 sm:px-3 py-1.5 rounded-lg border border-white/30 text-white text-xs font-bold hover:bg-white/15 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer'
      : variant === 'subtle'
      ? 'px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#293548] bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#1E293B] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer'
      : 'px-4 py-2.5 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button type="button" onClick={handleAction} className={buttonClass}>
        <Download className="w-4 h-4 shrink-0" />
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>
          {tx('تثبيت التطبيق على الهاتف', 'Installer l’application')}
        </span>
        {variant === 'header' && (
          <span className="sm:hidden">{tx('تثبيت', 'Installer')}</span>
        )}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className={`w-full max-w-md rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] p-5 sm:p-6 space-y-4 ${
              isFr ? 'text-left' : 'text-right'
            } max-h-[90vh] overflow-y-auto`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#005CE6] dark:text-[#38BDF8]">
                <Smartphone className="w-5 h-5" />
                <h3 className="text-base font-bold">
                  {tx('تثبيت تطبيق سوقك على الهاتف', 'Installer Soukak sur votre téléphone')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={tx('إغلاق', 'Fermer')}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(installStatus === 'stalled' || isInIframe || isDevPreview) && (
              <div className="p-3.5 rounded-xl bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-800 text-orange-950 dark:text-orange-200 text-xs space-y-2 leading-relaxed">
                <div className="font-bold flex items-center gap-1.5 text-orange-900 dark:text-orange-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-orange-600 dark:text-orange-400" />
                  <span>
                    {tx(
                      'هل توقف التثبيت عند «جاري التنزيل...»؟',
                      'L’installation reste-t-elle bloquée sur « Téléchargement... » ?'
                    )}
                  </span>
                </div>
                <p>
                  {tx(
                    'عند التثبيت من داخل نافذة المعاينة أو رابط التطوير، يتأخر متصفح Chrome في تحميل حزمة التثبيت. لتثبيت التطبيق فوراً بدون تعليق:',
                    'Depuis une fenêtre d’aperçu, Chrome peut retarder le téléchargement du paquet. Pour installer immédiatement :'
                  )}
                </p>
              </div>
            )}

            {publicInstallUrl && (
              <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-[#1E293B] border border-slate-200 dark:border-[#293548] space-y-2.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {tx(
                    '1. افتح رابط التطبيق العام في متصفح الهاتف (خارج المعاينة):',
                    '1. Ouvrez le lien public dans le navigateur mobile (hors aperçu) :'
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={publicInstallUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 py-2.5 px-3 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{tx('فتح التطبيق في المتصفح', 'Ouvrir dans le navigateur')}</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyInstallUrl}
                    className="py-2.5 px-3 rounded-xl border border-slate-300 dark:border-[#293548] bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#263348] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span>{tx('تم النسخ', 'Copié')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{tx('نسخ الرابط', 'Copier le lien')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {isIOS ? (
              <ol className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  {tx('افتح رابط التطبيق في متصفح ', 'Ouvrez l’application dans ')}
                  <strong>Safari</strong>.
                </li>
                <li>
                  {tx('اضغط على زر ', 'Appuyez sur le bouton ')}
                  <strong>{tx('المشاركة (Share)', 'Partager')}</strong>
                  {tx(' أسفل الشاشة.', ' en bas de l’écran.')}
                </li>
                <li>
                  {tx('اختر ', 'Sélectionnez ')}
                  <strong>
                    {tx('إضافة إلى الشاشة الرئيسية (Add to Home Screen)', 'Sur l’écran d’accueil')}
                  </strong>
                  .
                </li>
              </ol>
            ) : (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {tx(
                    '2. التثبيت الفوري من قائمة Chrome (بدون انتظار التنزيل):',
                    '2. Installation instantanée depuis le menu Chrome :'
                  )}
                </div>
                <ol className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
                  <li>
                    {tx(
                      'إذا كان هناك إشعار «جاري التنزيل...» عالق، اسحبه وألغه أولاً.',
                      'Si une notification « Téléchargement... » est bloquée, annulez-la d’abord.'
                    )}
                  </li>
                  <li>
                    {tx(
                      'اضغط على النقاط الثلاث (⋮) أعلى متصفح Chrome.',
                      'Appuyez sur les trois points (⋮) en haut de Chrome.'
                    )}
                  </li>
                  <li>
                    {tx('اختر ', 'Choisissez ')}
                    <strong>{tx('الإضافة إلى الشاشة الرئيسية', 'Ajouter à l’écran d’accueil')}</strong>
                    {' → '}
                    <strong>{tx('إنشاء اختصار (Create shortcut)', 'Créer un raccourci')}</strong>
                    {tx(
                      ' بدلاً من انتظار تنزيل حزمة المتجر، ليظهر التطبيق فوراً على شاشة هاتفك.',
                      ' pour que l’application apparaisse immédiatement sur votre écran.'
                    )}
                  </li>
                </ol>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {isInstallable && (isInIframe || isDevPreview) && (
                <button
                  type="button"
                  onClick={() => {
                    install();
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl border border-slate-300 dark:border-[#293548] text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
                >
                  {tx('تجربة التثبيت المباشر', 'Tester l’installation directe')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] cursor-pointer"
              >
                {tx('فهمت', 'Compris')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { tx } = useAppSettings();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#FF6B00] px-3.5 py-2 text-xs font-bold text-white shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        {tx(
          'وضع عدم الاتصال — يتم عرض البيانات المحفوظة مؤقتاً',
          'Mode hors ligne — affichage des données mises en cache'
        )}
      </span>
    </div>
  );
};
