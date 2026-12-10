import {
  INITIAL_CELLS,
  MICROBES,
  ROCKS,
  ROUTES,
  QUIZ_ITEMS,
  sliderToYears,
  formatYears,
  formatDose,
  formatCells,
  evaluateAtDepth,
  simulateMission,
} from './physics.js';
import { AsteroidRenderer } from './renderer.js';
import { renderQrSvg } from './qrcode.js';

const STORAGE_KEY = 'lithopanspermia_booth_stats_v1';

const state = {
  params: {
    microbeId: 'deinococcus',
    rockId: 'basalt',
    routeId: 'mars-earth',
    diameterCm: 120,
    depthCm: 18,
    years: sliderToYears(53),
  },
  scannerMode: 'structure',
  scienceMode: false,
  missionRunning: false,
  lastMissionResult: null,
};

const els = {
  canvas: document.getElementById('asteroid-canvas'),
  stagePhaseTitle: document.getElementById('stage-phase-title'),
  stagePhaseHint: document.getElementById('stage-phase-hint'),
  stageLegend: document.getElementById('stage-legend'),

  readoutDepth: document.getElementById('readout-depth'),
  readoutTemp: document.getElementById('readout-temp'),
  readoutDose: document.getElementById('readout-dose'),
  readoutShock: document.getElementById('readout-shock'),

  microbeList: document.getElementById('microbe-list'),
  microbeTraitNote: document.getElementById('microbe-trait-note'),
  rockNote: document.getElementById('rock-note'),
  routeNote: document.getElementById('route-note'),

  sliderDiameter: document.getElementById('slider-diameter'),
  sliderDepth: document.getElementById('slider-depth'),
  sliderTime: document.getElementById('slider-time'),
  valDiameter: document.getElementById('val-diameter'),
  valDepth: document.getElementById('val-depth'),
  valTime: document.getElementById('val-time'),

  launchBtn: document.getElementById('launch-btn'),
  launchBtnText: document.getElementById('launch-btn-text'),

  survivalPercent: document.getElementById('survival-percent'),
  reportVerdictInline: document.getElementById('report-verdict-inline'),
  reportVerdictText: document.getElementById('report-verdict-text'),
  reportHint: document.getElementById('report-hint'),
  survivalChart: document.getElementById('survival-chart'),
  chartSurvivorsCount: document.getElementById('chart-survivors-count'),

  stepValEjection: document.getElementById('step-val-ejection'),
  stepBarEjection: document.getElementById('step-bar-ejection'),
  stepNoteEjection: document.getElementById('step-note-ejection'),
  stepValTransit: document.getElementById('step-val-transit'),
  stepBarTransit: document.getElementById('step-bar-transit'),
  stepNoteTransit: document.getElementById('step-note-transit'),
  stepValEntry: document.getElementById('step-val-entry'),
  stepBarEntry: document.getElementById('step-bar-entry'),
  stepNoteEntry: document.getElementById('step-note-entry'),

  scienceToggle: document.getElementById('science-mode-toggle'),
  sciencePanel: document.getElementById('science-panel'),
  scienceMetrics: document.getElementById('science-metrics'),

  statTotal: document.getElementById('stat-total'),
  statSurvived: document.getElementById('stat-survived'),
  statBestStrain: document.getElementById('stat-best-strain'),
  resetStatsBtn: document.getElementById('reset-stats-btn'),

  quizGrid: document.getElementById('quiz-grid'),

  qrDialog: document.getElementById('qr-dialog'),
  openQrBtn: document.getElementById('open-qr-btn'),
  qrSvgContainer: document.getElementById('qr-svg-container'),
  qrUrlInput: document.getElementById('qr-url-input'),
  downloadQrBtn: document.getElementById('download-qr-btn'),
};

let renderer = null;
let rafId = null;
let lastFrameTs = 0;
let animationTimerId = null;

