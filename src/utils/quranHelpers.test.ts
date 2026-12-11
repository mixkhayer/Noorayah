import test from 'node:test';
import assert from 'node:assert/strict';
import {
  padSurahAyah,
  parseVerseKey,
  getHumanTranslationAudioUrl,
  resolveQuranAudioUrl,
  getLowBitrateAudioUrl,
  resolveAudioStreamUrl,
  stripHtmlTags,
  calculateKhatamPercentage,
  getGentleRoutineStatus,
  applyRoutineCompletion,
  mergeGuestAndCloudWorkspaces,
  buildDriveBackupPayload,
  parseDriveBackupPayload,
  getOtpResendRemainingSec,
  isOtpLocked,
  recordOtpFailedAttempt,
  OTP_MAX_ATTEMPTS,
  extractCrossReferencedVerseKeys,
  extractQuranRefsFromHadithText,
  isFabricatedHadithGrade,
  isWeakHadithGrade,
  resolveHadithItemReliability,
  shouldDisplayForReliabilityFilter,
  getFilledDotsForLevel,
  formatHadithGradingSummary,
  formatScholarlyCitation,
  buildVerifiedExternalLinks,
  buildLast30DaysActivity,
  summarize30DayStreak,
  addAudioQueueItem,
  removeAudioQueueItem,
  moveAudioQueueItem,
  popNextAudioQueueItem,
  getSpeechBcp47ForLanguage,
  maskContactLabel,
  normalizeUiLanguage,
  toQuranApiLanguageCode,
  containsBengaliScript,
  isBengaliTranslationId,
  resolveSyncedEditionsForUiLanguage,
  sortLanguageEditionsForUi,
  formatEditionLanguageLabel,
  parseReminderMinutes,
  shouldTriggerDailyReminder,
  AUDIO_SPEED_OPTIONS,
  normalizeAudioSpeed,
  getNextAudioSpeed,
  shouldShowMiniPlayer,
} from './quranHelpers';
import { filterTajweedRules, getTajweedRuleByClass, TAJWEED_RULES } from '../data/tajweedRules';
import type { AudioQueueItem, GuestWorkspace, RoutineState } from '../types/quran';

test('padSurahAyah pads surah and ayah to 3 digits each', () => {
  assert.equal(padSurahAyah(1, 1), '001001');
  assert.equal(padSurahAyah(2, 255), '002255');
  assert.equal(padSurahAyah(114, 6), '114006');
});

test('parseVerseKey splits valid verse keys', () => {
  assert.deepEqual(parseVerseKey('2:255'), { surahId: 2, ayahNumber: 255 });
});

test('getHumanTranslationAudioUrl returns EveryAyah human audio only for supported languages', () => {
  const en = getHumanTranslationAudioUrl('english', 1, 1);
  assert.ok(en?.url.includes('Sahih_Intnl_Ibrahim_Walk_192kbps/001001.mp3'));
  const ur = getHumanTranslationAudioUrl('urdu', 112, 4);
  assert.ok(ur?.url.includes('urdu_shamshad_ali_khan_46kbps/112004.mp3'));
  assert.equal(getHumanTranslationAudioUrl('bengali', 1, 1), null);
});

test('resolveQuranAudioUrl and resolveAudioStreamUrl handle Data Saver low-bitrate streaming', () => {
  assert.equal(resolveQuranAudioUrl('Alafasy/mp3/001001.mp3'), 'https://verses.quran.com/Alafasy/mp3/001001.mp3');
  assert.equal(resolveQuranAudioUrl('https://cdn.example.com/1.mp3'), 'https://cdn.example.com/1.mp3');
  assert.equal(
    getLowBitrateAudioUrl(2, 255, 7),
    'https://everyayah.com/data/Alafasy_64kbps/002255.mp3'
  );
  assert.equal(
    resolveAudioStreamUrl('Alafasy/mp3/002255.mp3', 2, 255, true, 7),
    'https://everyayah.com/data/Alafasy_64kbps/002255.mp3'
  );
  assert.equal(
    resolveAudioStreamUrl('Alafasy/mp3/002255.mp3', 2, 255, false, 7),
    'https://verses.quran.com/Alafasy/mp3/002255.mp3'
  );
});

