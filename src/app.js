import {
  addDays,
  getLast7DaysLogs,
  getLast7DaysWindow,
  getLocalDateString,
  getStudyTimeBySubject,
  getSubjectColor,
  getWeakestSubject,
  getWeeklyGoalProgress,
  getWeeklyTotalHours,
  isWithinLast7Days,
  parseLocalDate,
  roundHours,
} from './analytics.js';
import { renderSubjectChart } from './charts.js';
import {
  addStudyLog,
  clearSampleData,
  deleteStudyLog,
  loadAppState,
  restoreSampleData,
  setChartMode,
  setWeeklyGoal,
  updateStudyLog,
} from './storage.js';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatShortDate(dateStr, referenceDate = new Date()) {
  const today = getLocalDateString(referenceDate);
  const yesterday = addDays(today, -1);
  if (dateStr === today) return 'Today';
  if (dateStr === yesterday) return 'Yesterday';
  const dt = parseLocalDate(dateStr);
  if (!dt) return dateStr;
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatWindowRange(referenceDate = new Date()) {
  const { startDate, endDate } = getLast7DaysWindow(referenceDate);
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  if (!start || !end) return 'Last 7 days';
  const opts = { month: 'short', day: 'numeric' };
  return `${start.toLocaleDateString(undefined, opts)} – ${end.toLocaleDateString(undefined, opts)}`;
}

function confidenceClass(rating) {
  if (rating <= 2) return 'conf-low';
  if (rating === 3) return 'conf-mid';
  return 'conf-high';
}

function renderConfidenceBadge(rating, labelPrefix = 'Confidence') {
  const pips = [1, 2, 3, 4, 5]
    .map((n) => `<span class="conf-pip ${n <= rating ? 'is-filled' : ''}"></span>`)
    .join('');
  return `
    <span class="confidence-badge ${confidenceClass(rating)}">
      <span>${escapeHtml(labelPrefix)}: ${rating}/5</span>
      <span class="conf-pips" aria-hidden="true">${pips}</span>
    </span>
  `;
}

let state = loadAppState();
let toastTimer = null;

// DOM references
const clearSampleBtn = document.getElementById('clear-sample-btn');
const openLogModalBtn = document.getElementById('open-log-modal-btn');
const inlineAddBtn = document.getElementById('inline-add-btn');
const windowRangeLabel = document.getElementById('window-range-label');

// Goal elements
const goalHoursReadout = document.getElementById('goal-hours-readout');
const goalPercentBadge = document.getElementById('goal-percent-badge');
const editGoalBtn = document.getElementById('edit-goal-btn');
const goalEditorForm = document.getElementById('goal-editor-form');
const goalHoursInput = document.getElementById('goal-hours-input');
const cancelGoalBtn = document.getElementById('cancel-goal-btn');
const goalProgressBar = document.getElementById('goal-progress-bar');
const goalProgressFill = document.getElementById('goal-progress-fill');
const goalStatusText = document.getElementById('goal-status-text');

// KPI elements
const total7dHoursEl = document.getElementById('total-7d-hours');
const total7dMetaEl = document.getElementById('total-7d-meta');
const weakestSubjectBody = document.getElementById('weakest-subject-body');

// Chart elements
const chartModeDonutBtn = document.getElementById('chart-mode-donut');
const chartModeBarBtn = document.getElementById('chart-mode-bar');
const subjectChartContainer = document.getElementById('subject-chart-container');

// Logs list
const logsCountSubtitle = document.getElementById('logs-count-subtitle');
const studyLogsList = document.getElementById('study-logs-list');

// Modal elements
const logModal = document.getElementById('log-modal');
const modalTitle = document.getElementById('modal-title');
const closeModalBtn = document.getElementById('close-modal-btn');
const cancelModalBtn = document.getElementById('cancel-modal-btn');
const studyLogForm = document.getElementById('study-log-form');
const logIdInput = document.getElementById('log-id-input');
const logSubjectInput = document.getElementById('log-subject-input');
const subjectSuggestionsEl = document.getElementById('subject-suggestions');
const logHoursInput = document.getElementById('log-hours-input');
const logDateInput = document.getElementById('log-date-input');
const logTopicInput = document.getElementById('log-topic-input');
const durationPresetBtns = document.querySelectorAll('.duration-presets .chip-btn');
const confidenceBtns = document.querySelectorAll('.confidence-picker .conf-btn');
const formErrorMsg = document.getElementById('form-error-msg');
const saveLogBtn = document.getElementById('save-log-btn');
const toastRegion = document.getElementById('toast-region');

let selectedConfidence = 3;

function showToast(message) {
  if (!toastRegion) return;
  toastRegion.innerHTML = `<div class="toast">${escapeHtml(message)}</div>`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastRegion.innerHTML = '';
  }, 2600);
}

