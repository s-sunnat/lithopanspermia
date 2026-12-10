/**
 * Классическая физико-биологическая модель литопанспермии.
 * Основана на публикациях Mileikowsky et al. (2000), Melosh (1988),
 * Stöffler et al. (2007), Horneck et al. (2008, 2012) и экспериментах
 * STONE-5/6, EXPOSE-E/R2 и Tanpopo.
 */

export const INITIAL_CELLS = 1e9; // 10^9 клеток в колонии (плотная эндолитная биоплёнка)

export const MICROBES = [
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

export const ROCKS = {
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

export const ROUTES = {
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
export function sliderToYears(sliderValue) {
  const minLog = 3;                 // 1 000 лет
  const maxLog = Math.log10(2e7);   // 20 000 000 лет
  const t = Math.max(0, Math.min(1, sliderValue / 100));
  return Math.pow(10, minLog + t * (maxLog - minLog));
}

export function formatYears(years) {
  if (years < 10000) {
    return `${(years / 1000).toFixed(1)} тыс. лет`;
  }
  if (years < 1e6) {
    return `${Math.round(years / 1000)} тыс. лет`;
  }
  return `${(years / 1e6).toFixed(1)} млн лет`;
}

export function formatDose(gy) {
  if (gy < 10) return `${gy.toFixed(1)} Гр`;
  if (gy < 1000) return `${Math.round(gy)} Гр`;
  if (gy < 1e6) return `${(gy / 1000).toFixed(1)} кГр`;
  return `${(gy / 1e6).toFixed(1)} МГр`;
}

export function formatCells(cells) {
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
export function evaluateAtDepth(params, depthCm) {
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
export function simulateMission(params) {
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

export const QUIZ_ITEMS = [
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
