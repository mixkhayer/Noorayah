import type { UiLanguage } from '../types/quran';
import { getTodayDateKey } from '../utils/quranHelpers';

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    if (Notification.permission === 'granted' || Notification.permission === 'denied') {
      return Notification.permission;
    }
    return await Notification.requestPermission();
  } catch {
    return Notification.permission || 'denied';
  }
}

export async function dispatchDailyReminderNotification(options: {
  uiLanguage: UiLanguage;
  isTest?: boolean;
  surahName?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const isBn = options.uiLanguage === 'bn';
  const title = options.isTest
    ? isBn
      ? 'নূরআয়াহ — টেস্ট রিমাইন্ডার'
      : 'Noorayah — Test Reading Reminder'
    : isBn
    ? 'নূরআয়াহ — দৈনিক কুরআন পাঠের সময়'
    : 'Noorayah — Daily Quran Time';

  const surahText = options.surahName ? ` (${options.surahName})` : '';
  const body = options.isTest
    ? isBn
      ? 'আপনার দৈনিক কুরআন পাঠের ব্রাউজার রিমাইন্ডার সঠিকভাবে কাজ করছে।'
      : 'Your daily Quran reading browser reminder is working properly.'
    : isBn
    ? `আজকের অংশ থেকে শান্তভাবে কুরআন পাঠ শুরু করুন${surahText}।`
    : `Continue calmly with today’s Quran reading${surahText}.`;

  const tag = options.isTest
    ? `noorayah-reminder-test-${Date.now()}`
    : `noorayah-daily-reminder-${getTodayDateKey()}`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
        });
        return true;
      }
    }
  } catch {
    // Fallback cleanly to window.Notification
  }

  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
    });
    return true;
  } catch {
    return false;
  }
}