test('stripHtmlTags removes footnote sup tags and HTML markup safely', () => {
  const cleaned = stripHtmlTags('In the name of Allah<sup foot_note=123>1</sup>, <p>the Most Gracious</p>');
  assert.equal(cleaned, 'In the name of Allah, the Most Gracious');
  const headingCleaned = stripHtmlTags('<h1>Introduction to Fatihah</h1><p>Which was revealed in Makkah</p>');
  assert.equal(headingCleaned, 'Introduction to Fatihah\n\nWhich was revealed in Makkah');
});

test('calculateKhatamPercentage and gentle routine status work accurately', () => {
  const routine: RoutineState = {
    planType: 'khatam_30',
    targetPerDay: 1,
    totalDays: 30,
    startDate: '2026-12-01',
    completedUnitsTotal: 15,
    lastCompletedDate: '2026-12-05',
    currentStreak: 3,
  };
  assert.equal(calculateKhatamPercentage(routine), 50);
  assert.equal(getGentleRoutineStatus(routine, '2026-12-08'), 'welcome_back');
  assert.equal(getGentleRoutineStatus(routine, '2026-12-06'), 'ready_today');
  assert.equal(getGentleRoutineStatus(routine, '2026-12-05'), 'completed_today');

  const updated = applyRoutineCompletion(routine, 1, '2026-12-06');
  assert.equal(updated.completedUnitsTotal, 16);
  assert.equal(updated.currentStreak, 4);
});

test('mergeGuestAndCloudWorkspaces merges bookmarks and keeps newer resume state', () => {
  const baseGuest: GuestWorkspace = {
    uiLanguage: 'bn',
    theme: 'sepia',
    onboardingCompleted: true,
    guestBannerDismissed: false,
    analyticsOptIn: false,
    settings: {
      arabicFontSize: 30,
      translationFontSize: 16,
      lineSpacing: 1.9,
      scriptStyle: 'uthmani',
      showTranslation: true,
      showTajweed: false,
      translationId: 161,
      tafsirId: 166,
      reciterId: 7,
      readingViewMode: 'ayah',
      audioSpeed: 1,
      playTranslationAudio: false,
      dataSaverMode: false,
      streaksEnabled: false,
      reminderEnabled: false,
      reminderTime: '06:30',
    },
    lastRead: { surahId: 2, surahName: 'Al-Baqarah', ayahNumber: 25, pageNumber: 5, juzNumber: 1, updatedAt: '2026-12-08T10:00:00Z' },
    lastListened: { surahId: 1, surahName: 'Al-Fatihah', ayahNumber: 3, reciterId: 7, timestampSec: 12, updatedAt: '2026-12-07T10:00:00Z' },
    routine: { planType: 'khatam_30', targetPerDay: 1, totalDays: 30, startDate: '2026-12-01', completedUnitsTotal: 4, lastCompletedDate: '2026-12-07', currentStreak: 2 },
    bookmarks: [{ id: '1:1', verseKey: '1:1', surahId: 1, ayahNumber: 1, surahName: 'Al-Fatihah', createdAt: '2026-12-07T00:00:00Z' }],
    highlights: [],
    notes: [],
    readLater: [{ id: '1:1', verseKey: '1:1', surahId: 1, ayahNumber: 1, surahName: 'Al-Fatihah', status: 'read_later', createdAt: '2026-12-07T00:00:00Z', updatedAt: '2026-12-07T00:00:00Z' }],
    routineLogs: [],
    errorReports: [],
  };

  const merged = mergeGuestAndCloudWorkspaces(baseGuest, {
    lastRead: { surahId: 1, surahName: 'Al-Fatihah', ayahNumber: 1, pageNumber: 1, juzNumber: 1, updatedAt: '2026-12-01T00:00:00Z' },
    bookmarks: [{ id: '2:255', verseKey: '2:255', surahId: 2, ayahNumber: 255, surahName: 'Al-Baqarah', createdAt: '2026-12-08T00:00:00Z' }],
    readLater: [{ id: '2:255', verseKey: '2:255', surahId: 2, ayahNumber: 255, surahName: 'Al-Baqarah', status: 'understood', createdAt: '2026-12-08T00:00:00Z', updatedAt: '2026-12-08T00:00:00Z' }],
  });

  assert.equal(merged.lastRead.surahId, 2);
  assert.equal(merged.bookmarks.length, 2);
  assert.equal(merged.readLater.length, 2);
});

