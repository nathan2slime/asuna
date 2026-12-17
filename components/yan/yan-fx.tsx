// Adapted from Meoki's MIT-licensed registry/yan/lib/yan-fx.ts. See LICENSE.
// NSH supplies the canvas, root coordinates, color tokens and frame scheduling.
// Mount <YanEffects /> once in each root that needs viewport effects.
// The simulation runs on requestAnimationFrame, not in Canvas.draw.
import {
  type Bounds,
  Canvas,
  type CanvasRenderingContext2D,
  cleanup,
  effect,
  Overlay,
  reduceMotion,
  signal,
  token,
  type ViewProps,
  type ViewRef,
} from "nsh";
import type { YanIntensity } from "~/components/yan/shared";

export type { YanIntensity } from "~/components/yan/shared";

export type FxShape = "sparkle" | "heart" | "star" | "petal" | "bubble" | "dot" | "puff";

export type FxPoint = { x: number; y: number };

export type FxRect = FxPoint & { width: number; height: number };
export type FxTarget = FxPoint | FxRect;

export function rectOf(measure: { bounds: Bounds; pagePosition: FxPoint }): FxRect {
  return { ...measure.pagePosition, ...measure.bounds.size };
}

// Preserve the caller's ref, and never replay an asynchronous measurement
// on a different root or a ref that has since been replaced.
export function createAnchor(forward?: ViewProps["ref"]) {
  let node: ViewRef | undefined;
  const ref =
    typeof forward === "object"
      ? forward
      : (view: ViewRef) => {
          node = view;
          forward?.(view);
        };
  const current = () => (typeof ref === "function" ? node : ref);

  async function rect(): Promise<FxRect | undefined> {
    const view = current();
    if (!view) return;
    try {
      const measure = await view.measure();
      if (!measure || current() !== view) return;
      const r = rectOf(measure);
      if (
        validPoint(r) &&
        Number.isFinite(r.width) &&
        Number.isFinite(r.height) &&
        r.width > 0 &&
        r.height > 0
      )
        return r;
    } catch {
      // Native view may have unmounted before the measurement resolved.
    }
  }

  return {
    ref,
    rect,
    async at(run: (rect: FxRect) => void) {
      const owner = instance;
      if (!owner || !active()) return;
      const r = await rect();
      if (r && owner === instance && active()) run(r);
    },
  };
}

export interface BurstOptions {
  /** Shapes to pick from, in turn. */
  shapes?: FxShape[];
  /** Number of particles. */
  count?: number;
  /** Onomatopoeia sticker drawn at the origin, e.g. "ぷにっ". */
  word?: string | null;
  /** How the sticker arrives: `"pop"` springs up from nothing, `"slam"` lands from above like manga lettering. */
  wordStyle?: "pop" | "slam";
  /**
   * Colors to pick from. Accepts any CSS color, or a custom property name
   * like "--yan-fx-1", which is resolved against :root.
   */
  colors?: string[];
  /** Velocity multiplier. 1 = default. */
  power?: number;
  /** Base particle size in CSS px. */
  size?: number;
  /** Direction of the burst in radians (0 = right, -PI/2 = up). */
  angle?: number;
  /** Arc the particles spread over, in radians. Full circle by default. */
  spread?: number;
  /** Downward acceleration in px/s². Bubbles and puffs always float up. */
  gravity?: number;
  /** Draw a soft shockwave ring at the origin. */
  ring?: boolean;
  /** Draw manga emphasis lines around the origin. */
  lines?: boolean;
}

const DEFAULT_COLORS = ["--yan-fx-1", "--yan-fx-2", "--yan-fx-3", "--yan-fx-4", "--yan-fx-5"];
const FALLBACK_COLORS = ["#ff9cc6", "#c9a7ff", "#8fe3c0", "#ffe27a", "#9fd3ff"];
const MAX_PARTICLES = 400;

/** Ready-made recipes so every component feels like part of one family. */
export const fxPresets: Record<Exclude<YanIntensity, "off">, BurstOptions> = {
  subtle: { shapes: ["sparkle", "dot"], count: 7, power: 0.7, size: 7, word: null },
  kawaii: {
    shapes: ["sparkle", "heart", "star", "dot"],
    count: 10,
    power: 1,
    size: 11,
    ring: true,
    wordStyle: "slam",
  },
};

