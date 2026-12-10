/**
 * Responsive SVG Donut & Horizontal Bar charts for Study Time per Subject.
 */

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renders either a Donut chart or a Horizontal Bar chart into container.
 * @param {HTMLElement} container
 * @param {Array<{ subject: string, hours: number, percentage: number, sessions: number, color: string }>} data
 * @param {'donut'|'bar'} mode
 */
export function renderSubjectChart(container, data, mode = 'donut') {
  if (!container) return;

  if (!Array.isArray(data) || data.length === 0) {
    container.innerHTML = `
      <div class="chart-empty" role="status">
        <div class="empty-icon" aria-hidden="true">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
            <path d="M22 12A10 10 0 0 0 12 2v10z" />
          </svg>
        </div>
        <p class="empty-title">No study time recorded in the last 7 days</p>
        <p class="empty-sub">Log a study session to see your subject breakdown.</p>
      </div>
    `;
    return;
  }

  if (mode === 'bar') {
    renderBarChart(container, data);
  } else {
    renderDonutChart(container, data);
  }
}

function renderDonutChart(container, data) {
  const totalHours = Math.round(data.reduce((acc, d) => acc + d.hours, 0) * 10) / 10;
  const size = 210;
  const center = size / 2;
  const radius = 74;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;
  const gap = data.length > 1 ? 3 : 0;

  let cumulativeFraction = 0;

  const segments = data.map((item, idx) => {
    const fraction = totalHours > 0 ? item.hours / totalHours : 0;
    const rawLength = fraction * circumference;
    const dashLength = Math.max(0, rawLength - gap);
    const dashOffset = -(cumulativeFraction * circumference);
    cumulativeFraction += fraction;

    return `
      <circle
        class="donut-segment"
        data-subject-index="${idx}"
        cx="${center}"
        cy="${center}"
        r="${radius}"
        fill="transparent"
        stroke="${item.color}"
        stroke-width="${strokeWidth}"
        stroke-dasharray="${dashLength} ${circumference - dashLength}"
        stroke-dashoffset="${dashOffset}"
        stroke-linecap="butt"
        tabindex="0"
        role="button"
        aria-label="${escapeHtml(item.subject)}: ${item.hours} hours (${item.percentage}%)"
      />
    `;
  }).join('');

  const legendItems = data.map((item, idx) => `
    <button type="button" class="legend-item" data-subject-index="${idx}">
      <span class="legend-dot" style="background-color: ${item.color};"></span>
      <span class="legend-name">${escapeHtml(item.subject)}</span>
      <span class="legend-meta">
        <strong>${item.hours.toFixed(1)}h</strong>
        <span class="legend-pct">${item.percentage}%</span>
      </span>
    </button>
  `).join('');

  container.innerHTML = `
    <div class="donut-layout">
      <div class="donut-wrap">
        <svg class="donut-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="Study time per subject donut chart">
          <circle
            cx="${center}"
            cy="${center}"
            r="${radius}"
            fill="transparent"
            stroke="var(--border-subtle)"
            stroke-width="${strokeWidth}"
          />
          <g transform="rotate(-90 ${center} ${center})">
            ${segments}
          </g>
        </svg>
        <div class="donut-center" aria-live="polite">
          <span class="donut-center-value" data-donut-value>${totalHours.toFixed(1)}h</span>
          <span class="donut-center-label" data-donut-label>${data.length} ${data.length === 1 ? 'subject' : 'subjects'}</span>
        </div>
      </div>
      <div class="donut-legend" role="list">
        ${legendItems}
      </div>
    </div>
  `;

  const valueEl = container.querySelector('[data-donut-value]');
  const labelEl = container.querySelector('[data-donut-label]');
  const segmentEls = container.querySelectorAll('.donut-segment');
  const legendEls = container.querySelectorAll('.legend-item');
  let activeIndex = null;

  function setHighlight(idx) {
    activeIndex = idx;
    segmentEls.forEach((el, i) => {
      el.classList.toggle('is-active', idx === i);
      el.classList.toggle('is-dimmed', idx !== null && idx !== i);
    });
    legendEls.forEach((el, i) => {
      el.classList.toggle('is-active', idx === i);
    });

    if (idx === null || !data[idx]) {
      valueEl.textContent = `${totalHours.toFixed(1)}h`;
      labelEl.textContent = `${data.length} ${data.length === 1 ? 'subject' : 'subjects'}`;
    } else {
      const d = data[idx];
      valueEl.textContent = `${d.hours.toFixed(1)}h`;
      labelEl.textContent = d.subject;
    }
  }

  const bindInteractive = (el, idx) => {
    el.addEventListener('mouseenter', () => setHighlight(idx));
    el.addEventListener('mouseleave', () => setHighlight(null));
    el.addEventListener('focus', () => setHighlight(idx));
    el.addEventListener('blur', () => setHighlight(null));
    el.addEventListener('click', () => {
      setHighlight(activeIndex === idx ? null : idx);
    });
  };

  segmentEls.forEach((el, idx) => bindInteractive(el, idx));
  legendEls.forEach((el, idx) => bindInteractive(el, idx));
}

function renderBarChart(container, data) {
  const maxHours = Math.max(...data.map((d) => d.hours), 0.1);

  const rowsHtml = data.map((item) => {
    const widthPct = Math.max(4, Math.round((item.hours / maxHours) * 100));
    const sessionWord = item.sessions === 1 ? 'session' : 'sessions';
    return `
      <div class="bar-row" role="listitem" aria-label="${escapeHtml(item.subject)}: ${item.hours} hours (${item.percentage}%)">
        <div class="bar-row-header">
          <span class="bar-subject">
            <span class="legend-dot" style="background-color: ${item.color};"></span>
            <span class="bar-subject-name">${escapeHtml(item.subject)}</span>
          </span>
          <span class="bar-values">
            <strong>${item.hours.toFixed(1)}h</strong>
            <span class="bar-meta">${item.percentage}% · ${item.sessions} ${sessionWord}</span>
          </span>
        </div>
        <div class="bar-track" aria-hidden="true">
          <div class="bar-fill" style="width: ${widthPct}%; background-color: ${item.color};"></div>
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="bar-chart-list" role="list" aria-label="Study time per subject bar chart">
      ${rowsHtml}
    </div>
  `;
}
