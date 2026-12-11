import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDigitalAssetLinksPayload,
  DEFAULT_TWA_PACKAGE_NAME,
  parseInitialTabFromSearch,
  parseSha256Fingerprints,
  PLACEHOLDER_SHA256_FINGERPRINT,
} from './playStoreHelpers';

test('parseInitialTabFromSearch parses valid tabs and falls back to home', () => {
  assert.equal(parseInitialTabFromSearch('?tab=read'), 'read');
  assert.equal(parseInitialTabFromSearch('?autostart=1&tab=listen'), 'listen');
  assert.equal(parseInitialTabFromSearch('tab=routine'), 'routine');
  assert.equal(parseInitialTabFromSearch('?tab=qirat'), 'qirat');
  assert.equal(parseInitialTabFromSearch('?tab=settings'), 'settings');
  assert.equal(parseInitialTabFromSearch('?tab=invalid'), 'home');
  assert.equal(parseInitialTabFromSearch(''), 'home');
});

test('parseSha256Fingerprints normalizes colonless and lowercase fingerprints', () => {
  const sampleColon =
    '11:22:33:44:55:66:77:88:99:00:aa:bb:cc:dd:ee:ff:11:22:33:44:55:66:77:88:99:00:aa:bb:cc:dd:ee:ff';
  const sampleHex64 =
    'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

  const parsed = parseSha256Fingerprints(`${sampleColon}, ${sampleHex64}, invalid-value`);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0], sampleColon.toUpperCase());
  assert.equal(
    parsed[1],
    'AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89'
  );
});

test('buildDigitalAssetLinksPayload uses configured package/fingerprints or safe defaults', () => {
  const defaultPayload = buildDigitalAssetLinksPayload();
  assert.equal(defaultPayload.length, 1);
  assert.equal(defaultPayload[0].target.package_name, DEFAULT_TWA_PACKAGE_NAME);
  assert.deepEqual(defaultPayload[0].target.sha256_cert_fingerprints, [
    PLACEHOLDER_SHA256_FINGERPRINT,
  ]);

  const validFp =
    'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';
  const configuredPayload = buildDigitalAssetLinksPayload({
    packageName: 'com.noorayah.app',
    fingerprintsRaw: validFp,
  });
  assert.equal(configuredPayload[0].target.package_name, 'com.noorayah.app');
  assert.deepEqual(configuredPayload[0].target.sha256_cert_fingerprints, [validFp]);
});
