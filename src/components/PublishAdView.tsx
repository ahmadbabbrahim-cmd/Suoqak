import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Film,
  ImagePlus,
  Lock,
  Phone,
  RefreshCw,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  db,
  handleFirestoreError,
  isFirestoreUnavailableError,
  OperationType,
  subscribeDocSafely,
} from '../lib/firebase';
import { logAccountActivity } from '../lib/security';
import {
  AD_CATEGORIES,
  blobToDataUrl,
  cleanPhoneInput,
  compressImageToDataUrl,
  compressVideoToDataUrl,
  getSupportedVideoMimeType,
  getTodayUtcKey,
  isValidMauritanianPhone,
  LISTING_TYPES,
  MAX_DAILY_ADS_PER_USER,
  MAX_MEDIA_DATA_URL_LENGTH,
  PRODUCT_CONDITIONS,
} from '../constants/marketplace';
import type { AdCategory, ListingType, PackageName, ProductCondition } from '../types/marketplace';
import { AdMediaPreview } from './AdMediaPreview';
import { useAppSettings } from '../contexts/AppSettingsContext';
import {
  translateCategory,
  translateCondition,
  translateListingType,
} from '../i18n/translations';

interface PublishAdViewProps {
  currentUid: string;
  sellerName: string;
  userPhone: string;
  activePackage: PackageName;
  onSuccess: () => void;
}

const MAX_RECORD_SECONDS = 12;