export type FxRecipe =
  "sparkles" | "hearts" | "stars" | "petals" | "bubbles" | "confetti" | "puffs";

/** Named bursts for a component's `fx` prop: `<Button fx={fxRecipes.hearts} />`. */
export const fxRecipes: Record<FxRecipe, BurstOptions> = {
  sparkles: { shapes: ["sparkle", "dot"], count: 14, power: 1.1, size: 10, ring: true },
  hearts: {
    shapes: ["heart"],
    colors: ["--yan-fx-1", "--yan-sakura"],
    count: 9,
    power: 0.75,
    size: 12,
    spread: 1.5,
    gravity: 60,
    ring: false,
  },
  stars: {
    shapes: ["star", "sparkle"],
    colors: ["--yan-fx-4", "--yan-fx-2"],
    count: 10,
    power: 1.3,
    size: 11,
    ring: true,
  },
  petals: {
    shapes: ["petal"],
    colors: ["--yan-fx-1", "--yan-sakura"],
    count: 16,
    power: 0.8,
    size: 10,
    ring: false,
  },
  bubbles: {
    shapes: ["bubble"],
    colors: ["--yan-fx-5", "--yan-fx-3"],
    count: 9,
    power: 0.5,
    size: 11,
    spread: 2.2,
    ring: false,
  },
  puffs: { shapes: ["puff"], count: 3, power: 0.6, size: 11, spread: 1.2, ring: false },
  confetti: {
    shapes: ["dot", "star", "heart", "sparkle"],
    colors: DEFAULT_COLORS,
    count: 24,
    power: 1.5,
    size: 8,
    spread: 1.4,
    gravity: 700,
    ring: false,
  },
};

/** Words Yan reaches for when a component doesn't specify one. */
export const fxWords = ["ぷにっ", "キラッ", "ぽよん", "ふわっ", "ドキッ"];

export function pickWord(words: readonly string[] = fxWords) {
  const pool = words.length ? words : fxWords;
  return pool[Math.floor(Math.random() * pool.length)];
}

