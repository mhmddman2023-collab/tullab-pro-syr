import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Edit3,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import {
  createDirectoryListing,
  deleteDirectoryListing,
  deleteDirectoryMedia,
  fetchOffersForLinking,
  isDirectoryCategoryEnabledInDb,
  normalizeWhatsappUrl,
  updateDirectoryListing,
  uploadDirectoryMedia,
  type DirectoryListingPayload,
} from '../../services/dataService';
import { isValidSafeUrl, resolveBusinessMapsUrl, toUserFriendlyError } from '../../lib/errors';
import type {
  DirectoryBusinessCategory,
  DirectoryListing,
  DirectoryOfferRef,
} from '../../types';

const BUSINESS_CATEGORIES: DirectoryBusinessCategory[] = [
  'stores',
  'restaurants',
  'cafes',
  'hotels',
  'bookstores',
  'stationery',
  'institutes',
  'services',
  'universities',
];

const NEW_ENUM_CATEGORIES = new Set<DirectoryBusinessCategory>(['stores']);

interface DirectoryAdminManagerProps {
  listings: DirectoryListing[];
  extendedSchemaReady: boolean;
  onRefresh: () => Promise<void>;
}

interface FormState {
  name_ar: string;
  name_en: string;
  category: DirectoryBusinessCategory;
  governorate_id: string;
  description_ar: string;
  description_en: string;
  address_ar: string;
  address_en: string;
  phone: string;
  maps_url: string;
  whatsapp_url: string;
  website_url: string;
  instagram: string;
  facebook: string;
  telegram: string;
  tiktok: string;
  logo_url: string;
  cover_image_url: string;
  display_order: string;
  featured_offer_id: string;
  is_active: boolean;
  is_verified: boolean;
}

function createEmptyForm(_extendedSchemaReady: boolean): FormState {
  return {
    name_ar: '',
    name_en: '',
    category: 'restaurants',
    governorate_id: '',
    description_ar: '',
    description_en: '',
    address_ar: '',
    address_en: '',
    phone: '',
    maps_url: '',
    whatsapp_url: '',
    website_url: '',
    instagram: '',
    facebook: '',
    telegram: '',
    tiktok: '',
    logo_url: '',
    cover_image_url: '',
    display_order: '0',
    featured_offer_id: '',
    is_active: true,
    is_verified: true,
  };
}

function listingToForm(item: DirectoryListing): FormState {
  const social = item.social_links || {};
  return {
    name_ar: item.name_ar || '',
    name_en: item.name_en || '',
    category: item.category,
    governorate_id: item.governorate_id || '',
    description_ar: item.description_ar || '',
    description_en: item.description_en || '',
    address_ar: item.address_ar || '',
    address_en: item.address_en || '',
    phone: item.phone || '',
    maps_url: item.maps_url || '',
    whatsapp_url: item.whatsapp_url || '',
    website_url: item.website_url || '',
    instagram: social.instagram || '',
    facebook: social.facebook || '',
    telegram: social.telegram || '',
    tiktok: social.tiktok || '',
    logo_url: item.logo_url || '',
    cover_image_url: item.cover_image_url || '',
    display_order: String(item.display_order ?? 0),
    featured_offer_id: item.featured_offer_id || '',
    is_active: item.is_active !== false,
    is_verified: item.is_verified === true,
  };
}

