import React from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import { useAppSettings } from '../contexts/AppSettingsContext';

interface AdminPanelViewProps {
  onBackToMarket: () => void;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({ onBackToMarket }) => {
  const { tx, isFr } = useAppSettings();

  return (
    <div className="max-w-lg mx-auto py-10">
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
          {tx('تم تعطيل لوحة المشرف القديمة', 'Ancien panneau administrateur désactivé')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {tx(
            'تم إيقاف الوصول من لوحة المشرف السابقة وإلغاء جميع صلاحياتها القديمة نهائياً. يرجى استخدام لوحة تحكم المشرف الجديدة المعتمدة.',
            'L’accès à l’ancien panneau d’administration a été définitivement désactivé. Veuillez utiliser la nouvelle console d’administration approuvée.'
          )}
        </p>
        <button
          type="button"
          onClick={onBackToMarket}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors cursor-pointer"
        >
          <ArrowRight className={`w-4 h-4 ${isFr ? 'rotate-180' : ''}`} />
          <span>{tx('العودة إلى السوق', 'Retour au marché')}</span>
        </button>
      </div>
    </div>
  );
};