// --- Progressive Enhancement Helpers (Modern Web Guidance) ---
function setupProgressiveControls() {
  if (!('switch' in HTMLInputElement.prototype)) {
    els.scienceToggle.classList.add('switch-fallback');
    els.scienceToggle.setAttribute('role', 'switch');
    els.scienceToggle.setAttribute('aria-checked', String(els.scienceToggle.checked));
  }

  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    els.openQrBtn.addEventListener('click', () => {
      if (!els.qrDialog.open) els.qrDialog.showModal();
    });
  }

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    els.qrDialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, els.qrDialog);
    });
    els.qrDialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, els.qrDialog)) els.qrDialog.close();
    });
  }

  els.qrDialog.addEventListener('close', () => {
    els.qrDialog.returnValue = '';
  });
}

function syncSliderVisual(slider, ariaText) {
  slider.style.setProperty('--attr-min', slider.min || 0);
  slider.style.setProperty('--attr-max', slider.max || 100);
  slider.style.setProperty('--control-value', slider.value);
  if (ariaText) {
    slider.setAttribute('aria-valuetext', ariaText);
  }
}

// --- Compact 2-Column Microbe Selector ---
function buildMicrobeList() {
  els.microbeList.innerHTML = '';
  for (const m of MICROBES) {
    const label = document.createElement('label');
    label.className = 'microbe-option';

    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'microbe';
    input.value = m.id;
    input.checked = m.id === state.params.microbeId;
    input.addEventListener('change', () => {
      state.params.microbeId = m.id;
      onParamsChanged();
    });

    const title = document.createElement('span');
    title.className = 'microbe-title';
    title.textContent = m.id === 'bacillus'
      ? 'B. subtilis (споры)'
      : m.id === 'ecoli'
        ? 'E. coli (контроль)'
        : m.shortName;

    label.append(input, title);
    els.microbeList.append(label);
  }
}

// --- Mobile Control Deck Tabs ---
function setupDeckTabs() {
  const tabInputs = document.querySelectorAll('input[name="deck-tab"]');
  const panels = document.querySelectorAll('[data-deck-panel]');

  tabInputs.forEach((input) => {
    input.addEventListener('change', () => {
      panels.forEach((panel) => {
        panel.classList.toggle('is-active-tab', panel.dataset.deckPanel === input.value);
      });
    });
  });
}

// --- Render Myth vs Fact Quiz ---
function buildQuiz() {
  els.quizGrid.innerHTML = '';
  for (const item of QUIZ_ITEMS) {
    const card = document.createElement('article');
    card.className = 'quiz-item';

    const q = document.createElement('p');
    q.className = 'quiz-question';
    q.textContent = item.question;

    const choices = document.createElement('div');
    choices.className = 'quiz-choices';

    const btnFact = document.createElement('button');
    btnFact.type = 'button';
    btnFact.className = 'quiz-choice';
    btnFact.textContent = 'Научный факт';

    const btnMyth = document.createElement('button');
    btnMyth.type = 'button';
    btnMyth.className = 'quiz-choice';
    btnMyth.textContent = 'Миф';

    const answerBox = document.createElement('p');
    answerBox.className = 'quiz-answer';
    answerBox.hidden = true;

    const reveal = (userSaidFact) => {
      const isRight = userSaidFact === item.correctAnswer;
      btnFact.disabled = true;
      btnMyth.disabled = true;

      if (item.correctAnswer) {
        btnFact.classList.add('is-correct');
        if (!userSaidFact) btnMyth.classList.add('is-wrong');
      } else {
        btnMyth.classList.add('is-correct');
        if (userSaidFact) btnFact.classList.add('is-wrong');
      }

      const prefix = isRight ? 'Верно.' : 'Не совсем.';
      answerBox.innerHTML = `<strong>${prefix}</strong> ${item.explanation}`;
      answerBox.hidden = false;
    };

    btnFact.addEventListener('click', () => reveal(true));
    btnMyth.addEventListener('click', () => reveal(false));

    choices.append(btnFact, btnMyth);
    card.append(q, choices, answerBox);
    els.quizGrid.append(card);
  }
}