test('Drive backup serialization & parser round-trip progress, bookmarks, and notes', () => {
  const sample: GuestWorkspace = {
    uiLanguage: 'en',
    theme: 'light',
    onboardingCompleted: true,
    guestBannerDismissed: false,
    analyticsOptIn: false,
    settings: {
      arabicFontSize: 30,
      translationFontSize: 16,
      lineSpacing: 1.9,
      scriptStyle: 'uthmani',
      showTranslation: true,
      showTajweed: false,
      translationId: 161,
      tafsirId: 166,
      reciterId: 7,
      readingViewMode: 'ayah',
      audioSpeed: 1,
      playTranslationAudio: false,
      dataSaverMode: true,
      streaksEnabled: false,
      reminderEnabled: false,
      reminderTime: '06:30',
    },
    lastRead: { surahId: 18, surahName: 'Al-Kahf', ayahNumber: 10, pageNumber: 294, juzNumber: 15, updatedAt: '2026-12-08T05:00:00Z' },
    lastListened: { surahId: 18, surahName: 'Al-Kahf', ayahNumber: 1, reciterId: 7, timestampSec: 0, updatedAt: '2026-12-08T05:00:00Z' },
    routine: { planType: 'khatam_30', targetPerDay: 1, totalDays: 30, startDate: '2026-12-01', completedUnitsTotal: 5, lastCompletedDate: '2026-12-08', currentStreak: 2 },
    bookmarks: [{ id: '18:10', verseKey: '18:10', surahId: 18, ayahNumber: 10, surahName: 'Al-Kahf', createdAt: '2026-12-08T05:00:00Z' }],
    highlights: [],
    notes: [{ id: '18:10', verseKey: '18:10', surahId: 18, ayahNumber: 10, text: 'Youth in the cave reflection', createdAt: '2026-12-08T05:00:00Z', updatedAt: '2026-12-08T05:00:00Z' }],
    readLater: [],
    routineLogs: [],
    errorReports: [],
  };

  const json = buildDriveBackupPayload(sample, '2026-12-08T06:00:00Z');
  const parsed = parseDriveBackupPayload(json);
  assert.ok(parsed);
  assert.equal(parsed.syncedAt, '2026-12-08T06:00:00Z');
  assert.equal(parsed.summary.bookmarksCount, 1);
  assert.equal(parsed.summary.notesCount, 1);
  assert.equal(parsed.summary.lastReadLabel, 'Al-Kahf · Ayah 10');
  assert.equal(parsed.data.settings?.dataSaverMode, true);
  assert.equal(parseDriveBackupPayload('not json'), null);
  assert.equal(parseDriveBackupPayload('{"unrelated": true}'), null);
});

test('OTP rate-limit enforces cooldown and max attempts lockout', () => {
  const now = 1_000_000;
  let state = { attempts: 0, lastSentAtMs: now - 10_000, lockedUntilMs: 0 };
  assert.equal(getOtpResendRemainingSec(state, now), 50);
  assert.equal(isOtpLocked(state, now), false);

  for (let i = 0; i < OTP_MAX_ATTEMPTS; i++) {
    state = recordOtpFailedAttempt(state, now);
  }
  assert.equal(isOtpLocked(state, now + 1000), true);
});

