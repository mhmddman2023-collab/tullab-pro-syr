import { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { fetchNotifications, markNotificationAsRead } from '../services/dataService';
import type { NotificationRecord } from '../types';

export function NotificationsPage() {
  const { t, lang } = useApp();
  const { user, isVerifiedMember } = useAuth();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchNotifications(isVerifiedMember && user ? user.id : undefined)
      .then((rows) => {
        if (active) setItems(rows);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, isVerifiedMember]);

  const handleMarkRead = async (id: string) => {
    if (!user) return;
    await markNotificationAsRead(id, user.id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
        {t.notifications.title}
      </h1>

      {loading ? (
        <div className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] mx-auto flex items-center justify-center">
            <Bell className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.notifications.emptyTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto">
            {t.notifications.emptyDesc}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div
              key={n.id}
              className={`rounded-3xl p-5 border flex items-start justify-between gap-4 ${
                n.is_read
                  ? 'bg-white dark:bg-[#191327] border-[#E7E2F1] dark:border-[#2C2244]'
                  : 'bg-[#F6F2FC] dark:bg-[#231B36] border-[#CFC0EA] dark:border-[#3E3060]'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="text-[11px] font-semibold text-[#4F2987] dark:text-[#E4C981]">
                  {t.notifications.types[n.notification_type]} ·{' '}
                  {new Date(n.created_at).toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US')}
                </div>
                <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {lang === 'ar' ? n.title_ar : n.title_en || n.title_ar}
                </h2>
                <p className="text-xs text-[#5C5172] dark:text-[#C5BCD9] leading-relaxed">
                  {lang === 'ar' ? n.body_ar : n.body_en || n.body_ar}
                </p>
              </div>
              {!n.is_read && n.user_id && (
                <button
                  type="button"
                  onClick={() => handleMarkRead(n.id)}
                  className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#171124] border border-[#DDD5EC] dark:border-[#34284E] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t.notifications.markRead}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
