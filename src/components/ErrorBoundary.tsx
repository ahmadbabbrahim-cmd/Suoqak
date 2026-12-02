import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const isFr = typeof document !== 'undefined' && document.documentElement.lang === 'fr';
    return {
      hasError: true,
      message:
        error.message ||
        (isFr ? 'Une erreur inattendue est survenue.' : 'حدث خطأ غير متوقع في التطبيق.'),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const isFr = typeof document !== 'undefined' && document.documentElement.lang === 'fr';
      let friendlyMessage = isFr
        ? 'Impossible de terminer l’opération pour le moment. Veuillez réessayer.'
        : 'تعذر إتمام العملية حالياً. يرجى إعادة المحاولة.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendlyMessage = isFr
            ? `Impossible d’accéder aux données (${parsed.operationType || 'read'}). Vérifiez votre connexion et vos autorisations.`
            : `تعذر الوصول إلى البيانات (${parsed.operationType || 'read'}). تأكد من تسجيل الدخول وصلاحيات الحساب.`;
        }
      } catch {
        if (this.state.message) {
          friendlyMessage = this.state.message;
        }
      }

      return (
        <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#0B1120] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-6 text-center shadow-sm">
            <h2 className="text-xl font-bold text-[#0A2E6E] dark:text-[#38BDF8] mb-2">
              {isFr ? 'Incident temporaire dans Soukak' : 'حدث خلل مؤقت في سوقك'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-6 leading-relaxed">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3 px-4 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 font-semibold text-sm hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors cursor-pointer"
            >
              {isFr ? 'Recharger l’application' : 'إعادة تحميل التطبيق'}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