// --- Stage Legend ---
function updateLegend() {
  const mode = state.scannerMode;
  if (mode === 'structure') {
    els.stageLegend.innerHTML = `
      <span class="legend-bar-wrap">Пунктир: корка оплавления</span>
      <span class="legend-bar-wrap legend-secondary">Кольцо: колония</span>
    `;
  } else if (mode === 'thermal') {
    els.stageLegend.innerHTML = `
      <span class="legend-bar-wrap">
        <span>−60 °C</span>
        <span class="legend-gradient" style="background: linear-gradient(to right, #274463, #587854, #d96b27, #fef08a)"></span>
        <span>1950 °C</span>
      </span>
    `;
  } else if (mode === 'radiation') {
    els.stageLegend.innerHTML = `
      <span class="legend-bar-wrap">
        <span>Низкая доза</span>
        <span class="legend-gradient" style="background: linear-gradient(to right, #182433, #1f709c, #38bdf8, #c084fc)"></span>
        <span>Смертельная</span>
      </span>
    `;
  } else {
    els.stageLegend.innerHTML = `
      <span class="legend-bar-wrap">
        <span>Стерильно</span>
        <span class="legend-gradient" style="background: linear-gradient(to right, #5c1f24, #854d1e, #34b56a)"></span>
        <span>Зона жизни</span>
      </span>
    `;
  }
}

// --- Sync Parameters & Instant Telemetry ---
function onParamsChanged() {
  const radiusCm = state.params.diameterCm / 2;
  els.sliderDepth.max = String(radiusCm);
  if (state.params.depthCm > radiusCm) {
    state.params.depthCm = radiusCm;
  }
  els.sliderDepth.value = String(state.params.depthCm);

  const diamStr = `${(state.params.diameterCm / 100).toFixed(2)} м`;
  const depthStr = `${state.params.depthCm.toFixed(1)} см`;
  const timeStr = formatYears(state.params.years);

  els.valDiameter.textContent = diamStr;
  els.valDepth.textContent = `${depthStr} / ${radiusCm.toFixed(0)} см`;
  els.valTime.textContent = timeStr;

  syncSliderVisual(els.sliderDiameter, diamStr);
  syncSliderVisual(els.sliderDepth, depthStr);
  syncSliderVisual(els.sliderTime, timeStr);

  const microbe = MICROBES.find((m) => m.id === state.params.microbeId) || MICROBES[0];
  const rock = ROCKS[state.params.rockId];
  const route = ROUTES[state.params.routeId];
  els.microbeTraitNote.textContent = microbe.trait;
  els.rockNote.textContent = rock.note;
  els.routeNote.textContent = route.note;

  const probe = evaluateAtDepth(state.params, state.params.depthCm);
  els.readoutDepth.textContent = depthStr;
  els.readoutTemp.textContent = probe.isAblated
    ? `${probe.route.entrySurfaceTempC} °C`
    : `${Math.round(probe.peakTempC)} °C`;
  els.readoutDose.textContent = formatDose(probe.totalDoseGy);
  els.readoutShock.textContent = `${probe.shockGPa.toFixed(1)} ГПа`;

  updateSciencePanel(probe);

  if (!state.missionRunning) {
    renderer.setState({
      params: { ...state.params },
      scannerMode: state.scannerMode,
      missionPhase: 'idle',
      phaseProgress: 0,
    });
    els.stagePhaseTitle.textContent = `${rock.name} · ${diamStr}`;
    els.stagePhaseHint.textContent = 'Тяните кольцо колонии внутрь камня или нажмите «Запустить астероид»';

    els.survivalPercent.className = 'live-verdict-title';
    els.survivalPercent.textContent = 'Параметры обновлены';
    els.reportVerdictInline.textContent = `${microbe.shortName} на глубине ${depthStr}. Нажмите «Запустить астероид».`;
    drawSurvivalChart(null);
  }
}