export const prefersReducedMotion = reduceMotion;
const active = () => !!instance && !reduceMotion();
const validPoint = (p: FxPoint) => Number.isFinite(p.x) && Number.isFinite(p.y);
const finite = (n: number | undefined, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? n : fallback;
const isRect = (p: FxTarget): p is FxRect => "width" in p && "height" in p;
export const pointOf = (p: FxTarget): FxPoint =>
  isRect(p) ? { x: p.x + p.width / 2, y: p.y + p.height / 2 } : { x: p.x, y: p.y };

/* ------------------------------------------------------------------------ */
/* Public effects                                                            */
/* ------------------------------------------------------------------------ */

/** Fire a burst at a viewport point or at the center of an element. */
export function burst(target: FxTarget, options: BurstOptions = {}) {
  if (!active()) return;
  const point = pointOf(target);
  if (validPoint(point)) engine().burst(point, options);
}

export function burstFromEvent(
  event: { pagePosition: FxPoint; position?: FxPoint },
  options: BurstOptions = {},
  fallback?: FxTarget,
) {
  // NSH reports the view origin for keyboard activation. Callers that know
  // the bounds may supply a center fallback; native events have no detail.
  const origin = event.position?.x === 0 && event.position?.y === 0;
  burst(fallback && origin ? fallback : event.pagePosition, options);
}

export interface PuffOptions {
  count?: number;
  /** Direction the clouds roll in, radians (0 = right, -PI/2 = up). */
  angle?: number;
  spread?: number;
  size?: number;
  power?: number;
  /** Outline color. CSS color or custom property name. */
  color?: string;
}

/** "Pofu": little cumulus clouds that roll away and dissolve. */
export function puff(target: FxTarget, o: PuffOptions = {}) {
  burst(target, puffOptions(o));
}

function puffOptions(o: PuffOptions): BurstOptions {
  return {
    shapes: ["puff"],
    count: o.count ?? 3,
    angle: o.angle ?? -Math.PI / 2,
    spread: o.spread ?? 1.2,
    size: o.size ?? 11,
    power: o.power ?? 0.6,
    colors: [o.color ?? "--yan-fx-1"],
  };
}

export interface LinesOptions {
  color?: string;
  count?: number;
  /** How far the lines reach out, in px. */
  reach?: number;
}

/** Manga emphasis lines radiating around an element (or a point), redrawn each frame like hand-inked cels. */
export function speedLines(target: FxTarget, o: LinesOptions = {}) {
  if (active() && validPoint(pointOf(target))) drawLines(engine(), target, o);
}

function drawLines(layer: FxEngine, target: FxTarget, o: LinesOptions) {
  let c: FxPoint;
  let rx = 14;
  let ry = 14;
  if (isRect(target)) {
    const r = target;
    c = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    rx = r.width / 2 + 10;
    ry = r.height / 2 + 10;
  } else c = target;
  const color = resolveColors([o.color ?? "--yan-fx-1"])[0];
  const n = Math.max(
    0,
    Math.min(100, Math.floor(finite(o.count, Math.round(Math.min(26, 12 + (rx + ry) / 14))))),
  );
  const reach = Math.max(0, finite(o.reach, 26));

  layer.draw(0.26, (ctx, t, k) => {
    const rnd = seeded(Math.floor(t * 22) + 1);
    ctx.fillStyle = color;
    ctx.globalAlpha = 1 - k * k;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.34;
      const inner = 1 + rnd() * 0.14 + k * 0.3;
      const px = Math.cos(a) * rx * inner;
      const py = Math.sin(a) * ry * inner;
      const d = Math.hypot(px, py) || 1;
      const ux = px / d;
      const uy = py / d;
      const len = reach * (0.45 + rnd()) * (1 - k * 0.4);
      const half = len * (0.06 + rnd() * 0.05);
      const fx = px + ux * len;
      const fy = py + uy * len;
      ctx.moveTo(c.x + px, c.y + py);
      ctx.lineTo(c.x + fx - uy * half, c.y + fy + ux * half);
      ctx.lineTo(c.x + fx + uy * half, c.y + fy - ux * half);
      ctx.closePath();
    }
    ctx.fill();
  });
}

/**
 * A sakura blooms around the target: five petals unfold from behind it, sway
 * for a moment, then let go and drift down.
 */
