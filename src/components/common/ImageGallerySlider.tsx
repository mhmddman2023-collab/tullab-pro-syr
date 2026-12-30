import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isValidSafeUrl, stripInvisibleUrlChars } from '../../lib/errors';

const MAX_GALLERY_IMAGES = 3;
const SWIPE_THRESHOLD_PX = 36;

function normalizeUniqueUrls(candidates: unknown[], max = MAX_GALLERY_IMAGES): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushUrl = (raw: unknown) => {
    if (result.length >= max) return;
    if (typeof raw !== 'string') return;
    const trimmed = stripInvisibleUrlChars(raw);
    if (!trimmed || !isValidSafeUrl(trimmed) || seen.has(trimmed)) return;
    seen.add(trimmed);
    result.push(trimmed);
  };

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      for (const entry of candidate) pushUrl(entry);
    } else {
      pushUrl(candidate);
    }
    if (result.length >= max) break;
  }

  return result;
}

/**
 * Collects safe image URLs from a `universities` row, prioritizing `image_url`.
 */
export function collectUniversityImages(
  record: unknown,
  max = MAX_GALLERY_IMAGES
): string[] {
  if (!record || typeof record !== 'object') return [];
  const row = record as Record<string, unknown>;
  return normalizeUniqueUrls(
    [row.image_url, row.cover_image_url, row.logo_url],
    max
  );
}

/**
 * Collects up to 3 unique, safe image URLs from an existing business/place record.
 * Reuses existing `cover_image_url` and `logo_url` fields and gracefully reads
 * optional gallery fields if present in Supabase rows without inventing columns.
 */
export function collectBusinessImages(
  record: unknown,
  max = MAX_GALLERY_IMAGES
): string[] {
  if (!record || typeof record !== 'object') return [];
  const row = record as Record<string, unknown>;
  return normalizeUniqueUrls(
    [
      row.cover_image_url,
      row.gallery_images,
      row.image_urls,
      row.images,
      row.image_url_2,
      row.image_url_3,
      row.image_2,
      row.image_3,
      row.logo_url,
    ],
    max
  );
}

/**
 * Collects up to 3 unique, safe image URLs for an offer using the offer's own
 * image field and its linked business record (never unrelated businesses).
 */
export function collectOfferImages(
  offer: unknown,
  max = MAX_GALLERY_IMAGES
): string[] {
  if (!offer || typeof offer !== 'object') return [];
  const row = offer as Record<string, unknown>;
  const rawBiz = Array.isArray(row.business) ? row.business[0] : row.business;
  const biz = rawBiz && typeof rawBiz === 'object' ? (rawBiz as Record<string, unknown>) : null;
  return normalizeUniqueUrls(
    [
      row.image_url,
      row.gallery_images,
      row.image_urls,
      row.images,
      row.image_url_2,
      row.image_url_3,
      row.image_2,
      row.image_3,
      biz?.cover_image_url,
      biz?.logo_url,
    ],
    max
  );
}

interface ImageGallerySliderProps {
  images: string[];
  alt: string;
  className?: string;
  imgClassName?: string;
  fallback: React.ReactNode;
  children?: React.ReactNode;
  eager?: boolean;
  dotsClassName?: string;
}

export function ImageGallerySlider({
  images,
  alt,
  className = '',
  imgClassName = 'w-full h-full object-cover',
  fallback,
  children,
  eager = false,
  dotsClassName = 'bottom-2.5',
}: ImageGallerySliderProps) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const pointerStartXRef = useRef<number | null>(null);
  const pointerStartYRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  const imagesKey = images.join('|');
  useEffect(() => {
    setFailedUrls([]);
    setActiveIndex(0);
  }, [imagesKey]);

  const validImages = useMemo(
    () =>
      images
        .filter((url) => url && isValidSafeUrl(url) && !failedUrls.includes(url))
        .slice(0, MAX_GALLERY_IMAGES),
    [images, failedUrls]
  );

  useEffect(() => {
    if (activeIndex >= validImages.length && validImages.length > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, validImages.length]);

  const markFailed = (url: string) => {
    setFailedUrls((prev) => (prev.includes(url) ? prev : [...prev, url]));
  };

  const count = validImages.length;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (count <= 1) return;
    pointerStartXRef.current = e.clientX;
    pointerStartYRef.current = e.clientY;
    didSwipeRef.current = false;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (count <= 1 || pointerStartXRef.current === null || pointerStartYRef.current === null) {
      pointerStartXRef.current = null;
      pointerStartYRef.current = null;
      return;
    }
    const dx = e.clientX - pointerStartXRef.current;
    const dy = e.clientY - pointerStartYRef.current;
    pointerStartXRef.current = null;
    pointerStartYRef.current = null;

    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
      didSwipeRef.current = true;
      if (dx < 0) {
        // Swiped right-to-left -> next image
        setActiveIndex((prev) => (prev + 1) % count);
      } else {
        // Swiped left-to-right -> previous image
        setActiveIndex((prev) => (prev - 1 + count) % count);
      }
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (didSwipeRef.current) {
      e.preventDefault();
      e.stopPropagation();
      didSwipeRef.current = false;
    }
  };

  return (
    <div
      className={`relative overflow-hidden select-none ${count > 1 ? 'touch-pan-y' : ''} ${className}`}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        pointerStartXRef.current = null;
        pointerStartYRef.current = null;
      }}
      onClickCapture={handleClickCapture}
    >
      {count === 0 ? (
        fallback
      ) : count === 1 ? (
        <img
          src={validImages[0]}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => markFailed(validImages[0])}
          className={imgClassName}
        />
      ) : (
        <>
          <div
            dir="ltr"
            className="flex w-full h-full transition-transform duration-300 ease-out"
            style={{ transform: `translate3d(-${activeIndex * 100}%, 0, 0)` }}
          >
            {validImages.map((src, idx) => (
              <div key={`${src}-${idx}`} className="w-full h-full shrink-0">
                <img
                  src={src}
                  alt={alt}
                  loading={eager && idx === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={() => markFailed(src)}
                  className={imgClassName}
                />
              </div>
            ))}
          </div>

          <div
            aria-label="Image gallery pagination"
            className={`absolute left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/30 backdrop-blur-xs ${dotsClassName}`}
          >
            {validImages.map((_, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  aria-label={`${idx + 1} / ${count}`}
                  aria-current={isActive ? 'true' : undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIndex(idx);
                  }}
                  className={`rounded-full transition-all cursor-pointer ${
                    isActive
                      ? 'w-3.5 h-1.5 bg-[#E4C981]'
                      : 'w-1.5 h-1.5 bg-white/65 hover:bg-white'
                  }`}
                />
              );
            })}
          </div>
        </>
      )}

      {children}
    </div>
  );
}
