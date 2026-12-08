import { makeBank, snowHeight, depositSnow } from './winter-physics.js';

// Не импортируется расписанием: отказ декораций не влияет на основное приложение.
const scene = document.querySelector('#winterScene');
const canvas = document.querySelector('#winterCanvas');
const ctx = canvas?.getContext('2d');
if (scene && ctx) startWinter();

function startWinter() {
  const root = document.documentElement;
  const lights = document.querySelector('#winterLights');
  const modeButton = document.querySelector('#winterMode');
  const modeName = document.querySelector('#winterModeName');
  const wire = document.querySelector('.winter-wire');
  const toggle = document.querySelector('#winterToggle');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const modes = [['wave', 'Волна'], ['chase', 'Бегущие огни'], ['twinkle', 'Мерцание']];
  let enabled = true;
  try { enabled = localStorage.getItem('rs.winter.enabled') !== 'false'; } catch { /* private mode */ }
  let width = 0, height = 0, ground, flakes = [], puffs = [], ledges = [];
  const ledgeBanks = new WeakMap();
  let scanNeeded = true, frame = 0, lastFrame = 0, elapsed = 0, nextMode = 18;
  let mode = 0, suspended = false;

  function setMode(value) {
    mode = value % modes.length;
    lights.dataset.mode = modes[mode][0];
    modeName.textContent = modes[mode][1];
    modeButton.setAttribute('aria-label', `Гирлянда: ${modes[mode][1]}. Переключить режим`);
  }
  modeButton.addEventListener('click', () => {
    if (!enabled) setEnabled(true);
    setMode(mode + 1); nextMode = elapsed + 25;
  });
  toggle.addEventListener('click', () => setEnabled(!enabled));
  function setEnabled(value) {
    enabled = value;
    try { localStorage.setItem('rs.winter.enabled', String(value)); } catch { /* private mode */ }
    syncActivity();
  }

  function spawn(startAnywhere = false) {
    const centerWidth = Math.min(width, 560);
    const roll = Math.random();
    const kind = roll < .44 ? 'bokeh' : roll < .8 ? 'crystal' : 'sparkle';
    const depth = kind === 'bokeh' ? .55 + Math.random() * .45 : .75 + Math.random() * .6;
    const r = kind === 'crystal' ? 2.6 + Math.random() * 2.4 : kind === 'sparkle' ? 1.8 + Math.random() * 1.6 : 1.1 + Math.random() * 1.9;
    return {
      x: Math.random() < .68 ? (width - centerWidth) / 2 + Math.random() * centerWidth : Math.random() * width,
      y: startAnywhere ? Math.random() * height : -14,
      r, kind, depth, vx: 0, vy: 0,
      speed: (18 + Math.random() * 34) * depth,
      sway: (7 + Math.random() * 18) * depth,
      phase: Math.random() * Math.PI * 2,
      frequency: .45 + Math.random() * .85,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - .5) * .9,
      alpha: (kind === 'bokeh' ? .26 : .4) + Math.random() * .44,
    };
  }

  function addPuff(x, y) {
    if (puffs.length > 18) puffs.shift();
    puffs.push({ x, y, r: 1.4 + Math.random() * 1.5, life: .48, maxLife: .48 });
  }

  function resize() {
    width = window.innerWidth; height = window.innerHeight;
    // Постоянный шаг лампочек и продолжение за обоими краями экрана.
    const bulbCount = Math.ceil(width / 42) + 2;
    if (wire.children.length !== bulbCount) {
      wire.replaceChildren(...Array.from({ length: bulbCount }, (_, i) => {
        const bulb = document.createElement('i');
        const t = ((i * 42 + 5.5) % 336) / 336;
        const drop = 8 + 54 * t * (1 - t);
        bulb.setAttribute('style', `--i:${i};--drop:${drop.toFixed(2)}px`);
        return bulb;
      }));
    }
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const old = ground;
    ground = makeBank(width, 36, 8);
    if (old) ground.heights = ground.heights.map((v, i) => snowHeight(old, i / (ground.heights.length - 1) * old.width));
    flakes = Array.from({ length: width < 600 ? 48 : 72 }, () => spawn(true));
    puffs = [];
    scanNeeded = true;
    if (!frame) draw();
  }

  function scanLedges() {
    ledges = [...document.querySelectorAll('#feed .card, #feed .cal, #feed .totals-panel')]
      .map((element) => {
        const r = element.getBoundingClientRect();
        if (r.top < 70 || r.top > height - 95 || r.width < 100) return null;
        const w = Math.min(r.width * .4, 150);
        let cap = ledgeBanks.get(element);
        if (!cap) {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          svg.setAttribute('class', 'winter-snow-cap');
          svg.setAttribute('aria-hidden', 'true');
          svg.setAttribute('focusable', 'false');
          svg.appendChild(path);
          element.classList.add('winter-snow-anchor');
          element.appendChild(svg);
          cap = { bank: makeBank(w, 7), svg, path };
          ledgeBanks.set(element, cap);
          updateCap(cap);
        } else if (Math.abs(cap.bank.width - w) > 1) {
          const old = cap.bank;
          cap.bank = makeBank(w, 7);
          cap.bank.heights = cap.bank.heights.map((v, i) => snowHeight(old, i / (cap.bank.heights.length - 1) * old.width));
          updateCap(cap);
        }
        // Координаты экрана нужны только для столкновений падающих снежинок.
        // Сам сугроб находится внутри карточки и прокручивается браузером вместе с ней.
        const capRect = cap.svg.getBoundingClientRect();
        return { x: capRect.left, y: capRect.top + 9, bank: cap.bank, cap };
      }).filter(Boolean).slice(0, 6).sort((a, b) => a.y - b.y);
    scanNeeded = false;
  }

  function updateCap({ bank, svg, path }) {
    svg.setAttribute('viewBox', `0 0 ${bank.width} 10`);
    svg.style.width = `${bank.width}px`;
    const n = bank.heights.length;
    const step = bank.width / (n - 1);
    const pts = bank.heights.map((h, i) => [i * step, 9 - h]);
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < n - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = pts[n - 1];
    d += ` L${last[0].toFixed(1)} ${last[1].toFixed(1)} L${bank.width.toFixed(1)} 10 L0 10 Z`;
    path.setAttribute('d', d);
  }

  function drawBackDrift() {
    ctx.beginPath();
    ctx.moveTo(0, height);
    const segments = 24;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = t * width;
      const h = 11 + 5.5 * Math.sin(t * Math.PI * 2.4 + .6) + 3 * Math.cos(t * Math.PI * 5);
      ctx.lineTo(x, height - h);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = dark.matches ? 'rgba(195, 220, 238, 0.22)' : 'rgba(196, 219, 236, 0.34)';
    ctx.fill();
  }

  function drawTree(x, baseY, scale) {
    const isDark = dark.matches;
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(scale, scale);
    // Ствол
    ctx.fillStyle = isDark ? '#7d5a44' : '#7b5842';
    ctx.fillRect(-1.8, -4.5, 3.6, 5.5);
    // Три яруса лапника
    const tiers = [[-10, -4, 0, -14, 10, -4], [-8.5, -10, 0, -20, 8.5, -10], [-6.2, -16, 0, -25.5, 6.2, -16]];
    ctx.fillStyle = isDark ? '#356b5b' : '#3d7462';
    for (const [x1, y1, x2, y2, x3, y3] of tiers) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.fill();
    }
    // Снежок на ветвях
    ctx.strokeStyle = isDark ? '#e8f4fc' : '#f7fbff';
    ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.8, -17.2); ctx.lineTo(0, -24.6); ctx.lineTo(4.8, -17.2);
    ctx.moveTo(-6.8, -11.4); ctx.lineTo(-2.2, -14.8);
    ctx.moveTo(6.8, -11.4); ctx.lineTo(2.4, -14.8);
    ctx.stroke();
    // Звёздочка на макушке
    const starAlpha = .72 + .28 * Math.sin(elapsed * 2.6);
    ctx.globalAlpha = starAlpha;
    ctx.fillStyle = '#ffd45a';
    ctx.beginPath(); ctx.arc(0, -26.5, 2.1, 0, Math.PI * 2); ctx.fill();
    // Маленькие огоньки на ёлке
    const ornaments = [[-3.5, -8, '#ff6578', 0], [3.2, -12.5, '#ffd45a', 1.7], [-1.5, -18, '#5ea0ff', 3.1], [4.2, -6.5, '#4ee09e', 4.5]];
    for (const [ox, oy, color, shift] of ornaments) {
      ctx.globalAlpha = .55 + .45 * Math.sin(elapsed * 2.2 + shift);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(ox, oy, 1.35, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawSnowman(x, baseY) {
    const isDark = dark.matches;
    const tilt = reduced.matches ? 0 : Math.sin(elapsed * 1.1) * .035;
    ctx.save();
    ctx.translate(x, baseY);
    ctx.rotate(tilt);
    const bodyFill = isDark ? '#eaf4fb' : '#ffffff';
    const bodyStroke = isDark ? 'rgba(255,255,255,0.65)' : '#bfd4e4';
    // Ручки-веточки
    ctx.strokeStyle = isDark ? '#8f6c53' : '#7b5b44';
    ctx.lineWidth = 1.2; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5.5, -9.5); ctx.lineTo(-11.5, -13); ctx.moveTo(-9.5, -11.8); ctx.lineTo(-10.5, -14.5);
    ctx.moveTo(5.5, -9.5); ctx.lineTo(11.5, -12.5); ctx.moveTo(9.4, -11.5); ctx.lineTo(10.8, -14);
    ctx.stroke();
    // Нижний и верхний комья
    ctx.fillStyle = bodyFill; ctx.strokeStyle = bodyStroke; ctx.lineWidth = .9;
    ctx.beginPath(); ctx.arc(0, -7, 6.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -17.2, 4.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Бордовый шарфик в цвет приложения
    const scarf = isDark ? '#e8798a' : '#8e2c3a';
    ctx.fillStyle = scarf;
    ctx.beginPath(); ctx.roundRect?.(-4.6, -13.6, 9.2, 2.5, 1.2);
    if (!ctx.roundRect) ctx.rect(-4.6, -13.6, 9.2, 2.5);
    ctx.fill();
    ctx.beginPath(); ctx.moveTo(2.2, -12); ctx.lineTo(5.5, -7.2); ctx.lineTo(3.3, -6.5); ctx.lineTo(.8, -11.5); ctx.closePath(); ctx.fill();
    // Глазки и пуговки
    ctx.fillStyle = '#2b2825';
    ctx.beginPath();
    ctx.arc(-1.7, -18.2, .8, 0, Math.PI * 2);
    ctx.arc(1.7, -18.2, .8, 0, Math.PI * 2);
    ctx.arc(0, -8.5, .75, 0, Math.PI * 2);
    ctx.arc(0, -5.5, .75, 0, Math.PI * 2);
    ctx.fill();
    // Нос-морковка
    ctx.fillStyle = '#ef7d3b';
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(4.6, -16.1); ctx.lineTo(0, -15.5); ctx.closePath(); ctx.fill();
    // Маленькая шляпка-ведро со снежком
    ctx.fillStyle = isDark ? '#54687a' : '#4a5c6d';
    ctx.beginPath(); ctx.moveTo(-4, -21); ctx.lineTo(-3, -25.8); ctx.lineTo(3.2, -25.2); ctx.lineTo(4, -21); ctx.closePath(); ctx.fill();
    ctx.fillStyle = bodyFill;
    ctx.beginPath(); ctx.arc(.2, -25.6, 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawBank(bank, x, baseline, bottom) {
    const n = bank.heights.length;
    const step = bank.width / (n - 1);
    ctx.beginPath();
    ctx.moveTo(x, baseline - bank.heights[0]);
    for (let i = 1; i < n - 1; i++) {
      const px = x + i * step;
      const py = baseline - bank.heights[i];
      const nx = x + (i + 1) * step;
      const ny = baseline - bank.heights[i + 1];
      ctx.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
    }
    ctx.lineTo(x + bank.width, baseline - bank.heights[n - 1]);
    ctx.lineTo(x + bank.width, bottom);
    ctx.lineTo(x, bottom);
    ctx.closePath();
    ctx.fillStyle = dark.matches ? 'rgba(224, 237, 245, 0.92)' : 'rgba(235, 244, 250, 0.94)';
    ctx.fill();
    ctx.strokeStyle = dark.matches ? 'rgba(255, 255, 255, 0.72)' : 'rgba(182, 208, 226, 0.9)';
    ctx.lineWidth = .8;
    ctx.stroke();
  }

  function drawFlake(f) {
    const isDark = dark.matches;
    const strokeColor = isDark ? '#f2f9ff' : '#6c96b6';
    const softColor = isDark ? '#ffffff' : '#8cb3d1';
    ctx.save();
    ctx.translate(f.x, f.y);
    if (f.kind === 'crystal') {
      ctx.rotate(f.angle);
      ctx.globalAlpha = f.alpha;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = .9;
      ctx.lineCap = 'round';
      const arm = f.r * 1.35;
      const barbAt = arm * .58;
      const barbLen = arm * .36;
      ctx.beginPath();
      for (let a = 0; a < 6; a++) {
        const ang = a * Math.PI / 3;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        ctx.moveTo(0, 0);
        ctx.lineTo(ca * arm, sa * arm);
        const bx = ca * barbAt, by = sa * barbAt;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(ang + .62) * barbLen, by + Math.sin(ang + .62) * barbLen);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(ang - .62) * barbLen, by + Math.sin(ang - .62) * barbLen);
      }
      ctx.stroke();
    } else if (f.kind === 'sparkle') {
      const pulse = .55 + .45 * Math.sin(elapsed * 3.1 + f.phase);
      ctx.globalAlpha = f.alpha * pulse;
      ctx.fillStyle = isDark ? '#fff7dc' : '#7ba4c4';
      const r = f.r * 1.45, inner = r * .28;
      ctx.beginPath();
      ctx.moveTo(0, -r); ctx.lineTo(inner, -inner); ctx.lineTo(r, 0); ctx.lineTo(inner, inner);
      ctx.lineTo(0, r); ctx.lineTo(-inner, inner); ctx.lineTo(-r, 0); ctx.lineTo(-inner, -inner);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.globalAlpha = f.alpha * .42;
      ctx.fillStyle = softColor;
      ctx.beginPath(); ctx.arc(0, 0, f.r * 1.75, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = f.alpha;
      ctx.fillStyle = isDark ? '#f5faff' : '#7ea5c3';
      ctx.beginPath(); ctx.arc(0, 0, f.r * .85, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawPuffs() {
    for (const p of puffs) {
      const k = p.life / p.maxLife;
      ctx.globalAlpha = k * .65;
      ctx.fillStyle = dark.matches ? '#ffffff' : '#8cb3d1';
      const spread = (1 - k) * 6;
      ctx.beginPath();
      ctx.arc(p.x - spread, p.y - spread * .5, p.r * k, 0, Math.PI * 2);
      ctx.arc(p.x + spread, p.y - spread * .4, p.r * k * .85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!ground) return;
    if (scanNeeded) scanLedges();
    ctx.clearRect(0, 0, width, height);
    if (!reduced.matches) {
      flakes.forEach(drawFlake);
      drawPuffs();
    }
    ctx.globalAlpha = 1;
    drawBackDrift();
    const treeX = Math.max(28, Math.min(width * .11, 74));
    const manX = Math.min(width - 28, Math.max(width * .89, width - 74));
    if (width >= 360) drawTree(treeX - 15, height - snowHeight(ground, Math.max(6, treeX - 15)) + 3, .62);
    drawTree(treeX, height - snowHeight(ground, treeX) + 3, .95);
    drawSnowman(manX, height - snowHeight(ground, manX) + 2);
    drawBank(ground, 0, height, height);
  }

  function tick(now) {
    frame = 0;
    if (suspended || !enabled || reduced.matches) return;
    if (now - lastFrame < 32) { frame = requestAnimationFrame(tick); return; }
    const delta = (now - lastFrame) / 1000;
    const dt = Math.min(delta, .06); lastFrame = now; elapsed += delta;
    if (scanNeeded) scanLedges();
    const gust = Math.sin(elapsed * .24) * 11 + Math.sin(elapsed * .67) * 4;
    flakes.forEach((f, i) => {
      const before = f.y;
      f.vx *= Math.pow(.18, dt);
      f.vy *= Math.pow(.18, dt);
      f.x += (Math.sin(elapsed * f.frequency + f.phase) * f.sway + gust * f.depth + f.vx) * dt;
      f.y += (f.speed + f.vy) * dt;
      f.angle += f.spin * dt;
      if (f.x < -14) f.x = width + 12; if (f.x > width + 14) f.x = -12;
      const hit = ledges.find((l) => f.x >= l.x && f.x <= l.x + l.bank.width
        && before <= l.y - snowHeight(l.bank, f.x - l.x)
        && f.y >= l.y - snowHeight(l.bank, f.x - l.x));
      if (hit) {
        depositSnow(hit.bank, f.x - hit.x, .65 + f.r * .22);
        updateCap(hit.cap);
        addPuff(f.x, hit.y - snowHeight(hit.bank, f.x - hit.x));
        flakes[i] = spawn();
      } else if (f.y >= height - snowHeight(ground, f.x)) {
        depositSnow(ground, f.x, .7 + f.r * .45);
        addPuff(f.x, height - snowHeight(ground, f.x));
        flakes[i] = spawn();
      }
    });
    for (let i = puffs.length - 1; i >= 0; i--) {
      puffs[i].life -= dt;
      if (puffs[i].life <= 0) puffs.splice(i, 1);
    }
    if (elapsed > nextMode) { setMode(mode + 1); nextMode = elapsed + 18; }
    draw(); frame = requestAnimationFrame(tick);
  }

  function syncActivity() {
    const editing = document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
    suspended = document.hidden || !!editing || !!document.querySelector('dialog[open]');
    scene.hidden = !enabled || suspended;
    root.classList.toggle('winter-active', enabled);
    root.classList.toggle('winter-off', !enabled);
    root.classList.toggle('winter-paused', suspended);
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.setAttribute('title', enabled ? 'Выключить новогодние эффекты' : 'Включить новогодние эффекты');
    if (frame) cancelAnimationFrame(frame); frame = 0;
    if (enabled && !suspended) {
      if (reduced.matches) draw();
      else { lastFrame = performance.now(); frame = requestAnimationFrame(tick); }
    }
  }

  const view = document.querySelector('#view');
  new MutationObserver((records) => {
    // Вставка сугробов не должна запускать ещё один обход интерфейса.
    if (records.every((r) => [...r.addedNodes, ...r.removedNodes].every((n) => n.nodeType === 1 && n.classList.contains('winter-snow-cap')))) return;
    scanNeeded = true; syncActivity();
  }).observe(view, { childList: true, subtree: true });
  view.addEventListener('click', () => { scanNeeded = true; });
  const dialogs = new MutationObserver(syncActivity);
  document.querySelectorAll('dialog').forEach((d) => dialogs.observe(d, { attributes: true, attributeFilter: ['open'] }));
  window.addEventListener('pointerdown', (e) => {
    if (!enabled || suspended || reduced.matches || typeof e?.clientX !== 'number') return;
    for (const f of flakes) {
      const dx = f.x - e.clientX, dy = f.y - e.clientY;
      const dist = Math.hypot(dx, dy);
      if (dist > 4 && dist < 96) {
        const push = (1 - dist / 96) * 85;
        f.vx += (dx / dist) * push;
        f.vy += (dy / dist) * push - 18;
      }
    }
  }, { passive: true });
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('scroll', () => { scanNeeded = true; if (reduced.matches) draw(); }, { passive: true });
  document.addEventListener('visibilitychange', syncActivity);
  document.addEventListener('focusin', syncActivity);
  document.addEventListener('focusout', () => queueMicrotask(syncActivity));
  window.addEventListener('pagehide', () => { if (frame) cancelAnimationFrame(frame); frame = 0; });
  window.addEventListener('pageshow', syncActivity);
  reduced.addEventListener('change', syncActivity);
  dark.addEventListener('change', draw);
  setMode(0); resize(); syncActivity();
}