export function bloom(target: FxTarget, o: { color?: string; size?: number } = {}) {
  if (!active()) return;
  const c = pointOf(target);
  const half = isRect(target) ? Math.max(target.width, target.height) / 2 : 12;
  const r = o.size ?? half * 0.8;
  const [color, light] = resolveColors([o.color ?? "--yan-fx-1", "--yan-sakura"]);
  const tilt = (Math.random() - 0.5) * 0.5;
  const e = engine();
  let released = false;

  e.draw(
    0.95,
    (ctx, t) => {
      const leaving = Math.max(0, (t - 0.55) / 0.4);
      for (let i = 0; i < 5; i++) {
        // each petal opens a beat after the one before it
        const u = Math.min(1, Math.max(0, (t - i * 0.045) / 0.3));
        const open = easeOutBack(u) * (1 - leaving);
        if (open <= 0.02) continue;
        const a = -Math.PI / 2 + (i / 5) * Math.PI * 2 + tilt + Math.sin(t * 7 + i) * 0.05;
        const pr = r * open;
        const d = half * 0.9 + pr * 0.82;
        ctx.save();
        ctx.globalAlpha = 0.95 * (1 - leaving);
        ctx.translate(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = color;
        ctx.beginPath();
        tracePetal(ctx, pr);
        ctx.fill();
        // a paler heart to the petal, so it reads as soft rather than flat
        ctx.globalAlpha = 0.95 * (1 - leaving) * 0.55;
        ctx.fillStyle = "#ffffff";
        ctx.translate(0, -pr * 0.12);
        ctx.beginPath();
        tracePetal(ctx, pr * 0.5);
        ctx.fill();
        ctx.restore();
      }
    },
    undefined,
    (t) => {
      if (t > 0.55 && !released) {
        released = true;
        e.burst(c, {
          shapes: ["petal"],
          count: 5,
          power: 0.38,
          size: r * 0.8,
          colors: [color, light],
        });
        e.burst(c, { shapes: ["sparkle"], count: 3, power: 0.5, size: 7, colors: ["--yan-fx-4"] });
      }
    },
  );
}

/** A manga emotion mark ("！", "♪", "Zzz", "♡") that pops off the corner of an element and drifts up. */
export function emote(
  target: FxTarget,
  glyph: string,
  o: { color?: string; size?: number; side?: "left" | "right" } = {},
) {
  if (!active()) return;
  const side = o.side ?? "right";
  let p: FxPoint;
  if (isRect(target)) {
    const r = target;
    p = { x: side === "right" ? r.x + r.width - 1 : r.x + 1, y: r.y - 5 };
  } else p = { x: target.x, y: target.y };
  engine().sticker({
    text: glyph,
    x: p.x,
    y: p.y,
    size: o.size ?? 17,
    life: 0.95,
    rise: 30,
    rot: (side === "right" ? 1 : -1) * (0.16 + Math.random() * 0.14),
    color: resolveColors([o.color ?? "--yan-fx-ink"])[0],
    slam: false,
  });
}

/** A little comet (a heart by default) that arcs from one place to another and pops on arrival. */
export function fly(
  from: FxTarget,
  to: FxTarget,
  o: {
    color?: string;
    size?: number;
    duration?: number;
    onArrive?: () => void;
    arrive?: BurstOptions;
  } = {},
) {
  if (!active()) {
    o.onArrive?.();
    return;
  }
  const a = pointOf(from);
  const b = pointOf(to);
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const ctrl = {
    x: (a.x + b.x) / 2 + (b.y - a.y) * 0.25,
    y: (a.y + b.y) / 2 - Math.max(24, dist * 0.35),
  };
  const color = resolveColors([o.color ?? "--yan-fx-1"])[0];
  const size = o.size ?? 9;
  const e = engine();
  let lastTrail = 0;
  const positionAt = (k: number) => {
    const u = k * k * (3 - 2 * k);
    const v = 1 - u;
    return {
      x: v * v * a.x + 2 * v * u * ctrl.x + u * u * b.x,
      y: v * v * a.y + 2 * v * u * ctrl.y + u * u * b.y,
    };
  };

  e.draw(
    o.duration ?? Math.min(0.55, 0.28 + dist / 1400),
    (ctx, t, k) => {
      const { x, y } = positionAt(k);
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 22) * 0.3);
      ctx.fillStyle = color;
      ctx.beginPath();
      traceHeart(ctx, size * (0.8 + 0.4 * Math.sin(k * Math.PI)));
      ctx.fill();
    },
    () => {
      e.burst(b, {
        shapes: ["heart", "sparkle"],
        count: 7,
        power: 0.55,
        size: 8,
        ring: true,
        colors: [color],
        ...o.arrive,
      });
      o.onArrive?.();
    },
    (t, k) => {
      if (t - lastTrail > 0.03) {
        lastTrail = t;
        e.burst(positionAt(k), {
          shapes: ["dot", "sparkle"],
          count: 1,
          power: 0.12,
          size: 5,
          gravity: 80,
          colors: [color],
        });
      }
    },
  );
}

// A translucent white highlight follows the surface, independent of its press transform.
export function glow(el: FxRect, duration = 460) {
  if (!active()) return;
  engine().draw(duration / 1000, (ctx, _, k) => {
    ctx.globalAlpha = 0.22 * Math.sin(k * Math.PI);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(el.x, el.y, el.width, el.height, Math.min(24, el.height / 2));
    ctx.fill();
  });
}

/** The full "it landed" beat: a soft glow, emphasis lines and clouds rolling off both ends. */
export function impact(el: FxRect, o: { color?: string; glow?: boolean; lines?: boolean } = {}) {
  if (!active()) return;
  if (o.glow !== false) glow(el);
  if (o.lines !== false) speedLines(el, { color: o.color });
  const r = el;
  const y = r.y + r.height - Math.min(8, r.height / 3);
  puff({ x: r.x + 6, y }, { angle: -Math.PI * 0.9, spread: 0.7, count: 2, color: o.color });
  puff(
    { x: r.x + r.width - 6, y },
    { angle: -Math.PI * 0.1, spread: 0.7, count: 2, color: o.color },
  );
}

