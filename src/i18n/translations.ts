import type { AdStatus } from '../types/marketplace';

export type AppLang = 'ar' | 'fr';
export type AppTheme = 'light' | 'dark';

const CATEGORY_FR: Record<string, string> = {
  'الكل': 'Tout',
  'الإلكترونيات': 'Électronique',
  'الهواتف': 'Électronique',
  'أجهزة الكمبيوتر': 'Électronique',
  'عقارات': 'Immobilier',
  'العقارات': 'Immobilier',
  'الأراضي': 'Terrains',
  'المنازل': 'Maisons',
  'السيارات': 'Véhicules',
  'الأزياء': 'Mode',
  'المجوهرات': 'Bijoux',
  'المبادلات': 'Troc',
};

const LISTING_TYPE_FR: Record<string, string> = {
  'بيع': 'Vente',
  'مبادلة': 'Troc',
  'بيع أو مبادلة': 'Vente ou Troc',
};

const CONDITION_FR: Record<string, string> = {
  'جديد': 'Neuf',
  'مستعمل': 'Occasion',
};

const WILAYA_FR: Record<string, string> = {
  'نواكشوط الغربية': 'Nouakchott Ouest',
  'نواكشوط الشمالية': 'Nouakchott Nord',
  'نواكشوط الجنوبية': 'Nouakchott Sud',
  'داخلت نواذيبو': 'Dakhlet Nouadhibou',
  'اترارزة': 'Trarza',
  'لعصابة': 'Assaba',
  'تيرس زمور': 'Tiris Zemmour',
  'آدرار': 'Adrar',
  'كوركول': 'Gorgol',
  'البراكنة': 'Brakna',
  'الحوض الغربي': 'Hodh El Gharbi',
  'الحوض الشرقي': 'Hodh Ech Chargui',
  'تكانت': 'Tagant',
  'كيدي ماغا': 'Guidimakha',
};

export function translateCategory(cat: string, lang: AppLang): string {
  if (lang === 'ar') return cat;
  return CATEGORY_FR[cat] || cat;
}

export function translateListingType(type: string, lang: AppLang): string {
  if (lang === 'ar') return type;
  return LISTING_TYPE_FR[type] || type;
}

export function translateCondition(cond: string, lang: AppLang): string {
  if (lang === 'ar') return cond;
  return CONDITION_FR[cond] || cond;
}

export function translateWilaya(wilaya: string, lang: AppLang): string {
  if (lang === 'ar') return wilaya;
  return WILAYA_FR[wilaya] || wilaya;
}

export function translateAdStatus(status: AdStatus | undefined, lang: AppLang): string {
  if (lang === 'fr') {
    if (status === 'reserved') return 'Réservé';
    if (status === 'sold') return 'Vendu';
    return 'Disponible';
  }
  if (status === 'reserved') return 'محجوز';
  if (status === 'sold') return 'مباع';
  return 'متاح';
}

export function formatLocaleDate(
  ts: { toDate?: () => Date } | null | undefined,
  lang: AppLang,
  fallback?: string
): string {
  if (!ts || typeof ts.toDate !== 'function') {
    return fallback ?? (lang === 'fr' ? 'Récent' : 'حديثاً');
  }
  return ts.toDate().toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'ar-MR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatLocaleTime(
  ts: { toDate?: () => Date } | null | undefined,
  lang: AppLang
): string {
  if (!ts || typeof ts.toDate !== 'function') {
    return lang === 'fr' ? 'À l’instant' : 'الآن';
  }
  return ts.toDate().toLocaleTimeString(lang === 'fr' ? 'fr-FR' : 'ar-MR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
