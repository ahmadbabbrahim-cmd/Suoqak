import type {
  AdCategory,
  AdStatus,
  DiscountedPackageName,
  ListingType,
  ProductCondition,
} from '../types/marketplace';

export const MAURITANIAN_PHONE_REGEX = /^[234][0-9]{7}$/;

export const MAX_DAILY_ADS_PER_USER = 3;

export function getTodayUtcKey(date: Date = new Date()): string {
  return `${date.getUTCFullYear()}_${date.getUTCMonth() + 1}_${date.getUTCDate()}`;
}

export const AD_CATEGORIES: AdCategory[] = [
  'السيارات',
  'الأراضي',
  'المنازل',
  'الإلكترونيات',
  'المجوهرات',
  'الأزياء',
  'المبادلات',
];

export interface CategoryMeta {
  id: AdCategory;
  subtitle: string;
}

export const CATEGORY_SHOWCASE: CategoryMeta[] = [
  { id: 'السيارات', subtitle: 'سيارات ودفع رباعي' },
  { id: 'الأراضي', subtitle: 'قطع سكنية وتجارية' },
  { id: 'المنازل', subtitle: 'شقق وفيلات للإيجار والبيع' },
  { id: 'الإلكترونيات', subtitle: 'هواتف وحواسيب وأجهزة ذكية' },
  { id: 'الأزياء', subtitle: 'ملابس وملاحف تقليدية' },
  { id: 'المجوهرات', subtitle: 'ذهب وفضة ومقتنيات' },
  { id: 'المبادلات', subtitle: 'عروض المقايضة المباشرة' },
];

export const LISTING_TYPES: ListingType[] = ['بيع', 'مبادلة', 'بيع أو مبادلة'];

export const PRODUCT_CONDITIONS: ProductCondition[] = ['جديد', 'مستعمل'];

export const AD_STATUS_LIST: AdStatus[] = ['active', 'reserved', 'sold'];

export const AD_STATUS_META: Record<
  AdStatus,
  {
    label: string;
    badgeClass: string;
    activeButtonClass: string;
  }
> = {
  active: {
    label: 'متاح',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    activeButtonClass:
      'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-600',
  },
  reserved: {
    label: 'محجوز',
    badgeClass:
      'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
    activeButtonClass: 'bg-[#FF6B00] text-white border-[#FF6B00]',
  },
  sold: {
    label: 'مباع',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-[#1E293B] dark:text-slate-300 dark:border-[#334155]',
    activeButtonClass:
      'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:border-slate-200',
  },
};

export function getAdStatusLabel(status?: AdStatus): string {
  if (status === 'reserved') return 'محجوز';
  if (status === 'sold') return 'مباع';
  return 'متاح';
}

export const MAURITANIAN_WILAYAS: Record<string, string[]> = {
  'نواكشوط الغربية': ['تفرغ زينة', 'لكصر', 'السبخة'],
  'نواكشوط الشمالية': ['تيارت', 'دار النعيم', 'توجونين'],
  'نواكشوط الجنوبية': ['عرفات', 'الميناء', 'الرياض'],
  'داخلت نواذيبو': ['نواذيبو', 'الشامي'],
  'اترارزة': ['روصو', 'بوتلميت', 'المذرذرة', 'كرمسين'],
  'لعصابة': ['كيفة', 'كرو', 'باركيول'],
  'تيرس زمور': ['الزويرات', 'افديرك'],
  'آدرار': ['أطار', 'شنقيط', 'وادان'],
  'كوركول': ['كيهيدي', 'مقامة'],
  'البراكنة': ['ألاك', 'بوكي', 'مقطع لحجار'],
  'الحوض الغربي': ['لعيون', 'الطينطان'],
  'الحوض الشرقي': ['النعمة', 'تمبدغة', 'باسكنو'],
  'تكانت': ['تجكجة', 'المجرية'],
  'كيدي ماغا': ['سيلبابي', 'ولد ينج'],
};

export const WILAYA_NAMES = Object.keys(MAURITANIAN_WILAYAS);

export const MAURITANIAN_CITIES: string[] = Object.values(MAURITANIAN_WILAYAS).flat();

export interface PackageOption {
  value: DiscountedPackageName;
  label: string;
  duration: string;
  priceMru: number;
  originalPriceMru: number;
  highlight: string;
}

export const UPGRADE_PACKAGES: PackageOption[] = [
  {
    value: 'أسبوع - 38 MRU',
    label: 'باقة الأسبوع',
    duration: '7 أيام',
    priceMru: 38,
    originalPriceMru: 50,
    highlight: 'تثبيت وترويج سريع للإعلان',
  },
  {
    value: 'شهر - 190 MRU',
    label: 'الباقة الشهرية',
    duration: '30 يوماً',
    priceMru: 190,
    originalPriceMru: 250,
    highlight: 'الأكثر طلباً للتجار والأفراد',
  },
  {
    value: 'شهران - 380 MRU',
    label: 'باقة شهرين',
    duration: '60 يوماً',
    priceMru: 380,
    originalPriceMru: 500,
    highlight: 'ظهور متكرر في صدر النتائج',
  },
  {
    value: '4 أشهر - 760 MRU',
    label: 'الباقة الموسمية',
    duration: '4 أشهر',
    priceMru: 760,
    originalPriceMru: 1000,
    highlight: 'مثالية للمعارض والعقارات',
  },
  {
    value: 'سنة - 1900 MRU',
    label: 'الباقة السنوية',
    duration: 'سنة كاملة',
    priceMru: 1900,
    originalPriceMru: 2500,
    highlight: 'أفضل قيمة لأصحاب المتاجر الدائمة',
  },
];

export function formatMru(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(amount);
}

export function cleanPhoneInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 8);
}