/* ------------------------------------------------------------------------ */
/* Engine                                                                    */
/* ------------------------------------------------------------------------ */

type Particle = {
  shape: FxShape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  color: string;
  t: number;
  life: number;
  gravity: number;
  phase: number;
  // puffs are drawn "on twos": position and size only update every other frame
  step: number;
  dx: number;
  dy: number;
};

type Sticker = {
  text: string;
  x: number;
  y: number;
  t: number;
  life: number;
  size: number;
  rise: number;
  scale: number;
  vScale: number;
  rot: number;
  color: string;
  slam: boolean;
};

type Ring = { x: number; y: number; t: number; life: number; size: number; color: string };

type Drawing = {
  t: number;
  life: number;
  draw: (ctx: CanvasRenderingContext2D, t: number, k: number) => void;
  end?: () => void;
  update?: (t: number, k: number) => void;
};

let instance: FxEngine | null = null;
const rootLayers: FxEngine[] = [];

function engine() {
  if (!instance) throw new Error("Mount YanEffects before starting an effect");
  return instance;
}

class FxEngine {
  private particles: Particle[] = [];
  private stickers: Sticker[] = [];
  private rings: Ring[] = [];
  private drawings: Drawing[] = [];
  private last: number | undefined;
  private disposed = false;
  readonly running = signal(false);
  readonly frame = signal(0);

  puff(point: FxPoint, options: PuffOptions = {}) {
    this.burst(point, puffOptions(options));
  }

  speedLines(target: FxTarget, options: LinesOptions = {}) {
    if (!this.disposed && !reduceMotion() && validPoint(pointOf(target)))
      drawLines(this, target, options);
  }

  burst(origin: FxPoint, o: BurstOptions = {}) {
    if (this.disposed || reduceMotion() || !validPoint(origin)) return;
    const colors = resolveColors(o.colors?.length ? o.colors : DEFAULT_COLORS);
    const shapes: FxShape[] = o.shapes?.length ? o.shapes : ["sparkle"];
    const count = Math.max(
      0,
      Math.floor(Math.min(finite(o.count, 10), MAX_PARTICLES - this.particles.length)),
    );
    const power = Math.max(0, finite(o.power, 1));
    const size = Math.max(0, finite(o.size, 9));
    const spread = Math.max(0, finite(o.spread, Math.PI * 2));
    const angle = finite(o.angle, -Math.PI / 2);

    for (let i = 0; i < count; i++) {
      const shape = shapes[i % shapes.length];
      const a = angle + (Math.random() - 0.5) * spread;
      const isBubble = shape === "bubble";
      const isPetal = shape === "petal";
      const isPuff = shape === "puff";
      const speed = (isPuff ? 70 + Math.random() * 90 : 140 + Math.random() * 220) * power;
      this.particles.push({
        shape,
        x: origin.x,
        y: origin.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - (isPuff ? 0 : isBubble ? 60 : 40),
        rot: Math.random() * Math.PI * 2,
        vr: isPuff ? 0 : (Math.random() - 0.5) * (isPetal ? 6 : 10),
        size: size * (isPuff ? 0.75 + Math.random() * 0.5 : 0.6 + Math.random() * 0.7),
        color: colors[Math.floor(Math.random() * colors.length)],
        t: 0,
        life: isPuff
          ? 0.42 + Math.random() * 0.22
          : 0.55 + Math.random() * 0.45 + (isPetal || isBubble ? 0.6 : 0),
        gravity: isPuff ? -50 : isBubble ? -140 : isPetal ? 120 : finite(o.gravity, 420),
        phase: Math.random() * Math.PI * 2,
        step: -1,
        dx: origin.x,
        dy: origin.y,
      });
    }

    if (o.ring) {
      this.rings.push({
        x: origin.x,
        y: origin.y,
        t: 0,
        life: 0.45,
        size: size * 4.2 * power,
        color: colors[0],
      });
    }

    if (o.lines) drawLines(this, origin, { color: o.colors?.[0] });

    if (o.word) {
      this.sticker({
        text: o.word,
        x: origin.x,
        y: origin.y - 20,
        size: 26,
        life: 0.95,
        rise: 26,
        rot: (Math.random() - 0.5) * 0.36,
        color: resolveColors(["--yan-fx-ink"])[0] ?? "#e0569b",
        slam: o.wordStyle === "slam",
      });
    }

    this.wake();
  }

