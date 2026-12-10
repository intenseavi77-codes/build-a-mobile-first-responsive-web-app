import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addDays,
  getLast7DaysWindow,
  getLocalDateString,
  getStudyTimeBySubject,
  getWeakestSubject,
  getWeeklyGoalProgress,
  getWeeklyTotalHours,
  isWithinLast7Days,
} from '../src/analytics.js';
import {
  STORAGE_KEY,
  addStudyLog,
  clearSampleData,
  createSampleLogs,
  deleteStudyLog,
  loadAppState,
  setWeeklyGoal,
  updateStudyLog,
} from '../src/storage.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

test('7-day window includes today and previous 6 days only', () => {
  const ref = new Date(2026, 11, 10, 14, 30, 0); // Dec 10, 2026
  const { startDate, endDate, days } = getLast7DaysWindow(ref);

  assert.equal(endDate, '2026-12-10');
  assert.equal(startDate, '2026-12-04');
  assert.equal(days.length, 7);

  assert.equal(isWithinLast7Days('2026-12-10', ref), true);
  assert.equal(isWithinLast7Days('2026-12-04', ref), true);
  assert.equal(isWithinLast7Days('2026-12-03', ref), false);
  assert.equal(isWithinLast7Days('2026-12-11', ref), false);
});

test('first open seeds 4 sample logs within last 7 days and totals 7.0 hrs', () => {
  const ref = new Date(2026, 11, 10, 9, 0, 0);
  const storage = createMemoryStorage();
  const state = loadAppState(storage, ref);

  assert.equal(state.logs.length, 4);
  assert.ok(state.logs.every((l) => l.isSample === true));
  assert.ok(state.logs.every((l) => isWithinLast7Days(l.date, ref)));
  assert.equal(getWeeklyTotalHours(state.logs, ref), 7.0);
  assert.ok(storage.getItem(STORAGE_KEY));
});

test('getWeakestSubject selects lowest recorded confidence rating (1-5)', () => {
  const ref = new Date(2026, 11, 10);
  const samples = createSampleLogs(ref);
  const weakest = getWeakestSubject(samples);

  assert.ok(weakest);
  assert.equal(weakest.subject, 'Organic Chemistry');
  assert.equal(weakest.lowestConfidence, 2);

  // Adding a lower confidence log updates weakest subject
  const updated = [
    ...samples,
    {
      id: 'u1',
      subject: 'Macroeconomics',
      hours: 1.0,
      confidence: 1,
      date: getLocalDateString(ref),
      topic: 'Monetary Policy',
      isSample: false,
    },
  ];
  const nextWeakest = getWeakestSubject(updated);
  assert.equal(nextWeakest.subject, 'Macroeconomics');
  assert.equal(nextWeakest.lowestConfidence, 1);
  assert.equal(getWeakestSubject([]), null);
});

test('getWeeklyGoalProgress handles partial, exact, and exceeded goals', () => {
  const partial = getWeeklyGoalProgress(7, 12);
  assert.equal(partial.percent, 58);
  assert.equal(partial.remainingHours, 5);
  assert.equal(partial.isGoalMet, false);

  const exceeded = getWeeklyGoalProgress(15, 12);
  assert.equal(exceeded.percent, 100);
  assert.equal(exceeded.rawPercent, 125);
  assert.equal(exceeded.remainingHours, 0);
  assert.equal(exceeded.isGoalMet, true);
});

test('getStudyTimeBySubject aggregates last 7 days and assigns unique colors', () => {
  const ref = new Date(2026, 11, 10);
  const today = getLocalDateString(ref);
  const logs = [
    ...createSampleLogs(ref),
    {
      id: 'old-1',
      subject: 'History',
      hours: 5.0,
      confidence: 4,
      date: addDays(today, -10),
      isSample: false,
    },
  ];

  const rows = getStudyTimeBySubject(logs, ref);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].subject, 'Algorithms & Data Structures');
  assert.equal(rows[0].hours, 2.5);
  const colors = new Set(rows.map((r) => r.color));
  assert.equal(colors.size, 4);
});

test('clearSampleData removes sample logs, preserves user logs, and stays cleared on reload', () => {
  const ref = new Date(2026, 11, 10);
  const storage = createMemoryStorage();
  let state = loadAppState(storage, ref);

  state = addStudyLog(
    state,
    {
      subject: 'Physics',
      hours: 2.0,
      confidence: 4,
      date: getLocalDateString(ref),
      topic: 'Electromagnetism',
    },
    storage
  );
  assert.equal(state.logs.length, 5);

  state = clearSampleData(state, storage);
  assert.equal(state.logs.length, 1);
  assert.equal(state.logs[0].subject, 'Physics');
  assert.equal(state.sampleCleared, true);

  // Reloading from localStorage does not re-seed sample logs
  const reloaded = loadAppState(storage, ref);
  assert.equal(reloaded.logs.length, 1);
  assert.equal(reloaded.logs[0].subject, 'Physics');
  assert.equal(reloaded.sampleCleared, true);
});

test('goal updates, log edits, and deletions persist in storage', () => {
  const ref = new Date(2026, 11, 10);
  const storage = createMemoryStorage();
  let state = loadAppState(storage, ref);

  state = setWeeklyGoal(state, 16, storage);
  state = updateStudyLog(state, 'sample-1', { confidence: 5, hours: 3.0 }, storage);
  state = deleteStudyLog(state, 'sample-4', storage);

  const reloaded = loadAppState(storage, ref);
  assert.equal(reloaded.weeklyGoalHours, 16);
  assert.equal(reloaded.logs.length, 3);
  const edited = reloaded.logs.find((l) => l.id === 'sample-1');
  assert.equal(edited.confidence, 5);
  assert.equal(edited.hours, 3.0);
});
