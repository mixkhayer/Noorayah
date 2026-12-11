# Noorayah — Google Play Store (TWA) Deployment Guide

এই গাইডটি আপনার Noorayah ওয়েব/PWA অ্যাপটিকে **Google Play Store**-এ পাবলিশ করার জন্য তৈরি করা হয়েছে। কোডের ভেতরেই ইতিমধ্যে নিচের Play Store রিকোয়ারমেন্টস যুক্ত করা হয়েছে:

- Standalone **Privacy Policy & Account Deletion** পেজ (`/privacy` এবং `/privacy#account-deletion`)
- Standalone **Terms of Use** পেজ (`/terms`)
- **Digital Asset Links** এন্ডপয়েন্ট (`/.well-known/assetlinks.json`) + সার্ভিস ওয়ার্কার বাইপাস
- TWA **Web App Manifest** (`lang`, `categories`, `shortcuts` -> `/?tab=read`, `/?tab=listen`, `/?tab=routine`, `192x192`, `512x512`, `maskable`)
- Health check এন্ডপয়েন্ট (`/healthz`)

---

## ধাপ ১: অ্যাপটি স্থায়ী HTTPS ডোমেইনে পাবলিশ করুন
1. AI Studio-তে **Publish** করে আপনার লাইভ অ্যাপ URL নিন (অথবা নিজস্ব Cloud Run / VPS ডোমেইনে `npm run build` এবং `NODE_ENV=production npm start` চালান)।
2. ব্রাউজারে যাচাই করুন:
   - `https://<your-domain>/privacy` খুলছে কি না
   - `https://<your-domain>/.well-known/assetlinks.json` JSON দেখাচ্ছে কি না
   - `https://<your-domain>/manifest.webmanifest` লোড হচ্ছে কি না

---

## ধাপ ২: Android `.aab` (App Bundle) তৈরি করুন
আপনার কম্পিউটারে **Node.js (v18+)** ও **JDK 17** থাকলে Bubblewrap CLI অথবা **PWABuilder.com** ব্যবহার করতে পারেন:

### অপশন A: PWABuilder (সবচেয়ে সহজ, কোড ছাড়া)
1. `https://www.pwabuilder.com` ওপেন করে আপনার লাইভ `https://<your-domain>` দিন।
2. **Package for Stores → Android (Trusted Web Activity)** সিলেক্ট করুন।
3. Package ID দিন `app.noorayah.quran` এবং সাইনিং কী ডাউনলোড করুন।
4. আউটপুট হিসেবে `.aab` ফাইল এবং `assetlinks.json` পাবেন।

### অপশন B: Bubblewrap CLI (টার্মিনাল থেকে)
1. `twa-manifest.json` ফাইলে `YOUR_PRODUCTION_DOMAIN_HERE` বদলে আপনার আসল ডোমেইন দিন।
2. টার্মিনালে চালান:
   ```bash
   npx @bubblewrap/cli init --manifest=https://<your-domain>/manifest.webmanifest
   npx @bubblewrap/cli build
   ```
3. এটি একটি **release keystore** (`android.keystore`) এবং signed **`app-release-bundle.aab`** তৈরি করবে।

---

## ধাপ ৩: Digital Asset Links (`SHA-256`) সেটআপ
Play Console-এ `.aab` আপলোড করার পর **App Integrity → App Signing → App signing key certificate** থেকে `SHA-256 certificate fingerprint` কপি করুন।

তারপর নিচের যেকোনো একটি পদ্ধতিতে বসান:
- **পরিবেশ ভেরিয়েবল (সবচেয়ে সহজ):** আপনার সার্ভার এনভায়রনমেন্ট/Secrets-এ সেট করুন:
  - `TWA_PACKAGE_NAME=app.noorayah.quran`
  - `TWA_SHA256_FINGERPRINTS=আপনার_SHA256_FINGERPRINT`
- অথবা `public/.well-known/assetlinks.json` আপডেট করে আবার ডিপ্লয় করুন।

এটি ঠিক থাকলে Android অ্যাপের ভেতরে কোনো ব্রাউজার অ্যাড্রেস বার দেখাবে না।

---

## ধাপ ৪: Google Play Console ফর্ম ও অ্যাসেটস
- **Privacy Policy URL:** `https://<your-domain>/privacy`
- **Delete Account URL (Data Safety):** `https://<your-domain>/privacy#account-deletion`
- **Ads Declaration:** No (অ্যাপে কোনো বিজ্ঞাপন নেই)
- **App Access:** All functionality available without special access (Guest Mode চালু আছে; চাইলে টেস্টারদের জন্য একটি গুগল/ইমেইল ডেমো অ্যাকাউন্ট দিতে পারেন)
- **Store Graphics:**
  - App Icon: `public/pwa-512x512.png` (`512×512`)
  - Feature Graphic: `1024×500` ব্যানার (আপনার ব্র্যান্ডিং দিয়ে)
  - Phone Screenshots: মোবাইল ভিউ থেকে ২–৪টি স্ক্রিনশট

---

## ধাপ ৫: প্রোডাকশন API ও ডোমেইন অনুমোদন
1. **Firebase Auth Authorized Domains:** Firebase Console → Authentication → Settings → Authorized domains-এ আপনার লাইভ ডোমেইন যোগ করুন।
2. **Google Drive OAuth & Maps Key:** Google Cloud Console-এ HTTP referrer লিস্টে আপনার প্রোডাকশন ডোমেইন যোগ করুন।
3. **Gemini TTS Quota:** পাবলিক ইউজারের জন্য বিনামূল্যের ১০ রিকোয়েস্ট/দিন দ্রুত শেষ হতে পারে, তাই প্রোডাকশন কী-তে Billing সক্রিয় রাখুন (যদিও কোটা শেষ হলে অ্যাপটি স্বয়ংক্রিয়ভাবে ডিভাইস ভয়েসে চলবে)।
