import type { Language } from '../types';

export const MAX_PDF_SIZE_BYTES = 11 * 1024 * 1024; // 11 MB
export const MAX_IMAGE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB plain text/markdown
export const MAX_TEXT_CHAR_LIMIT = 150_000;
export const MAX_IMAGE_DIMENSION = 1600;

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_PDF_TYPE = 'application/pdf';
const ALLOWED_TEXT_TYPES = new Set(['text/plain', 'text/markdown']);

export interface ProcessedAttachment {
  fileName: string;
  originalSize: number;
  optimizedSize: number;
  mimeType: string;
  base64: string;
  extractedText?: string;
  sourceType: 'pdf' | 'image' | 'camera' | 'text';
  previewUrl?: string;
  wasOptimized: boolean;
}

export function formatBytes(bytes: number, lang: Language): string {
  if (bytes < 1024) return `${bytes} ${lang === 'ar' ? 'بايت' : 'B'}`;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} ${lang === 'ar' ? 'ك.ب' : 'KB'}`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} ${lang === 'ar' ? 'م.ب' : 'MB'}`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('READ_FAILED'));
      }
    };
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    img.src = src;
  });
}

function estimateBase64Size(dataUrl: string): number {
  const clean = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

async function detectMagicMime(file: File): Promise<string | null> {
  try {
    const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (buf.length < 4) return null;
    // %PDF-
    if (buf.length >= 5 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d) {
      return 'application/pdf';
    }
    // JPEG FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    // PNG 89 50 4E 47
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return 'image/png';
    }
    // WEBP RIFF....WEBP
    if (
      buf.length >= 12 &&
      buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
      buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
    ) {
      return 'image/webp';
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates and optimizes uploaded PDFs (up to 11 MB), plain text/markdown files (.txt/.md),
 * and images (JPG/JPEG/PNG/WEBP up to 20 MB, resized to max 1600px & converted to genuine JPEG).
 */
export async function processStudyFile(
  file: File,
  origin: 'file' | 'camera',
  lang: Language
): Promise<ProcessedAttachment> {
  if (!file || file.size === 0) {
    throw new Error(
      lang === 'ar'
        ? 'الملف المختار فارغ أو تالف. يرجى اختيار ملف آخر صالح.'
        : 'The selected file is empty or corrupted. Please choose a valid file.'
    );
  }

  const lowerName = file.name.toLowerCase();
  const isPdf = file.type === ALLOWED_PDF_TYPE || lowerName.endsWith('.pdf');
  const isTextDoc =
    ALLOWED_TEXT_TYPES.has(file.type.toLowerCase()) || /\.(txt|md)$/i.test(lowerName);
  const isImage =
    ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase()) ||
    /\.(jpe?g|png|webp)$/i.test(lowerName) ||
    (origin === 'camera' && file.type.startsWith('image/'));

  if (!isPdf && !isTextDoc && !isImage) {
    throw new Error(
      lang === 'ar'
        ? 'صيغة الملف غير مدعومة. الصيغ المقبولة: PDF و TXT و MD و JPG و JPEG و PNG و WEBP.'
        : 'Unsupported file format. Accepted formats: PDF, TXT, MD, JPG, JPEG, PNG, and WEBP.'
    );
  }

  if (isTextDoc) {
    if (file.size > MAX_TEXT_FILE_BYTES) {
      throw new Error(
        lang === 'ar'
          ? `حجم الملف النصي (${formatBytes(file.size, 'ar')}) يتجاوز الحد الأقصى وهو 2 م.ب.`
          : `Text file size (${formatBytes(file.size, 'en')}) exceeds the 2 MB limit.`
      );
    }
    const text = (await file.text()).trim();
    if (text.length < 20) {
      throw new Error(
        lang === 'ar'
          ? 'الملف النصي قصير جداً (يجب أن يحتوي على 20 حرفاً على الأقل).'
          : 'Text file is too short (must contain at least 20 characters).'
      );
    }
    if (text.length > MAX_TEXT_CHAR_LIMIT) {
      throw new Error(
        lang === 'ar'
          ? `محتوى الملف طويل جداً (${text.length.toLocaleString()} حرف). الحد الأقصى هو ${MAX_TEXT_CHAR_LIMIT.toLocaleString()} حرف، يرجى تقسيم المحاضرة إلى جزأين.`
          : `Text file content is too long (${text.length.toLocaleString()} chars). Maximum is ${MAX_TEXT_CHAR_LIMIT.toLocaleString()} chars.`
      );
    }
    return {
      fileName: file.name,
      originalSize: file.size,
      optimizedSize: file.size,
      mimeType: 'text/plain',
      base64: '',
      extractedText: text,
      sourceType: 'text',
      wasOptimized: false,
    };
  }

  if (isPdf) {
    if (file.size > MAX_PDF_SIZE_BYTES) {
      throw new Error(
        lang === 'ar'
          ? `حجم ملف PDF (${formatBytes(file.size, 'ar')}) يتجاوز الحد الأقصى المسموح وهو 11 م.ب.`
          : `PDF size (${formatBytes(file.size, 'en')}) exceeds the 11 MB maximum limit.`
      );
    }

    const magicMime = await detectMagicMime(file);
    if (magicMime !== 'application/pdf') {
      throw new Error(
        lang === 'ar'
          ? 'الملف المختار ليس ملف PDF صالحاً أو أنه تالف. يرجى التأكد من صيغة الملف.'
          : 'The selected file is not a valid PDF document or is corrupted.'
      );
    }

    const base64 = await readAsDataUrl(file);
    return {
      fileName: file.name,
      originalSize: file.size,
      optimizedSize: file.size,
      mimeType: ALLOWED_PDF_TYPE,
      base64,
      sourceType: 'pdf',
      wasOptimized: false,
    };
  }

  // Image path
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error(
      lang === 'ar'
        ? `حجم الصورة (${formatBytes(file.size, 'ar')}) يتجاوز الحد الأقصى المسموح وهو 20 م.ب.`
        : `Image size (${formatBytes(file.size, 'en')}) exceeds the 20 MB maximum limit.`
    );
  }

  const magicMime = await detectMagicMime(file);
  const rawDataUrl = await readAsDataUrl(file);
  try {
    const img = await loadImage(rawDataUrl);
    let { width, height } = img;
    let needsResize = false;

    if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
      needsResize = true;
      if (width >= height) {
        height = Math.round((height * MAX_IMAGE_DIMENSION) / width);
        width = MAX_IMAGE_DIMENSION;
      } else {
        width = Math.round((width * MAX_IMAGE_DIMENSION) / height);
        height = MAX_IMAGE_DIMENSION;
      }
    }

    // Re-encode via canvas unless actual bytes are confirmed JPEG and small enough.
    const shouldConvertToJpeg =
      needsResize ||
      magicMime !== 'image/jpeg' ||
      file.size > 1.8 * 1024 * 1024;

    if (!shouldConvertToJpeg) {
      return {
        fileName: file.name,
        originalSize: file.size,
        optimizedSize: file.size,
        mimeType: 'image/jpeg',
        base64: rawDataUrl,
        sourceType: origin === 'camera' ? 'camera' : 'image',
        previewUrl: rawDataUrl,
        wasOptimized: false,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('CANVAS_UNAVAILABLE');
    }

    // White background prevents transparent PNG/WEBP turning black in JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let quality = 0.84;
    let optimizedUrl = canvas.toDataURL('image/jpeg', quality);
    let optimizedSize = estimateBase64Size(optimizedUrl);

    // Progressively reduce quality if still above ~3.5 MB
    while (optimizedSize > 3.5 * 1024 * 1024 && quality > 0.45) {
      quality -= 0.12;
      optimizedUrl = canvas.toDataURL('image/jpeg', quality);
      optimizedSize = estimateBase64Size(optimizedUrl);
    }

    const safeBaseName = file.name.replace(/\.[^.]+$/, '') || 'lecture-photo';
    return {
      fileName: `${safeBaseName}.jpg`,
      originalSize: file.size,
      optimizedSize,
      mimeType: 'image/jpeg',
      base64: optimizedUrl,
      sourceType: origin === 'camera' ? 'camera' : 'image',
      previewUrl: optimizedUrl,
      wasOptimized: true,
    };
  } catch {
    throw new Error(
      lang === 'ar'
        ? 'تعذر قراءة أو تحسين الصورة المختارة. يرجى اختيار صورة أخرى واضحة.'
        : 'Could not read or optimize the selected image. Please try another image.'
    );
  }
}
