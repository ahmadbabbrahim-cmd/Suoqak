import { useEffect, useRef, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PWAInstallStatus = 'idle' | 'installing' | 'stalled' | 'dismissed' | 'installed';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);
  const [isDevPreview, setIsDevPreview] = useState(false);
  const [publicInstallUrl, setPublicInstallUrl] = useState('');
  const [installStatus, setInstallStatus] = useState<PWAInstallStatus>('idle');
  const stallTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const hostname = window.location.hostname;
    const devPreview = hostname.startsWith('ais-dev-');
    setIsDevPreview(devPreview);
    const directOrigin = devPreview
      ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
      : window.location.origin;
    setPublicInstallUrl(directOrigin);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      if (stallTimerRef.current !== null) {
        window.clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallStatus('installed');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      if (stallTimerRef.current !== null) {
        window.clearTimeout(stallTimerRef.current);
      }
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    try {
      setInstallStatus('installing');
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
        // إذا تأخر التثبيت (جاري التنزيل...) لأكثر من 5 ثوانٍ نظهر حل التثبيت البديل للمستخدم
        stallTimerRef.current = window.setTimeout(() => {
          setInstallStatus((prev) => (prev === 'installing' ? 'stalled' : prev));
        }, 5000);
        return true;
      }
      setInstallStatus('dismissed');
      return false;
    } catch {
      setInstallStatus('stalled');
      return false;
    }
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    isInIframe,
    isDevPreview,
    publicInstallUrl,
    installStatus,
    install,
  };
}
