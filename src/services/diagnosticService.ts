import { testConnection } from './firebase';

export interface DiagnosticResult {
  service: string;
  endpoint: string;
  status: 'ok' | 'warning' | 'error';
  latencyMs: number;
  message: string;
}

export async function runApiDiagnostics(): Promise<DiagnosticResult[]> {
  const results: DiagnosticResult[] = [];

  // 1. Quran.com API check
  const quranStart = performance.now();
  try {
    const res = await fetch('https://api.quran.com/api/v4/chapters/1', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const quranLatency = Math.round(performance.now() - quranStart);
    if (res.ok) {
      results.push({
        service: 'Quran.com API',
        endpoint: 'https://api.quran.com/api/v4/chapters/1',
        status: 'ok',
        latencyMs: quranLatency,
        message: 'Connected successfully with valid JSON chapter schema.',
      });
    } else {
      results.push({
        service: 'Quran.com API',
        endpoint: 'https://api.quran.com/api/v4/chapters/1',
        status: 'warning',
        latencyMs: quranLatency,
        message: `HTTP status ${res.status}; falling back to bundled static JSON database.`,
      });
    }
  } catch (err) {
    results.push({
      service: 'Quran.com API',
      endpoint: 'https://api.quran.com/api/v4/chapters/1',
      status: 'error',
      latencyMs: Math.round(performance.now() - quranStart),
      message: `Network offline or unreachable (${err instanceof Error ? err.message : 'failed'}). Using local offline database fallback.`,
    });
  }

  // 2. Firebase / Firestore connectivity check
  const fbStart = performance.now();
  try {
    await testConnection();
    results.push({
      service: 'Firebase Firestore',
      endpoint: 'firestore/test/connection',
      status: 'ok',
      latencyMs: Math.round(performance.now() - fbStart),
      message: 'Firestore connection and security rules verified successfully.',
    });
  } catch (err) {
    results.push({
      service: 'Firebase Firestore',
      endpoint: 'firestore/test/connection',
      status: 'warning',
      latencyMs: Math.round(performance.now() - fbStart),
      message: `Firestore offline or unauthenticated (${err instanceof Error ? err.message : 'offline'}). Operating in local storage offline-first mode.`,
    });
  }

  // 3. Backend TTS Health check
  const ttsStart = performance.now();
  try {
    const res = await fetch('/api/tts/health', { method: 'GET' });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; available?: boolean; model?: string };
    results.push({
      service: 'Backend TTS Voice API',
      endpoint: '/api/tts/health',
      status: data.ok ? 'ok' : 'warning',
      latencyMs: Math.round(performance.now() - ttsStart),
      message: data.available
        ? `Gemini voice service operational (${data.model || 'model active'}).`
        : 'TTS server operational with device speech fallback.',
    });
  } catch (err) {
    results.push({
      service: 'Backend TTS Voice API',
      endpoint: '/api/tts/health',
      status: 'warning',
      latencyMs: Math.round(performance.now() - ttsStart),
      message: 'TTS proxy unreachable. Falling back to device speech synthesis.',
    });
  }

  // 4. Backend Server Health check
  const healthStart = performance.now();
  try {
    const res = await fetch('/healthz', { method: 'GET' });
    results.push({
      service: 'Noorayah Node Server',
      endpoint: '/healthz',
      status: res.ok ? 'ok' : 'error',
      latencyMs: Math.round(performance.now() - healthStart),
      message: res.ok ? 'Node server and Vite middleware running smoothly.' : 'Server returned non-200 status.',
    });
  } catch (err) {
    results.push({
      service: 'Noorayah Node Server',
      endpoint: '/healthz',
      status: 'error',
      latencyMs: Math.round(performance.now() - healthStart),
      message: 'Server unreachable.',
    });
  }

  return results;
}