function updateSciencePanel(probe) {
  const rows = [
    {
      name: 'Массовая толщина защиты',
      val: `${probe.columnDensity.toFixed(1)} г/см²`,
      formula: `Σ = ρ · d = ${probe.rock.density} × ${probe.depthCm.toFixed(1)}`,
    },
    {
      name: 'Мощность дозы радиации',
      val: `${probe.totalDoseRateYr < 0.01 ? probe.totalDoseRateYr.toFixed(4) : probe.totalDoseRateYr.toFixed(2)} Гр/год`,
      formula: `SEP (${probe.sepRate.toFixed(2)}) + ГКЛ (${probe.gcrRate.toFixed(3)}) + изотопы`,
    },
    {
      name: 'Глубина тепловой диффузии',
      val: probe.route.entryDurationS > 0 ? `${probe.thermalSkinCm.toFixed(2)} см` : 'нет атмосферы',
      formula: probe.route.entryDurationS > 0
        ? `δ = √(2κτ), κ = ${(probe.rock.kappa * 1e6).toFixed(1)}×10⁻⁶ м²/с`
        : `T₀ = ${probe.route.spaceTempC} °C`,
    },
    {
      name: 'Толщина оплавления (абляция)',
      val: `${probe.ablationCm.toFixed(2)} см`,
      formula: probe.isAblated
        ? `d ≤ Δr_abl (зона сгорания)`
        : `остаточная глубина ${probe.remainingDepthCm.toFixed(1)} см`,
    },
    {
      name: 'Порог радиации D₁₀ штамма',
      val: formatDose(probe.microbe.d10Gy),
      formula: `N/N₀ = 10^(−D / D₁₀), доза ${formatDose(probe.totalDoseGy)}`,
    },
    {
      name: 'Ударное давление выброса',
      val: `${probe.shockGPa.toFixed(1)} ГПа`,
      formula: `порог штамма ${probe.microbe.shockOnsetGPa} ГПа (D₁₀ = ${probe.microbe.shockD10GPa} ГПа)`,
    },
  ];

  els.scienceMetrics.innerHTML = rows.map((r) => `
    <div class="science-metric">
      <span class="science-metric-name">${r.name}</span>
      <span class="science-metric-val">${r.val}</span>
      <span class="science-metric-formula">${r.formula}</span>
    </div>
  `).join('');
}

// --- Logarithmic Survival SVG Chart ---
function drawSurvivalChart(result, stageReached = 3) {
  const svg = els.survivalChart;
  const W = 600;
  const H = 130;
  const padL = 44;
  const padR = 24;
  const padT = 16;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xs = [
    padL,
    padL + plotW * 0.33,
    padL + plotW * 0.66,
    padL + plotW,
  ];
  const labels = ['Старт', 'Выброс', 'Космос', 'Посадка'];

  const cellsToY = (cells) => {
    const logVal = cells >= 1 ? Math.min(9, Math.log10(cells)) : 0;
    return padT + plotH * (1 - logVal / 9);
  };

  let gridHtml = '';
  for (const exp of [9, 6, 3, 0]) {
    const y = padT + plotH * (1 - exp / 9);
    const label = exp === 0 ? '1' : `10${exp === 9 ? '⁹' : exp === 6 ? '⁶' : '³'}`;
    gridHtml += `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(243,239,230,0.10)" stroke-width="1"/>
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#b2aaa0" font-size="11" font-family="Golos Text, sans-serif">${label}</text>
    `;
  }

  for (let i = 0; i < xs.length; i++) {
    gridHtml += `<text x="${xs[i]}" y="${H - 6}" text-anchor="middle" fill="#b2aaa0" font-size="11" font-family="Golos Text, sans-serif">${labels[i]}</text>`;
  }

  if (!result) {
    els.chartSurvivorsCount.textContent = 'Старт: 10⁹ клеток';
    const startY = cellsToY(INITIAL_CELLS);
    svg.innerHTML = `
      ${gridHtml}
      <line x1="${xs[0]}" y1="${startY}" x2="${xs[3]}" y2="${startY}" stroke="rgba(243,239,230,0.22)" stroke-dasharray="4 4" stroke-width="1.5"/>
      <circle cx="${xs[0]}" cy="${startY}" r="4.5" fill="#d97049"/>
    `;
    return;
  }

  const series = [
    INITIAL_CELLS,
    result.cellsAfterEjection,
    result.cellsAfterTransit,
    result.cellsAfterEntry,
  ].slice(0, stageReached + 1);

  const points = series.map((val, idx) => `${xs[idx]},${cellsToY(val)}`).join(' ');
  const lastVal = series[series.length - 1];
  const strokeColor = lastVal >= 1 ? '#4ade80' : '#f87171';

  const areaPoints = `${xs[0]},${padT + plotH} ${points} ${xs[series.length - 1]},${padT + plotH}`;
  const dotsHtml = series.map((val, idx) => {
    const dotColor = val >= 1 ? '#4ade80' : '#f87171';
    return `<circle cx="${xs[idx]}" cy="${cellsToY(val)}" r="4.5" fill="${dotColor}" stroke="#1b1917" stroke-width="2"/>`;
  }).join('');

  els.chartSurvivorsCount.textContent = `Осталось: ${formatCells(lastVal)}`;

  svg.innerHTML = `
    ${gridHtml}
    <polygon points="${areaPoints}" fill="${strokeColor}" fill-opacity="0.14"/>
    <polyline points="${points}" fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round"/>
    ${dotsHtml}
  `;
}

