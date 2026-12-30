import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MessageSquareWarning, Paperclip } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { fetchMyComplaints, submitComplaint } from '../services/dataService';
import { toUserFriendlyError } from '../lib/errors';
import type { ComplaintRecord } from '../types';

export function ComplaintsPage() {
  const { t, lang, governorates, showToast } = useApp();
  const { user, profile } = useAuth();

  const [tab, setTab] = useState<'new' | 'my'>('new');
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [governorateId, setGovernorateId] = useState(profile?.governorate_id || '');
  const [contactPhone, setContactPhone] = useState(profile?.phone || '');
  const [category, setCategory] = useState<string>(t.complaints.categories[0]);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdRef, setCreatedRef] = useState<string | null>(null);
  const [myComplaints, setMyComplaints] = useState<ComplaintRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    const categories = t.complaints.categories as readonly string[];
    if (!categories.includes(category)) {
      setCategory(categories[0]);
    }
  }, [t.complaints.categories, category]);

  useEffect(() => {
    if (profile) {
      setFullName((prev) => prev || profile.full_name || '');
      setGovernorateId((prev) => prev || profile.governorate_id || '');
      setContactPhone((prev) => prev || profile.phone || '');
    }
  }, [profile]);

  useEffect(() => {
    if (tab !== 'my' || !user) return;
    let active = true;
    setLoadingList(true);
    fetchMyComplaints(user.id)
      .then((rows) => {
        if (active) setMyComplaints(rows);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [tab, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || !user) return;
    if (!fullName.trim() || !contactPhone.trim() || !title.trim() || !details.trim()) {
      showToast(
        lang === 'ar' ? 'يرجى تعبئة جميع الحقول المطلوبة.' : 'Please fill in all required fields.',
        'error'
      );
      return;
    }

    const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const record = await submitComplaint({
        userId: user.id,
        fullName: fullName.trim(),
        governorateId: isUuid(governorateId) ? governorateId : null,
        contactPhone: contactPhone.trim(),
        category,
        title: title.trim(),
        details: details.trim(),
        attachmentFile: attachment,
      });
      setCreatedRef(record.reference_number);
      setTitle('');
      setDetails('');
      setAttachment(null);
      showToast(t.complaints.successTitle, 'success');
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.complaints.title}
          </h1>
          <p className="text-sm text-[#5C5172] dark:text-[#B8AECB] mt-1">{t.complaints.subtitle}</p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] self-start shrink-0">
          <button
            type="button"
            onClick={() => setTab('new')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'new' ? 'bg-[#4F2987] text-white' : 'text-[#5C5172] dark:text-[#BCB2D0]'
            }`}
          >
            {t.complaints.newTab}
          </button>
          <button
            type="button"
            onClick={() => setTab('my')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'my' ? 'bg-[#4F2987] text-white' : 'text-[#5C5172] dark:text-[#BCB2D0]'
            }`}
          >
            {t.complaints.myTab}
          </button>
        </div>
      </div>

      {tab === 'new' ? (
        <div className="space-y-4">
          {createdRef && (
            <div className="rounded-3xl bg-[#EFF7F2] dark:bg-[#193024] border border-[#C6E3D2] dark:border-[#2C5A41] p-5 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-[#1F6A41] dark:text-[#8BE0B0] shrink-0" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[#1A4D30] dark:text-[#C8F0D7]">
                  {t.complaints.successTitle}
                </h2>
                <p className="text-xs text-[#2B6B45] dark:text-[#A4DFBB]">
                  {t.complaints.referenceLabel}:{' '}
                  <span dir="ltr" className="font-mono-tabular font-bold">
                    {createdRef}
                  </span>
                </p>
              </div>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">{t.complaints.fullName}</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  {t.complaints.contactPhone}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  {t.complaints.governorate}
                </label>
                <select
                  value={governorateId}
                  onChange={(e) => setGovernorateId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                >
                  <option value="">{t.common.selectGovernorate}</option>
                  {governorates.map((g) => (
                    <option key={g.id} value={g.id}>
                      {lang === 'ar' ? g.name_ar : g.name_en}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">{t.complaints.category}</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                >
                  {t.complaints.categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">
                {t.complaints.subjectTitle}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">{t.complaints.details}</label>
              <textarea
                rows={5}
                required
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm leading-relaxed"
              />
            </div>

            <div>
              <label className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl bg-[#F5F2FA] dark:bg-[#241B39] border border-[#DDD5EC] dark:border-[#352950] text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] cursor-pointer">
                <Paperclip className="w-4 h-4" />
                <span>{attachment ? attachment.name : t.complaints.attachment}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    e.target.value = '';
                    if (!file) {
                      setAttachment(null);
                      return;
                    }
                    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) {
                      showToast(
                        lang === 'ar'
                          ? 'صيغة المرفق غير مدعومة. استخدم JPG أو PNG أو WEBP أو PDF.'
                          : 'Unsupported attachment format. Use JPG, PNG, WEBP, or PDF.',
                        'error'
                      );
                      return;
                    }
                    if (file.size > 6 * 1024 * 1024) {
                      showToast(
                        lang === 'ar'
                          ? 'حجم المرفق يجب ألا يتجاوز 6 ميغابايت.'
                          : 'Attachment size must not exceed 6 MB.',
                        'error'
                      );
                      return;
                    }
                    setAttachment(file);
                  }}
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? t.complaints.submitting : t.complaints.submit}</span>
            </button>
          </form>
        </div>
      ) : loadingList ? (
        <div className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
      ) : myComplaints.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-2">
          <MessageSquareWarning className="w-9 h-9 text-[#4F2987]/50 dark:text-[#E4C981]/50 mx-auto" />
          <p className="text-sm font-semibold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.complaints.emptyHistory}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {myComplaints.map((c) => (
            <div
              key={c.id}
              className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6D6282] dark:text-[#ACA0C3]">
                <span dir="ltr" className="font-mono-tabular font-bold text-[#4F2987] dark:text-[#E4C981]">
                  {c.reference_number}
                </span>
                <span>
                  {t.complaints.statuses[c.status]} ·{' '}
                  {new Date(c.created_at).toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US')}
                </span>
              </div>
              <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">{c.title}</h2>
              <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] leading-relaxed">
                {c.details}
              </p>
              {c.admin_response && (
                <div className="mt-2 pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040] text-xs">
                  <span className="font-bold text-[#4F2987] dark:text-[#E4C981]">
                    {t.complaints.adminReply}:{' '}
                  </span>
                  <span className="text-[#3C3252] dark:text-[#D5CCE6]">{c.admin_response}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