test('extractCrossReferencedVerseKeys extracts valid non-self Quran references only', () => {
  const sampleHtml =
    '<p>Compare with Allah says (20:111) and also 30:25 and 2:255. Invalid 115:1 or 1:99 ignored.</p>';
  const counts = { 1: 7, 2: 286, 20: 135, 30: 60 };
  const keys = extractCrossReferencedVerseKeys(sampleHtml, '2:255', counts);
  assert.deepEqual(keys, ['20:111', '30:25']);
});

test('extractQuranRefsFromHadithText matches explicit Surah:Ayah citations', () => {
  const hadithText =
    'Narrated regarding the Verse of the Throne (2:255) and Surah Al-Ikhlas (112.1) in commentary.';
  assert.deepEqual(extractQuranRefsFromHadithText(hadithText), ['2:255', '112:1']);
});

test('isWeakHadithGrade and formatHadithGradingSummary surface Daif and Sahih gradings accurately', () => {
  assert.equal(
    isWeakHadithGrade([{ name: 'Al-Albani', grade: 'Daif' }]),
    true
  );
  assert.equal(
    isWeakHadithGrade([{ name: 'Zubair Ali Zai', grade: 'Hasan' }]),
    false
  );
  assert.ok(formatHadithGradingSummary('bukhari', []).includes('Sahih'));
  assert.ok(
    formatHadithGradingSummary('tirmidhi', [{ name: 'Al-Albani', grade: 'Sahih' }]).includes('Al-Albani')
  );
});

test('formatScholarlyCitation and buildVerifiedExternalLinks include exact metadata and URLs', () => {
  const citation = formatScholarlyCitation({
    bookTitle: 'Tafsir Ibn Kathir',
    author: 'Ismail ibn Umar ibn Kathir',
    authorEra: 'd. 774 AH',
    language: 'English',
    edition: 'Darussalam Abridged',
    surahId: 2,
    ayahNumber: 255,
  });
  assert.equal(
    citation,
    'Source: Tafsir Ibn Kathir - Ismail ibn Umar ibn Kathir (d. 774 AH) - English - Darussalam Abridged - Surah 2, Ayah 255'
  );

  const links = buildVerifiedExternalLinks(2, 255);
  assert.equal(links.length, 5);
  assert.equal(links[0].url, 'https://quran.com/2/255');
  assert.equal(links[4].url, 'https://corpus.quran.com/wordbyword.jsp?chapter=2&verse=255');
});

test('resolveHadithItemReliability overrides book level with item grader and excludes fabricated/unreviewed items', () => {
  // Item-level Daif overrides book-level 3 -> becomes Level 5
  const weak = resolveHadithItemReliability(3, 'tirmidhi', [{ name: 'Al-Albani', grade: 'Daif' }]);
  assert.equal(weak.level, 5);
  assert.equal(weak.scope, 'item');
  assert.equal(weak.isWeak, true);
  assert.equal(weak.isFabricated, false);
  assert.equal(weak.graderName, 'Al-Albani');

  // Item-level Mawdu / Fabricated -> never displayed
  const fabricated = resolveHadithItemReliability(3, 'tirmidhi', [
    { name: 'Al-Albani', grade: 'Mawdu' },
  ]);
  assert.equal(fabricated.isFabricated, true);
  assert.equal(fabricated.level, null);
  assert.equal(isFabricatedHadithGrade([{ name: 'Scholar', grade: 'Fabricated' }]), true);

  // Item-level Hasan in Tirmidhi -> Level 3 with grader name
  const hasan = resolveHadithItemReliability(3, 'tirmidhi', [
    { name: 'Zubair Ali Zai', grade: 'Hasan' },
  ]);
  assert.equal(hasan.level, 3);
  assert.equal(hasan.scope, 'item');
  assert.equal(hasan.graderName, 'Zubair Ali Zai');

  // Reliability filter excludes unreviewed (null), respects 1-3 default, 4, and 5
  assert.equal(shouldDisplayForReliabilityFilter(null, 'include_level_5'), false);
  assert.equal(shouldDisplayForReliabilityFilter(4, 'levels_1_3'), false);
  assert.equal(shouldDisplayForReliabilityFilter(4, 'include_level_4'), true);
  assert.equal(shouldDisplayForReliabilityFilter(5, 'include_level_4'), false);
  assert.equal(shouldDisplayForReliabilityFilter(5, 'include_level_5'), true);

  // Dot counts: Level 1 -> 5 dots, Level 5 -> 1 dot
  assert.equal(getFilledDotsForLevel(1), 5);
  assert.equal(getFilledDotsForLevel(4), 2);
  assert.equal(getFilledDotsForLevel(5), 1);
  assert.equal(getFilledDotsForLevel(null), 0);
});