export function isValidMauritanianPhone(phone: string): boolean {
  return MAURITANIAN_PHONE_REGEX.test(phone);
}

export function phoneToAuthEmail(phone: string, slot: 1 | 2 = 1): string {
  return slot === 2 ? `mr222${phone}.2@soukak.mr` : `mr222${phone}@soukak.mr`;
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('الملف المحدد ليس صورة صالحة'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 620000) {
          resolve(canvas.toDataURL('image/jpeg', 0.55));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export const MAX_MEDIA_DATA_URL_LENGTH = 880000;
export const MAX_AVATAR_DATA_URL_LENGTH = 160000;

export async function compressAvatarToDataUrl(
  file: File,
  targetSize = 256,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('الملف المحدد ليس صورة صالحة'));
      img.onload = () => {
        const minSide = Math.min(img.width, img.height);
        const sx = Math.max(0, Math.floor((img.width - minSide) / 2));
        const sy = Math.max(0, Math.floor((img.height - minSide) / 2));

        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة صورة البروفايل'));
          return;
        }
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        }
        if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
          reject(new Error('حجم الصورة كبير جداً. اختر صورة أخرى أصغر حجماً.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function isVideoMediaUrl(url?: string, mediaType?: 'image' | 'video'): boolean {
  if (mediaType === 'video') return true;
  if (mediaType === 'image') return false;
  if (!url) return false;
  return (
    url.startsWith('data:video/') ||
    /\.(mp4|webm|mov|m4v|3gp)(\?|$)/i.test(url)
  );
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الوسائط'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

export function getSupportedVideoMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export async function compressVideoToDataUrl(
  file: File,
  maxDurationSec = 12
): Promise<string> {
  if (file.size <= 600000) {
    const direct = await blobToDataUrl(file);
    if (direct.length <= MAX_MEDIA_DATA_URL_LENGTH) {
      return direct;
    }
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('حجم الفيديو كبير جداً ولا يدعم المتصفح ضغطه تلقائياً. اختر فيديو أصغر من 600 كيلوبايت.');
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('تعذر قراءة ملف الفيديو المحدد.'));
    });

    const maxDim = 360;
    const vw = video.videoWidth || 480;
    const vh = video.videoHeight || 360;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const width = Math.max(160, Math.round((vw * scale) / 2) * 2);
    const height = Math.max(120, Math.round((vh * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذر تهيئة معالج الفيديو.');
    }

    const canvasStream = canvas.captureStream(20);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    const videoWithCapture = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const capturedAudioStream =
      typeof videoWithCapture.captureStream === 'function'
        ? videoWithCapture.captureStream()
        : typeof videoWithCapture.mozCaptureStream === 'function'
        ? videoWithCapture.mozCaptureStream()
        : null;
    if (capturedAudioStream) {
      for (const audioTrack of capturedAudioStream.getAudioTracks()) {
        tracks.push(audioTrack);
      }
    }

    const combinedStream = new MediaStream(tracks);
    const mimeType = getSupportedVideoMimeType();
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: 300000,
      audioBitsPerSecond: 32000,
    };
    if (mimeType) {
      recorderOptions.mimeType = mimeType;
    }

    const recorder = new MediaRecorder(combinedStream, recorderOptions);
    const chunks: BlobPart[] = [];
    let totalBytes = 0;
    let rafId = 0;

    const recordedBlob = await new Promise<Blob>((resolve, reject) => {
      const stopRecording = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        try {
          video.pause();
        } catch {
          // ignore
        }
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
          totalBytes += ev.data.size;
          if (totalBytes >= 560000) {
            stopRecording();
          }
        }
      };
      recorder.onerror = () => reject(new Error('تعذر ضغط الفيديو المحدد.'));
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
      };

      const drawFrame = () => {
        if (video.paused || video.ended || video.currentTime >= maxDurationSec) {
          stopRecording();
          return;
        }
        ctx.drawImage(video, 0, 0, width, height);
        rafId = requestAnimationFrame(drawFrame);
      };

      video.onended = stopRecording;
      recorder.start(400);
      video
        .play()
        .then(() => {
          rafId = requestAnimationFrame(drawFrame);
        })
        .catch(() => {
          stopRecording();
          reject(new Error('تعذر تشغيل الفيديو للمعالجة، جرب اختيار مقطع أقصر.'));
        });

      window.setTimeout(() => {
        stopRecording();
      }, maxDurationSec * 1000 + 300);
    });

    const dataUrl = await blobToDataUrl(recordedBlob);
    if (!dataUrl || dataUrl.length > MAX_MEDIA_DATA_URL_LENGTH) {
      throw new Error('حجم الفيديو بعد الضغط لا يزال كبيراً. اختر مقطعاً أقصر (حتى 10 ثوانٍ).');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