function renderDashboard() {
  const now = new Date();
  const hasSampleLogs = state.logs.some((log) => log.isSample);
  clearSampleBtn.classList.toggle('hidden', !hasSampleLogs);

  windowRangeLabel.textContent = `${formatWindowRange(now)} · Last 7 days`;

  // Weekly Total & Goal Progress
  const recentLogs = getLast7DaysLogs(state.logs, now);
  const total7dHours = getWeeklyTotalHours(state.logs, now);
  const goal = getWeeklyGoalProgress(total7dHours, state.weeklyGoalHours);

  goalHoursReadout.textContent = `${goal.totalHours.toFixed(1)} / ${goal.goalHours} hrs`;
  goalPercentBadge.textContent = `${goal.rawPercent}%`;
  goalPercentBadge.classList.toggle('is-complete', goal.isGoalMet);

  goalProgressBar.setAttribute('aria-valuemax', String(goal.goalHours));
  goalProgressBar.setAttribute('aria-valuenow', String(goal.totalHours));
  goalProgressFill.style.width = `${goal.percent}%`;
  goalProgressFill.classList.toggle('is-complete', goal.isGoalMet);

  if (goal.isGoalMet) {
    const ahead = roundHours(goal.totalHours - goal.goalHours);
    goalStatusText.textContent =
      ahead > 0
        ? `Weekly goal reached! You are ${ahead.toFixed(1)} hrs ahead of target.`
        : 'Weekly goal reached! Great consistency this week.';
  } else {
    goalStatusText.textContent = `${goal.remainingHours.toFixed(1)} hrs left to reach your ${goal.goalHours}h weekly goal.`;
  }

  // Total 7-Day Hours Card
  total7dHoursEl.textContent = `${total7dHours.toFixed(1)} hrs`;
  const sessionLabel = recentLogs.length === 1 ? 'session' : 'sessions';
  const dailyAvg = roundHours(total7dHours / 7).toFixed(1);
  total7dMetaEl.textContent = `${recentLogs.length} ${sessionLabel} · ${dailyAvg}h/day avg (today + prev 6 days)`;

  // Weakest Subject Card
  const weakest = getWeakestSubject(state.logs);
  if (!weakest) {
    weakestSubjectBody.innerHTML = `
      <p class="kpi-value">—</p>
      <p class="kpi-sub">Log a session with a confidence rating (1–5) to spot weak areas.</p>
    `;
  } else {
    const topicLine = weakest.topic
      ? escapeHtml(weakest.topic)
      : `${weakest.sessionCount} ${weakest.sessionCount === 1 ? 'session' : 'sessions'} · ${weakest.totalHours.toFixed(1)}h logged`;
    weakestSubjectBody.innerHTML = `
      <p class="weakest-subject-name">${escapeHtml(weakest.subject)}</p>
      <p class="kpi-sub">${topicLine}</p>
      <div class="weakest-meta-row">
        ${renderConfidenceBadge(weakest.lowestConfidence, 'Lowest')}
        <button type="button" class="btn btn-secondary btn-sm" data-practice-subject="${escapeHtml(weakest.subject)}">
          + Review
        </button>
      </div>
    `;

    const reviewBtn = weakestSubjectBody.querySelector('[data-practice-subject]');
    if (reviewBtn) {
      reviewBtn.addEventListener('click', () => {
        openLogModal({ subject: weakest.subject });
      });
    }
  }

  // Subject Chart
  const isBar = state.chartMode === 'bar';
  chartModeDonutBtn.classList.toggle('is-active', !isBar);
  chartModeDonutBtn.setAttribute('aria-pressed', String(!isBar));
  chartModeBarBtn.classList.toggle('is-active', isBar);
  chartModeBarBtn.setAttribute('aria-pressed', String(isBar));

  const subjectData = getStudyTimeBySubject(state.logs, now);
  renderSubjectChart(subjectChartContainer, subjectData, state.chartMode);

  // Study Logs List
  renderLogsList(now);
}