test('buildLast30DaysActivity and summarize30DayStreak track 30-day reading consistency', () => {
  const days = buildLast30DaysActivity(
    [
      { id: '2026-12-09', dateKey: '2026-12-09', unitsCompleted: 1, planType: 'khatam_30', createdAt: '' },
      { id: '2026-12-08', dateKey: '2026-12-08', unitsCompleted: 2, planType: 'khatam_30', createdAt: '' },
      { id: '2026-12-07', dateKey: '2026-12-07', unitsCompleted: 1, planType: 'khatam_30', createdAt: '' },
      { id: '2026-11-10', dateKey: '2026-11-10', unitsCompleted: 1, planType: 'khatam_30', createdAt: '' },
    ],
    '2026-12-09',
    1
  );
  assert.equal(days.length, 30);
  assert.equal(days[0].dateKey, '2026-11-10');
  assert.equal(days[29].dateKey, '2026-12-09');
  assert.equal(days[29].isToday, true);
  assert.equal(days[29].completed, true);
  assert.equal(days[28].intensity, 3);

  const summary = summarize30DayStreak(days);
  assert.equal(summary.activeDaysCount, 4);
  assert.equal(summary.totalUnits, 5);
  assert.equal(summary.bestRunIn30Days, 3);
});

test('audio playlist queue helpers support multi-surah and multi-reciter add, move, pop, remove', () => {
  let queue: AudioQueueItem[] = [];
  queue = addAudioQueueItem(queue, 2, 7, 'q1');
  queue = addAudioQueueItem(queue, 2, 3, 'q2');
  queue = addAudioQueueItem(queue, 112, 1, 'q3');
  assert.equal(queue.length, 3);
  assert.equal(queue[1].reciterId, 3);

  queue = moveAudioQueueItem(queue, 'q3', 'up');
  assert.deepEqual(queue.map((i) => i.id), ['q1', 'q3', 'q2']);

  const { next, rest } = popNextAudioQueueItem(queue);
  assert.equal(next?.id, 'q1');
  assert.equal(rest.length, 2);

  const afterRemove = removeAudioQueueItem(rest, 'q3');
  assert.deepEqual(afterRemove.map((i) => i.id), ['q2']);
});

test('getSpeechBcp47ForLanguage maps Bengali and user languages cleanly', () => {
  assert.equal(getSpeechBcp47ForLanguage('bengali'), 'bn-BD');
  assert.equal(getSpeechBcp47ForLanguage('English'), 'en-US');
  assert.equal(getSpeechBcp47ForLanguage('urdu'), 'ur-PK');
  assert.equal(getSpeechBcp47ForLanguage('indonesian'), 'id-ID');
});

test('maskContactLabel masks email and phone PII for UI display', () => {
  assert.equal(maskContactLabel('reader@example.com'), 're***@example.com');
  assert.equal(maskContactLabel('a@b.co'), 'a***@b.co');
  assert.equal(maskContactLabel('+8801712345678'), '+8••••678');
  assert.equal(maskContactLabel('123'), 'Signed-in account');
  assert.equal(maskContactLabel(''), 'Account');
});

