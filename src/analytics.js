/**
 * Pure analytics and date-window helpers for StudySprint.
 * All date calculations use local calendar dates (YYYY-MM-DD) to avoid UTC shifts.
 */

export const SUBJECT_PALETTE = [
  '#4F46E5', // Indigo
  '#0EA5E9', // Sky
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#EC4899', // Pink
  '#8B5CF6', // Violet
  '#14B8A6', // Teal
  '#F97316', // Orange
];

/**
 * Formats a Date object as a local YYYY-MM-DD string.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD string into a local midnight Date, or null if invalid.
 * @param {string} dateStr
 * @returns {Date|null}
 */
export function parseLocalDate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

/**
 * Adds a signed integer number of calendar days to a YYYY-MM-DD string.
 * @param {string} dateStr
 * @param {number} deltaDays
 * @returns {string}
 */
export function addDays(dateStr, deltaDays) {
  const dt = parseLocalDate(dateStr);
  if (!dt) throw new Error(`Invalid date string: ${dateStr}`);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateString(dt);
}

/**
 * Returns the inclusive 7-day window (today + previous 6 days).
 * @param {Date} [referenceDate=new Date()]
 * @returns {{ startDate: string, endDate: string, days: string[] }}
 */
export function getLast7DaysWindow(referenceDate = new Date()) {
  const endDate = getLocalDateString(referenceDate);
  const startDate = addDays(endDate, -6);
  const days = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    days.push(addDays(endDate, offset));
  }
  return { startDate, endDate, days };
}

/**
 * Checks if a YYYY-MM-DD string falls within today + previous 6 days.
 * @param {string} dateStr
 * @param {Date} [referenceDate=new Date()]
 * @returns {boolean}
 */
export function isWithinLast7Days(dateStr, referenceDate = new Date()) {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return false;
  const { startDate, endDate } = getLast7DaysWindow(referenceDate);
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  return parsed.getTime() >= start.getTime() && parsed.getTime() <= end.getTime();
}

/**
 * Rounds a number to 1 decimal place cleanly.
 * @param {number} value
 * @returns {number}
 */