// --- 3-Phase Animated Simulation ---
function setStepUI(step, fraction, noteText, active = false) {
  const elStep = document.querySelector(`.stage-step[data-step="${step}"]`);
  elStep?.classList.toggle('is-active', active);

  const valEl = step === 'ejection' ? els.stepValEjection : step === 'transit' ? els.stepValTransit : els.stepValEntry;
  const barEl = step === 'ejection' ? els.stepBarEjection : step === 'transit' ? els.stepBarTransit : els.stepBarEntry;
  const noteEl = step === 'ejection' ? els.stepNoteEjection : step === 'transit' ? els.stepNoteTransit : els.stepNoteEntry;

  if (fraction === null) {
    valEl.textContent = '...';
    barEl.style.width = '0%';
    barEl.style.backgroundColor = 'var(--accent)';
  } else {
    const pct = fraction * 100;
    valEl.textContent = pct >= 1 ? `${pct.toFixed(0)}%` : (pct >= 0.01 ? `${pct.toFixed(2)}%` : (pct > 0 ? '< 0.01%' : '0%'));
    const barPct = fraction <= 1e-9 ? 0 : Math.max(4, Math.min(100, ((Math.log10(fraction) + 9) / 9) * 100));
    barEl.style.width = `${barPct}%`;
    barEl.style.backgroundColor = fraction <= 1e-9 ? 'var(--state-lethal)' : (barPct > 55 ? 'var(--state-viable)' : 'var(--state-thermal)');
  }
  if (noteText && noteEl) noteEl.textContent = noteText;
}