function isOptionalHttpUrlValid(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function DirectoryAdminManager({
  listings,
  extendedSchemaReady,
  onRefresh,
}: DirectoryAdminManagerProps) {
  const { t, lang, governorates, showToast } = useApp();
  const { profile } = useAuth();

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DirectoryBusinessCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [offers, setOffers] = useState<DirectoryOfferRef[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DirectoryListing | null>(null);
  const [form, setForm] = useState<FormState>(() => createEmptyForm(extendedSchemaReady));
  const [saving, setSaving] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<'logo' | 'cover' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DirectoryListing | null>(null);
  const [deleting, setDeleting] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const newlyUploadedRef = useRef<string[]>([]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    fetchOffersForLinking()
      .then((rows) => {
        if (active) setOffers(rows);
      })
      .catch(() => {
        // Non-fatal: admin can still manage listings without linking offers
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteTarget && !deleting) {
          setDeleteTarget(null);
        } else if (editorOpen && !saving) {
          handleCloseEditor();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorOpen, saving, deleteTarget, deleting]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listings.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      const isActive = item.is_active !== false;
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'inactive' && isActive) return false;
      if (!q) return true;
      const fields = [
        item.name_ar,
        item.name_en,
        item.description_ar,
        item.description_en,
        item.address_ar,
        item.address_en,
        item.phone,
        item.governorate?.name_ar,
        item.governorate?.name_en,
      ];
      return fields.some((f) => f && f.toLowerCase().includes(q));
    });
  }, [listings, search, categoryFilter, statusFilter]);

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] text-center text-sm text-[#5C5172] dark:text-[#BCB2D0]">
        {lang === 'ar'
          ? 'ليس لديك صلاحية لإدارة دليل الطالب.'
          : 'You do not have permission to manage the Student Directory.'}
      </div>
    );
  }

  const openCreate = () => {
    newlyUploadedRef.current = [];
    setEditingItem(null);
    setForm(createEmptyForm(extendedSchemaReady));
    setFormError(null);
    setEditorOpen(true);
  };

  const openEdit = (item: DirectoryListing) => {
    newlyUploadedRef.current = [];
    setEditingItem(item);
    setForm(listingToForm(item));
    setFormError(null);
    setEditorOpen(true);
  };

  const handleCloseEditor = () => {
    // Discard unreferenced temporary uploads if the user cancels
    const uploaded = [...newlyUploadedRef.current];
    newlyUploadedRef.current = [];
    for (const url of uploaded) {
      deleteDirectoryMedia(url).catch(() => {});
    }
    setEditorOpen(false);
    setEditingItem(null);
    setFormError(null);
  };

  const handleUpload = async (kind: 'logo' | 'cover', file: File | null) => {
    if (!file) return;
    setUploadingKind(kind);
    setFormError(null);
    try {
      const publicUrl = await uploadDirectoryMedia(file, kind);
      newlyUploadedRef.current.push(publicUrl);
      setForm((prev) => ({
        ...prev,
        [kind === 'logo' ? 'logo_url' : 'cover_image_url']: publicUrl,
      }));
    } catch (err) {
      setFormError(toUserFriendlyError(err, lang));
    } finally {
      setUploadingKind(null);
      if (kind === 'logo' && logoInputRef.current) logoInputRef.current.value = '';
      if (kind === 'cover' && coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleRemoveImage = (kind: 'logo' | 'cover') => {
    const key = kind === 'logo' ? 'logo_url' : 'cover_image_url';
    const currentUrl = form[key];
    // Only delete immediately if it was just uploaded in this unsaved dialog session
    if (currentUrl && newlyUploadedRef.current.includes(currentUrl)) {
      newlyUploadedRef.current = newlyUploadedRef.current.filter((u) => u !== currentUrl);
      deleteDirectoryMedia(currentUrl).catch(() => {});
    }
    setForm((prev) => ({ ...prev, [key]: '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.name_ar.trim()) {
      setFormError(
        lang === 'ar' ? 'يرجى إدخال اسم الجهة بالعربية.' : 'Please enter the Arabic name.'
      );
      return;
    }

    if (
      NEW_ENUM_CATEGORIES.has(form.category) &&
      (!extendedSchemaReady || !isDirectoryCategoryEnabledInDb(form.category))
    ) {
      setFormError(t.directory.schemaMissingNotice);
      return;
    }

    const urlChecks: Array<[string, string]> = [
      [form.logo_url, t.directory.logoLabel],
      [form.cover_image_url, t.directory.coverLabel],
      [form.website_url, t.directory.websiteUrl],
      [form.instagram, t.directory.instagramUrl],
      [form.facebook, t.directory.facebookUrl],
      [form.telegram, t.directory.telegramUrl],
      [form.tiktok, t.directory.tiktokUrl],
    ];
    for (const [val, label] of urlChecks) {
      if (!isOptionalHttpUrlValid(val)) {
        setFormError(
          lang === 'ar'
            ? `الرابط في حقل "${label}" غير صالح. يجب أن يبدأ بـ http:// أو https://`
            : `The URL in "${label}" is invalid. It must start with http:// or https://.`
        );
        return;
      }
    }

    const normalizedMapsUrl = form.maps_url.trim()
      ? resolveBusinessMapsUrl({ maps_url: form.maps_url })
      : null;
    if (form.maps_url.trim() && !normalizedMapsUrl) {
      setFormError(
        lang === 'ar'
          ? 'رابط خرائط Google غير صالح. أدخل رابطاً صحيحاً أو إحداثيات صالحة.'
          : 'The Google Maps URL is invalid. Enter a valid URL or coordinates.'
      );
      return;
    }

    if (form.whatsapp_url.trim() && !normalizeWhatsappUrl(form.whatsapp_url)) {
      setFormError(
        lang === 'ar'
          ? 'رابط أو رقم واتساب غير صالح.'
          : 'Please enter a valid WhatsApp URL or phone number.'
      );
      return;
    }

    const parsedOrder = Number(form.display_order);
    const safeOrder = Number.isFinite(parsedOrder) ? Math.max(0, Math.round(parsedOrder)) : 0;

    const payload: DirectoryListingPayload = {
      name_ar: form.name_ar.trim(),
      name_en: form.name_en.trim() || null,
      category: form.category,
      governorate_id: form.governorate_id || null,
      address_ar: form.address_ar?.trim() || null,
      address_en: form.address_en?.trim() || null,
      phone: form.phone.trim() || null,
      logo_url: form.logo_url.trim() || null,
      cover_image_url: form.cover_image_url.trim() || null,
      description_ar: form.description_ar.trim() || null,
      description_en: form.description_en.trim() || null,
      maps_url: normalizedMapsUrl,
      whatsapp_url: form.whatsapp_url.trim() || null,
      website_url: form.website_url.trim() || null,
      social_links: {
        instagram: form.instagram.trim() || undefined,
        facebook: form.facebook.trim() || undefined,
        telegram: form.telegram.trim() || undefined,
        tiktok: form.tiktok.trim() || undefined,
      },
      display_order: safeOrder,
      featured_offer_id: form.featured_offer_id || null,
      is_active: form.is_active,
      is_verified: form.is_verified,
    };

    setSaving(true);
    try {
      const previousLogo = editingItem?.logo_url || null;
      const previousCover = editingItem?.cover_image_url || null;

      if (editingItem) {
        await updateDirectoryListing(editingItem.id, payload, extendedSchemaReady);
      } else {
        await createDirectoryListing(payload, extendedSchemaReady);
      }

      // Uploads are now committed; clear temporary tracking and clean replaced media
      newlyUploadedRef.current = [];
      if (previousLogo && previousLogo !== payload.logo_url) {
        deleteDirectoryMedia(previousLogo).catch(() => {});
      }
      if (extendedSchemaReady && previousCover && previousCover !== payload.cover_image_url) {
        deleteDirectoryMedia(previousCover).catch(() => {});
      }

      showToast(t.directory.savedMsg, 'success');
      setEditorOpen(false);
      setEditingItem(null);
      await onRefresh();
    } catch (err) {
      setFormError(toUserFriendlyError(err, lang));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDirectoryListing(deleteTarget.id);
      if (deleteTarget.logo_url) deleteDirectoryMedia(deleteTarget.logo_url).catch(() => {});
      if (deleteTarget.cover_image_url) {
        deleteDirectoryMedia(deleteTarget.cover_image_url).catch(() => {});
      }
      showToast(t.directory.deletedMsg, 'success');
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Canonical Ownership Notice */}
      <div className="rounded-2xl bg-[#F4EFFB] dark:bg-[#241A38] border border-[#E1D6F3] dark:border-[#3A2B58] p-4 flex items-start gap-3 text-xs sm:text-sm text-[#3D1F69] dark:text-[#DFD4F2]">
        <CheckCircle2 className="w-5 h-5 shrink-0 text-[#4F2987] dark:text-[#E4C981] mt-0.5" />
        <p className="leading-relaxed">{t.directory.adminOnlyNote}</p>
      </div>

      {/* Pre-migration Notice */}
      {!extendedSchemaReady && (
        <div className="rounded-2xl bg-[#FEF7E6] dark:bg-[#312512] border border-[#F0D594] dark:border-[#644C1B] p-4 flex items-start gap-3 text-xs sm:text-sm text-[#7A540E] dark:text-[#F4D992]">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{t.directory.schemaMissingNotice}</p>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white dark:bg-[#191327] rounded-3xl p-4 sm:p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-3 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
              {t.directory.manageTitle}
            </h2>
            <p className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
              {filtered.length} {t.directory.listingsCount}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[44px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.directory.addListing}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#7B6F93] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.directory.searchPlaceholder}
              className="w-full min-h-[42px] rounded-xl border border-[#DFD8EB] dark:border-[#32264B] bg-[#FAF9FC] dark:bg-[#120D1D] ps-10 pe-3 text-sm outline-none focus:border-[#4F2987]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as DirectoryBusinessCategory | 'all')}
            className="w-full min-h-[42px] rounded-xl border border-[#DFD8EB] dark:border-[#32264B] bg-[#FAF9FC] dark:bg-[#120D1D] px-3 text-sm outline-none focus:border-[#4F2987]"
          >
            <option value="all">{t.directory.allCategories}</option>
            {BUSINESS_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t.directory.categories[cat]}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="w-full min-h-[42px] rounded-xl border border-[#DFD8EB] dark:border-[#32264B] bg-[#FAF9FC] dark:bg-[#120D1D] px-3 text-sm outline-none focus:border-[#4F2987]"
          >
            <option value="all">{t.directory.statusFilterAll}</option>
            <option value="active">{t.directory.statusFilterActive}</option>
            <option value="inactive">{t.directory.statusFilterInactive}</option>
          </select>
        </div>
      </div>

      {/* Listings Table / Cards */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#F4EFFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {listings.length === 0 ? t.directory.emptyTitle : t.directory.noResults}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((item) => {
            const isActive = item.is_active !== false;
            const logoSrc = item.logo_url && isValidSafeUrl(item.logo_url) ? item.logo_url : null;
            return (
              <div
                key={item.id}
                className="bg-white dark:bg-[#191327] rounded-2xl p-4 border border-[#E7E2F1] dark:border-[#2C2244] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-2xl bg-[#EFE9F9] dark:bg-[#241A38] border border-[#E4DCF0] dark:border-[#32264B] flex items-center justify-center overflow-hidden shrink-0">
                    {logoSrc ? (
                      <img
                        src={logoSrc}
                        alt={item.name_ar}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-[#6D6282] dark:text-[#A497BC]" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                        {lang === 'ar' ? item.name_ar : item.name_en || item.name_ar}
                      </h3>
                      <span className="text-[11px] font-semibold text-[#4F2987] dark:text-[#E4C981]">
                        {t.directory.categories[item.category]}
                      </span>
                      {!isActive && (
                        <span className="text-[11px] font-semibold text-[#9F1239] dark:text-[#FDA4AF]">
                          · {t.directory.inactiveBadge}
                        </span>
                      )}
                      {!item.is_verified && (
                        <span className="text-[11px] font-semibold text-[#92400E] dark:text-[#FCD34D]">
                          · {t.directory.unverifiedBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3] flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      {item.governorate && (
                        <span>
                          {lang === 'ar' ? item.governorate.name_ar : item.governorate.name_en}
                        </span>
                      )}
                      {extendedSchemaReady && (
                        <span>
                          {t.directory.displayOrder}: {item.display_order ?? 0}
                        </span>
                      )}
                      {item.linkedOffers && item.linkedOffers.length > 0 && (
                        <span className="text-[#4F2987] dark:text-[#E4C981] font-medium">
                          {item.linkedOffers[0].discount_label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="min-h-[38px] px-3 rounded-xl border border-[#DFD8EB] dark:border-[#32264B] hover:border-[#4F2987] text-xs font-semibold text-[#1A1328] dark:text-[#F4EFFB] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={t.directory.deleteListing}
                    className="min-h-[38px] px-3 rounded-xl border border-[#F5CBD4] dark:border-[#5C2333] hover:bg-[#FDF2F4] dark:hover:bg-[#3A1622] text-xs font-semibold text-[#B91C47] dark:text-[#FDA4AF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.directory.deleteListing}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#140B24]/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !saving && handleCloseEditor()}
        >
          <div
            className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#191327] rounded-t-3xl sm:rounded-3xl border border-[#E7E2F1] dark:border-[#2C2244] animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 bg-white dark:bg-[#191327] border-b border-[#EFEAF6] dark:border-[#2A2040] px-6 py-4 flex items-center justify-between gap-3">
              <h3 className="text-lg font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                {editingItem ? t.directory.editListing : t.directory.addListing}
              </h3>
              <button
                type="button"
                onClick={handleCloseEditor}
                disabled={saving}
                aria-label={t.common.close}
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[#F3EEFB] dark:hover:bg-[#271D3D] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {formError && (
                <div className="rounded-xl bg-[#FDF2F4] dark:bg-[#3A1622] border border-[#F5CBD4] dark:border-[#6A283A] p-3 text-xs font-medium text-[#9F1239] dark:text-[#FDA4AF]">
                  {formError}
                </div>
              )}

              {/* Names */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={t.directory.nameAr}>
                  <input
                    type="text"
                    required
                    value={form.name_ar}
                    onChange={(e) => setForm((p) => ({ ...p, name_ar: e.target.value }))}
                    className={inputCls}
                  />
                </Field>
                <Field label={t.directory.nameEn}>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.name_en}
                    onChange={(e) => setForm((p) => ({ ...p, name_en: e.target.value }))}
                    className={inputCls}
                  />
                </Field>
              </div>

              {/* Category + Governorate */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={t.directory.category}>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, category: e.target.value as DirectoryBusinessCategory }))
                    }
                    className={inputCls}
                  >
                    {BUSINESS_CATEGORIES.map((cat) => {
                      const disabled =
                        NEW_ENUM_CATEGORIES.has(cat) &&
                        (!extendedSchemaReady || !isDirectoryCategoryEnabledInDb(cat));
                      return (
                        <option key={cat} value={cat} disabled={disabled}>
                          {t.directory.categories[cat]}
                          {disabled
                            ? lang === 'ar'
                              ? ' (يتطلب ترحيل 005)'
                              : ' (requires enum 005)'
                            : ''}
                        </option>
                      );
                    })}
                  </select>
                </Field>
                <Field label={t.directory.governorate}>
                  <select
                    value={form.governorate_id}
                    onChange={(e) => setForm((p) => ({ ...p, governorate_id: e.target.value }))}
                    className={inputCls}
                  >
                    <option value="">{t.common.selectGovernorate}</option>
                    {governorates.map((g) => (
                      <option key={g.id} value={g.id}>
                        {lang === 'ar' ? g.name_ar : g.name_en}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {/* Descriptions (extended schema) */}
              {extendedSchemaReady && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Field label={t.directory.descAr}>
                    <textarea
                      rows={3}
                      value={form.description_ar}
                      onChange={(e) => setForm((p) => ({ ...p, description_ar: e.target.value }))}
                      className={`${inputCls} py-2.5 resize-none`}
                    />
                  </Field>
                  <Field label={t.directory.descEn}>
                    <textarea
                      rows={3}
                      dir="ltr"
                      value={form.description_en}
                      onChange={(e) => setForm((p) => ({ ...p, description_en: e.target.value }))}
                      className={`${inputCls} py-2.5 resize-none`}
                    />
                  </Field>
                </div>
              )}

              {/* Addresses */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={t.directory.addressAr}>
                  <input
                    type="text"
                    value={form.address_ar}
                    onChange={(e) => setForm((p) => ({ ...p, address_ar: e.target.value }))}
                    className={inputCls}
                  />
                </Field>
                <Field label={t.directory.addressEn}>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.address_en}
                    onChange={(e) => setForm((p) => ({ ...p, address_en: e.target.value }))}
                    className={inputCls}
                  />
                </Field>
              </div>

              {/* Contact */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={t.directory.phone}>
                  <input
                    type="tel"
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    className={inputCls}
                  />
                </Field>
                {extendedSchemaReady && (
                  <Field label={t.directory.whatsappUrl}>
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="https://wa.me/963..."
                      value={form.whatsapp_url}
                      onChange={(e) => setForm((p) => ({ ...p, whatsapp_url: e.target.value }))}
                      className={inputCls}
                    />
                  </Field>
                )}
              </div>

              {/* Maps & Website */}
              {extendedSchemaReady && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Field label={t.directory.mapsUrl}>
                    <input
                      type="url"
                      dir="ltr"
                      placeholder="https://maps.google.com/..."
                      value={form.maps_url}
                      onChange={(e) => setForm((p) => ({ ...p, maps_url: e.target.value }))}
                      className={inputCls}
                    />
                  </Field>
                  <Field label={t.directory.websiteUrl}>
                    <input
                      type="url"
                      dir="ltr"
                      placeholder="https://..."
                      value={form.website_url}
                      onChange={(e) => setForm((p) => ({ ...p, website_url: e.target.value }))}
                      className={inputCls}
                    />
                  </Field>
                </div>
              )}

              {/* Social Links */}
              {extendedSchemaReady && (
                <div className="space-y-3 pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                  <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                    {t.directory.socialLinks}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <Field label={t.directory.instagramUrl}>
                      <input
                        type="url"
                        dir="ltr"
                        placeholder="https://instagram.com/..."
                        value={form.instagram}
                        onChange={(e) => setForm((p) => ({ ...p, instagram: e.target.value }))}
                        className={inputCls}
                      />
                    </Field>
                    <Field label={t.directory.facebookUrl}>
                      <input
                        type="url"
                        dir="ltr"
                        placeholder="https://facebook.com/..."
                        value={form.facebook}
                        onChange={(e) => setForm((p) => ({ ...p, facebook: e.target.value }))}
                        className={inputCls}
                      />
                    </Field>
                    <Field label={t.directory.telegramUrl}>
                      <input
                        type="url"
                        dir="ltr"
                        placeholder="https://t.me/..."
                        value={form.telegram}
                        onChange={(e) => setForm((p) => ({ ...p, telegram: e.target.value }))}
                        className={inputCls}
                      />
                    </Field>
                    <Field label={t.directory.tiktokUrl}>
                      <input
                        type="url"
                        dir="ltr"
                        placeholder="https://tiktok.com/@..."
                        value={form.tiktok}
                        onChange={(e) => setForm((p) => ({ ...p, tiktok: e.target.value }))}
                        className={inputCls}
                      />
                    </Field>
                  </div>
                </div>
              )}

              {/* Media Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                <MediaField
                  label={t.directory.logoLabel}
                  url={form.logo_url}
                  uploading={uploadingKind === 'logo'}
                  uploadText={t.directory.uploadImage}
                  removeText={t.directory.removeImage}
                  inputRef={logoInputRef}
                  onUrlChange={(val) => setForm((p) => ({ ...p, logo_url: val }))}
                  onFileSelect={(file) => handleUpload('logo', file)}
                  onRemove={() => handleRemoveImage('logo')}
                />
                {extendedSchemaReady && (
                  <MediaField
                    label={t.directory.coverLabel}
                    url={form.cover_image_url}
                    uploading={uploadingKind === 'cover'}
                    uploadText={t.directory.uploadImage}
                    removeText={t.directory.removeImage}
                    inputRef={coverInputRef}
                    onUrlChange={(val) => setForm((p) => ({ ...p, cover_image_url: val }))}
                    onFileSelect={(file) => handleUpload('cover', file)}
                    onRemove={() => handleRemoveImage('cover')}
                  />
                )}
              </div>

              {/* Ordering & Existing Offer Reference */}
              {extendedSchemaReady && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                  <Field label={t.directory.displayOrder}>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={form.display_order}
                      onChange={(e) => setForm((p) => ({ ...p, display_order: e.target.value }))}
                      className={inputCls}
                    />
                  </Field>
                  <Field label={t.directory.linkedOffer}>
                    <select
                      value={form.featured_offer_id}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, featured_offer_id: e.target.value }))
                      }
                      className={inputCls}
                    >
                      <option value="">{t.directory.noLinkedOffer}</option>
                      {offers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {(lang === 'ar' ? o.title_ar : o.title_en || o.title_ar)} —{' '}
                          {o.discount_label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}

              {/* Status Toggles */}
              <div className="flex flex-wrap items-center gap-6 pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-[#1A1328] dark:text-[#F4EFFB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                    className="w-4 h-4 accent-[#4F2987] rounded"
                  />
                  <span>{t.directory.activeStatus}</span>
                </label>
                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-[#1A1328] dark:text-[#F4EFFB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_verified}
                    onChange={(e) => setForm((p) => ({ ...p, is_verified: e.target.checked }))}
                    className="w-4 h-4 accent-[#4F2987] rounded"
                  />
                  <span>{t.directory.verifiedStatus}</span>
                </label>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                <button
                  type="button"
                  onClick={handleCloseEditor}
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl border border-[#DFD8EB] dark:border-[#32264B] text-sm font-semibold text-[#4E4364] dark:text-[#CFC6E0] hover:bg-[#F5F2FA] dark:hover:bg-[#231A36] cursor-pointer"
                >
                  {t.directory.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingKind !== null}
                  className="min-h-[44px] px-6 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{saving ? t.directory.saving : t.directory.save}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#140B24]/60 backdrop-blur-sm p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
              {t.directory.confirmDelete}
            </h3>
            <p className="text-sm text-[#5C5172] dark:text-[#BCB2D0]">
              {lang === 'ar' ? deleteTarget.name_ar : deleteTarget.name_en || deleteTarget.name_ar}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="min-h-[42px] px-4 rounded-xl border border-[#DFD8EB] dark:border-[#32264B] text-sm font-semibold text-[#4E4364] dark:text-[#CFC6E0] cursor-pointer"
              >
                {t.directory.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="min-h-[42px] px-5 rounded-xl bg-[#B91C47] hover:bg-[#9F1239] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{t.directory.deleteListing}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const inputCls =
  'w-full min-h-[42px] rounded-xl border border-[#DFD8EB] dark:border-[#32264B] bg-[#FAF9FC] dark:bg-[#120D1D] px-3 text-sm text-[#1A1328] dark:text-[#F4EFFB] outline-none focus:border-[#4F2987]';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-[#3D3354] dark:text-[#CFC6E0]">{label}</span>
      {children}
    </label>
  );
}

function MediaField({
  label,
  url,
  uploading,
  uploadText,
  removeText,
  inputRef,
  onUrlChange,
  onFileSelect,
  onRemove,
}: {
  label: string;
  url: string;
  uploading: boolean;
  uploadText: string;
  removeText: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onUrlChange: (val: string) => void;
  onFileSelect: (file: File | null) => void;
  onRemove: () => void;
}) {
  const safePreview = url && isValidSafeUrl(url) ? url : null;
  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold text-[#3D3354] dark:text-[#CFC6E0]">{label}</div>
      <div className="flex items-center gap-3">
        <div className="w-16 h-16 rounded-2xl bg-[#EFE9F9] dark:bg-[#241A38] border border-[#E4DCF0] dark:border-[#32264B] flex items-center justify-center overflow-hidden shrink-0">
          {safePreview ? (
            <img
              src={safePreview}
              alt={label}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <ImageIcon className="w-5 h-5 text-[#7B6F93]" />
          )}
        </div>
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => onFileSelect(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="min-h-[34px] px-3 rounded-lg bg-[#F4EFFB] dark:bg-[#291E42] text-[#4F2987] dark:text-[#E4C981] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{uploadText}</span>
            </button>
            {url && (
              <button
                type="button"
                onClick={onRemove}
                className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-[#B91C47] dark:text-[#FDA4AF] hover:bg-[#FDF2F4] dark:hover:bg-[#3A1622] cursor-pointer"
              >
                {removeText}
              </button>
            )}
          </div>
          <input
            type="url"
            dir="ltr"
            placeholder="https://..."
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            className="w-full min-h-[34px] rounded-lg border border-[#DFD8EB] dark:border-[#32264B] bg-[#FAF9FC] dark:bg-[#120D1D] px-2.5 text-xs outline-none focus:border-[#4F2987]"
          />
        </div>
      </div>
    </div>
  );
}