export const PublishAdView: React.FC<PublishAdViewProps> = ({
  currentUid,
  sellerName,
  userPhone,
  activePackage,
  onSuccess,
}) => {
  const { tx, lang } = useAppSettings();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AdCategory>('السيارات');
  const [listingType, setListingType] = useState<ListingType>('بيع أو مبادلة');
  const [condition, setCondition] = useState<ProductCondition>('مستعمل');
  const [price, setPrice] = useState('');
  const [sellerPhone, setSellerPhone] = useState(cleanPhoneInput(userPhone));
  const [description, setDescription] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video' | null>(null);
  const [mediaProcessing, setMediaProcessing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [todayKey, setTodayKey] = useState<string>(() => getTodayUtcKey());
  const [todayCount, setTodayCount] = useState<number>(0);
  const [quotaLoading, setQuotaLoading] = useState<boolean>(true);

  // حالة الكاميرا المباشرة لالتقاط صورة أو تسجيل فيديو
  const [cameraMode, setCameraMode] = useState<'photo' | 'video' | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const nativePhotoCaptureRef = useRef<HTMLInputElement | null>(null);
  const nativeVideoCaptureRef = useRef<HTMLInputElement | null>(null);

  const stopCameraResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
    setIsRecording(false);
    setRecordSeconds(0);
    setCameraReady(false);
  };

  useEffect(() => {
    const clean = cleanPhoneInput(userPhone);
    if (clean && !sellerPhone) {
      setSellerPhone(clean);
    }
  }, [userPhone, sellerPhone]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const latestKey = getTodayUtcKey();
      setTodayKey((prev) => (prev === latestKey ? prev : latestKey));
    }, 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!currentUid) return;
    setQuotaLoading(true);
    const quotaPath = `dailyAdQuotas/${currentUid}_${todayKey}`;
    const quotaRef = doc(db, 'dailyAdQuotas', `${currentUid}_${todayKey}`);
    const unsub = subscribeDocSafely(
      quotaRef,
      (snap) => {
        const count = snap.exists() ? Number(snap.data()?.count || 0) : 0;
        setTodayCount(Number.isFinite(count) ? Math.max(0, count) : 0);
        setQuotaLoading(false);
      },
      (err) => {
        setQuotaLoading(false);
        handleFirestoreError(err, OperationType.GET, quotaPath);
      }
    );
    return () => unsub();
  }, [currentUid, todayKey]);

  useEffect(() => {
    return () => {
      stopCameraResources();
    };
  }, []);

  const startLiveCamera = async (
    mode: 'photo' | 'video',
    targetFacing: 'environment' | 'user' = facingMode
  ) => {
    setErrorMsg(null);
    setCameraError(null);
    stopCameraResources();
    setCameraMode(mode);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        tx(
          'الكاميرا المباشرة غير مدعومة في هذا المتصفح. يمكنك استخدام كاميرا الهاتف أو اختيار ملف من جهازك.',
          'La caméra en direct n’est pas supportée ici. Utilisez la caméra de l’appareil ou choisissez un fichier.'
        )
      );
      return;
    }

    try {
      const videoConstraints: MediaTrackConstraints = {
        facingMode: { ideal: targetFacing },
        width: { ideal: mode === 'video' ? 480 : 1280 },
        height: { ideal: mode === 'video' ? 360 : 960 },
        frameRate: mode === 'video' ? { ideal: 24, max: 30 } : undefined,
      };

      let stream: MediaStream;
      if (mode === 'video') {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: true,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
      }

      streamRef.current = stream;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        await liveVideoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch {
      setCameraError(
        tx(
          'تعذر الوصول المباشر للكاميرا. اسمح بإذن الكاميرا في المتصفح أو استخدم زر "كاميرا الجهاز" أدناه.',
          'Impossible d’accéder à la caméra. Autorisez l’accès ou utilisez « Caméra de l’appareil » ci-dessous.'
        )
      );
    }
  };

  const closeCameraModal = () => {
    stopCameraResources();
    setCameraMode(null);
    setCameraError(null);
  };

  const handleToggleFacing = () => {
    if (!cameraMode || isRecording) return;
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    startLiveCamera(cameraMode, nextFacing);
  };

  const handleSnapPhoto = () => {
    const videoEl = liveVideoRef.current;
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
      setCameraError(
        tx(
          'الكاميرا لم تجهز بعد، انتظر لحظة وحاول مجدداً.',
          'La caméra n’est pas encore prête, patientez un instant.'
        )
      );
      return;
    }

    const maxDim = 960;
    let w = videoEl.videoWidth;
    let h = videoEl.videoHeight;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError(tx('تعذر التقاط الصورة.', 'Impossible de capturer la photo.'));
      return;
    }
    ctx.drawImage(videoEl, 0, 0, w, h);
    let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    if (dataUrl.length > 620000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.58);
    }
    setMediaUrl(dataUrl);
    setMediaType('image');
    closeCameraModal();
  };

  const handleStartVideoRecording = () => {
    if (!streamRef.current || isRecording) return;
    if (typeof MediaRecorder === 'undefined') {
      setCameraError(
        tx(
          'المتصفح لا يدعم تسجيل الفيديو المباشر. استخدم زر "كاميرا الجهاز" أدناه.',
          'Enregistrement vidéo direct non pris en charge. Utilisez « Caméra de l’appareil ».'
        )
      );
      return;
    }

    setCameraError(null);
    const mimeType = getSupportedVideoMimeType();
    const options: MediaRecorderOptions = {
      videoBitsPerSecond: 300000,
      audioBitsPerSecond: 32000,
    };
    if (mimeType) {
      options.mimeType = mimeType;
    }

    try {
      const recorder = new MediaRecorder(streamRef.current, options);
      const chunks: BlobPart[] = [];
      let totalBytes = 0;
      const startedAt = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
          totalBytes += ev.data.size;
          if (totalBytes >= 560000 && recorder.state === 'recording') {
            recorder.stop();
          }
        }
      };

      recorder.onerror = () => {
        setIsRecording(false);
        setCameraError(tx('حدث خطأ أثناء تسجيل الفيديو.', 'Erreur lors de l’enregistrement vidéo.'));
      };

      recorder.onstop = async () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setIsRecording(false);

        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        if (blob.size === 0) return;

        setMediaProcessing(true);
        try {
          const dataUrl = await blobToDataUrl(blob);
          if (dataUrl.length > MAX_MEDIA_DATA_URL_LENGTH) {
            setCameraError(
              tx(
                'حجم الفيديو المسجّل تجاوز الحد المسموح. جرب تسجيلاً أقصر.',
                'Vidéo trop volumineuse. Enregistrez un extrait plus court.'
              )
            );
          } else {
            setMediaUrl(dataUrl);
            setMediaType('video');
            closeCameraModal();
          }
        } catch {
          setCameraError(tx('تعذر حفظ الفيديو المسجّل.', 'Impossible d’enregistrer la vidéo.'));
        } finally {
          setMediaProcessing(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start(400);
      setIsRecording(true);
      setRecordSeconds(0);

      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setRecordSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 250);
    } catch {
      setCameraError(
        tx(
          'تعذر بدء تسجيل الفيديو. استخدم كاميرا الجهاز أو اختر ملف فيديو.',
          'Impossible de démarrer l’enregistrement. Choisissez un fichier vidéo.'
        )
      );
    }
  };

  const handleStopVideoRecording = () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const handleMediaFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMediaProcessing(true);
    try {
      if (file.type.startsWith('video/')) {
        const compressedVideo = await compressVideoToDataUrl(file, MAX_RECORD_SECONDS);
        setMediaUrl(compressedVideo);
        setMediaType('video');
      } else if (file.type.startsWith('image/')) {
        const compressedImage = await compressImageToDataUrl(file, 900, 0.76);
        setMediaUrl(compressedImage);
        setMediaType('image');
      } else {
        setErrorMsg(
          tx('يرجى اختيار ملف صورة أو فيديو صالح.', 'Veuillez choisir une image ou vidéo valide.')
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tx('تعذر معالجة ملف الوسائط.', 'Erreur lors du traitement du média.')
      );
    } finally {
      setMediaProcessing(false);
    }
  };

  const remainingToday = Math.max(0, MAX_DAILY_ADS_PER_USER - todayCount);
  const reachedDailyLimit = todayCount >= MAX_DAILY_ADS_PER_USER;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (reachedDailyLimit) {
      setErrorMsg(
        tx(
          'لقد وصلت إلى الحد الأقصى المسموح به وهو 3 إعلانات في اليوم. يمكنك النشر مجدداً في اليوم التالي.',
          'Vous avez atteint la limite maximale de 3 annonces par jour. Réessayez demain.'
        )
      );
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const numericPrice = Number(price);
    const cleanedPhone = cleanPhoneInput(sellerPhone);

    if (trimmedTitle.length < 3 || trimmedTitle.length > 140) {
      setErrorMsg(
        tx(
          'يجب أن يكون عنوان الإعلان بين 3 و140 حرفاً.',
          'Le titre doit contenir entre 3 et 140 caractères.'
        )
      );
      return;
    }
    if (!isValidMauritanianPhone(cleanedPhone)) {
      setErrorMsg(
        tx(
          'أدخل رقم هاتف موريتاني صحيحاً من 8 أرقام للتواصل عبر واتساب والاتصال.',
          'Saisissez un numéro mauritanien valide à 8 chiffres pour WhatsApp et appels.'
        )
      );
      return;
    }
    if (Number.isNaN(numericPrice) || numericPrice < 0 || numericPrice > 1000000000) {
      setErrorMsg(
        tx(
          'أدخل سعراً صحيحاً بالأوقية الجديدة (MRU).',
          'Entrez un prix valide en MRU.'
        )
      );
      return;
    }
    if (trimmedDesc.length < 5 || trimmedDesc.length > 1500) {
      setErrorMsg(
        tx(
          'يجب أن تكون التفاصيل بين 5 و1500 حرف.',
          'La description doit contenir entre 5 et 1500 caractères.'
        )
      );
      return;
    }
    if (mediaUrl && mediaUrl.length > MAX_MEDIA_DATA_URL_LENGTH) {
      setErrorMsg(
        tx(
          'حجم الصورة أو الفيديو كبير جداً. اختر مقطعاً أقصر أو صورة أخرى.',
          'Le média est trop volumineux. Choisissez une photo ou un clip plus court.'
        )
      );
      return;
    }

    setSubmitting(true);
    const path = 'ads';
    try {
      const activeDayKey = getTodayUtcKey();
      if (activeDayKey !== todayKey) {
        setTodayKey(activeDayKey);
      }
      const quotaRef = doc(db, 'dailyAdQuotas', `${currentUid}_${activeDayKey}`);
      let existingQuotaSnap;
      try {
        existingQuotaSnap = await getDocFromServer(quotaRef);
      } catch (fetchErr) {
        if (isFirestoreUnavailableError(fetchErr)) {
          existingQuotaSnap = await getDoc(quotaRef);
        } else {
          throw fetchErr;
        }
      }

      const currentQuotaCount = existingQuotaSnap.exists()
        ? Math.max(0, Number(existingQuotaSnap.data()?.count || 0))
        : 0;

      if (currentQuotaCount >= MAX_DAILY_ADS_PER_USER) {
        setTodayCount(currentQuotaCount);
        setErrorMsg(
          tx(
            'لقد وصلت إلى الحد الأقصى المسموح به وهو 3 إعلانات في اليوم. يمكنك النشر مجدداً في اليوم التالي.',
            'Vous avez atteint la limite maximale de 3 annonces par jour. Réessayez demain.'
          )
        );
        return;
      }

      const payload: Record<string, unknown> = {
        ownerId: currentUid,
        sellerName: sellerName.trim().slice(0, 80) || 'تاجر في سوقك',
        sellerPhone: cleanedPhone,
        title: trimmedTitle,
        category,
        listingType,
        condition,
        wilaya: 'وضع خاص',
        city: 'موقع محمي',
        price: numericPrice,
        description: trimmedDesc,
        isPromoted: activePackage !== 'مجانية',
        status: 'active',
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (mediaUrl) {
        payload.mediaUrl = mediaUrl;
        payload.mediaType = mediaType || (mediaUrl.startsWith('data:video/') ? 'video' : 'image');
      }

      const batch = writeBatch(db);
      const newAdRef = doc(collection(db, path));
      batch.set(newAdRef, payload);

      if (!existingQuotaSnap.exists()) {
        batch.set(quotaRef, {
          uid: currentUid,
          dayKey: activeDayKey,
          count: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(quotaRef, {
          count: currentQuotaCount + 1,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setTodayCount(currentQuotaCount + 1);

      void logAccountActivity({
        uid: currentUid,
        action: 'ad_published',
        title: 'نشر إعلان جديد في سوقك',
        details: trimmedTitle.slice(0, 120),
      });
      setTitle('');
      setPrice('');
      setDescription('');
      setMediaUrl('');
      setMediaType(null);
      onSuccess();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        try {
          const checkSnap = await getDocFromServer(
            doc(db, 'dailyAdQuotas', `${currentUid}_${getTodayUtcKey()}`)
          );
          const countNow = checkSnap.exists() ? Number(checkSnap.data()?.count || 0) : 0;
          if (countNow >= MAX_DAILY_ADS_PER_USER) {
            setTodayCount(countNow);
            setErrorMsg(
              tx(
                'لقد وصلت إلى الحد الأقصى المسموح به وهو 3 إعلانات في اليوم. يمكنك النشر مجدداً في اليوم التالي.',
                'Vous avez atteint la limite maximale de 3 annonces par jour. Réessayez demain.'
              )
            );
            return;
          }
        } catch {
          // السماح بتمرير الخطأ الأصلي إذا لم يكن بسبب استنفاد الحصة
        }
      }
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#293548] rounded-2xl p-5 sm:p-8">
        <div className="mb-6 pb-4 border-b border-slate-100 dark:border-[#1E293B]">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
            {tx('نشر إعلان أو عرض مبادلة جديد', 'Publier une annonce ou une offre de troc')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tx(
              'سيظهر إعلانك مباشرة لجميع مستخدمي سوقك بالعملة المحلية (MRU)',
              'Votre annonce sera immédiatement visible en ouguiya (MRU) sur Soukak'
            )}
          </p>

          <div
            className={`mt-4 p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
              reachedDailyLimit
                ? 'bg-red-50/90 dark:bg-red-950/40 border-red-200 dark:border-red-900/70 text-red-900 dark:text-red-200'
                : 'bg-blue-50/80 dark:bg-[#1E293B] border-blue-200 dark:border-[#334155] text-[#0A2E6E] dark:text-slate-200'
            }`}
          >
            <div className="flex items-start gap-2.5 text-xs leading-relaxed">
              {reachedDailyLimit ? (
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8] shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-bold">
                  {reachedDailyLimit
                    ? tx(
                        'وصلت إلى الحد اليومي (3 إعلانات لليوم)',
                        'Limite quotidienne atteinte (3 annonces aujourd’hui)'
                      )
                    : tx(
                        `الحد اليومي للنشر: ${MAX_DAILY_ADS_PER_USER} إعلانات كحد أقصى في اليوم`,
                        `Limite quotidienne : maximum ${MAX_DAILY_ADS_PER_USER} annonces par jour`
                      )}
                </p>
                <p className="opacity-85 mt-0.5">
                  {reachedDailyLimit
                    ? tx(
                        'تم استنفاد جميع الإعلانات المتاحة لك اليوم (3 من 3). يُعاد تفعيل النشر تلقائياً في اليوم التالي.',
                        'Vous avez utilisé vos 3 annonces du jour. La publication rouvrira automatiquement demain.'
                      )
                    : quotaLoading
                    ? tx('جاري التحقق من رصيد النشر اليومي...', 'Vérification du quota du jour...')
                    : tx(
                        `تم نشر ${todayCount} من ${MAX_DAILY_ADS_PER_USER} اليوم · المتبقي لك الآن: ${remainingToday}`,
                        `${todayCount} publiée(s) sur ${MAX_DAILY_ADS_PER_USER} aujourd’hui · Restant : ${remainingToday}`
                      )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center" dir="ltr">
              {[1, 2, 3].map((slot) => (
                <span
                  key={slot}
                  className={`w-7 h-2 rounded-full transition-colors ${
                    slot <= todayCount
                      ? reachedDailyLimit
                        ? 'bg-red-500 dark:bg-red-400'
                        : 'bg-[#005CE6] dark:bg-[#38BDF8]'
                      : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                />
              ))}
              <span className="ms-1.5 text-xs font-mono-num font-bold">
                {Math.min(todayCount, MAX_DAILY_ADS_PER_USER)}/{MAX_DAILY_ADS_PER_USER}
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
              {tx('عنوان الإعلان', 'Titre de l’annonce')}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tx(
                'مثال: تويوتا هايلوكس موديل 2022 أو قطعة أرض مسورة',
                'Ex : Toyota Hilux 2022 ou terrain clôturé'
              )}
              maxLength={140}
              required
              className="w-full px-3.5 py-3 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                {tx('الفئة', 'Catégorie')}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AdCategory)}
                className="w-full px-3.5 py-3 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
              >
                {AD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {translateCategory(c, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                {tx('نوع الإعلان', 'Type d’annonce')}
              </label>
              <select
                value={listingType}
                onChange={(e) => setListingType(e.target.value as ListingType)}
                className="w-full px-3.5 py-3 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
              >
                {LISTING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {translateListingType(t, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                {tx('حالة المنتج', 'État du produit')}
              </label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as ProductCondition)}
                className="w-full px-3.5 py-3 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
              >
                {PRODUCT_CONDITIONS.map((cond) => (
                  <option key={cond} value={cond}>
                    {translateCondition(cond, lang)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                {tx('السعر أو القيمة التقريبية (MRU)', 'Prix ou valeur estimée (MRU)')}
              </label>
              <input
                type="number"
                min={0}
                max={1000000000}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder={tx('مثال: 125000', 'Ex : 125000')}
                required
                className="w-full px-3.5 py-3 border border-slate-300 dark:border-[#334155] rounded-xl text-sm font-mono-num bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                {tx('رقم التواصل (واتساب / اتصال)', 'Numéro de contact (WhatsApp / Appel)')}
              </label>
              <div className="relative flex items-center border border-slate-300 dark:border-[#334155] rounded-xl bg-white dark:bg-[#1E293B] overflow-hidden focus-within:border-[#005CE6] dark:focus-within:border-[#38BDF8]">
                <span className="px-3 py-3 bg-slate-50 dark:bg-[#0F172A] border-e border-slate-200 dark:border-[#334155] text-xs font-mono-num font-bold text-slate-600 dark:text-slate-300 shrink-0" dir="ltr">
                  +222
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  dir="ltr"
                  value={sellerPhone}
                  onChange={(e) => setSellerPhone(cleanPhoneInput(e.target.value))}
                  placeholder="36123456"
                  maxLength={8}
                  required
                  className="w-full px-3 py-3 text-sm font-mono-num text-left bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-950 dark:text-emerald-200 flex items-start gap-2 leading-relaxed">
            <Phone className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              {tx(
                'سيظهر للمشترين زرا «تواصل عبر واتساب» و«اتصال على الرقم» للتواصل المباشر معك بشأن هذا الإعلان.',
                'Les acheteurs verront les boutons directs « WhatsApp » et « Appeler » sur votre annonce.'
              )}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-300 flex items-start gap-2 leading-relaxed">
            <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              {tx(
                'الوضع الخاص للموقع مفعّل: تم إزالة خانات المدن والولايات بالكامل لحماية خصوصيتك وعدم كشف موقعك في السوق.',
                'Mode privé de localisation activé : aucune ville ou wilaya n’est collectée ni affichée.'
              )}
            </span>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
              {tx('التفاصيل والمواصفات', 'Description et détails')}
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tx(
                'اكتب مواصفات السلعة، حالتها، أو ما ترغب في مبادلته بها...',
                'Décrivez votre article, son état ou ce que vous souhaitez en échange...'
              )}
              maxLength={1500}
              required
              className="w-full px-3.5 py-3 border border-slate-300 dark:border-[#334155] rounded-xl text-sm bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#005CE6] dark:focus:border-[#38BDF8]"
            />
          </div>

          {/* قسم الصور والفيديو */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                {tx('صورة أو فيديو الإعلان (اختياري)', 'Photo ou vidéo de l’annonce (optionnel)')}
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {tx(
                  `يدعم الصور ومقاطع الفيديو القصيرة (حتى ${MAX_RECORD_SECONDS} ثانية)`,
                  `Photos et courtes vidéos (jusqu’à ${MAX_RECORD_SECONDS} s)`
                )}
              </span>
            </div>

            {mediaUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-[#293548] bg-slate-100 dark:bg-[#1E293B]">
                <div className="aspect-[16/10] w-full">
                  <AdMediaPreview
                    mediaUrl={mediaUrl}
                    mediaType={mediaType || undefined}
                    alt={tx('معاينة الإعلان', 'Aperçu du média')}
                    variant="detail"
                  />
                </div>
                <div className="absolute top-3 left-3 flex items-center gap-2 z-10">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 text-[#38BDF8] text-[11px] font-bold flex items-center gap-1">
                    {mediaType === 'video' ? (
                      <>
                        <Film className="w-3.5 h-3.5" />
                        <span>{tx('فيديو جاهز', 'Vidéo prête')}</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5" />
                        <span>{tx('صورة جاهزة', 'Photo prête')}</span>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaUrl('');
                      setMediaType(null);
                    }}
                    className="px-3 py-1 rounded-lg bg-black/75 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-black cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tx('إزالة', 'Supprimer')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="border-2 border-dashed border-slate-300 dark:border-[#334155] rounded-xl p-4 sm:p-5 bg-slate-50/80 dark:bg-[#1E293B]/60 space-y-3">
                {mediaProcessing ? (
                  <div className="py-6 text-center space-y-2">
                    <div className="text-sm font-bold text-[#005CE6] dark:text-[#38BDF8]">
                      {tx('جاري تجهيز وضغط الوسائط...', 'Préparation et compression du média...')}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tx(
                        'يرجى الانتظار قليلاً ليتم تجهيز الصورة أو الفيديو للنشر السريع',
                        'Veuillez patienter pendant l’optimisation pour la publication'
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label className="flex flex-col items-center justify-center gap-1.5 p-3.5 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] hover:border-[#005CE6] dark:hover:border-[#38BDF8] hover:bg-slate-50 dark:hover:bg-[#1E293B] transition-colors cursor-pointer text-center">
                      <ImagePlus className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8]" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {tx('اختيار صورة أو فيديو', 'Choisir photo / vidéo')}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('من معرض الصور أو الملفات', 'Depuis la galerie ou fichiers')}
                      </span>
                      <input
                        type="file"
                        accept="image/*,video/*"
                        onChange={handleMediaFileChange}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => startLiveCamera('photo')}
                      className="flex flex-col items-center justify-center gap-1.5 p-3.5 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] hover:border-[#005CE6] dark:hover:border-[#38BDF8] hover:bg-slate-50 dark:hover:bg-[#1E293B] transition-colors cursor-pointer text-center"
                    >
                      <Camera className="w-5 h-5 text-[#005CE6] dark:text-[#38BDF8]" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {tx('تصوير صورة', 'Prendre une photo')}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx('التقاط فوري بالكاميرا', 'Capture directe caméra')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => startLiveCamera('video')}
                      className="flex flex-col items-center justify-center gap-1.5 p-3.5 rounded-xl border border-slate-300 dark:border-[#334155] bg-white dark:bg-[#111827] hover:border-[#FF6B00] dark:hover:border-[#FB923C] hover:bg-slate-50 dark:hover:bg-[#1E293B] transition-colors cursor-pointer text-center"
                    >
                      <Video className="w-5 h-5 text-[#FF6B00] dark:text-[#FB923C]" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {tx('تصوير فيديو', 'Filmer une vidéo')}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx(`تسجيل حتى ${MAX_RECORD_SECONDS} ثانية`, `Jusqu’à ${MAX_RECORD_SECONDS} s`)}
                      </span>
                    </button>
                  </div>
                )}

                <input
                  ref={nativePhotoCaptureRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleMediaFileChange}
                  className="hidden"
                />
                <input
                  ref={nativeVideoCaptureRef}
                  type="file"
                  accept="video/*"
                  capture="environment"
                  onChange={handleMediaFileChange}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || mediaProcessing || reachedDailyLimit}
            className="w-full py-3.5 px-5 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 font-bold text-sm hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
          >
            {reachedDailyLimit
              ? tx('تم بلوغ الحد اليومي (3 إعلانات)', 'Limite quotidienne atteinte (3 annonces)')
              : submitting
              ? tx('جاري النشر...', 'Publication...')
              : tx('نشر الإعلان فوراً', 'Publier l’annonce maintenant')}
          </button>
        </form>
      </div>

      {/* نافذة الكاميرا المباشرة لالتقاط الصور أو تسجيل الفيديو */}
      {cameraMode && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={closeCameraModal}
        >
          <div
            className="bg-white dark:bg-[#111827] w-full max-w-lg rounded-2xl overflow-hidden border border-slate-200 dark:border-[#293548] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-[#1E293B] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0A2E6E] dark:text-[#38BDF8]">
                {cameraMode === 'video' ? (
                  <Video className="w-4 h-4 text-[#FF6B00] dark:text-[#FB923C]" />
                ) : (
                  <Camera className="w-4 h-4 text-[#005CE6] dark:text-[#38BDF8]" />
                )}
                <span>
                  {cameraMode === 'video'
                    ? tx('تصوير فيديو للإعلان', 'Enregistrer une vidéo')
                    : tx('التقاط صورة للإعلان', 'Prendre une photo')}
                </span>
              </div>
              <button
                type="button"
                onClick={closeCameraModal}
                aria-label={tx('إغلاق الكاميرا', 'Fermer la caméra')}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="relative aspect-[4/3] bg-black rounded-xl overflow-hidden flex items-center justify-center">
                <video
                  ref={liveVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
                {isRecording && (
                  <div className="absolute top-3 right-3 px-3 py-1 rounded-full bg-red-600 text-white text-xs font-bold font-mono-num flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                    <span>
                      {String(recordSeconds).padStart(2, '0')} / {MAX_RECORD_SECONDS} s
                    </span>
                  </div>
                )}
                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex items-center justify-center text-white text-xs">
                    {tx('جاري تشغيل الكاميرا...', 'Activation de la caméra...')}
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="p-3 rounded-xl bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-800 text-orange-950 dark:text-orange-200 text-xs space-y-2">
                  <p className="font-semibold">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      const targetRef =
                        cameraMode === 'video'
                          ? nativeVideoCaptureRef.current
                          : nativePhotoCaptureRef.current;
                      closeCameraModal();
                      targetRef?.click();
                    }}
                    className="px-3 py-2 rounded-lg bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    {tx('فتح كاميرا الجهاز مباشرة', 'Ouvrir la caméra de l’appareil')}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!cameraReady || isRecording}
                  onClick={handleToggleFacing}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#334155] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{tx('قلب الكاميرا', 'Changer caméra')}</span>
                </button>

                {cameraMode === 'photo' ? (
                  <button
                    type="button"
                    disabled={!cameraReady}
                    onClick={handleSnapPhoto}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#005CE6] text-white dark:bg-[#0EA5E9] dark:text-slate-950 text-xs sm:text-sm font-bold hover:bg-[#004BB8] dark:hover:bg-[#38BDF8] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{tx('التقاط الصورة الآن', 'Prendre la photo')}</span>
                  </button>
                ) : isRecording ? (
                  <button
                    type="button"
                    onClick={handleStopVideoRecording}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 text-white text-xs sm:text-sm font-bold hover:bg-red-700 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-white" />
                    <span>{tx('إيقاف وحفظ الفيديو', 'Arrêter et enregistrer')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!cameraReady || mediaProcessing}
                    onClick={handleStartVideoRecording}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#FF6B00] text-white text-xs sm:text-sm font-bold hover:bg-[#EA580C] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    <span>{tx('بدء تسجيل الفيديو', 'Démarrer l’enregistrement')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const targetRef =
                      cameraMode === 'video'
                        ? nativeVideoCaptureRef.current
                        : nativePhotoCaptureRef.current;
                    closeCameraModal();
                    targetRef?.click();
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#334155] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E293B] cursor-pointer"
                >
                  {tx('كاميرا الجهاز', 'Caméra système')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