function launchSimulation() {
  if (state.missionRunning) return;

  const result = simulateMission(state.params);
  state.lastMissionResult = result;
  state.missionRunning = true;

  els.launchBtn.disabled = true;
  els.launchBtnText.textContent = 'Полёт идёт...';
  els.survivalPercent.className = 'live-verdict-title';
  els.survivalPercent.textContent = 'Идёт моделирование';
  els.reportVerdictInline.textContent = 'Этап 1 из 3: ударный выброс породы...';
  els.reportHint.textContent = '';

  setStepUI('ejection', null, 'Ударный импульс отрыва от планеты...', true);
  setStepUI('transit', null, 'Ожидание выхода на орбиту перелёта.');
  setStepUI('entry', null, 'Ожидание входа в атмосферу цели.');

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const totalDuration = reduced ? 120 : 3900;
  const startTime = performance.now();

  const finishMission = () => {
    state.missionRunning = false;
    els.launchBtn.disabled = false;
    els.launchBtnText.textContent = 'Запустить ещё раз';

    renderer.setState({
      missionPhase: 'done',
      phaseProgress: 1,
      lastResult: result,
    });

    setStepUI('ejection', result.sEjection, `Давление ${result.shockGPa.toFixed(1)} ГПа.`, false);
    setStepUI('transit', result.sTransit, `Доза ${formatDose(result.totalDoseGy)} за ${formatYears(state.params.years)}.`, false);
    setStepUI(
      'entry',
      result.sEntry,
      result.isAblated
        ? `Слой ${result.ablationCm.toFixed(1)} см сгорел в атмосфере.`
        : `Пик температуры на глубине: ${Math.round(result.peakTempC)} °C.`,
      false
    );

    els.stagePhaseTitle.textContent = result.verdictTitle;
    els.stagePhaseHint.textContent = result.survived
      ? 'Колония сохранила жизнеспособность до самой поверхности'
      : 'Попробуйте изменить глубину, породу или микроорганизм в пульте';

    els.survivalPercent.textContent = result.verdictTitle;
    els.survivalPercent.classList.add(result.survived ? 'is-viable' : 'is-lethal');
    els.reportVerdictInline.textContent = result.survived
      ? `Выжило ${formatCells(result.cellsAfterEntry)} из 10⁹.`
      : result.hint.replace(/^Совет:\s*/i, '');
    els.reportVerdictText.textContent = result.verdictBody;
    els.reportHint.textContent = result.hint;

    drawSurvivalChart(result, 3);
    recordBoothRun(result);
  };

  if (reduced) {
    finishMission();
    return;
  }

  let stage1Applied = false;
  let stage2Applied = false;

  const stepAnim = (now) => {
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / totalDuration);

    if (t < 0.33) {
      const p = t / 0.33;
      renderer.setState({ missionPhase: 'ejection', phaseProgress: p });
      els.stagePhaseTitle.textContent = `Этап 1 · Ударный выброс (${result.shockGPa.toFixed(1)} ГПа)`;
      els.stagePhaseHint.textContent = 'Откол породы от планеты после удара метеорита';
      drawSurvivalChart(result, 0);
    } else if (t < 0.68) {
      if (!stage1Applied) {
        stage1Applied = true;
        setStepUI('ejection', result.sEjection, `Давление ${result.shockGPa.toFixed(1)} ГПа.`, false);
        setStepUI('transit', null, `Облучение в течение ${formatYears(state.params.years)}...`, true);
        els.reportVerdictInline.textContent = `Этап 2 из 3: полёт в космосе (${formatYears(state.params.years)})...`;
        drawSurvivalChart(result, 1);
      }
      const p = (t - 0.33) / 0.35;
      renderer.setState({ missionPhase: 'transit', phaseProgress: p });
      els.stagePhaseTitle.textContent = `Этап 2 · Космос (${formatYears(state.params.years)})`;
      els.stagePhaseHint.textContent = `Накопление радиации: ${formatDose(result.totalDoseGy * p)}`;
    } else if (t < 1) {
      if (!stage2Applied) {
        stage2Applied = true;
        setStepUI('transit', result.sTransit, `Доза ${formatDose(result.totalDoseGy)}.`, false);
        setStepUI('entry', null, 'Торможение и прогрев внешней корки...', true);
        els.reportVerdictInline.textContent = result.route.id === 'earth-europa'
          ? 'Этап 3 из 3: удар о ледяную кору Европы...'
          : 'Этап 3 из 3: огненный вход в атмосферу...';
        drawSurvivalChart(result, 2);
      }
      const p = (t - 0.68) / 0.32;
      renderer.setState({ missionPhase: 'entry', phaseProgress: p });
      els.stagePhaseTitle.textContent = result.route.id === 'earth-europa'
        ? 'Этап 3 · Удар о ледяную кору Европы'
        : `Этап 3 · Вход в атмосферу (${result.route.entrySurfaceTempC} °C снаружи)`;
      els.stagePhaseHint.textContent = result.route.id === 'earth-europa'
        ? 'Без атмосферы астероид гасит скорость прямым ударом'
        : 'Сравниваем скорость тепловой волны с глубиной колонии';
    }

    if (t < 1) {
      animationTimerId = requestAnimationFrame(stepAnim);
    } else {
      finishMission();
    }
  };

  if (animationTimerId) cancelAnimationFrame(animationTimerId);
  animationTimerId = requestAnimationFrame(stepAnim);
}

// --- Local Booth Statistics ---
function loadStats() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  return { total: 0, survived: 0, strainWins: {} };
}

function saveStats(stats) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