test('cloudSyncEnabled remains opt-in by default and round-trips through Drive backup and merge', () => {
  const localOnly: GuestWorkspace = {
    uiLanguage: 'en',
    theme: 'light',
    onboardingCompleted: true,
    guestBannerDismissed: false,
    analyticsOptIn: false,
    cloudSyncEnabled: false,
    settings: {
      arabicFontSize: 30,
      translationFontSize: 16,
      lineSpacing: 1.9,
      scriptStyle: 'uthmani',
      showTranslation: true,
      showTajweed: false,
      translationId: 161,
      tafsirId: 166,
      reciterId: 7,
      readingViewMode: 'ayah',
      audioSpeed: 1,
      playTranslationAudio: false,
      dataSaverMode: false,
      streaksEnabled: false,
      reminderEnabled: false,
      reminderTime: '06:30',
    },
    lastRead: { surahId: 1, surahName: 'Al-Fatihah', ayahNumber: 1, pageNumber: 1, juzNumber: 1, updatedAt: '2026-12-08T00:00:00Z' },
    lastListened: { surahId: 1, surahName: 'Al-Fatihah', ayahNumber: 1, reciterId: 7, timestampSec: 0, updatedAt: '2026-12-08T00:00:00Z' },
    routine: { planType: 'khatam_30', targetPerDay: 1, totalDays: 30, startDate: '2026-12-01', completedUnitsTotal: 0, lastCompletedDate: null, currentStreak: 0 },
    bookmarks: [],
    highlights: [],
    notes: [],
    readLater: [],
    routineLogs: [],
    errorReports: [],
  };

  assert.equal(mergeGuestAndCloudWorkspaces(localOnly, { bookmarks: [] }).cloudSyncEnabled, false);
  assert.equal(mergeGuestAndCloudWorkspaces(localOnly, { cloudSyncEnabled: true }).cloudSyncEnabled, true);

  const parsed = parseDriveBackupPayload(buildDriveBackupPayload({ ...localOnly, cloudSyncEnabled: true }));
  assert.equal(parsed?.data.cloudSyncEnabled, true);
});

test('normalizeUiLanguage and toQuranApiLanguageCode normalize Bangla variants consistently', () => {
  assert.equal(normalizeUiLanguage('bn'), 'bn');
  assert.equal(normalizeUiLanguage('ben'), 'bn');
  assert.equal(normalizeUiLanguage('Bangla'), 'bn');
  assert.equal(normalizeUiLanguage('bn-BD'), 'bn');
  assert.equal(normalizeUiLanguage('en'), 'en');
  assert.equal(normalizeUiLanguage(undefined), 'en');
  assert.equal(toQuranApiLanguageCode('ben'), 'bn');
  assert.equal(containsBengaliScript('বিসমিল্লাহ'), true);
  assert.equal(containsBengaliScript('Bismillah'), false);
  assert.equal(isBengaliTranslationId(213), true);
  assert.equal(isBengaliTranslationId(131), false);
});

test('resolveSyncedEditionsForUiLanguage syncs Bangla and English Quran editions cleanly', () => {
  const switchedToBn = resolveSyncedEditionsForUiLanguage({
    nextLang: 'bn',
    currentTranslationId: 131,
    currentTafsirId: 169,
  });
  assert.deepEqual(switchedToBn, { translationId: 161, tafsirId: 166 });

  // Preserves another Bengali edition if user already picked one (e.g. 213)
  const keptCustomBn = resolveSyncedEditionsForUiLanguage({
    nextLang: 'bn',
    currentTranslationId: 213,
    currentTafsirId: 165,
  });
  assert.deepEqual(keptCustomBn, { translationId: 213, tafsirId: 165 });

  const switchedToEn = resolveSyncedEditionsForUiLanguage({
    nextLang: 'en',
    currentTranslationId: 161,
    currentTafsirId: 166,
  });
  assert.deepEqual(switchedToEn, { translationId: 131, tafsirId: 169 });

  const sortedForBn = sortLanguageEditionsForUi(
    [
      { id: 131, language_name: 'english', name: 'Clear Quran' },
      { id: 161, language_name: 'bengali', name: 'Taisirul Quran' },
    ],
    'bn'
  );
  assert.equal(sortedForBn[0].id, 161);
  assert.equal(formatEditionLanguageLabel('bengali', 'bn'), 'বাংলা (Bengali)');
});