function renderLogsList(referenceDate = new Date()) {
  const sorted = [...state.logs].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return String(b.id).localeCompare(String(a.id));
  });

  const count = sorted.length;
  logsCountSubtitle.textContent =
    count === 0
      ? 'No sessions recorded yet'
      : `${count} ${count === 1 ? 'session' : 'sessions'} saved in localStorage`;

  if (count === 0) {
    studyLogsList.innerHTML = `
      <div class="logs-empty">
        <div class="empty-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
        </div>
        <p class="empty-title">Your study planner is clear</p>
        <p class="empty-sub">Log a study session to track your weekly goal, subject breakdown, and confidence ratings.</p>
        <div class="empty-actions">
          <button type="button" class="btn btn-primary btn-sm" id="empty-log-btn">+ Log First Session</button>
          <button type="button" class="btn btn-secondary btn-sm" id="empty-restore-btn">Load Sample Data</button>
        </div>
      </div>
    `;
    document.getElementById('empty-log-btn')?.addEventListener('click', () => openLogModal());
    document.getElementById('empty-restore-btn')?.addEventListener('click', () => {
      state = restoreSampleData(state);
      renderDashboard();
      showToast('4 sample study logs restored');
    });
    return;
  }

  studyLogsList.innerHTML = sorted
    .map((log) => {
      const color = getSubjectColor(log.subject);
      const inWindow = isWithinLast7Days(log.date, referenceDate);
      const dateText = formatShortDate(log.date, referenceDate);
      return `
        <div class="log-item" data-log-id="${escapeHtml(log.id)}">
          <div class="log-top-row">
            <div class="log-title-wrap">
              <span class="legend-dot" style="background-color: ${color};" aria-hidden="true"></span>
              <span class="log-subject">${escapeHtml(log.subject)}</span>
              ${log.isSample ? '<span class="sample-tag">Sample</span>' : ''}
            </div>
            <span class="log-hours">${Number(log.hours).toFixed(1)}h</span>
          </div>
          ${log.topic ? `<p class="log-topic">${escapeHtml(log.topic)}</p>` : ''}
          <div class="log-bottom-row">
            <div class="log-meta-badges">
              <span class="date-chip">${escapeHtml(dateText)}${inWindow ? '' : ' · Older'}</span>
              ${renderConfidenceBadge(log.confidence)}
            </div>
            <div class="log-actions">
              <button type="button" class="btn btn-ghost btn-sm" data-edit-id="${escapeHtml(log.id)}" aria-label="Edit ${escapeHtml(log.subject)} session">
                Edit
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-delete-id="${escapeHtml(log.id)}" aria-label="Delete ${escapeHtml(log.subject)} session">
                Delete
              </button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  studyLogsList.querySelectorAll('[data-edit-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = state.logs.find((l) => l.id === btn.dataset.editId);
      if (target) openLogModal({ log: target });
    });
  });

  studyLogsList.querySelectorAll('[data-delete-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state = deleteStudyLog(state, btn.dataset.deleteId);
      renderDashboard();
      showToast('Study session removed');
    });
  });
}

// Inline Goal Editor
function openGoalEditor() {
  goalHoursInput.value = String(state.weeklyGoalHours);
  goalEditorForm.classList.remove('hidden');
  editGoalBtn.setAttribute('aria-expanded', 'true');
  goalHoursInput.focus();
  goalHoursInput.select();
}

function closeGoalEditor() {
  goalEditorForm.classList.add('hidden');
  editGoalBtn.setAttribute('aria-expanded', 'false');
}

editGoalBtn.addEventListener('click', () => {
  if (goalEditorForm.classList.contains('hidden')) {
    openGoalEditor();
  } else {
    closeGoalEditor();
  }
});

cancelGoalBtn.addEventListener('click', closeGoalEditor);

goalEditorForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const value = Number(goalHoursInput.value);
  if (!Number.isFinite(value) || value < 0.5 || value > 168) {
    showToast('Enter a weekly goal between 0.5 and 168 hours');
    goalHoursInput.focus();
    return;
  }
  state = setWeeklyGoal(state, value);
  closeGoalEditor();
  renderDashboard();
  showToast(`Weekly goal updated to ${state.weeklyGoalHours} hrs`);
});

// Clear Sample Data
clearSampleBtn.addEventListener('click', () => {
  state = clearSampleData(state);
  renderDashboard();
  showToast('Sample data cleared');
});

// Chart mode switcher
chartModeDonutBtn.addEventListener('click', () => {
  if (state.chartMode === 'donut') return;
  state = setChartMode(state, 'donut');
  renderDashboard();
});

chartModeBarBtn.addEventListener('click', () => {
  if (state.chartMode === 'bar') return;
  state = setChartMode(state, 'bar');
  renderDashboard();
});

// Log Session Modal
function setSelectedConfidence(value) {
  selectedConfidence = Number(value);
  confidenceBtns.forEach((btn) => {
    const isMatch = Number(btn.dataset.confidence) === selectedConfidence;
    btn.classList.toggle('is-selected', isMatch);
    btn.setAttribute('aria-pressed', String(isMatch));
  });
}

function syncDurationPresetHighlight() {
  const current = Number(logHoursInput.value);
  durationPresetBtns.forEach((btn) => {
    const preset = Number(btn.dataset.duration);
    btn.classList.toggle('is-active', current === preset);
  });
}

function renderSubjectSuggestions() {
  const unique = [];
  const seen = new Set();
  for (const log of state.logs) {
    const name = log.subject.trim();
    const key = name.toLowerCase();
    if (name && !seen.has(key)) {
      seen.add(key);
      unique.push(name);
    }
  }
  if (unique.length === 0) {
    subjectSuggestionsEl.innerHTML = '';
    return;
  }
  subjectSuggestionsEl.innerHTML = unique
    .slice(0, 6)
    .map((name) => `<button type="button" class="chip-btn" data-subject-chip="${escapeHtml(name)}">${escapeHtml(name)}</button>`)
    .join('');

  subjectSuggestionsEl.querySelectorAll('[data-subject-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      logSubjectInput.value = chip.dataset.subjectChip;
      logHoursInput.focus();
    });
  });
}

function openLogModal(options = {}) {
  const { log = null, subject = '' } = options;
  formErrorMsg.classList.add('hidden');
  formErrorMsg.textContent = '';

  renderSubjectSuggestions();

  if (log) {
    modalTitle.textContent = 'Edit Study Session';
    saveLogBtn.textContent = 'Update Session';
    logIdInput.value = log.id;
    logSubjectInput.value = log.subject;
    logHoursInput.value = String(log.hours);
    logDateInput.value = log.date;
    logTopicInput.value = log.topic || '';
    setSelectedConfidence(log.confidence);
  } else {
    modalTitle.textContent = 'Log Study Session';
    saveLogBtn.textContent = 'Save Session';
    logIdInput.value = '';
    logSubjectInput.value = subject;
    logHoursInput.value = '1.0';
    logDateInput.value = getLocalDateString();
    logTopicInput.value = '';
    setSelectedConfidence(subject ? 3 : 3);
  }

  syncDurationPresetHighlight();
  logModal.classList.remove('hidden');

  if (subject) {
    logHoursInput.focus();
  } else {
    logSubjectInput.focus();
  }
}

function closeLogModal() {
  logModal.classList.add('hidden');
}

openLogModalBtn.addEventListener('click', () => openLogModal());
inlineAddBtn.addEventListener('click', () => openLogModal());
closeModalBtn.addEventListener('click', closeLogModal);
cancelModalBtn.addEventListener('click', closeLogModal);

logModal.addEventListener('click', (e) => {
  if (e.target === logModal) closeLogModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!logModal.classList.contains('hidden')) closeLogModal();
    if (!goalEditorForm.classList.contains('hidden')) closeGoalEditor();
  }
});

durationPresetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    logHoursInput.value = btn.dataset.duration;
    syncDurationPresetHighlight();
  });
});

logHoursInput.addEventListener('input', syncDurationPresetHighlight);

confidenceBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    setSelectedConfidence(btn.dataset.confidence);
  });
});

studyLogForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const subject = logSubjectInput.value.trim();
  const hours = Number(logHoursInput.value);
  const date = logDateInput.value.trim();
  const topic = logTopicInput.value.trim();

  if (!subject) {
    formErrorMsg.textContent = 'Please enter a subject name.';
    formErrorMsg.classList.remove('hidden');
    logSubjectInput.focus();
    return;
  }
  if (!Number.isFinite(hours) || hours < 0.1 || hours > 24) {
    formErrorMsg.textContent = 'Duration must be between 0.1 and 24 hours.';
    formErrorMsg.classList.remove('hidden');
    logHoursInput.focus();
    return;
  }
  if (!parseLocalDate(date)) {
    formErrorMsg.textContent = 'Please select a valid date.';
    formErrorMsg.classList.remove('hidden');
    logDateInput.focus();
    return;
  }

  const editingId = logIdInput.value;
  if (editingId) {
    state = updateStudyLog(state, editingId, {
      subject,
      hours,
      date,
      topic,
      confidence: selectedConfidence,
    });
    showToast('Study session updated');
  } else {
    state = addStudyLog(state, {
      subject,
      hours,
      date,
      topic,
      confidence: selectedConfidence,
    });
    showToast('Study session logged');
  }

  closeLogModal();
  renderDashboard();
});

// Initial render
renderDashboard();
