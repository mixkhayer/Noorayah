import type { NavTab } from '../types/quran';

const VALID_NAV_TABS: ReadonlySet<NavTab> = new Set<NavTab>([
  'home',
  'read',
  'listen',
  'routine',
  'qirat',
  'settings',
]);

export function parseInitialTabFromSearch(search: string): NavTab {
  if (!search) return 'home';
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    const raw = (params.get('tab') || '').trim().toLowerCase() as NavTab;
    return VALID_NAV_TABS.has(raw) ? raw : 'home';
  } catch {
    return 'home';
  }
}

const SHA256_FINGERPRINT_REGEX = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function parseSha256Fingerprints(raw?: string | null): string[] {
  if (!raw) return [];
  const parts = raw
    .split(/[\s,;]+/)
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);

  const normalized: string[] = [];
  for (const part of parts) {
    const cleaned = part.includes(':')
      ? part
      : part.length === 64 && /^[0-9A-F]{64}$/.test(part)
      ? part.match(/.{2}/g)?.join(':') || ''
      : part;

    if (SHA256_FINGERPRINT_REGEX.test(cleaned) && !normalized.includes(cleaned)) {
      normalized.push(cleaned);
    }
  }
  return normalized;
}

export interface DigitalAssetLinksEntry {
  relation: string[];
  target: {
    namespace: 'android_app';
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

export const DEFAULT_TWA_PACKAGE_NAME = 'app.noorayah.quran';
export const PLACEHOLDER_SHA256_FINGERPRINT =
  'REPLACE_WITH_YOUR_PLAY_APP_SIGNING_SHA256_FINGERPRINT';

export function buildDigitalAssetLinksPayload(params?: {
  packageName?: string | null;
  fingerprintsRaw?: string | null;
}): DigitalAssetLinksEntry[] {
  const packageName =
    params?.packageName?.trim() && /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(params.packageName.trim())
      ? params.packageName.trim()
      : DEFAULT_TWA_PACKAGE_NAME;

  const parsedFingerprints = parseSha256Fingerprints(params?.fingerprintsRaw);
  const sha256CertFingerprints =
    parsedFingerprints.length > 0 ? parsedFingerprints : [PLACEHOLDER_SHA256_FINGERPRINT];

  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: sha256CertFingerprints,
      },
    },
  ];
}
