import React, { useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, ShieldCheck, Smartphone, Terminal } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { buildDigitalAssetLinksPayload, DEFAULT_TWA_PACKAGE_NAME } from '../utils/playStoreHelpers';

export const PlayStoreReadinessPanel: React.FC = () => {
  const { workspace, pushToast } = useApp();
  const isBn = workspace.uiLanguage === 'bn';

  const [packageName, setPackageName] = useState(DEFAULT_TWA_PACKAGE_NAME);
  const [sha256Input, setSha256Input] = useState('');
  const [copiedAssetLinks, setCopiedAssetLinks] = useState(false);
  const [copiedManifest, setCopiedManifest] = useState(false);

  const assetLinksJson = JSON.stringify(
    buildDigitalAssetLinksPayload({
      packageName,
      fingerprintsRaw: sha256Input,
    }),
    null,
    2
  );

  const sampleTwaManifest = JSON.stringify(
    {
      packageId: packageName,
      host: window.location.host || 'noorayah.app',
      name: 'Noorayah',
      launcherName: 'Noorayah',
      display: 'standalone',
      themeColor: '#0F5C4D',
      backgroundColor: '#F7F5EE',
      startUrl: '/',
      iconUrl: `${window.location.origin}/pwa-512x512.png`,
      maskableIconUrl: `${window.location.origin}/pwa-maskable-512x512.png`,
    },
    null,
    2
  );

  const handleCopy = async (text: string, type: 'assetlinks' | 'manifest') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'assetlinks') {
        setCopiedAssetLinks(true);
        setTimeout(() => setCopiedAssetLinks(false), 2000);
      } else {
        setCopiedManifest(true);
        setTimeout(() => setCopiedManifest(false), 2000);
      }
      pushToast(isBn ? 'ক্লিপবোর্ডে কপি করা হয়েছে!' : 'Copied to clipboard!', 'success');
    } catch {
      pushToast(isBn ? 'কপি করতে ব্যর্থ হয়েছে' : 'Failed to copy', 'error');
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5 shadow-sm">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <Smartphone className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              {isBn ? 'গুগল প্লে স্টোর ও TWA প্রকাশনা প্যানেল' : 'Google Play Store & TWA Readiness Panel'}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {isBn
                ? 'নূরআয়াহ অ্যাপটিকে অ্যান্ড্রয়েড অ্যাপ বান্ডেল (.aab) হিসেবে প্লে স্টোরে প্রকাশের প্রয়োজনীয় প্রস্তুতি।'
                : 'Prepare Noorayah for Google Play Store publishing as a Trusted Web Activity (TWA) Android App Bundle (.aab).'}
            </p>
          </div>
        </div>
        <a
          href="/PLAY_STORE_GUIDE.md"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-subtle)] whitespace-nowrap shrink-0"
        >
          <span>{isBn ? 'সম্পূর্ণ গাইড' : 'Full Guide'}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* Checklist Grid */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isBn ? '১. প্রিভেসি ও টার্মস পেজ' : '1. Privacy & Terms Pages'}</span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {isBn
              ? 'প্লে স্টোরের জন্য ডেটা সেফটি ও একাউন্ট ডিলিশনসহ /privacy ও /terms পেজ লাইভ আছে।'
              : 'Standalone /privacy (with Data Safety & Deletion) & /terms pages are live.'}
          </p>
          <div className="flex gap-2 pt-1">
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-[var(--accent-text)] underline">
              /privacy
            </a>
            <span className="text-[var(--text-muted)]">·</span>
            <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-[var(--accent-text)] underline">
              /terms
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isBn ? '২. পিডব্লিউএ ম্যানিফেস্ট' : '2. PWA Manifest & Icons'}</span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {isBn
              ? 'আইকন (192, 512, maskable), شارটকটস (Read, Listen, Routine) এবং standalone ডিসপ্লে কনফিগার করা হয়েছে।'
              : 'Icons (192, 512, maskable), shortcuts (Read, Listen, Routine), and standalone mode configured.'}
          </p>
          <a href="/manifest.webmanifest" target="_blank" rel="noopener noreferrer" className="inline-block text-[11px] font-semibold text-[var(--accent-text)] underline pt-1">
            {isBn ? 'ম্যানিফেস্ট পরীক্ষা করুন' : 'View manifest.webmanifest'}
          </a>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isBn ? '৩. ডিজিটাল অ্যাসেট লিংকস' : '3. Digital Asset Links'}</span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {isBn
              ? 'অ্যান্ড্রয়েড অ্যাপে ব্রাউজার অ্যাড্রেস বার লুকাতে /.well-known/assetlinks.json এন্ডপয়েন্ট সক্রিয়।'
              : '/.well-known/assetlinks.json is active to hide browser address bar inside the Android app.'}
          </p>
          <a href="/.well-known/assetlinks.json" target="_blank" rel="noopener noreferrer" className="inline-block text-[11px] font-semibold text-[var(--accent-text)] underline pt-1">
            {isBn ? 'অ্যাসেট লিংকস দেখুন' : 'View assetlinks.json'}
          </a>
        </div>
      </div>

      {/* Interactive assetlinks.json generator from SHA-256 */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h4 className="text-xs font-bold text-[var(--text-primary)]">
            {isBn ? 'প্লে কনসোল SHA-256 সার্টিফিকেট জেনারেটর' : 'Play Console SHA-256 Asset Links Generator'}
          </h4>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {isBn
            ? 'প্লে কনসোল থেকে আপনার অ্যাপ সাইনিং SHA-256 সার্টিফিকেট ফিঙ্গারপ্রিন্ট এখানে পেস্ট করুন এবং আপনার প্যাকেজ আইডি দিন।'
            : 'Paste your app signing SHA-256 certificate fingerprint from Google Play Console and package ID below.'}
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              {isBn ? 'অ্যান্ড্রয়েড প্যাকেজ আইডি (Package ID)' : 'Android Package Name'}
            </label>
            <input
              type="text"
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
              placeholder="app.noorayah.quran"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              {isBn ? 'SHA-256 সার্টিফিকেট ফিঙ্গারপ্রিন্ট' : 'SHA-256 Certificate Fingerprint'}
            </label>
            <input
              type="text"
              value={sha256Input}
              onChange={(e) => setSha256Input(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] font-mono"
              placeholder="AA:BB:CC:DD:..."
            />
          </div>
        </div>

        <div className="space-y-1 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--text-primary)]">
              {isBn ? 'জেনারেট করা assetlinks.json:' : 'Generated assetlinks.json:'}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy(assetLinksJson, 'assetlinks')}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>{copiedAssetLinks ? (isBn ? 'কপি হয়েছে!' : 'Copied!') : (isBn ? 'কোড কপি করুন' : 'Copy JSON')}</span>
            </button>
          </div>
          <pre className="max-h-36 overflow-auto rounded-lg bg-[var(--bg-surface)] p-3 text-[11px] font-mono text-[var(--text-secondary)] border border-[var(--border-hairline)]">
            {assetLinksJson}
          </pre>
        </div>
      </div>

      {/* Step-by-Step TWA / Bubblewrap Guide */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h4 className="text-xs font-bold text-[var(--text-primary)]">
            {isBn ? 'অ্যান্ড্রয়েড অ্যাপ বান্ডেল (.aab) তৈরির ৩টি সহজ ধাপ' : '3 Simple Steps to Build Android App Bundle (.aab)'}
          </h4>
        </div>
        <ol className="list-decimal list-inside space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
          <li>
            <strong className="text-[var(--text-primary)]">
              {isBn ? 'লাইভ ডোমেইন সেটআপ:' : 'Deploy Live URL:'}
            </strong>{' '}
            {isBn
              ? 'আপনার প্রজেক্টটি একটি স্থায়ী HTTPS ডোমেইনে (অথবা AI Studio Publish অপশন দিয়ে) লাইভ করুন।'
              : 'Publish your app to a persistent HTTPS domain (or via AI Studio Publish panel).'}
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">
              {isBn ? 'PWABuilder দিয়ে প্যাকেজ করুন:' : 'Package with PWABuilder:'}
            </strong>{' '}
            {isBn
              ? 'pwabuilder.com সাইটে আপনার লাইভ URL দিন, "Android" সিলেক্ট করে প্যাকেজ আইডি (app.noorayah.quran) দিয়ে সাইন করা .aab ফাইল ডাউনলোড করুন।'
              : 'Go to pwabuilder.com, enter your live URL, select Android (TWA), enter package ID, and download your signed .aab file.'}
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">
              {isBn ? 'প্লে কনসোলে আপলোড:' : 'Upload to Google Play Console:'}
            </strong>{' '}
            {isBn
              ? 'Google Play Developer অ্যাকাউন্টে নতুন অ্যাপ তৈরি করে .aab আপলোড করুন, ডেটা সেফটি ফর্ম পূরণ করুন এবং ক্লোজড টেস্টিং শুরু করুন।'
              : 'Create a new app in Google Play Console, upload the .aab bundle, complete Data Safety, and start closed testing.'}
          </li>
        </ol>

        <div className="pt-2 flex items-center justify-between border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)]">
          <span>{isBn ? 'টিনেমেন্ট আইডি: app.noorayah.quran' : 'Package ID: app.noorayah.quran'}</span>
          <button
            type="button"
            onClick={() => void handleCopy(sampleTwaManifest, 'manifest')}
            className="inline-flex items-center gap-1 text-[var(--accent-text)] font-semibold hover:underline"
          >
            <Copy className="h-3 w-3" aria-hidden="true" />
            <span>{copiedManifest ? (isBn ? 'কপি হয়েছে!' : 'Copied!') : (isBn ? 'twa-manifest.json কপি করুন' : 'Copy twa-manifest.json')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
