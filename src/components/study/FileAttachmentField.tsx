import React, { useRef, useState } from 'react';
import {
  Camera,
  FileText,
  FileUp,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { Language } from '../../types';
import {
  formatBytes,
  processStudyFile,
  type ProcessedAttachment,
} from '../../utils/fileProcessor';

interface FileAttachmentFieldProps {
  lang: Language;
  attachment: ProcessedAttachment | null;
  onAttachmentChange: (next: ProcessedAttachment | null) => void;
  onError: (message: string) => void;
}

export function FileAttachmentField({
  lang,
  attachment,
  onAttachmentChange,
  onError,
}: FileAttachmentFieldProps) {
  const isAr = lang === 'ar';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);

  const handleSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    origin: 'file' | 'camera'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProcessing(true);
    try {
      const processed = await processStudyFile(file, origin, lang);
      onAttachmentChange(processed);
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر معالجة الملف.'
          : 'Could not process the file.'
      );
    } finally {
      setProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const clearAttachment = () => {
    onAttachmentChange(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  return (
    <div className="rounded-2xl border-2 border-dashed border-[#D3C6EB] dark:border-[#382B54] bg-[#F8F5FC] dark:bg-[#140F20] p-5 text-center space-y-4">
      {processing ? (
        <div className="py-4 flex flex-col items-center gap-2 text-[#4F2987] dark:text-[#E4C981]">
          <Loader2 className="w-7 h-7 animate-spin" />
          <p className="text-xs font-semibold">
            {isAr ? 'جارٍ فحص الملف وتحسين الصورة...' : 'Validating and optimizing attachment...'}
          </p>
        </div>
      ) : attachment ? (
        <div className="flex flex-col sm:flex-row items-center gap-4 text-start bg-white dark:bg-[#211834] border border-[#DDD5EC] dark:border-[#352950] rounded-2xl p-3.5">
          {attachment.previewUrl ? (
            <img
              src={attachment.previewUrl}
              alt={attachment.fileName}
              className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[#E6DDF5] dark:border-[#372A54]"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-[#EFE9F9] dark:bg-[#2F234B] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
              {attachment.sourceType === 'pdf' ? (
                <FileText className="w-7 h-7" />
              ) : (
                <ImageIcon className="w-7 h-7" />
              )}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-0.5 text-center sm:text-start">
            <div className="text-xs sm:text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
              {attachment.fileName}
            </div>
            <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3] tabular-nums">
              {attachment.sourceType === 'text' && attachment.extractedText
                ? isAr
                  ? `${formatBytes(attachment.originalSize, 'ar')} · ${attachment.extractedText.length.toLocaleString()} حرف`
                  : `${formatBytes(attachment.originalSize, 'en')} · ${attachment.extractedText.length.toLocaleString()} chars`
                : attachment.wasOptimized
                ? isAr
                  ? `تم التحسين: ${formatBytes(attachment.originalSize, 'ar')} ← ${formatBytes(
                      attachment.optimizedSize,
                      'ar'
                    )} (JPEG)`
                  : `Optimized: ${formatBytes(attachment.originalSize, 'en')} → ${formatBytes(
                      attachment.optimizedSize,
                      'en'
                    )} (JPEG)`
                : formatBytes(attachment.originalSize, lang)}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[38px] px-3 rounded-xl bg-[#F4F0FA] dark:bg-[#2B2044] text-[#4F2987] dark:text-[#E4C981] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'استبدال' : 'Replace'}</span>
            </button>
            <button
              type="button"
              onClick={clearAttachment}
              aria-label={isAr ? 'إزالة الملف' : 'Remove file'}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] leading-relaxed">
            {isAr
              ? 'ارفع ملف PDF (حتى 11 م.ب) أو ملف نصي TXT/MD أو صورة JPG / JPEG / PNG / WEBP (حتى 20 م.ب مع تحسين تلقائي).'
              : 'Upload a PDF (up to 11 MB), a TXT/MD document, or a JPG / JPEG / PNG / WEBP image (up to 20 MB, auto-optimized to 1600px JPEG).'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <FileUp className="w-4 h-4" />
              <span>{isAr ? 'اختر ملف أو صورة' : 'Upload File or Image'}</span>
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[44px] px-5 rounded-xl bg-white dark:bg-[#211834] border border-[#D4C8E8] dark:border-[#382B54] text-[#3D1F69] dark:text-[#E4C981] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>{isAr ? 'تصوير بالكاميرا' : 'Capture Photo'}</span>
            </button>
          </div>
        </>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,text/plain,text/markdown,.txt,.md,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => handleSelect(e, 'file')}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleSelect(e, 'camera')}
      />
    </div>
  );
}
