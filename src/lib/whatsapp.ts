export const SUPPORT_WHATSAPP_LOCAL = '22078655';
export const SUPPORT_WHATSAPP_E164 = '22222078655';

export function cleanMauritanianPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('222') && digits.length === 11) {
    return digits.slice(3);
  }
  if (digits.length === 8 && /^[234]/.test(digits)) {
    return digits;
  }
  return '';
}

export function formatMauritanianPhoneDisplay(phone?: string | null): string {
  const clean = cleanMauritanianPhone(phone);
  return clean ? `+222 ${clean}` : '';
}

export function buildPhoneCallUrl(phone?: string | null): string {
  const clean = cleanMauritanianPhone(phone);
  return clean ? `tel:+222${clean}` : '';
}

export function buildSellerWhatsAppUrl(params: {
  phone?: string | null;
  adTitle?: string;
  sellerName?: string;
  lang?: 'ar' | 'fr';
}): string {
  const clean = cleanMauritanianPhone(params.phone);
  if (!clean) return '';

  const isFr = params.lang === 'fr';
  const greeting = isFr
    ? `Bonjour${params.sellerName ? ` ${params.sellerName}` : ''}, je vous contacte via Soukak`
    : `السلام عليكم${params.sellerName ? ` ${params.sellerName}` : ''}، أتواصل معك بخصوص إعلانك في سوقك`;
  const subject = params.adTitle
    ? isFr
      ? ` au sujet de l'annonce : "${params.adTitle}".`
      : `: "${params.adTitle}".`
    : '.';

  return `https://wa.me/222${clean}?text=${encodeURIComponent(`${greeting}${subject}`)}`;
}

export function buildSupportWhatsAppUrl(params?: {
  lang?: 'ar' | 'fr';
  topic?: string;
  userPhone?: string;
}): string {
  const isFr = params?.lang === 'fr';
  const parts: string[] = [];
  if (isFr) {
    parts.push('Bonjour Support Technique Soukak,');
    if (params?.topic) parts.push(`Sujet : ${params.topic}`);
    if (params?.userPhone) parts.push(`Mon numéro Soukak : +222 ${params.userPhone}`);
  } else {
    parts.push('السلام عليكم فريق الدعم الفني في سوقك،');
    if (params?.topic) parts.push(`الموضوع: ${params.topic}`);
    if (params?.userPhone) parts.push(`رقمي في سوقك: +222 ${params.userPhone}`);
  }
  return `https://wa.me/${SUPPORT_WHATSAPP_E164}?text=${encodeURIComponent(parts.join('\n'))}`;
}