  sticker(s: Omit<Sticker, "t" | "scale" | "vScale">) {
    if (this.disposed || reduceMotion()) return;
    this.stickers.push({ ...s, t: 0, scale: s.slam ? 2.3 : 0, vScale: 0 });
    this.wake();
  }

  draw(life: number, draw: Drawing["draw"], end?: () => void, update?: Drawing["update"]) {
    if (this.disposed || reduceMotion()) return;
    this.drawings.push({ t: 0, life: Math.max(0.001, finite(life, 0.3)), draw, end, update });
    this.wake();
  }

  private wake() {
    if (this.disposed || reduceMotion()) return;
    if (
      this.particles.length ||
      this.stickers.length ||
      this.rings.length ||
      this.drawings.length
    ) {
      this.running.set(true);
    }
  }

  clear() {
    this.particles = [];
    this.stickers = [];
    this.rings = [];
    this.drawings = [];
    this.last = undefined;
    this.running.set(false);
    this.frame.set(0);
  }

  dispose() {
    this.disposed = true;
    this.clear();
  }

  // Simulation happens exactly once per scheduled native frame.
  // Canvas.draw can also run on layout or theme changes and must not advance time.
  advance(now: number) {
    if (this.disposed || reduceMotion()) {
      this.clear();
      return;
    }
    const dt =
      this.last === undefined ? 1 / 60 : Math.max(0, Math.min((now - this.last) / 1000, 1 / 30));
    this.last = now;

    // Drawings can emit particles and start more drawings from callbacks.
    const drawings = this.drawings;
    this.drawings = [];
    for (const d of drawings) {
      d.t = Math.min(d.t + dt, d.life);
      d.update?.(d.t, d.t / d.life);
      if (this.disposed) return;
      if (d.t >= d.life) {
        d.end?.();
        if (this.disposed) return;
      } else {
        this.drawings.push(d);
      }
    }

    this.rings = this.rings.filter((r) => {
      r.t += dt;
      return r.t < r.life;
    });

    this.particles = this.particles.filter((p) => {
      p.t += dt;
      if (p.t >= p.life) return false;
      const drag = Math.exp(-(p.shape === "puff" ? 4.2 : 3.2) * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.shape === "petal") p.x += Math.sin(p.t * 5 + p.phase) * 40 * dt;
      p.rot += p.vr * dt;

      // Hold the puff's position and drawing at the original ~14 fps.
      if (p.shape === "puff") {
        const step = Math.floor(p.t * 14);
        if (step !== p.step) {
          p.step = step;
          p.dx = p.x;
          p.dy = p.y;
        }
      }
      return true;
    });

    this.stickers = this.stickers.filter((s) => {
      s.t += dt;
      if (s.t >= s.life) return false;
      const k = s.slam ? 560 : 420;
      const damping = s.slam ? 21 : 16;
      s.vScale += (k * (1 - s.scale) - damping * s.vScale) * dt;
      s.scale += s.vScale * dt;
      if (!s.slam || s.t > 0.16) s.y -= s.rise * dt;
      return true;
    });

    if (
      !this.particles.length &&
      !this.stickers.length &&
      !this.rings.length &&
      !this.drawings.length
    ) {
      this.last = undefined;
      this.running.set(false);
    }

    this.frame.set(now);
  }