function renderStats() {
  const stats = loadStats();
  els.statTotal.textContent = String(stats.total);
  const rate = stats.total > 0 ? Math.round((stats.survived / stats.total) * 100) : 0;
  els.statSurvived.textContent = `${rate}%`;

  const entries = Object.entries(stats.strainWins || {}).sort((a, b) => b[1] - a[1]);
  els.statBestStrain.textContent = entries.length > 0 ? entries[0][0] : 'Нет данных';
}

function recordBoothRun(result) {
  const stats = loadStats();
  stats.total += 1;
  if (result.survived) {
    stats.survived += 1;
    const key = result.microbe.shortName;
    stats.strainWins[key] = (stats.strainWins[key] || 0) + 1;
  }
  saveStats(stats);
  renderStats();
}

// --- QR Code Modal ---
function updateQrCode(urlStr) {
  const value = (urlStr || '').trim() || window.location.href;
  try {
    els.qrSvgContainer.innerHTML = renderQrSvg(value);
  } catch {
    els.qrSvgContainer.textContent = 'Сократите ссылку для генерации QR-кода';
  }
}

function setupQrModal() {
  const initialUrl = window.location.href.startsWith('http')
    ? window.location.href
    : 'https://lithopanspermia.exhibit';
  els.qrUrlInput.value = initialUrl;
  updateQrCode(initialUrl);

  els.qrUrlInput.addEventListener('input', () => {
    updateQrCode(els.qrUrlInput.value);
  });

  els.downloadQrBtn.addEventListener('click', () => {
    const svg = els.qrSvgContainer.innerHTML;
    if (!svg.startsWith('<svg')) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lithopanspermia-qr.svg';
    a.click();
    URL.revokeObjectURL(url);
  });
}

// --- Main Animation Loop ---
function startRenderLoop() {
  const tick = (ts) => {
    const dt = lastFrameTs ? Math.min(0.05, (ts - lastFrameTs) / 1000) : 0.016;
    lastFrameTs = ts;
    renderer.draw(dt);
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

// --- Bootstrap ---
function init() {
  setupProgressiveControls();
  buildMicrobeList();
  setupDeckTabs();
  buildQuiz();
  setupQrModal();
  renderStats();

  renderer = new AsteroidRenderer(els.canvas, (newDepthCm) => {
    state.params.depthCm = Math.round(newDepthCm * 2) / 2;
    onParamsChanged();
  });

  const ro = new ResizeObserver(() => renderer.resize());
  ro.observe(els.canvas);

  document.querySelectorAll('input[name="scanner-mode"]').forEach((input) => {
    input.addEventListener('change', () => {
      state.scannerMode = input.value;
      renderer.setState({ scannerMode: state.scannerMode });
      updateLegend();
    });
  });

  document.querySelectorAll('input[name="rock-type"]').forEach((input) => {
    input.addEventListener('change', () => {
      state.params.rockId = input.value;
      onParamsChanged();
    });
  });

  document.querySelectorAll('input[name="route-type"]').forEach((input) => {
    input.addEventListener('change', () => {
      state.params.routeId = input.value;
      onParamsChanged();
    });
  });

  els.sliderDiameter.addEventListener('input', () => {
    state.params.diameterCm = Number(els.sliderDiameter.value);
    onParamsChanged();
  });

  els.sliderDepth.addEventListener('input', () => {
    state.params.depthCm = Number(els.sliderDepth.value);
    onParamsChanged();
  });

  els.sliderTime.addEventListener('input', () => {
    state.params.years = sliderToYears(Number(els.sliderTime.value));
    onParamsChanged();
  });

  els.scienceToggle.addEventListener('change', () => {
    state.scienceMode = els.scienceToggle.checked;
    els.sciencePanel.hidden = !state.scienceMode;
    if (els.scienceToggle.classList.contains('switch-fallback')) {
      els.scienceToggle.setAttribute('aria-checked', String(state.scienceMode));
    }
    if (state.scienceMode) {
      els.sciencePanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });

  els.launchBtn.addEventListener('click', launchSimulation);

  els.resetStatsBtn.addEventListener('click', () => {
    saveStats({ total: 0, survived: 0, strainWins: {} });
    renderStats();
  });

  updateLegend();
  onParamsChanged();
  startRenderLoop();
}

init();