test('daily reminder scheduler respects time window and once-per-day lock', () => {
  assert.equal(parseReminderMinutes('06:30'), 390);
  assert.equal(parseReminderMinutes('25:00'), null);

  const atReminder = new Date(2026, 11, 9, 6, 45, 0);
  assert.equal(
    shouldTriggerDailyReminder({
      reminderEnabled: true,
      reminderTime: '06:30',
      lastNotifiedDate: null,
      now: atReminder,
    }),
    true
  );

  assert.equal(
    shouldTriggerDailyReminder({
      reminderEnabled: true,
      reminderTime: '06:30',
      lastNotifiedDate: '2026-12-09',
      now: atReminder,
    }),
    false
  );

  const tooEarly = new Date(2026, 11, 9, 6, 10, 0);
  assert.equal(
    shouldTriggerDailyReminder({
      reminderEnabled: true,
      reminderTime: '06:30',
      lastNotifiedDate: null,
      now: tooEarly,
    }),
    false
  );
});

test('Tajweed rules catalog exposes all 14 Tajweed classes and filters by category', () => {
  assert.equal(TAJWEED_RULES.length, 14);
  assert.equal(getTajweedRuleByClass('ghunnah')?.id, 'ghunnah');
  assert.equal(getTajweedRuleByClass('madda_necessary')?.category, 'elongation');
  assert.equal(filterTajweedRules('elongation').length, 4);
  assert.equal(filterTajweedRules('all').length, 14);
});

test('audio speed options support 0.75x, 1x, 1.25x, 1.5x with normalization and cycling', () => {
  assert.deepEqual([...AUDIO_SPEED_OPTIONS], [0.75, 1, 1.25, 1.5]);
  assert.equal(normalizeAudioSpeed(undefined), 1);
  assert.equal(normalizeAudioSpeed(0.5), 0.75);
  assert.equal(normalizeAudioSpeed(1.25), 1.25);
  assert.equal(normalizeAudioSpeed(2), 1.5);
  assert.equal(getNextAudioSpeed(0.75), 1);
  assert.equal(getNextAudioSpeed(1), 1.25);
  assert.equal(getNextAudioSpeed(1.25), 1.5);
  assert.equal(getNextAudioSpeed(1.5), 0.75);
});

test('shouldShowMiniPlayer hides when dismissed or on Listen tab and shows during playback', () => {
  assert.equal(
    shouldShowMiniPlayer({
      activeTab: 'read',
      isPlaying: true,
      isLoading: false,
      ayahNumber: 1,
      surahId: 1,
      dismissed: false,
    }),
    true
  );
  assert.equal(
    shouldShowMiniPlayer({
      activeTab: 'listen',
      isPlaying: true,
      isLoading: false,
      ayahNumber: 3,
      surahId: 2,
      dismissed: false,
    }),
    false
  );
  assert.equal(
    shouldShowMiniPlayer({
      activeTab: 'home',
      isPlaying: false,
      isLoading: false,
      ayahNumber: 5,
      surahId: 2,
      dismissed: true,
    }),
    false
  );
  assert.equal(
    shouldShowMiniPlayer({
      activeTab: 'home',
      isPlaying: false,
      isLoading: false,
      ayahNumber: 1,
      surahId: 1,
      dismissed: false,
    }),
    false
  );
});