  // NSH replaces the entire recorded canvas on each draw.
  // Repaint the snapshot without mutating physics or emitting new effects.
  paint = (ctx: CanvasRenderingContext2D) => {
    this.frame();
    if (this.disposed || reduceMotion()) return;

    for (const d of this.drawings) {
      ctx.save();
      try {
        d.draw(ctx, d.t, d.t / d.life);
      } finally {
        ctx.restore();
      }
    }

    for (const r of this.rings) {
      const k = r.t / r.life;
      const e = 1 - (1 - k) ** 3;
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1 + (1 - k) * 5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 6 + r.size * e, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.particles) drawParticle(ctx, p);
    for (const s of this.stickers) drawSticker(ctx, s);
  };
}

// Local effects retain their own coordinates and never replace root effects.
export function createFxLayer() {
  const fx = new FxEngine();
  effect(() => {
    if (reduceMotion()) {
      fx.clear();
      return;
    }
    if (!fx.running()) return;
    let cancelled = false;
    let handle = 0;
    const next = (time: number) => {
      if (cancelled) return;
      fx.advance(time);
      if (!cancelled && fx.running()) handle = requestAnimationFrame(next);
    };
    handle = requestAnimationFrame(next);
    return () => {
      cancelled = true;
      cancelAnimationFrame(handle);
    };
  });
  cleanup(() => fx.dispose());
  return fx;
}

function EffectsCanvas() {
  const fx = createFxLayer();
  rootLayers.push(fx);
  instance = fx;
  cleanup(() => {
    const index = rootLayers.indexOf(fx);
    if (index !== -1) rootLayers.splice(index, 1);
    instance = rootLayers[rootLayers.length - 1] ?? null;
  });
  return (
    <If when={fx.running()}>
      {/* No anchor: this is a fixed, full-root layer, not a positioned popup. */}
      <Overlay class="inset-0 pointer-events-none">
        <Canvas
          class="absolute inset-0 pointer-events-none"
          accessible={false}
          accessibilityElementsHidden
          testID="yan-sparkles"
          draw={fx.paint}
        />
      </Overlay>
    </If>
  );
}

export function YanEffects() {
  return (
    <If when={!reduceMotion()}>
      <EffectsCanvas />
    </If>
  );
}

/* ------------------------------------------------------------------------ */
/* Drawing                                                                   */
/* ------------------------------------------------------------------------ */

