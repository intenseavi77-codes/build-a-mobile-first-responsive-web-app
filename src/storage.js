/**
 * localStorage persistence and sample data lifecycle for StudySprint.
 */

import { addDays, getLocalDateString, roundHours } from './analytics.js';

export const STORAGE_KEY = 'studysprint_state_v1';
export const DEFAULT_WEEKLY_GOAL = 12;

/**
 * Generates 4 realistic fictional sample study logs within the last 7 days.
 * @param {Date} [referenceDate=new Date()]
 * @returns {Array<object>}
 */
export function createSampleLogs(referenceDate = new Date()) {
  const today = getLocalDateString(referenceDate);
  return [
    {
      id: 'sample-1',
      subject: 'Organic Chemistry',
      hours: 1.5,
      confidence: 2,
      date: today,
      topic: 'Stereochemistry & SN1/SN2 Mechanisms',
      isSample: true,
    },
    {
      id: 'sample-2',
      subject: 'Linear Algebra',
      hours: 2.0,
      confidence: 4,
      date: addDays(today, -1),
      topic: 'Eigenvalues & Diagonalization',
      isSample: true,
    },
    {
      id: 'sample-3',
      subject: 'Algorithms & Data Structures',
      hours: 2.5,
      confidence: 5,
      date: addDays(today, -3),
      topic: 'Dynamic Programming & Memoization',
      isSample: true,
    },
    {
      id: 'sample-4',
      subject: 'Macroeconomics',
      hours: 1.0,
      confidence: 3,
      date: addDays(today, -5),
      topic: 'IS-LM Model & Fiscal Policy',
      isSample: true,
    },
  ];
}

function getDefaultStorage() {
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

function sanitizeLog(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const subject = typeof raw.subject === 'string' ? raw.subject.trim() : '';
  const hours = roundHours(Number(raw.hours));
  const confidence = Math.round(Number(raw.confidence));
  const date = typeof raw.date === 'string' ? raw.date.trim() : '';

  if (!subject || !Number.isFinite(hours) || hours <= 0) return null;
  if (!Number.isFinite(confidence) || confidence < 1 || confidence > 5) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    subject,
    hours,
    confidence,
    date,
    topic: typeof raw.topic === 'string' ? raw.topic.trim() : '',
    isSample: Boolean(raw.isSample),
  };
}

/**
 * Persists state to storage.
 * @param {object} state
 * @param {Storage|null} [storage]
 * @returns {object}
 */
export function saveAppState(state, storage = getDefaultStorage()) {
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private-browsing errors gracefully
    }
  }
  return state;
}

/**
 * Loads state from storage, seeding with 4 sample logs on first open.
 * @param {Storage|null} [storage]
 * @param {Date} [referenceDate=new Date()]
 * @returns {object}
 */
export function loadAppState(storage = getDefaultStorage(), referenceDate = new Date()) {
  let raw = null;
  if (storage && typeof storage.getItem === 'function') {
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch {
      raw = null;
    }
  }

  if (!raw) {
    const initial = {
      weeklyGoalHours: DEFAULT_WEEKLY_GOAL,
      logs: createSampleLogs(referenceDate),
      sampleCleared: false,
      chartMode: 'donut',
    };
    saveAppState(initial, storage);
    return initial;
  }

  try {
    const parsed = JSON.parse(raw);
    const weeklyGoalHours =
      Number.isFinite(Number(parsed.weeklyGoalHours)) && Number(parsed.weeklyGoalHours) > 0
        ? roundHours(Number(parsed.weeklyGoalHours))
        : DEFAULT_WEEKLY_GOAL;
    const logs = Array.isArray(parsed.logs)
      ? parsed.logs.map(sanitizeLog).filter(Boolean)
      : [];
    const sampleCleared = Boolean(parsed.sampleCleared);
    const chartMode = parsed.chartMode === 'bar' ? 'bar' : 'donut';

    return {
      weeklyGoalHours,
      logs,
      sampleCleared,
      chartMode,
    };
  } catch {
    const fallback = {
      weeklyGoalHours: DEFAULT_WEEKLY_GOAL,
      logs: createSampleLogs(referenceDate),
      sampleCleared: false,
      chartMode: 'donut',
    };
    saveAppState(fallback, storage);
    return fallback;
  }
}

/**
 * Clears all pre-loaded sample logs while preserving user-added logs.
 * @param {object} state
 * @param {Storage|null} [storage]
 * @returns {object}
 */
export function clearSampleData(state, storage = getDefaultStorage()) {
  const next = {
    ...state,
    logs: state.logs.filter((log) => !log.isSample),
    sampleCleared: true,
  };
  return saveAppState(next, storage);
}

/**
 * Restores the 4 sample logs (e.g. from an empty state).
 * @param {object} state
 * @param {Storage|null} [storage]
 * @param {Date} [referenceDate=new Date()]
 * @returns {object}
 */
export function restoreSampleData(state, storage = getDefaultStorage(), referenceDate = new Date()) {
  const existingNonSample = state.logs.filter((log) => !log.isSample);
  const next = {
    ...state,
    logs: [...createSampleLogs(referenceDate), ...existingNonSample],
    sampleCleared: false,
  };
  return saveAppState(next, storage);
}

/**
 * Updates the weekly study goal in hours.
 * @param {object} state
 * @param {number} goalHours
 * @param {Storage|null} [storage]
 * @returns {object}
 */
export function setWeeklyGoal(state, goalHours, storage = getDefaultStorage()) {
  const numeric = roundHours(Number(goalHours));
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return state;
  }
  const clamped = Math.min(168, Math.max(0.5, numeric));
  const next = {
    ...state,
    weeklyGoalHours: clamped,
  };
  return saveAppState(next, storage);
}

/**
 * Updates preferred chart mode ('donut' | 'bar').
 * @param {object} state
 * @param {'donut'|'bar'} mode
 * @param {Storage|null} [storage]
 * @returns {object}
 */
export function setChartMode(state, mode, storage = getDefaultStorage()) {
  const chartMode = mode === 'bar' ? 'bar' : 'donut';
  const next = { ...state, chartMode };
  return saveAppState(next, storage);
}

/**
 * Adds a new study log entry.
 * @param {object} state
 * @param {object} input
 * @param {Storage|null} [storage]
 * @returns {object}
 */
export function addStudyLog(state, input, storage = getDefaultStorage()) {
  const sanitized = sanitizeLog({
    ...input,
    id: input.id || `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    isSample: false,
  });
  if (!sanitized) return state;

  const next = {
    ...state,
    logs: [sanitized, ...state.logs],
  };
  return saveAppState(next, storage);
}

/**
 * Updates an existing study log entry by id.
 * @param {object} state
 * @param {string} id
 * @param {object} patch
 * @param {Storage|null} [storage]
 * @returns {object}
 */
export function updateStudyLog(state, id, patch, storage = getDefaultStorage()) {
  const nextLogs = state.logs.map((log) => {
    if (log.id !== id) return log;
    const updated = sanitizeLog({
      ...log,
      ...patch,
      id: log.id,
      isSample: patch.isSample !== undefined ? patch.isSample : log.isSample,
    });
    return updated || log;
  });
  const next = { ...state, logs: nextLogs };
  return saveAppState(next, storage);
}

/**
 * Deletes a study log entry by id.
 * @param {object} state
 * @param {string} id
 * @param {Storage|null} [storage]
 * @returns {object}
 */
export function deleteStudyLog(state, id, storage = getDefaultStorage()) {
  const next = {
    ...state,
    logs: state.logs.filter((log) => log.id !== id),
  };
  return saveAppState(next, storage);
}
