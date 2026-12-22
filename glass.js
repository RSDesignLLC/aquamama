// The tumbler from the app's Today tab: tap an amount to fill it, poke the water to ripple it.
(() => {
  const canvas = document.getElementById("glass");
  const ctx = canvas.getContext("2d");
  const status = document.getElementById("status");
  const hint = document.getElementById("hint");
  const buttons = [...document.querySelectorAll("[data-oz]")];
  const reset = document.getElementById("reset");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const W = 420, H = 620, CX = W / 2;
  const TOP = 40, FLOOR = 556, R_TOP = 186, R_FLOOR = 146, TILT = 0.15;
  const GOAL = 96, N = 64;
  const font = getComputedStyle(document.documentElement).getPropertyValue("--rounded");
  const facts = [
    "Watermelon really is mostly water: about 92%.",
    "Your brain and heart are about 73% water.",
    "Jellyfish are about 95% water.",
    "Large raindrops aren't teardrop-shaped. They're flattened on the bottom, a bit like a hamburger bun.",
    "Even your bones are about 31% water.",
    "Water expands by about 9% when it freezes, which is why ice floats and pipes burst.",
    "Camel humps store fat, not water."
  ];

  let total = 48, level = 0.5, speed = 0, pokes = 0, nextFact = 0;
  let visible = true, frame = 0, last = 0, clock = 0, lastX = null;
  const h = new Float32Array(N), v = new Float32Array(N);

  const words = () => {
    const p = total / GOAL;
    if (p < 0.01) return "Start with a glass of water";
    if (p < 0.5) return "Good start. Keep sipping!";
    if (p < 0.75) return "More than halfway there!";
    if (p < 1) return "Almost there. One more bottle!";
    return "Goal reached. Well done, mama!";
  };

  const wall = y => R_FLOOR + (R_TOP - R_FLOOR) * (FLOOR - y) / (FLOOR - TOP);
  const surfaceY = () => FLOOR - 12 - level * 440;
  const ripple = x => {
    const t = (x + 1) / 2 * (N - 1), i = Math.min(N - 2, Math.floor(t));
    const swell = calm.matches ? 0 : Math.sin(x * 4 + clock * 1.7) * 1.6 + Math.sin(x * 7 - clock * 2.3) * 0.9;
    return h[i] + (h[i + 1] - h[i]) * (t - i) + swell;
  };
  // Walks one edge of the water's surface: side 1 is the near edge, -1 the far one.
  const edge = (y, r, side, from, to) => {
    for (let k = 0; k <= 48; k++) {
      const x = from + (to - from) * k / 48;
      ctx.lineTo(CX + x * r, y + side * Math.sqrt(1 - x * x) * r * TILT + ripple(x) * (side > 0 ? 1 : 0.6));
    }
  };

  function label(color, shadow) {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.shadowColor = shadow;
    ctx.shadowBlur = shadow ? 8 : 0;
    ctx.shadowOffsetY = shadow ? 1 : 0;
    ctx.font = `700 104px ${font}`;
    ctx.fillText(total, CX, 292);
    ctx.font = `600 25px ${font}`;
    ctx.fillText(`of ${GOAL} oz`, CX, 330);
    ctx.font = `600 19px ${font}`;
    ctx.fillText(words(), CX, 364);
    ctx.shadowColor = "transparent";
  }

  function draw() {
    const scale = canvas.width / W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const y = surfaceY(), r = wall(y) - 9, base = R_FLOOR - 9;

    // Shadow on the table
    const ground = ctx.createRadialGradient(CX, 0, 20, CX, 0, 190);
    ground.addColorStop(0, "rgba(63,13,34,.34)");
    ground.addColorStop(1, "rgba(63,13,34,0)");
    ctx.save(); ctx.translate(0, 580); ctx.scale(1, 0.16); ctx.fillStyle = ground;
    ctx.beginPath(); ctx.arc(CX, 0, 190, 0, 7); ctx.fill(); ctx.restore();

    // Glass: outline shared by the tint and the rim light
    const outline = new Path2D();
    outline.moveTo(CX - R_TOP, TOP);
    outline.lineTo(CX - R_FLOOR, FLOOR);
    outline.ellipse(CX, FLOOR + 6, R_FLOOR, R_FLOOR * TILT + 10, 0, Math.PI, 0, true);
    outline.lineTo(CX + R_TOP, TOP);
    outline.ellipse(CX, TOP, R_TOP, R_TOP * TILT, 0, 0, Math.PI, true);
    const body = ctx.createLinearGradient(CX - R_TOP, 0, CX + R_TOP, 0);
    body.addColorStop(0, "rgba(229,239,246,.86)");
    body.addColorStop(.14, "rgba(255,255,255,.5)");
    body.addColorStop(.6, "rgba(255,255,255,.36)");
    body.addColorStop(1, "rgba(215,230,242,.84)");
    ctx.fillStyle = body;
    ctx.fill(outline);

    label("#3f0d22", "");

    // Water
    const water = new Path2D();
    const add = (side, from, to, first) => {
      for (let k = 0; k <= 48; k++) {
        const x = from + (to - from) * k / 48;
        const px = CX + x * r, py = y + side * Math.sqrt(Math.max(0, 1 - x * x)) * r * TILT + ripple(x) * (side > 0 ? 1 : .6);
        first && k === 0 ? water.moveTo(px, py) : water.lineTo(px, py);
      }
    };
    add(-1, -1, 1, true);
    water.lineTo(CX + base, FLOOR - 8);
    water.ellipse(CX, FLOOR - 8, base, base * TILT, 0, 0, Math.PI);
    water.closePath();
    const blue = ctx.createLinearGradient(0, y, 0, FLOOR + 14);
    blue.addColorStop(0, "#3fc3f7");
    blue.addColorStop(.45, "#239bee");
    blue.addColorStop(1, "#0d66d9");
    ctx.fillStyle = blue;
    ctx.fill(water);

    ctx.save();
    ctx.clip(water);
    // Light gathered on the floor of the glass
    ctx.strokeStyle = "rgba(170,232,255,.26)";
    ctx.lineWidth = 2.5;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      for (let x = -1; x <= 1.01; x += .08) {
        const py = FLOOR - 14 + k * 9 + Math.sin(x * 5 + k * 1.9 + clock * .7) * 7;
        ctx.lineTo(CX + x * base * .86, py);
      }
      ctx.stroke();
    }
    // Top of the water
    ctx.beginPath(); edge(y, r, -1, -1, 1); edge(y, r, 1, 1, -1); ctx.closePath();
    const top = ctx.createLinearGradient(0, y - r * TILT, 0, y + r * TILT);
    top.addColorStop(0, "#1f86dd");
    top.addColorStop(1, "#5fd2fb");
    ctx.fillStyle = top;
    ctx.fill();
    ctx.restore();
    ctx.beginPath(); edge(y, r, 1, -.995, .995);
    ctx.strokeStyle = "rgba(225,248,255,.95)"; ctx.lineWidth = 2; ctx.stroke();

    // The same words in white, only where they are under water
    ctx.save(); ctx.clip(water); label("#fff", "rgba(4,50,120,.55)"); ctx.restore();

    // Reflections and rim
    ctx.save(); ctx.clip(outline);
    ctx.filter = "blur(5px)";
    ctx.fillStyle = "rgba(255,255,255,.5)";
    ctx.beginPath(); ctx.moveTo(66, 92); ctx.lineTo(92, 96); ctx.lineTo(112, 520); ctx.lineTo(97, 516); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.34)";
    ctx.beginPath(); ctx.moveTo(362, 96); ctx.lineTo(372, 94); ctx.lineTo(341, 505); ctx.lineTo(334, 507); ctx.fill();
    ctx.filter = "none";
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 3; ctx.stroke(outline);
    ctx.beginPath(); ctx.ellipse(CX, TOP, R_TOP, R_TOP * TILT, 0, 0, 7);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.stroke();
  }

  function step(now) {
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    clock += dt;
    // A springy fill, then a wave that travels along the surface.
    speed += ((total / GOAL - level) * 46 - speed * 8.5) * dt;
    level += speed * dt;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const left = h[Math.max(0, i - 1)], right = h[Math.min(N - 1, i + 1)];
        v[i] += ((left + right - 2 * h[i]) * 900 - h[i] * 26 - v[i] * 1.9) * dt / 2;
      }
      for (let i = 0; i < N; i++) h[i] = Math.max(-26, Math.min(26, h[i] + v[i] * dt / 2));
    }
    draw();
    frame = visible ? requestAnimationFrame(step) : 0;
  }

  function wake() {
    if (calm.matches) { level = total / GOAL; h.fill(0); v.fill(0); draw(); return; }
    if (!frame && visible) { last = performance.now(); frame = requestAnimationFrame(step); }
  }

  function push(x, force) {
    if (calm.matches) return;
    const at = (x + 1) / 2 * (N - 1);
    for (let i = 0; i < N; i++) v[i] += force * Math.exp(-((i - at) ** 2) / 14);
  }

  function say() {
    status.textContent = `${total} of ${GOAL} ounces. ${words()}`;
    const done = total >= GOAL;
    // Hide the amounts once the goal is met, and keep keyboard focus on what replaces them.
    const focused = buttons.concat(reset).includes(document.activeElement);
    buttons.forEach(b => { b.hidden = done; });
    reset.hidden = !done;
    if (focused && done) reset.focus();
    if (focused && !done && document.activeElement === document.body) buttons[0].focus();
  }

  buttons.forEach(b => b.addEventListener("click", () => {
    total = Math.min(GOAL, total + Number(b.dataset.oz));
    push(Math.random() * .8 - .4, 330);
    say(); wake();
  }));
  reset.addEventListener("click", () => { total = 0; say(); wake(); });

  const spot = e => {
    const box = canvas.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width * W, y = (e.clientY - box.top) / box.height * H;
    return { x: (x - CX) / wall(y), wet: y > surfaceY() - 34 && y < FLOOR + 20 && Math.abs(x - CX) < wall(y) };
  };
  canvas.addEventListener("pointerdown", e => {
    const p = spot(e);
    if (!p.wet) return;
    lastX = p.x;
    push(p.x, 420);
    if (++pokes % 4 === 0) hint.textContent = `Did you know? ${facts[nextFact++ % facts.length]}`;
    wake();
  });
  canvas.addEventListener("pointermove", e => {
    if (lastX === null) return;
    const p = spot(e);
    if (p.wet) push(p.x, Math.min(160, Math.abs(p.x - lastX) * 1500));
    lastX = p.x;
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(n => canvas.addEventListener(n, () => { lastX = null; }));

  new ResizeObserver(() => {
    const dpr = Math.min(3, devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.width * H / W);
    draw();
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) wake(); else { cancelAnimationFrame(frame); frame = 0; }
  }).observe(canvas);
  calm.addEventListener("change", () => { cancelAnimationFrame(frame); frame = 0; wake(); });
  draw();
})();