function easeOutBack(x: number) {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

/** Small deterministic PRNG, so a "hand-drawn" frame stays stable for as long as it is held. */
function seeded(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

function traceHeart(ctx: CanvasRenderingContext2D, r: number) {
  ctx.moveTo(0, r * 0.85);
  ctx.bezierCurveTo(-r * 1.25, -r * 0.05, -r * 0.65, -r * 1.05, 0, -r * 0.42);
  ctx.bezierCurveTo(r * 0.65, -r * 1.05, r * 1.25, -r * 0.05, 0, r * 0.85);
}

/** Sakura petal: notched tip at the top, pointed base at the bottom. */
function tracePetal(ctx: CanvasRenderingContext2D, r: number) {
  ctx.moveTo(-r * 0.28, -r);
  ctx.quadraticCurveTo(0, -r * 0.62, r * 0.28, -r);
  ctx.bezierCurveTo(r * 0.95, -r * 0.55, r * 0.6, r * 0.7, 0, r);
  ctx.bezierCurveTo(-r * 0.6, r * 0.7, -r * 0.95, -r * 0.55, -r * 0.28, -r);
}

const PUFF_LOBES = [
  [0, 0, 1],
  [-0.78, 0.16, 0.62],
  [0.74, 0.2, 0.66],
  [0.1, -0.52, 0.62],
] as const;

function drawPuff(ctx: CanvasRenderingContext2D, p: Particle) {
  // Hold each drawing for two frames (~14 fps): the cel-animation look.
  const step = Math.max(0, p.step);
  const k = step / 14 / p.life;
  const grow = easeOutBack(Math.min(k / 0.22, 1));
  const fade = k > 0.45 ? Math.max(0, 1 - (k - 0.45) / 0.55) : 1;
  const r = p.size * grow * (0.3 + 0.7 * fade);
  if (r < 0.6) return;

  ctx.save();
  ctx.translate(p.dx, p.dy);
  ctx.rotate(p.rot);
  ctx.globalAlpha = Math.min(1, fade * 2.2);
  ctx.strokeStyle = p.color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const [x, y, s] of PUFF_LOBES) {
    ctx.moveTo(x * r + r * s, y * r);
    ctx.arc(x * r, y * r, r * s, 0, Math.PI * 2);
    ctx.closePath();
  }
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle) {
  if (p.shape === "puff") return drawPuff(ctx, p);

  const k = p.t / p.life;
  const pop = easeOutBack(Math.min(p.t / 0.18, 1));
  const r = p.size * pop * (1 - k * 0.45);
  if (r <= 0.2) return;
  const twinkle = p.shape === "sparkle" ? 0.75 + 0.25 * Math.sin(p.t * 30 + p.phase) : 1;

  ctx.save();
  ctx.globalAlpha = (1 - k * k) * twinkle;
  ctx.translate(p.x, p.y);
  ctx.rotate(p.shape === "heart" ? Math.sin(p.t * 8 + p.phase) * 0.35 : p.rot);
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();

  switch (p.shape) {
    case "sparkle":
      // Four-point "kira" star with pinched, curved sides.
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * 0.12, -r * 0.12, r, 0);
      ctx.quadraticCurveTo(r * 0.12, r * 0.12, 0, r);
      ctx.quadraticCurveTo(-r * 0.12, r * 0.12, -r, 0);
      ctx.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r);
      ctx.fill();
      break;
    case "heart":
      traceHeart(ctx, r);
      ctx.fill();
      break;
    case "star": {
      // Chubby five-point star: filled, then stroked with round joins.
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.5 : r;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.lineWidth = r * 0.35;
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "petal":
      tracePetal(ctx, r);
      ctx.fill();
      break;
    case "bubble":
      ctx.lineWidth = Math.max(1.5, r * 0.16);
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.globalAlpha = (1 - k * k) * twinkle * 0.9;
      ctx.fillStyle = "#ffffff";
      ctx.arc(-r * 0.38, -r * 0.38, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "dot":
      ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
  ctx.restore();
}

function drawSticker(ctx: CanvasRenderingContext2D, s: Sticker) {
  const k = s.t / s.life;
  const fadeOut = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  const fadeIn = s.slam ? Math.min(1, s.t / 0.05) : 1;
  const size = s.size;
  const scale = Math.max(0, s.scale);

  ctx.save();
  ctx.globalAlpha = Math.max(0, fadeOut * fadeIn);
  ctx.translate(s.x, s.y);
  ctx.rotate(s.rot);
  ctx.scale(scale, scale);
  ctx.font = `900 ${size}px ${stickerFont()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  // Sticker look: thick white outline with a soft drop shadow, then the fill.
  ctx.shadowColor = "rgba(120, 40, 90, 0.28)";
  ctx.shadowOffsetY = 3;
  ctx.shadowBlur = 6;
  ctx.lineWidth = size * 0.42;
  ctx.strokeStyle = "#ffffff";
  ctx.strokeText(s.text, 0, 0);
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.fillStyle = s.color;
  ctx.fillText(s.text, 0, 0);
  ctx.restore();
}

function readToken(name: string): unknown {
  try {
    return token(name as Parameters<typeof token>[0]);
  } catch {
    return undefined;
  }
}

function stickerFont() {
  const custom = readToken("yan-font-fx");
  return (
    (typeof custom === "string" && custom.trim() ? `${custom.trim()}, ` : "") +
    '"M PLUS Rounded 1c", "Zen Maru Gothic", "Hiragino Maru Gothic ProN", "Yu Gothic UI", "Meiryo", sans-serif'
  );
}

function resolveColors(list: string[]): string[] {
  return (list.length ? list : DEFAULT_COLORS).map((c, i) => {
    if (!c.startsWith("--")) return c;
    const name = c.slice(2);
    const resolved = readToken(name);
    if (typeof resolved === "string" && resolved.trim()) return resolved;
    if (name === "yan-fx-ink") return "#e0569b";
    if (name === "yan-sakura") return FALLBACK_COLORS[0];
    const index = DEFAULT_COLORS.indexOf(c);
    return FALLBACK_COLORS[(index >= 0 ? index : i) % FALLBACK_COLORS.length];
  });
}
