import { ROCKS, evaluateAtDepth } from './physics.js';

/**
 * Интерактивный HiDPI-рендерер разреза астероида с тепловой, радиационной
 * и биологической картами, а также анимацией 3 фаз миссии.
 */
export class AsteroidRenderer {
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
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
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
