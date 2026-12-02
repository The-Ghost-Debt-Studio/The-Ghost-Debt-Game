/**
 * The welcome screen plays like a 90s tape of Sora's studio at night: the camcorder drifts in
 * a hand, dust turns in the sconce's light, the sconce stutters toward the rendered dim room,
 * and now and then a car passes in the street below, its headlights (a rendered light-only
 * clip, screen-blended over the room) dragging the shapes of the balcony panes across the
 * walls. Over it: tape noise, rare tracking glitches and the tape counter. Everything stops
 * when `signal` aborts; nothing moves but the noise and the counter under reduced motion.
 */
export function playTape(stage: HTMLElement, counter: HTMLElement, signal: AbortSignal): void {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const frame = stage.querySelector<HTMLElement>(".welcome-frame")!;
  const drift = stage.querySelector<HTMLElement>(".welcome-drift")!;
  const picture = stage.querySelector<HTMLElement>(".welcome-picture")!;
  const dim = stage.querySelector<HTMLElement>(".welcome-dim")!;
  const sweep = stage.querySelector<HTMLVideoElement>(".welcome-sweep")!;
  const band = stage.querySelector<HTMLElement>(".welcome-band")!;
  const timers = new Set<number>();
  /** Runs `run` after `ms`, holding it while the page is hidden. */
  const later = (run: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (document.hidden) later(run, 1000);
      else run();
    }, ms);
    timers.add(id);
  };
  const between = (min: number, max: number) => min + Math.random() * (max - min);

  const started = performance.now();
  const count = () => {
    const s = Math.floor((performance.now() - started) / 1000);
    counter.textContent = `SP ${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  };
  const counting = window.setInterval(count, 250);
  const noise = tapeNoise(stage.querySelector<HTMLCanvasElement>(".welcome-noise")!);
  const hiss = still
    ? 0
    : window.setInterval(() => {
        if (!document.hidden) noise();
      }, 42);
  noise();

  let raf = 0;
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(raf);
    for (const id of timers) clearTimeout(id);
    clearInterval(counting);
    clearInterval(hiss);
    sweep.pause();
    sweep.removeAttribute("src");
    sweep.load();
  });
  if (still) return;

  const dust = dustInLamplight(stage.querySelector<HTMLCanvasElement>(".welcome-dust")!);
  let last = performance.now();
  const tick = (now: number) => {
    if (!document.hidden) {
      const t = now / 1000;
      const x = 3.2 * Math.sin(t * 0.37) + 1.4 * Math.sin(t * 0.91 + 1.3);
      const y = 2.4 * Math.sin(t * 0.29 + 0.7) + 1.1 * Math.sin(t * 1.13);
      const roll = 0.09 * Math.sin(t * 0.21 + 2.1);
      drift.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${roll.toFixed(3)}deg)`;
      dust(Math.min(0.05, (now - last) / 1000));
    }
    last = now;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  // The sconce stutters: a few quick dips toward the dim plate.
  const flicker = () => {
    const steps = Math.random() < 0.35 ? [0.9, 0.1, 0.7, 0.25, 0.95, 0] : [0.55, 0];
    let at = 0;
    for (const opacity of steps) {
      later(() => (dim.style.opacity = String(opacity)), at);
      at += between(60, 170);
    }
    later(flicker, between(4000, 12000));
  };
  later(flicker, 2500);

  // A car passes below the balcony every 16 to 26 seconds; a browser that refuses to play
  // the clip simply never shows it.
  const pass = () => {
    sweep.currentTime = 0;
    // Shown before it plays: some browsers pause a muted video that cannot be seen.
    sweep.classList.add("welcome-sweeping");
    sweep.play().catch(() => {
      sweep.classList.remove("welcome-sweeping");
      later(pass, between(16000, 26000));
    });
  };
  sweep.addEventListener(
    "ended",
    () => {
      sweep.classList.remove("welcome-sweeping");
      later(pass, between(16000, 26000));
    },
    { signal },
  );
  later(pass, 5000);

  // Rare tracking trouble: a band rolls up the picture, it jumps and the colours tear.
  const glitch = () => {
    for (const [element, name] of [
      [band, "welcome-band-roll"],
      [frame, "welcome-jitter"],
    ] as const) {
      element.classList.remove(name);
      void element.offsetWidth;
      element.classList.add(name);
    }
    picture.style.setProperty("--welcome-split", "9px");
    later(() => picture.style.removeProperty("--welcome-split"), 260);
    later(glitch, between(14000, 24000));
  };
  later(glitch, 9000);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Draws one of a few prepared frames of grey snow on each call. */
function tapeNoise(canvas: HTMLCanvasElement): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => undefined;
  const frames = Array.from({ length: 8 }, () => {
    const image = context.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < image.data.length; i += 4) {
      const value = (Math.random() * 255) | 0;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
    return image;
  });
  let next = 0;
  return () => {
    // Never the same frame twice running.
    next = (next + 1 + Math.floor(Math.random() * (frames.length - 1))) % frames.length;
    context.putImageData(frames[next], 0, 0);
  };
}

/** Motes in the sconce's light, which sits about 61% across and 36% down the render. */
function dustInLamplight(canvas: HTMLCanvasElement): (dt: number) => void {
  const context = canvas.getContext("2d");
  if (!context) return () => undefined;
  const scale = canvas.width / 1920;
  const lamp = { x: 0.612 * canvas.width, y: 0.36 * canvas.height };
  // Pre-render one soft glow sprite so each frame stamps images instead of allocating
  // 70 radial gradients per animation frame.
  const sprite = document.createElement("canvas");
  sprite.width = 32;
  sprite.height = 32;
  const sctx = sprite.getContext("2d");
  if (sctx) {
    const gradient = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, "rgba(255, 228, 190, 1)");
    gradient.addColorStop(1, "rgba(255, 228, 190, 0)");
    sctx.fillStyle = gradient;
    sctx.fillRect(0, 0, 32, 32);
  }
  const spawn = (anywhere: boolean) => {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random());
    return {
      x: lamp.x + Math.cos(angle) * r * 260 * scale,
      y:
        lamp.y +
        (40 + Math.sin(angle) * r * 300 * (anywhere ? 1 : 0.3) - (anywhere ? 0 : 200)) * scale,
      vx: (Math.random() - 0.5) * 4 * scale,
      vy: (2 + Math.random() * 6) * scale,
      radius: (0.6 + Math.random() * 1.8) * 3 * scale,
      phase: Math.random() * 10,
    };
  };
  const motes = Array.from({ length: 70 }, () => spawn(true));
  const rx = 280 * scale;
  const ry = 340 * scale;
  const yOff = 60 * scale;
  const maxY = lamp.y + 420 * scale;
  const sway = 3 * scale;
  return (dt) => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const mote of motes) {
      mote.phase += dt;
      mote.x += (mote.vx + sway * Math.sin(mote.phase * 0.7)) * dt;
      mote.y += mote.vy * dt;
      const d = Math.hypot((mote.x - lamp.x) / rx, (mote.y - lamp.y - yOff) / ry);
      if (d > 1.1 || mote.y > maxY) Object.assign(mote, spawn(false));
      // Drawn outside the picture's grade, so the light is dimmed here to match it.
      const glow = Math.max(0, 1 - d) * (0.55 + 0.45 * Math.sin(mote.phase * 2.3)) * 0.4;
      if (glow <= 0.005) continue;
      const r = mote.radius;
      context.globalAlpha = glow;
      context.drawImage(sprite, mote.x - r, mote.y - r, r * 2, r * 2);
    }
    context.globalAlpha = 1;
  };
}
