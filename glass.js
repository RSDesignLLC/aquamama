// The tumbler from the app's Today tab: tap an amount to fill it, poke the water to ripple it.
// The glass and water are Blender renders (Design/render_glass.py in the app's repo): the glass empty, the glass
// full, and the top of the water at six levels. The shader puts them together at the current level.
(() => {
  const stage = document.getElementById("glass");
  const [canvas, over] = stage.querySelectorAll("canvas");
  const ctx = over.getContext("2d");
  const status = document.getElementById("status");
  const hint = document.getElementById("hint");
  const buttons = [...document.querySelectorAll("[data-oz]")];
  const reset = document.getElementById("reset");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const W = 420, H = 620, CX = W / 2, GOAL = 96, N = 64;
  // The model's measurements, the same as in render_glass.py. UNIT is canvas points for one of its units.
  const EYE = 4.3, AWAY = 11, UNIT = W / 2.7, BOTTOM = -0.8;
  const LOW = 0.2, HIGH = 2.5;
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
  let poke = [0, 0, 99];    // where the last touch landed on the water, and how long ago
  let visible = true, ready = false, frame = 0, last = 0, clock = 0, lastX = null;
  const h = new Float32Array(N), v = new Float32Array(N);

  const words = () => {
    const p = total / GOAL;
    if (p < 0.01) return "Start with a glass of water";
    if (p < 0.5) return "Good start. Keep sipping!";
    if (p < 0.75) return "More than halfway there!";
    if (p < 1) return "Almost there. One more bottle!";
    return "Goal reached. Well done, mama!";
  };

  const height = () => LOW + (HIGH - LOW) * level;
  // Seen through the wall, the water looks as wide as the glass.
  const inside = z => 0.79 + 0.21 * z / 2.86 - 0.01;
  const toY = up => H - (up - BOTTOM) * UNIT;
  // A circle at height z as the eye sees it: an ellipse that gets rounder the further it is below eye level.
  const ellipse = z => {
    const r = inside(z), k = AWAY * AWAY - r * r;
    return { y: toY(EYE + (z - EYE) * AWAY * AWAY / k), rx: AWAY * r / Math.sqrt(k) * UNIT, ry: (EYE - z) * r * AWAY / k * UNIT };
  };
  const swell = x => calm.matches ? 0 : Math.sin(x * 4 + clock * 1.7) * 1.1 + Math.sin(x * 7 - clock * 2.3) * 0.6;
  // Everything from the water's edge down: its near edge (side 1), or the far one (-1) to take in its top too.
  const under = side => {
    const { y, rx, ry } = ellipse(height()), path = new Path2D();
    path.moveTo(0, H);
    path.lineTo(0, y);
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1) * 2 - 1;
      path.lineTo(CX + x * rx, y + side * Math.sqrt(1 - x * x) * ry - (h[i] + swell(x)) * (side > 0 ? 1 : 0.6));
    }
    path.lineTo(W, y);
    path.lineTo(W, H);
    return path;
  };
  const top = () => {
    const { y, rx, ry } = ellipse(height()), path = new Path2D();
    path.ellipse(CX, y, rx, ry, 0, 0, 7);
    return path;
  };

  function label(color, shadow) {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.shadowColor = shadow;
    ctx.shadowBlur = shadow ? 8 : 0;
    ctx.shadowOffsetY = shadow ? 1 : 0;
    ctx.font = `700 104px ${font}`;
    ctx.fillText(total, CX, 240);
    ctx.font = `600 25px ${font}`;
    ctx.fillText(`of ${GOAL} oz`, CX, 277);
    ctx.font = `600 19px ${font}`;
    ctx.fillText(words(), CX, 309);
    ctx.shadowColor = "transparent";
  }

  const VERTEX = `#version 300 es
    in vec2 at; out vec2 uv;
    void main() { uv = at * .5 + .5; gl_Position = vec4(at, 0., 1.); }`;
  const FRAGMENT = `#version 300 es
    precision highp float;
    in vec2 uv; out vec4 color;
    uniform sampler2D empty, full, surfaces;
    uniform float level, clock, h[${N}];
    uniform vec3 poke;
    const float EYE = ${EYE.toFixed(2)}, AWAY = ${AWAY.toFixed(2)}, STRIP = .17, FW = 2.7, FH = 2.7 * 62. / 42., BOTTOM = ${BOTTOM.toFixed(2)};

    float inside(float z) { return .79 + .21 * z / 2.86 - .01; }
    // A circle at height z as the eye sees it: its middle, half its width, half its height.
    vec3 ellipse(float z) {
      float r = inside(z), k = AWAY * AWAY - r * r;
      return vec3(EYE + (z - EYE) * AWAY * AWAY / k, AWAY * r / sqrt(k), (EYE - z) * r * AWAY / k);
    }
    float ripple(float x) {
      float t = clamp((x + 1.) * .5, 0., 1.) * ${N - 1}.;
      int i = min(int(t), ${N - 2});
      return mix(h[i], h[i + 1], t - float(i));
    }
    // One strip of the surfaces image. The place on the water is the same at every level, only its size changes.
    vec3 surface(int i, vec2 on) {
      float z = ${LOW.toFixed(2)} + ${(HIGH - LOW).toFixed(2)} * float(i) / 5.;
      vec3 e = ellipse(z);
      float v = clamp(.5 + on.y * e.z / (FH * STRIP), .01, .99);
      return texture(surfaces, vec2(.5 + on.x * e.y / FW, (float(i) + v) / 6.)).rgb;
    }
    // Small waves, plus rings that spread from the last touch. Returns the slope.
    float waves(vec2 p) {
      float w = sin(p.x * 9. + p.y * 5. + clock * 1.6) * .3 + sin(p.x * -6. + p.y * 11. + clock * 2.1) * .25
              + sin(p.x * 17. - p.y * 8. - clock * 1.3) * .15;
      float d = distance(p, poke.xy), front = poke.z * 1.5;
      return w + 2.6 * sin((d - front) * 26.) * exp(-abs(d - front) * 5.) * exp(-poke.z * 2.2);
    }

    void main() {
      vec2 at = vec2((uv.x - .5) * FW, BOTTOM + uv.y * FH);
      float z = ${LOW.toFixed(2)} + ${(HIGH - LOW).toFixed(2)} * level;
      vec3 e = ellipse(z);
      float c = e.x, r = e.y;
      float x = at.x / r, bow = sqrt(max(0., 1. - x * x)) * e.z, lift = ripple(x);
      float px = fwidth(at.y);
      float near = c - bow + lift, far = c + bow + lift * .6;
      float wet = smoothstep(0., .035, level);

      vec3 glass = texture(empty, uv).rgb;
      // Under the water, the light wavers a little.
      float depth = max(0., near - at.y);
      float bend = (sin(at.y * 9. + clock * 1.4) * .0012 + (ripple(x + .05) - ripple(x - .05)) * .12 * exp(-depth * 2.5))
                 * smoothstep(1., .8, abs(x));
      vec3 water = texture(full, uv + vec2(bend, 0.)).rgb;
      float shimmer = sin(at.x * 11. + sin(at.y * 7. + clock) * 1.6 + clock * .8) * sin(at.y * 8. - clock * .9 + at.x * 3.);
      water *= 1. + .022 * shimmer * smoothstep(1., .7, abs(x)) * smoothstep(.0, .35, at.y);

      // On the table, the glow through the water grows as the glass fills.
      float outer = .79 + .21 * at.y / 2.86;
      float table = at.y > 0. ? smoothstep(outer, outer + .14, abs(at.x))
                              : smoothstep(1., 1.18, length(vec2(at.x / .79, (at.y + .022) / .31)));
      float below = smoothstep(near + px, near - px, at.y);
      vec3 rgb = mix(glass, water, mix(below, smoothstep(0., 1., level), table) * wet);

      // The top of the water
      vec2 on = vec2(x, clamp((at.y - c - lift * mix(1., .6, (at.y - near) / max(.001, far - near))) / e.z, -1., 1.));
      float slope = waves(on);
      vec2 seen = on + vec2(slope * .035, slope * .05) * (1. - dot(on, on) * .8);
      float step_ = level * 5.; int i = clamp(int(step_), 0, 4);
      vec3 upper = mix(surface(i, seen), surface(i + 1, seen), clamp(step_ - float(i), 0., 1.));
      upper = upper * (1.04 + slope * .09) + smoothstep(.55, 1.5, slope) * .35;
      float inTop = smoothstep(near - px, near + px, at.y) * smoothstep(far + px, far - px, at.y) * step(abs(x), 1.);
      rgb = mix(rgb, upper, inTop * wet);
      // Light caught where the water meets the near side of the glass
      float line = exp(-pow((at.y - near) / .011, 2.)) * smoothstep(1.02, .97, abs(x));
      rgb += line * wet * vec3(.30, .30, .26);

      // Fade into the page at the edges of the picture.
      vec2 edge = min(uv, 1. - uv);
      float a = smoothstep(0., .10, edge.x) * smoothstep(0., .07, edge.y);
      color = vec4(clamp(rgb, 0., 1.) * a, a);
    }`;

  const images = ["empty", "full", "surfaces"].map(name => {
    const image = new Image();
    image.src = `img/glass-${name}.webp?v=3`;
    return image;
  });
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false });
  const flat = gl ? null : canvas.getContext("2d");
  let at = null;

  function setUp() {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source.trim());
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    ["empty", "full", "surfaces"].forEach((name, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, images[i]);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      // Smaller copies keep the glass smooth on screens that show it below full size.
      const sizes = name !== "surfaces";
      if (sizes) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, sizes ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.uniform1i(gl.getUniformLocation(program, name), i);
    });
    at = Object.fromEntries(["level", "clock", "h", "poke"].map(n => [n, gl.getUniformLocation(program, n)]));
  }

  const heights = new Float32Array(N);

  function draw() {
    if (!ready) return;
    if (gl) {
      for (let i = 0; i < N; i++) heights[i] = (h[i] + swell(i / (N - 1) * 2 - 1)) / UNIT;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(at.level, level);
      gl.uniform1f(at.clock, clock);
      gl.uniform1fv(at.h, heights);
      gl.uniform3f(at.poke, ...poke);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else {
      // Without WebGL: the full glass below the waterline, the empty one above.
      flat.setTransform(canvas.width / W, 0, 0, canvas.width / W, 0, 0);
      flat.drawImage(images[0], 0, 0, W, H);
      if (level > 0.01) {
        flat.save(); flat.clip(under(1)); flat.drawImage(images[1], 0, 0, W, H); flat.restore();
        flat.fillStyle = "rgba(90,200,250,.75)"; flat.fill(top());
      }
    }
    // The words are dark above the water and white where they are in it.
    const scale = over.width / W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    label("#3f0d22", "");
    ctx.save();
    ctx.clip(under(-1));
    ctx.clearRect(0, 0, W, H);
    label("#fff", "rgba(3,45,110,.75)");
    ctx.restore();
  }

  function step(now) {
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    clock += dt;
    poke[2] += dt;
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
    if (!ready) return;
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
    const x = Math.random() * .8 - .4;
    push(x, 330);
    poke = [x, 0, 0];
    say(); wake();
  }));
  reset.addEventListener("click", () => { total = 0; say(); wake(); });

  const spot = e => {
    const box = stage.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width * W, y = (e.clientY - box.top) / box.height * H;
    const e2 = ellipse(height()), on = (x - CX) / e2.rx, up = (e2.y - y) / e2.ry;
    return { x: on, y: Math.max(-.6, Math.min(.8, up)), wet: up < 1.3 && y < toY(-0.33) && Math.abs(on) < 1 };
  };
  stage.addEventListener("pointerdown", e => {
    const p = spot(e);
    if (!p.wet) return;
    lastX = p.x;
    push(p.x, 420);
    if (!calm.matches) poke = [p.x, p.y, 0];
    if (++pokes % 4 === 0) hint.textContent = `Did you know? ${facts[nextFact++ % facts.length]}`;
    wake();
  });
  stage.addEventListener("pointermove", e => {
    if (lastX === null) return;
    const p = spot(e);
    if (p.wet) push(p.x, Math.min(160, Math.abs(p.x - lastX) * 1500));
    lastX = p.x;
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(n => stage.addEventListener(n, () => { lastX = null; }));

  new ResizeObserver(() => {
    const dpr = Math.min(3, devicePixelRatio || 1);
    for (const c of [canvas, over]) {
      c.width = Math.round(stage.clientWidth * dpr);
      c.height = Math.round(c.width * H / W);
    }
    draw();
  }).observe(stage);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) wake(); else { cancelAnimationFrame(frame); frame = 0; }
  }).observe(stage);
  calm.addEventListener("change", () => { cancelAnimationFrame(frame); frame = 0; wake(); });
  if (gl) {
    // A phone can take the graphics away from a page in the background, and hand them back later.
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); ready = false; cancelAnimationFrame(frame); frame = 0; });
    canvas.addEventListener("webglcontextrestored", () => { setUp(); ready = true; draw(); wake(); });
  }
  Promise.all(images.map(i => i.decode())).then(() => {
    if (gl) setUp();
    ready = true;
    draw();
    wake();
  });
})();