export function roundHours(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

/**
 * Returns logs belonging to the last 7 days (today + previous 6 days).
 * @param {Array<object>} logs
 * @param {Date} [referenceDate=new Date()]
 * @returns {Array<object>}
 */
export function getLast7DaysLogs(logs, referenceDate = new Date()) {
  if (!Array.isArray(logs)) return [];
  return logs.filter((log) => log && isWithinLast7Days(log.date, referenceDate));
}

/**
 * Sums total hours studied across the last 7 days (today + previous 6 days).
 * @param {Array<object>} logs
 * @param {Date} [referenceDate=new Date()]
 * @returns {number}
 */
export function getWeeklyTotalHours(logs, referenceDate = new Date()) {
  const recent = getLast7DaysLogs(logs, referenceDate);
  const sum = recent.reduce((acc, log) => {
    const hrs = Number(log.hours);
    return acc + (Number.isFinite(hrs) && hrs > 0 ? hrs : 0);
  }, 0);
  return roundHours(sum);
}

/**
 * Computes weekly goal progress metrics.
 * @param {number} totalHours
 * @param {number} goalHours
 * @returns {{ totalHours: number, goalHours: number, percent: number, rawPercent: number, remainingHours: number, isGoalMet: boolean }}
 */
export function getWeeklyGoalProgress(totalHours, goalHours) {
  const safeTotal = Math.max(0, roundHours(totalHours));
  const safeGoal = Number.isFinite(Number(goalHours)) && Number(goalHours) > 0
    ? roundHours(Number(goalHours))
    : 1;
  const rawPercent = Math.round((safeTotal / safeGoal) * 100);
  const percent = Math.min(100, Math.max(0, rawPercent));
  const remainingHours = Math.max(0, roundHours(safeGoal - safeTotal));
  return {
    totalHours: safeTotal,
    goalHours: safeGoal,
    percent,
    rawPercent,
    remainingHours,
    isGoalMet: safeTotal >= safeGoal,
  };
}

/**
 * Identifies the weakest subject based on the lowest recorded confidence rating (1–5).
 * Ties break by lower average confidence, more recent low-confidence date, fewer hours, then name.
 * @param {Array<object>} logs
 * @returns {object|null}
 */
export function getWeakestSubject(logs) {
  if (!Array.isArray(logs) || logs.length === 0) return null;

  const bySubject = new Map();

  for (const log of logs) {
    if (!log || typeof log.subject !== 'string') continue;
    const subjectName = log.subject.trim();
    const confidence = Number(log.confidence);
    if (!subjectName || !Number.isFinite(confidence) || confidence < 1 || confidence > 5) {
      continue;
    }
    const key = subjectName.toLowerCase();
    const hours = Number.isFinite(Number(log.hours)) && Number(log.hours) > 0 ? Number(log.hours) : 0;

    if (!bySubject.has(key)) {
      bySubject.set(key, {
        subject: subjectName,
        lowestConfidence: confidence,
        confidenceSum: confidence,
        sessionCount: 1,
        totalHours: hours,
        lowestLog: log,
      });
    } else {
      const entry = bySubject.get(key);
      entry.confidenceSum += confidence;
      entry.sessionCount += 1;
      entry.totalHours += hours;

      if (
        confidence < entry.lowestConfidence ||
        (confidence === entry.lowestConfidence && String(log.date || '') > String(entry.lowestLog?.date || ''))
      ) {
        entry.lowestConfidence = confidence;
        entry.lowestLog = log;
        entry.subject = subjectName;
      }
    }
  }

  if (bySubject.size === 0) return null;

  const candidates = Array.from(bySubject.values()).map((entry) => ({
    subject: entry.subject,
    lowestConfidence: entry.lowestConfidence,
    avgConfidence: Math.round((entry.confidenceSum / entry.sessionCount) * 10) / 10,
    sessionCount: entry.sessionCount,
    totalHours: roundHours(entry.totalHours),
    date: entry.lowestLog?.date || '',
    topic: entry.lowestLog?.topic || '',
  }));

  candidates.sort((a, b) => {
    if (a.lowestConfidence !== b.lowestConfidence) {
      return a.lowestConfidence - b.lowestConfidence;
    }
    if (a.avgConfidence !== b.avgConfidence) {
      return a.avgConfidence - b.avgConfidence;
    }
    if (a.date !== b.date) {
      return b.date.localeCompare(a.date);
    }
    if (a.totalHours !== b.totalHours) {
      return a.totalHours - b.totalHours;
    }
    return a.subject.localeCompare(b.subject);
  });

  return candidates[0];
}

/**
 * Deterministic color index for a subject name so colors stay stable across renders.
 * @param {string} subject
 * @param {number} [fallbackIndex=0]
 * @returns {string}
 */
export function getSubjectColor(subject, fallbackIndex = 0) {
  if (!subject) return SUBJECT_PALETTE[fallbackIndex % SUBJECT_PALETTE.length];
  let hash = 0;
  const normalized = subject.trim().toLowerCase();
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_PALETTE[hash % SUBJECT_PALETTE.length];
}

/**
 * Aggregates study time per subject for the last 7 days (today + previous 6 days).
 * @param {Array<object>} logs
 * @param {Date} [referenceDate=new Date()]
 * @returns {Array<{ subject: string, hours: number, percentage: number, sessions: number, color: string }>}
 */
export function getStudyTimeBySubject(logs, referenceDate = new Date()) {
  const recent = getLast7DaysLogs(logs, referenceDate);
  const map = new Map();

  for (const log of recent) {
    if (!log || typeof log.subject !== 'string') continue;
    const name = log.subject.trim();
    const hrs = Number(log.hours);
    if (!name || !Number.isFinite(hrs) || hrs <= 0) continue;

    const key = name.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        subject: name,
        hours: hrs,
        sessions: 1,
      });
    } else {
      const existing = map.get(key);
      existing.hours += hrs;
      existing.sessions += 1;
    }
  }

  const totalHours = Array.from(map.values()).reduce((acc, item) => acc + item.hours, 0);
  if (totalHours <= 0) return [];

  const rows = Array.from(map.values())
    .map((item) => ({
      subject: item.subject,
      hours: roundHours(item.hours),
      percentage: Math.round((item.hours / totalHours) * 100),
      sessions: item.sessions,
      color: getSubjectColor(item.subject),
    }))
    .sort((a, b) => b.hours - a.hours || a.subject.localeCompare(b.subject));

  // Avoid duplicate slice colors when subjects <= palette length
  const usedColors = new Set();
  for (const row of rows) {
    if (usedColors.has(row.color) && usedColors.size < SUBJECT_PALETTE.length) {
      const nextFree = SUBJECT_PALETTE.find((c) => !usedColors.has(c));
      if (nextFree) row.color = nextFree;
    }
    usedColors.add(row.color);
  }

  return rows;
}
