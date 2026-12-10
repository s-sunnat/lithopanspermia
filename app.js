(function () {
'use strict';

// ===== physics.js =====
/**
 * Классическая физико-биологическая модель литопанспермии.
 * Основана на публикациях Mileikowsky et al. (2000), Melosh (1988),
 * Stöffler et al. (2007), Horneck et al. (2008, 2012) и экспериментах
 * STONE-5/6, EXPOSE-E/R2 и Tanpopo.
 */
const INITIAL_CELLS = 1e9; // 10^9 клеток в колонии (плотная эндолитная биоплёнка)
const MICROBES = [
  {
    id: 'deinococcus',
    name: 'Deinococcus radiodurans',
    shortName: 'D. radiodurans',
    trait: 'Рекордсмен по радиации (D₁₀ ≈ 12 кГр), но уязвим выше 85 °C',
    d10Gy: 12000,         // Доза десятикратного снижения в сухом/замороженном состоянии, Гр
    shockOnsetGPa: 12,    // Начало выраженной гибели от ударной волны, ГПа
    shockD10GPa: 5.0,     // ГПа на порядок снижения выживаемости
    tempOnsetC: 72,       // Порог быстрого термического разрушения (краткий импульс, сухие клетки), °C
    tempD10C: 11,         // °C на порядок снижения
    vacuumSurvival: 0.65, // Выживаемость при высушивании и вакууме
    uvSensitivity: 0.35,  // Показатель устойчивости к прямому солнечному УФ
    color: '#f472b6',
  },
  {
    id: 'bacillus',
    name: 'Bacillus subtilis (споры)',
    shortName: 'B. subtilis',
    trait: 'Универсал космоса: держит удар до 45 ГПа и краткий нагрев до 140 °C',
    d10Gy: 3600,
    shockOnsetGPa: 18,
    shockD10GPa: 7.4,
    tempOnsetC: 115,
    tempD10C: 16,
    vacuumSurvival: 0.85,
    uvSensitivity: 0.45,
    color: '#4ade80',
  },
  {
    id: 'chroococcidiopsis',
    name: 'Chroococcidiopsis sp.',
    shortName: 'Chroococcidiopsis',
    trait: 'Эндолит-цианобактерия из трещин скал: стойка к высушиванию и УФ',
    d10Gy: 5200,
    shockOnsetGPa: 10,
    shockD10GPa: 4.3,
    tempOnsetC: 90,
    tempD10C: 13,
    vacuumSurvival: 0.72,
    uvSensitivity: 0.55,
    color: '#2dd4bf',
  },
  {
    id: 'methanosarcina',
    name: 'Methanosarcina (архея)',
    shortName: 'Methanosarcina',
    trait: 'Анаэроб-метаноген: переносит вечную мерзлоту, вакуум и углекислоту',
    d10Gy: 2800,
    shockOnsetGPa: 9,
    shockD10GPa: 3.9,
    tempOnsetC: 75,
    tempD10C: 11,
    vacuumSurvival: 0.55,
    uvSensitivity: 0.25,
    color: '#fbbf24',
  },
  {
    id: 'ecoli',
    name: 'Escherichia coli (контроль)',
    shortName: 'E. coli',
    trait: 'Обычная земная бактерия для сравнения: быстро гибнет в космосе',
    d10Gy: 260,
    shockOnsetGPa: 3,
    shockD10GPa: 1.4,
    tempOnsetC: 54,
    tempD10C: 6.5,
    vacuumSurvival: 1e-4,
    uvSensitivity: 0.05,
    color: '#94a3b8',
  },
];
const ROCKS = {
  chondrite: {
    id: 'chondrite',
    name: 'Углеродистый хондрит',
    density: 2.2,         // г/см³
    kappa: 0.5e-6,        // температуропроводность, м²/с (отличный теплоизолятор)
    internalDoseYr: 0.0007, // Гр/год от внутренних изотопов (K-40, U-238, Th-232)
    ablationFactor: 1.35, // пористая порода обгорает глубже
    shockPenaltyGPa: 3.5, // пористое сжатие усиливает ударный нагрев
    note: 'Пористая порода с органикой и следами воды. Отличный теплоизолятор, но корка обгорает быстрее.',
    palette: {
      base: '#2b2724',
      mid: '#3b3530',
      crust: '#181513',
      vein: '#615447',
      speck: '#8a7a68',
    },
  },
  basalt: {
    id: 'basalt',
    name: 'Базальт',
    density: 2.9,
    kappa: 0.8e-6,
    internalDoseYr: 0.0009,
    ablationFactor: 1.0,
    shockPenaltyGPa: 0,
    note: 'Плотная марсианская порода с низкой теплопроводностью. Оптимальный баланс защиты от тепла и радиации.',
    palette: {
      base: '#333130',
      mid: '#464341',
      crust: '#1c1a19',
      vein: '#6a5d54',
      speck: '#92887f',
    },
  },
  iron: {
    id: 'iron',
    name: 'Железо-никель',
    density: 7.8,
    kappa: 1.2e-5,        // в 15 раз выше базальта! Тепло уходит глубоко внутрь
    internalDoseYr: 0.00004,
    ablationFactor: 0.65,
    shockPenaltyGPa: 5.0,
    note: 'Сверхплотный щит от космической радиации, но металл проводит жар в 15 раз быстрее камня.',
    palette: {
      base: '#40444b',
      mid: '#5a6069',
      crust: '#25282d',
      vein: '#8c95a3',
      speck: '#c2cbd6',
    },
  },
};
const ROUTES = {
  'mars-earth': {
    id: 'mars-earth',
    name: 'Марс → Земля',
    baseShockGPa: 9.0,    // скорость отрыва Марса ~5.0 км/с (зона откола)
    entrySurfaceTempC: 1950,
    entryDurationS: 16,
    baseAblationCm: 2.2,
    landingShockGPa: 0,
    spaceTempC: -60,
    note: 'Умеренный ударный выброс с Марса (5 км/с) и плотный огненный вход в земную атмосферу.',
  },
  'earth-mars': {
    id: 'earth-mars',
    name: 'Земля → Марс',
    baseShockGPa: 25.0,   // скорость отрыва Земли ~11.2 км/с требует мощного удара
    entrySurfaceTempC: 1120,
    entryDurationS: 9,
    baseAblationCm: 0.6,
    landingShockGPa: 2.0,
    spaceTempC: -85,
    note: 'Очень жёсткий ударный выброс с Земли (11.2 км/с), зато разрежённая атмосфера Марса почти не жжёт камень.',
  },
  'earth-europa': {
    id: 'earth-europa',
    name: 'Земля → Европа',
    baseShockGPa: 26.5,
    entrySurfaceTempC: -155,
    entryDurationS: 0,
    baseAblationCm: 0,
    landingShockGPa: 14.0, // нет атмосферы: прямой высокоскоростной удар о ледяную кору
    spaceTempC: -155,
    note: 'Дальний перелёт без атмосферного торможения: нет оплавления, но на финише ждёт удар о ледяную кору.',
  },
};

/**
 * Преобразование позиции ползунка 0..100 в годы полёта (логарифмическая шкала: 10^3 .. 2*10^7 лет).
 */
function sliderToYears(sliderValue) {
  const minLog = 3;                 // 1 000 лет
  const maxLog = Math.log10(2e7);   // 20 000 000 лет
  const t = Math.max(0, Math.min(1, sliderValue / 100));
  return Math.pow(10, minLog + t * (maxLog - minLog));
}
function formatYears(years) {
  if (years < 10000) {
    return `${(years / 1000).toFixed(1)} тыс. лет`;
  }
  if (years < 1e6) {
    return `${Math.round(years / 1000)} тыс. лет`;
  }
  return `${(years / 1e6).toFixed(1)} млн лет`;
}
function formatDose(gy) {
  if (gy < 10) return `${gy.toFixed(1)} Гр`;
  if (gy < 1000) return `${Math.round(gy)} Гр`;
  if (gy < 1e6) return `${(gy / 1000).toFixed(1)} кГр`;
  return `${(gy / 1e6).toFixed(1)} МГр`;
}
function formatCells(cells) {
  if (cells < 1) return '0 клеток';
  if (cells < 1000) return `${Math.round(cells)} клеток`;
  const exp = Math.floor(Math.log10(cells));
  const mantissa = cells / Math.pow(10, exp);
  const sup = toSuperscript(exp);
  return `${mantissa.toFixed(1)} × 10${sup} клеток`;
}

function toSuperscript(num) {
  const map = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  return String(num).split('').map((c) => map[c] || c).join('');
}

/**
 * Приближение дополнительной функции ошибок erfc(x) (Abramowitz & Stegun 7.1.26).
 */
function erfc(x) {
  if (x <= 0) return 1;
  if (x > 6) return 0;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t * (0.254829592 +
      t * (-0.284496736 +
        t * (1.421413741 +
          t * (-1.453152027 +
            t * 1.061405429))));
  return poly * Math.exp(-x * x);
}

/**
 * Вычисление физических полей и выживаемости в конкретной точке на глубине depthCm.
 */
function evaluateAtDepth(params, depthCm) {
  const microbe = MICROBES.find((m) => m.id === params.microbeId) || MICROBES[0];
  const rock = ROCKS[params.rockId] || ROCKS.basalt;
  const route = ROUTES[params.routeId] || ROUTES['mars-earth'];

  const radiusCm = params.diameterCm / 2;
  const d = Math.max(0, Math.min(radiusCm, depthCm));
  const normalizedDepth = radiusCm > 0 ? d / radiusCm : 0;

  // --- Этап 1: Ударный выброс ---
  // В зоне откола давление чуть ниже у свободной поверхности и нарастает к центру,
  // крупные монолиты испытывают чуть меньшее относительное дробление в среднем, но пиковое давление растёт с глубиной.
  const sizeMod = params.diameterCm < 30 ? 2.5 : (params.diameterCm > 250 ? 1.5 : 0);
  const shockGPa = route.baseShockGPa + rock.shockPenaltyGPa + normalizedDepth * 4.5 + sizeMod;

  let sEjection = 1;
  if (shockGPa > microbe.shockOnsetGPa) {
    const decades = (shockGPa - microbe.shockOnsetGPa) / microbe.shockD10GPa;
    sEjection = Math.pow(10, -decades);
  } else {
    // Небольшие потери даже при умеренном ударе
    sEjection = Math.max(0.25, 1 - 0.5 * (shockGPa / Math.max(1, microbe.shockOnsetGPa)));
  }

  // --- Этап 2: Космический перелёт ---
  // Массовая толщина защиты (г/см²)
  const columnDensity = rock.density * d;

  // Солнечные энергичные частицы (SEP) быстро ослабляются первыми ~15 г/см²
  const sepRate = 48 * Math.exp(-columnDensity / 4.2);

  // Галактические космические лучи (ГКЛ) с небольшим каскадным пиком и экспоненциальным спадом (Λ ≈ 160 г/см²)
  const gcrRate = 0.13 * (1 + 0.014 * columnDensity) * Math.exp(-columnDensity / 160);

  // Внутренняя радиоактивность породы
  const totalDoseRateYr = sepRate + gcrRate + rock.internalDoseYr;
  const totalDoseGy = totalDoseRateYr * params.years;

  // Прямой УФ на поверхности (< 0.25 см)
  let sUv = 1;
  if (d < 0.25) {
    const exposure = 1 - d / 0.25;
    // Несколько порядков потерь при открытом УФ
    sUv = Math.pow(10, -exposure * (1 - microbe.uvSensitivity) * 8.5);
  }

  const sRadiation = Math.pow(10, -totalDoseGy / microbe.d10Gy);
  const sTransit = microbe.vacuumSurvival * sUv * sRadiation;

  // --- Этап 3: Вход в атмосферу и посадка ---
  // Толщина оплавляемой корки (абляция)
  const ablationCm = route.baseAblationCm * rock.ablationFactor * (params.diameterCm < 35 ? 1.35 : 1.0);
  const remainingDepthCm = d - ablationCm;
  const isAblated = route.entryDurationS > 0 && remainingDepthCm <= 0;

  let peakTempC = route.spaceTempC;
  let thermalSkinCm = 0;

  if (route.entryDurationS > 0) {
    // Диффузионная глубина прогрева за время торможения в атмосфере
    thermalSkinCm = Math.sqrt(2 * rock.kappa * route.entryDurationS) * 100; // см

    if (isAblated) {
      peakTempC = route.entrySurfaceTempC;
    } else {
      const remMeters = remainingDepthCm / 100;
      const arg = remMeters / (2 * Math.sqrt(rock.kappa * route.entryDurationS));
      peakTempC = route.spaceTempC + (route.entrySurfaceTempC - route.spaceTempC) * erfc(arg);

      // Очень мелкие камни (< 25 см) прогреваются со всех сторон сильнее
      if (params.diameterCm < 25) {
        const smallBoost = (1 - params.diameterCm / 25) * 420 * Math.exp(-remainingDepthCm / Math.max(1.2, thermalSkinCm * 1.5));
        peakTempC = Math.min(route.entrySurfaceTempC, peakTempC + smallBoost);
      }
    }
  }

  let sEntry = 1;
  if (isAblated) {
    sEntry = 0;
  } else if (peakTempC > microbe.tempOnsetC) {
    const decades = (peakTempC - microbe.tempOnsetC) / microbe.tempD10C;
    sEntry = Math.pow(10, -decades);
  }

  // Вторичный удар о поверхность без атмосферы (Европа) или жёсткая посадка
  if (route.landingShockGPa > 0) {
    const landShock = route.landingShockGPa + rock.shockPenaltyGPa * 0.4;
    if (landShock > microbe.shockOnsetGPa) {
      sEntry *= Math.pow(10, -(landShock - microbe.shockOnsetGPa) / microbe.shockD10GPa);
    } else {
      sEntry *= 0.65;
    }
  }

  const totalSurvival = Math.max(0, Math.min(1, sEjection * sTransit * sEntry));
  const survivingCells = INITIAL_CELLS * totalSurvival;
  const survived = survivingCells >= 1;

  return {
    microbe,
    rock,
    route,
    depthCm: d,
    radiusCm,
    columnDensity,
    shockGPa,
    sepRate,
    gcrRate,
    totalDoseRateYr,
    totalDoseGy,
    ablationCm,
    remainingDepthCm,
    isAblated,
    thermalSkinCm,
    peakTempC,
    sEjection,
    sTransit,
    sEntry,
    totalSurvival,
    survivingCells,
    survived,
  };
}

/**
 * Полный расчёт миссии с диагностикой главного фактора гибели и советом посетителю.
 */
function simulateMission(params) {
  const res = evaluateAtDepth(params, params.depthCm);

  const cellsAfterEjection = INITIAL_CELLS * res.sEjection;
  const cellsAfterTransit = cellsAfterEjection * res.sTransit;
  const cellsAfterEntry = cellsAfterTransit * res.sEntry;

  // Определяем узкое место (где потеряно больше всего порядков)
  const lossEjection = res.sEjection > 0 ? -Math.log10(res.sEjection) : 12;
  const lossTransit = res.sTransit > 0 ? -Math.log10(res.sTransit) : 12;
  const lossEntry = res.sEntry > 0 ? -Math.log10(res.sEntry) : 15;

  let bottleneck = 'none';
  if (!res.survived) {
    if (res.isAblated || (lossEntry >= lossTransit && lossEntry >= lossEjection)) {
      bottleneck = 'entry';
    } else if (lossTransit >= lossEjection) {
      bottleneck = 'transit';
    } else {
      bottleneck = 'ejection';
    }
  }

  let verdictTitle = '';
  let verdictBody = '';
  let hint = '';

  if (res.survived) {
    const pct = res.totalSurvival * 100;
    const pctStr = pct >= 1 ? `${pct.toFixed(1)}%` : (pct >= 0.001 ? `${pct.toFixed(4)}%` : '< 0.001%');
    verdictTitle = `Жизнь доставлена (${pctStr})`;
    verdictBody = `Из 1 миллиарда клеток ${res.microbe.shortName} до поверхности дожили ${formatCells(cellsAfterEntry)}. Этого достаточно, чтобы запустить колонизацию новой планеты при наличии жидкой воды.`;
    if (res.peakTempC < 0 && res.route.entryDurationS > 0) {
      hint = `Обратите внимание: снаружи корка раскалилась до ${res.route.entrySurfaceTempC} °C, но на глубине ${res.depthCm.toFixed(1)} см температура осталась отрицательной (${Math.round(res.peakTempC)} °C).`;
    } else {
      hint = `Отличный результат. Попробуйте увеличить время полёта или уменьшить размер астероида, чтобы найти предел выживаемости.`;
    }
  } else {
    verdictTitle = 'Колония погибла';
    if (bottleneck === 'entry') {
      if (res.isAblated) {
        verdictBody = `Внешние ${res.ablationCm.toFixed(1)} см породы сгорели и оплавились в плотных слоях атмосферы вместе с колонией.`;
        hint = `Совет: спрячьте микроорганизмы глубже ${(res.ablationCm + 2.5).toFixed(0)} см или выберите маршрут к Марсу с разрежённой атмосферой.`;
      } else if (res.route.id === 'earth-europa') {
        verdictBody = `У Европы нет плотной атмосферы для торможения: колония не пережила финальный удар о ледяную кору.`;
        hint = `Совет: попробуйте споры Bacillus subtilis, они лучше остальных переносят экстремальное ударное давление.`;
      } else {
        verdictBody = `Тепловая волна при входе в атмосферу прогрела породу на глубине ${res.depthCm.toFixed(1)} см до ${Math.round(res.peakTempC)} °C, что выше порога выживания ${res.microbe.shortName}.`;
        if (res.rock.id === 'iron') {
          hint = `Совет: железо проводит тепло в 15 раз быстрее камня. Замените породу на базальт или хондрит, либо уйдите намного глубже.`;
        } else {
          hint = `Совет: увеличьте глубину залегания колонии ещё на несколько сантиметров или выберите термостойкие споры Bacillus subtilis.`;
        }
      }
    } else if (bottleneck === 'transit') {
      if (res.microbe.id === 'ecoli') {
        verdictBody = `Обычная кишечная палочка не выдерживает космический вакуум, высушивание и радиацию (доза ${formatDose(res.totalDoseGy)}).`;
        hint = `Совет: переключитесь на экстремофилов вроде Deinococcus radiodurans или спор Bacillus subtilis.`;
      } else if (res.depthCm < 0.3) {
        verdictBody = `У самой поверхности колонию стерилизовали прямой солнечный ультрафиолет и потоки солнечных частиц.`;
        hint = `Совет: даже 1 см породы полностью блокирует ультрафиолет, а 15–30 см резко снижают дозу радиации.`;
      } else {
        verdictBody = `За ${formatYears(params.years)} полёта колония накопила смертельную дозу космической радиации (${formatDose(res.totalDoseGy)}).`;
        hint = `Совет: увеличьте диаметр астероида и глубину залегания для экранирования ГКЛ, сократите время перелёта или выберите Deinococcus radiodurans.`;
      }
    } else {
      verdictBody = `Колония погибла ещё на старте: ударное давление выброса (${res.shockGPa.toFixed(1)} ГПа) разрушило клетки ${res.microbe.shortName}.`;
      hint = `Совет: выброс с Марса требует вдвое меньшей скорости и давления, чем с Земли. Либо выберите споры Bacillus subtilis.`;
    }
  }

  return {
    ...res,
    cellsAfterEjection,
    cellsAfterTransit,
    cellsAfterEntry,
    bottleneck,
    verdictTitle,
    verdictBody,
    hint,
  };
}
const QUIZ_ITEMS = [
  {
    id: 'q-cold-inside',
    question: 'Внутри метеорита, раскалённого до 2000 °C при падении на Землю, может сохраняться отрицательная температура.',
    correctAnswer: true,
    explanation: 'Каменная порода плохо проводит тепло, а пролёт сквозь атмосферу длится всего 10–20 секунд. Оплавляется лишь корка толщиной 1–3 см, а ядро сохраняет космический холод.',
  },
  {
    id: 'q-iron-shield',
    question: 'Железный метеорит всегда защищает микроорганизмы лучше каменного.',
    correctAnswer: false,
    explanation: 'Железо действительно лучше экранирует космическую радиацию за счёт высокой плотности, но оно проводит тепло в 15 раз быстрее базальта и сильнее прогревается в атмосфере.',
  },
  {
    id: 'q-iss-survival',
    question: 'Земные бактерии уже выживали больше года на внешней стороне МКС в открытом вакууме.',
    correctAnswer: true,
    explanation: 'В экспериментах EXPOSE и Tanpopo на МКС споры Bacillus subtilis и агрегаты Deinococcus radiodurans выжили после 1.5–3 лет в вакууме при минимальной защите от УФ.',
  },
];

// ===== qrcode.js =====
/**
 * Минималистичный автономный генератор QR-кодов (ISO/IEC 18004, Byte mode, EC Level L, Version 1–10).
 * Работает полностью офлайн без внешних библиотек и возвращает готовый векторный SVG.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGalois() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

// Version 1..10 specs for EC Level L: [totalDataCodewords, ecPerBlock, blocksGroup1, dataPerBlock1, blocksGroup2, dataPerBlock2, alignCoords]
const VERSION_SPECS = [
  null,
  [19, 7, 1, 19, 0, 0, []],
  [34, 10, 1, 34, 0, 0, [6, 18]],
  [55, 15, 1, 55, 0, 0, [6, 22]],
  [80, 20, 1, 80, 0, 0, [6, 26]],
  [108, 26, 1, 108, 0, 0, [6, 30]],
  [136, 18, 2, 68, 0, 0, [6, 34]],
  [156, 20, 2, 78, 0, 0, [6, 22, 38]],
  [194, 24, 2, 97, 0, 0, [6, 24, 42]],
  [232, 30, 2, 116, 0, 0, [6, 26, 46]],
  [274, 18, 2, 68, 2, 69, [6, 28, 50]],
];

const VERSION_INFO_BITS = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
  10: 0x0a4d3,
};

function encodeBytes(text) {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  for (; version <= 10; version++) {
    const capacity = VERSION_SPECS[version][0];
    const headerBits = 4 + (version <= 9 ? 8 : 16);
    if (Math.ceil((headerBits + bytes.length * 8) / 8) <= capacity) break;
  }
  if (version > 10) {
    throw new Error('URL слишком длинный для компактного QR-кода');
  }

  const [totalData, ecPerBlock, b1, d1, b2, d2] = VERSION_SPECS[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalData * 8;
  const term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const padBytes = [0xec, 0x11];
  let p = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[p++ % 2], 8);
  }

  const codewords = new Uint8Array(totalData);
  for (let i = 0; i < totalData; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    codewords[i] = v;
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < b1; i++) {
    const blk = codewords.slice(offset, offset + d1);
    offset += d1;
    dataBlocks.push(blk);
    ecBlocks.push(rsEncode(blk, ecPerBlock));
  }
  for (let i = 0; i < b2; i++) {
    const blk = codewords.slice(offset, offset + d2);
    offset += d2;
    dataBlocks.push(blk);
    ecBlocks.push(rsEncode(blk, ecPerBlock));
  }

  const interleaved = [];
  const maxDataLen = Math.max(d1, d2);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) interleaved.push(blk[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const blk of ecBlocks) interleaved.push(blk[i]);
  }

  return { version, codewords: interleaved };
}

function buildMatrix(version, codewords) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

  const setFn = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = dark ? 1 : 0;
    isFunction[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (cr, cc) => {
    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        const dark = dist !== 2 && dist !== 4;
        setFn(cr + dr, cc + dc, dark);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(3, size - 4);
  drawFinder(size - 4, 3);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const align = VERSION_SPECS[version][6];
  for (const r of align) {
    for (const c of align) {
      if (isFunction[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info areas + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFn(8, i, false);
      setFn(i, 8, false);
    }
  }
  for (let i = size - 8; i < size; i++) {
    setFn(8, i, false);
    setFn(i, 8, false);
  }
  setFn(size - 8, 8, true);

  // Version info for >= 7
  if (version >= 7) {
    const vBits = VERSION_INFO_BITS[version];
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vBits >>> i) & 1);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  // Place data bits zig-zag
  const allBits = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >>> i) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!isFunction[row][c]) {
          modules[row][c] = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
        }
      }
    }
    upward = !upward;
  }

  // Apply mask 0: (row + col) % 2 === 0 (simple, reliable, fast)
  const maskId = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunction[r][c] && (r + c) % 2 === 0) {
        modules[r][c] ^= 1;
      }
    }
  }

  // Format information for EC Level L (01) + Mask 0 (000) -> 01000
  const data5 = (0b01 << 3) | maskId;
  let rem = data5;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const fmtBits = ((data5 << 10) | rem) ^ 0x5412;

  for (let i = 0; i <= 5; i++) modules[8][i] = (fmtBits >>> (14 - i)) & 1;
  modules[8][7] = (fmtBits >>> 8) & 1;
  modules[8][8] = (fmtBits >>> 7) & 1;
  modules[7][8] = (fmtBits >>> 6) & 1;
  for (let i = 0; i <= 5; i++) modules[5 - i][8] = (fmtBits >>> (5 - i)) & 1;

  for (let i = 0; i <= 6; i++) modules[size - 1 - i][8] = (fmtBits >>> (14 - i)) & 1;
  for (let i = 0; i <= 7; i++) modules[8][size - 8 + i] = (fmtBits >>> (7 - i)) & 1;

  return { size, modules };
}
function renderQrSvg(text) {
  const safeText = (text || 'https://example.com').trim();
  const { version, codewords } = encodeBytes(safeText);
  const { size, modules } = buildMatrix(version, codewords);
  const quiet = 3;
  const viewSize = size + quiet * 2;

  let path = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        path += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges"><rect width="${viewSize}" height="${viewSize}" fill="#f3efe6"/><path d="${path}" fill="#131211"/></svg>`;
}

// ===== renderer.js =====
/**
 * Интерактивный HiDPI-рендерер разреза астероида с тепловой, радиационной
 * и биологической картами, а также анимацией 3 фаз миссии.
 */
class AsteroidRenderer {
  constructor(canvas, onDepthDrag) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onDepthDrag = onDepthDrag;

    this.width = 640;
    this.height = 420;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.params = null;
    this.scannerMode = 'structure';
    this.missionPhase = 'idle'; // 'idle' | 'ejection' | 'transit' | 'entry' | 'done'
    this.phaseProgress = 0;     // 0..1 within current phase
    this.lastResult = null;

    this.dragging = false;
    this.hoverDepthCm = null;
    this.animTime = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Детерминированные звёзды, зерно породы и частицы
    this.stars = this._createStars(90);
    this.grains = this._createGrains(240);
    this.rays = this._createCosmicRays(26);
    this.sparks = this._createSparks(42);
    this.outlineAngles = this._createRockOutline(72);

    this._bindEvents();
    this.resize();
  }

  _seeded(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  _createStars(count) {
    const rnd = this._seeded(4217);
    return Array.from({ length: count }, () => ({
      x: rnd(),
      y: rnd(),
      r: 0.6 + rnd() * 1.3,
      a: 0.2 + rnd() * 0.65,
      speed: 0.3 + rnd() * 0.9,
    }));
  }

  _createGrains(count) {
    const rnd = this._seeded(9913);
    return Array.from({ length: count }, () => {
      const a = rnd() * Math.PI * 2;
      const dist = Math.sqrt(rnd()) * 0.94;
      return {
        angle: a,
        dist,
        size: 1.2 + rnd() * 3.2,
        tone: rnd(),
      };
    });
  }

  _createCosmicRays(count) {
    const rnd = this._seeded(3109);
    return Array.from({ length: count }, () => ({
      angle: rnd() * Math.PI * 2,
      phase: rnd(),
      speed: 0.45 + rnd() * 0.75,
      penetration: 0.12 + rnd() * 0.68,
    }));
  }

  _createSparks(count) {
    const rnd = this._seeded(7753);
    return Array.from({ length: count }, () => ({
      angle: -Math.PI * 0.75 + rnd() * Math.PI * 1.5,
      offset: rnd(),
      speed: 0.6 + rnd() * 1.2,
      size: 1.2 + rnd() * 2.4,
    }));
  }

  _createRockOutline(steps) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      // Естественный неровный контур метеорита без острых пиков
      const wobble =
        1 +
        0.045 * Math.sin(a * 3 + 0.5) +
        0.032 * Math.cos(a * 5 - 1.1) +
        0.018 * Math.sin(a * 8 + 2.2) +
        0.012 * Math.cos(a * 11);
      pts.push({ angle: a, factor: wobble });
    }
    return pts;
  }

  _bindEvents() {
    const getDepthFromEvent = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const { cx, cy, drawRadius } = this._getGeometry();
      const dx = x - cx;
      const dy = y - cy;
      const distPx = Math.hypot(dx, dy);
      if (distPx > drawRadius * 1.18) return null;
      const normFromSurface = Math.max(0, Math.min(1, 1 - distPx / drawRadius));
      const maxDepth = this.params ? this.params.diameterCm / 2 : 60;
      return normFromSurface * maxDepth;
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.missionPhase !== 'idle' && this.missionPhase !== 'done') return;
      const depth = getDepthFromEvent(e);
      if (depth === null) return;
      this.dragging = true;
      this.canvas.setPointerCapture(e.pointerId);
      this.onDepthDrag?.(depth);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const depth = getDepthFromEvent(e);
      if (depth !== null) {
        this.onDepthDrag?.(depth);
      }
    });

    const endDrag = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
  }

  resize() {
    const container = this.canvas.parentElement || this.canvas;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const newW = Math.round(rect.width);
    const newH = Math.round(rect.height);
    const newDpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.round(newW * newDpr);
    const pxH = Math.round(newH * newDpr);
    if (this.canvas.width === pxW && this.canvas.height === pxH) return;
    this.width = newW;
    this.height = newH;
    this.dpr = newDpr;
    this.canvas.width = pxW;
    this.canvas.height = pxH;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.draw();
  }

  setState({ params, scannerMode, missionPhase, phaseProgress, lastResult }) {
    if (params) this.params = params;
    if (scannerMode) this.scannerMode = scannerMode;
    if (missionPhase) this.missionPhase = missionPhase;
    if (typeof phaseProgress === 'number') this.phaseProgress = phaseProgress;
    if (lastResult !== undefined) this.lastResult = lastResult;
  }

  _getGeometry() {
    const cx = this.width * 0.5;
    const cy = this.height * 0.53;
    const minDim = Math.min(this.width, this.height);
    // Визуальный масштаб от 0.28 до 0.39 от меньшей стороны, чтобы было видно изменение диаметра
    const dNorm = this.params ? (this.params.diameterCm - 10) / 390 : 0.3;
    const drawRadius = minDim * (0.275 + dNorm * 0.115);
    return { cx, cy, drawRadius };
  }

  _traceRockPath(ctx, cx, cy, radius) {
    ctx.beginPath();
    this.outlineAngles.forEach((pt, idx) => {
      const r = radius * pt.factor;
      const x = cx + Math.cos(pt.angle) * r;
      const y = cy + Math.sin(pt.angle) * r;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }

  _tempToColor(tempC) {
    if (tempC < -20) return '#274463';
    if (tempC < 20) return '#2f5f73';
    if (tempC < 80) return '#587854';
    if (tempC < 160) return '#b4782c';
    if (tempC < 450) return '#d96b27';
    if (tempC < 1000) return '#f59e0b';
    return '#fef08a';
  }

  _doseToColor(doseGy, d10Gy) {
    const ratio = doseGy / Math.max(1, d10Gy);
    if (ratio < 0.25) return '#182433';
    if (ratio < 1.2) return '#1d4563';
    if (ratio < 3.5) return '#1f709c';
    if (ratio < 7.0) return '#38bdf8';
    return '#c084fc';
  }

  _survivalToColor(res) {
    if (res.isAblated || res.survivingCells < 1) return '#5c1f24';
    const logSurv = Math.log10(Math.max(1, res.survivingCells)) / 9; // 0..1
    if (logSurv < 0.3) return '#854d1e';
    if (logSurv < 0.65) return '#2a7b4f';
    return '#34b56a';
  }

  draw(dt = 0) {
    if (!this.params) return;
    this.animTime += dt;

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    const rock = ROCKS[this.params.rockId] || ROCKS.basalt;
    let { cx, cy, drawRadius } = this._getGeometry();

    // Микро-тряска во время ударного выброса или плотного входа в атмосферу
    if (!this.reducedMotion && (this.missionPhase === 'ejection' || this.missionPhase === 'entry')) {
      const intensity = this.missionPhase === 'ejection'
        ? (1 - this.phaseProgress) * 5.5
        : Math.sin(this.phaseProgress * Math.PI) * 3.0;
      cx += Math.sin(this.animTime * 48) * intensity;
      cy += Math.cos(this.animTime * 53) * intensity * 0.7;
    }

    // 1. Звёздное небо (в фазе перелёта звёзды вытягиваются в треки)
    this._drawStarfield(ctx, w, h);

    // 2. Атмосферная плазменная ударная дуга (фаза входа)
    if (this.missionPhase === 'entry' && this.params.routeId !== 'earth-europa') {
      this._drawEntryPlasma(ctx, cx, cy, drawRadius);
    }

    // 3. Тело и разрез астероида
    ctx.save();
    this._traceRockPath(ctx, cx, cy, drawRadius);
    ctx.clip();

    const activeOverlay = this._resolveVisualOverlay();
    if (activeOverlay === 'structure') {
      this._drawMineralCrossSection(ctx, cx, cy, drawRadius, rock);
    } else {
      this._drawHeatmapCrossSection(ctx, cx, cy, drawRadius, activeOverlay);
    }

    // Внутренние микротрещины породы (текстура поверх слоя)
    this._drawFractures(ctx, cx, cy, drawRadius, rock, activeOverlay !== 'structure');

    // Граница оплавления (корка абляции)
    const radiusCm = this.params.diameterCm / 2;
    const surfaceEval = evaluateAtDepth(this.params, 0);
    if (surfaceEval.ablationCm > 0) {
      const ablRatio = Math.min(0.95, surfaceEval.ablationCm / radiusCm);
      const innerAblRadius = drawRadius * (1 - ablRatio);

      // Подсветка раскалённой корки в фазе входа
      if (this.missionPhase === 'entry') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, drawRadius * 1.06, 0, Math.PI * 2);
        ctx.arc(cx, cy, Math.max(2, innerAblRadius), 0, Math.PI * 2, true);
        const heatAlpha = 0.25 + 0.5 * Math.sin(this.phaseProgress * Math.PI);
        ctx.fillStyle = `rgba(245, 158, 11, ${heatAlpha})`;
        ctx.fill('evenodd');
        ctx.restore();
      }

      // Пунктирная линия глубины оплавления
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.arc(cx, cy, Math.max(4, innerAblRadius), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();
    }

    // Ударная волна (фаза выброса)
    if (this.missionPhase === 'ejection') {
      const waveR = this.phaseProgress * drawRadius * 2.2;
      const originX = cx - drawRadius * 0.9;
      const originY = cy + drawRadius * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(originX, originY, waveR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 112, 73, ${Math.max(0, 1 - this.phaseProgress) * 0.95})`;
      ctx.lineWidth = 10 * (1 - this.phaseProgress * 0.6);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Внешний рельефный контур астероида
    ctx.save();
    this._traceRockPath(ctx, cx, cy, drawRadius);
    ctx.lineWidth = this.missionPhase === 'entry' && this.params.routeId !== 'earth-europa' ? 3 : 2;
    ctx.strokeStyle = this.missionPhase === 'entry' && this.params.routeId !== 'earth-europa'
      ? '#fbbf24'
      : 'rgba(243, 239, 230, 0.28)';
    ctx.stroke();
    ctx.restore();

    // 4. Потоки космических лучей в фазе перелёта или при сканере радиации
    if (this.missionPhase === 'transit' || this.scannerMode === 'radiation') {
      this._drawCosmicRays(ctx, cx, cy, drawRadius, rock);
    }

    // 5. Интерактивная линейка глубины и колония микроорганизмов
    this._drawColonyMarker(ctx, cx, cy, drawRadius);
  }

  _resolveVisualOverlay() {
    if (this.missionPhase === 'entry' && this.params.routeId !== 'earth-europa') {
      return 'thermal';
    }
    if (this.missionPhase === 'transit') {
      return 'radiation';
    }
    return this.scannerMode;
  }

  _drawStarfield(ctx, w, h) {
    const isTransit = this.missionPhase === 'transit' && !this.reducedMotion;
    ctx.save();
    for (const s of this.stars) {
      const px = isTransit
        ? ((s.x * w - this.animTime * 95 * s.speed) % w + w) % w
        : s.x * w;
      const py = s.y * h;
      ctx.fillStyle = `rgba(243, 239, 230, ${s.a * 0.55})`;
      if (isTransit) {
        ctx.fillRect(px, py, 6 * s.speed, s.r);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawMineralCrossSection(ctx, cx, cy, drawRadius, rock) {
    const grad = ctx.createRadialGradient(
      cx - drawRadius * 0.2,
      cy - drawRadius * 0.2,
      drawRadius * 0.08,
      cx,
      cy,
      drawRadius * 1.05
    );
    grad.addColorStop(0, rock.palette.mid);
    grad.addColorStop(0.76, rock.palette.base);
    grad.addColorStop(1, rock.palette.crust);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - drawRadius * 1.15, cy - drawRadius * 1.15, drawRadius * 2.3, drawRadius * 2.3);

    // Концентрические слои разреза
    ctx.strokeStyle = 'rgba(243, 239, 230, 0.06)';
    ctx.lineWidth = 1;
    for (const frac of [0.35, 0.65, 0.88]) {
      ctx.beginPath();
      ctx.arc(cx, cy, drawRadius * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Минеральное зерно / хондры / кристаллические включения
    for (const g of this.grains) {
      const gx = cx + Math.cos(g.angle) * g.dist * drawRadius;
      const gy = cy + Math.sin(g.angle) * g.dist * drawRadius;
      ctx.fillStyle = g.tone > 0.62 ? rock.palette.speck : rock.palette.vein;
      ctx.globalAlpha = rock.id === 'iron' ? 0.22 : 0.28;
      ctx.beginPath();
      if (rock.id === 'iron') {
        ctx.rect(gx, gy, g.size * 2.2, g.size * 0.7);
      } else {
        ctx.arc(gx, gy, g.size, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawHeatmapCrossSection(ctx, cx, cy, drawRadius, mode) {
    const radiusCm = this.params.diameterCm / 2;
    const rings = 72;

    // Внешний фон (горячая/облучённая корка под неровными выступами контура)
    const outerSample = evaluateAtDepth(this.params, 0);
    let outerColor = '#222';
    if (mode === 'thermal') outerColor = this._tempToColor(outerSample.peakTempC);
    else if (mode === 'radiation') outerColor = this._doseToColor(outerSample.totalDoseGy, outerSample.microbe.d10Gy);
    else if (mode === 'survival') outerColor = this._survivalToColor(outerSample);

    ctx.fillStyle = outerColor;
    ctx.fillRect(cx - drawRadius * 1.15, cy - drawRadius * 1.15, drawRadius * 2.3, drawRadius * 2.3);

    // Рисуем концентрические кольца от поверхности (drawRadius) к центру (0)
    for (let i = 0; i < rings; i++) {
      const fracFromSurface = i / rings; // 0 у поверхности, 1 в центре
      const ringRadius = drawRadius * (1 - fracFromSurface);
      const depthCm = fracFromSurface * radiusCm;
      const sample = evaluateAtDepth(this.params, depthCm);

      let color = '#222';
      if (mode === 'thermal') {
        color = this._tempToColor(sample.peakTempC);
      } else if (mode === 'radiation') {
        color = this._doseToColor(sample.totalDoseGy, sample.microbe.d10Gy);
      } else if (mode === 'survival') {
        color = this._survivalToColor(sample);
      }

      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, ringRadius), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  _drawFractures(ctx, cx, cy, drawRadius, rock, subtle) {
    ctx.save();
    ctx.strokeStyle = subtle ? 'rgba(19, 18, 17, 0.28)' : 'rgba(19, 18, 17, 0.42)';
    ctx.lineWidth = 1.25;
    const angles = [0.4, 1.9, 3.3, 4.9, 5.7];
    for (const a of angles) {
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * drawRadius * 0.15, cy + Math.sin(a) * drawRadius * 0.15);
      ctx.lineTo(cx + Math.cos(a + 0.12) * drawRadius * 0.55, cy + Math.sin(a + 0.12) * drawRadius * 0.55);
      ctx.lineTo(cx + Math.cos(a - 0.05) * drawRadius * 0.92, cy + Math.sin(a - 0.05) * drawRadius * 0.92);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawCosmicRays(ctx, cx, cy, drawRadius, rock) {
    ctx.save();
    const densityShield = Math.min(0.85, rock.density / 9.0);
    for (const ray of this.rays) {
      const p = this.reducedMotion ? 0.5 : (ray.phase + this.animTime * ray.speed) % 1;
      const outerR = drawRadius * 1.65;
      // Чем плотнее порода, тем меньше проникают частицы
      const stopR = drawRadius * (1 - ray.penetration * (1 - densityShield * 0.65));
      const headR = outerR - p * (outerR - stopR);
      const tailR = Math.min(outerR, headR + 24);

      const x1 = cx + Math.cos(ray.angle) * tailR;
      const y1 = cy + Math.sin(ray.angle) * tailR;
      const x2 = cx + Math.cos(ray.angle) * headR;
      const y2 = cy + Math.sin(ray.angle) * headR;

      const alpha = this.missionPhase === 'transit' ? 0.72 : 0.34;
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * (1 - p * 0.45)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawEntryPlasma(ctx, cx, cy, drawRadius) {
    ctx.save();
    // Плазменный ореол вокруг камня
    const glow = ctx.createRadialGradient(
      cx - drawRadius * 0.25,
      cy,
      drawRadius * 0.85,
      cx,
      cy,
      drawRadius * 1.55
    );
    glow.addColorStop(0, 'rgba(251, 191, 36, 0.48)');
    glow.addColorStop(0.5, 'rgba(217, 112, 73, 0.26)');
    glow.addColorStop(1, 'rgba(217, 112, 73, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, drawRadius * 1.55, 0, Math.PI * 2);
    ctx.fill();

    // Искры абляции, срывающиеся назад
    if (!this.reducedMotion) {
      for (const sp of this.sparks) {
        const t = (sp.offset + this.animTime * sp.speed * 1.4) % 1;
        const startX = cx + Math.cos(sp.angle) * drawRadius * 1.02;
        const startY = cy + Math.sin(sp.angle) * drawRadius * 1.02;
        const px = startX + t * drawRadius * 1.1;
        const py = startY - t * drawRadius * 0.35 + Math.sin(t * 6) * 4;
        ctx.fillStyle = `rgba(254, 240, 138, ${1 - t})`;
        ctx.beginPath();
        ctx.arc(px, py, sp.size * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawColonyMarker(ctx, cx, cy, drawRadius) {
    const radiusCm = this.params.diameterCm / 2;
    const normDepth = radiusCm > 0 ? Math.min(1, this.params.depthCm / radiusCm) : 0;
    // Угол размещения радиального зонда: 35° (верхне-правый сектор, удобно читать и тянуть)
    const probeAngle = -0.35;
    const markerDist = drawRadius * (1 - normDepth);
    const mx = cx + Math.cos(probeAngle) * markerDist;
    const my = cy + Math.sin(probeAngle) * markerDist;

    const surfX = cx + Math.cos(probeAngle) * drawRadius;
    const surfY = cy + Math.sin(probeAngle) * drawRadius;

    // Радиальная линия от центра к поверхности
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(surfX, surfY);
    ctx.strokeStyle = 'rgba(243, 239, 230, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Подсветка пройденной глубины (от поверхности до колонии)
    ctx.beginPath();
    ctx.moveTo(surfX, surfY);
    ctx.lineTo(mx, my);
    ctx.strokeStyle = '#d97049';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Центральная точка астероида
    ctx.beginPath();
    ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(243, 239, 230, 0.45)';
    ctx.fill();

    // Оценка жизнеспособности текущей точки для цвета колонии
    const evalPoint = evaluateAtDepth(this.params, this.params.depthCm);
    const isAlive = evalPoint.survived;
    const colonyColor = this.missionPhase === 'done'
      ? (isAlive ? '#4ade80' : '#f87171')
      : evalPoint.microbe.color;

    // Свечение колонии
    const halo = ctx.createRadialGradient(mx, my, 2, mx, my, 22);
    halo.addColorStop(0, colonyColor + 'aa');
    halo.addColorStop(1, colonyColor + '00');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, 22, 0, Math.PI * 2);
    ctx.fill();

    // Маленькие клетки внутри маркера
    const cells = [
      [-3, -2], [3, -1], [0, 3], [-2, 2], [2.5, 2.5], [0, -3],
    ];
    ctx.fillStyle = colonyColor;
    for (const [ox, oy] of cells) {
      ctx.beginPath();
      ctx.arc(mx + ox, my + oy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Кольцо прицела (удобно хватать пальцем)
    ctx.beginPath();
    ctx.arc(mx, my, 10, 0, Math.PI * 2);
    ctx.strokeStyle = '#f3efe6';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Подпись глубины рядом с маркером
    const label = `${this.params.depthCm.toFixed(1)} см`;
    ctx.font = '600 13px "Golos Text", system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const boxX = Math.min(this.width - textW - 20, mx + 15);
    const boxY = Math.max(46, my - 22);

    ctx.fillStyle = 'rgba(19, 18, 17, 0.86)';
    ctx.beginPath();
    ctx.roundRect(boxX - 6, boxY - 14, textW + 12, 22, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(243, 239, 230, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#f3efe6';
    ctx.fillText(label, boxX, boxY + 2);
    ctx.restore();
  }
}

// ===== app.js =====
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

  const canvasFrame = document.getElementById('canvas-frame');
  const ro = new ResizeObserver(() => renderer.resize());
  ro.observe(canvasFrame);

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
})();
