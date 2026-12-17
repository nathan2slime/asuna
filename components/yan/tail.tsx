import {
  Canvas,
  type CanvasRenderingContext2D,
  cleanup,
  createMotion,
  effect,
  Path2D,
  token,
  View,
  type ViewProps,
} from "nsh";
import { cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import { prefersReducedMotion } from "~/components/yan/yan-fx";

export type TailColor =
  "sakura" | "lavender" | "mint" | "sky" | "lemon" | "peach" | "coral" | "ink";
export type TailSize = "sm" | "md";
export type TailSide = "left" | "right";

export interface TailProps extends Pick<ViewProps, "class" | "style" | "testID"> {
  intensity?: YanIntensity;
  size?: TailSize;
  /** Side of the surface from which the tail emerges. */
  side?: TailSide;
  color?: TailColor;
  /** Dark tooltip treatment, compatible with the existing Yan Tooltip. */
  ink?: boolean;
  rim?: string;
  edge?: string;
  /** Distance of the pivot from the top or bottom of the enclosing surface. */
  top?: number;
  bottom?: number;
  /** Distance between the surface edge and the enclosing view's edge. */
  surfaceInset?: number;
}

// The original SVG uses pathLength=100. Canvas uses real path lengths;
// split the three cubic Béziers at normalized arc lengths instead.
type Point = readonly [number, number];
type Cubic = readonly [Point, Point, Point, Point];

const SPINE: readonly Cubic[] = [
  [
    [-100, 440],
    [120, 470],
    [330, 450],
    [430, 310],
  ],
  [
    [430, 310],
    [500, 210],
    [470, 70],
    [350, 70],
  ],
  [
    [350, 70],
    [290, 70],
    [260, 110],
    [270, 150],
  ],
];

const TAPER = [
  [0, 45, 110],
  [35, 62, 102],
  [52, 78, 94],
  [68, 90, 86],
  [82, 100, 78],
] as const;
const mix = (a: string, percent: number, b: string) =>
  `color-mix(in oklch, ${a} ${percent}%, ${b})`;

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
function splitCubic(c: Cubic, t: number): [Cubic, Cubic] {
  const a = lerp(c[0], c[1], t),
    b = lerp(c[1], c[2], t),
    d = lerp(c[2], c[3], t);
  const e = lerp(a, b, t),
    f = lerp(b, d, t),
    g = lerp(e, f, t);
  return [
    [c[0], a, e, g],
    [g, f, d, c[3]],
  ];
}
function pointAt(c: Cubic, t: number): Point {
  return splitCubic(c, t)[0][3];
}

const samples = 256;
const lengths = SPINE.map((c) => {
  const table = [0];
  let prev = c[0];
  for (let j = 1; j <= samples; j++) {
    const next = pointAt(c, j / samples);
    table.push(table[j - 1] + Math.hypot(next[0] - prev[0], next[1] - prev[1]));
    prev = next;
  }
  return table;
});
const totals = lengths.map((t) => t[samples]);
const total = totals.reduce((a, b) => a + b, 0);

function parameterAt(table: number[], distance: number) {
  if (distance <= 0) return 0;
  if (distance >= table[samples]) return 1;
  let lo = 0,
    hi = samples;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid] <= distance) lo = mid;
    else hi = mid;
  }
  return (lo + (distance - table[lo]) / (table[hi] - table[lo])) / samples;
}

function segment(from: number, to: number) {
  const path = new Path2D();
  const start = (total * from) / 100,
    end = (total * to) / 100;
  let offset = 0,
    begun = false;
  for (let i = 0; i < SPINE.length; i++) {
    const len = totals[i];
    const a = Math.max(0, start - offset),
      b = Math.min(len, end - offset);
    if (a < b) {
      const t0 = parameterAt(lengths[i], a),
        t1 = parameterAt(lengths[i], b);
      const prefix = splitCubic(SPINE[i], t1)[0];
      const part = splitCubic(prefix, t0 / t1)[1];
      if (!begun) {
        path.moveTo(...part[0]);
        begun = true;
      }
      path.bezierCurveTo(...part[1], ...part[2], ...part[3]);
    }
    offset += len;
  }
  return path;
}

const tapered = TAPER.map(([from, to, width]) => ({ width, path: segment(from, to) }));
const strips = [segment(52, 56), segment(65, 69)];
const tip = segment(86, 100);
const shine = segment(8, 66);

const GEOMETRY = {
  md: { width: 52, height: 46, padX: 18, padY: 8 },
  sm: { width: 28, height: 25, padX: 10, padY: 5 },
} as const;

/** Physical room for a wagging tail beyond its surface. */
export const TAIL_ROOM = { md: 64, sm: 36 } as const;

function paint(
  ctx: CanvasRenderingContext2D,
  size: TailSize,
  side: TailSide,
  rim: string,
  edge: string,
) {
  const g = GEOMETRY[size];
  const scale = Math.min(g.width / 640, g.height / 560);
  ctx.save();
  ctx.translate(
    side === "right" ? g.padX : g.width + g.padX,
    g.padY + (g.height - 560 * scale) / 2,
  );
  ctx.scale(side === "right" ? scale : -scale, scale);

  const gradient = ctx.createLinearGradient(0, 30, 0, 520);
  gradient.addColorStop(0, mix(rim, 74, "white"));
  gradient.addColorStop(0.55, rim);
  gradient.addColorStop(1, mix(rim, 76, edge));

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = mix(rim, 55, edge);
  for (const { path, width } of tapered) {
    ctx.lineWidth = width + 24;
    ctx.stroke(path);
  }
  ctx.strokeStyle = gradient;
  for (const { path, width } of tapered) {
    ctx.lineWidth = width;
    ctx.stroke(path);
  }

  ctx.lineCap = "butt";
  ctx.lineWidth = 98;
  ctx.strokeStyle = mix(rim, 68, edge);
  for (const path of strips) ctx.stroke(path);

  ctx.lineCap = "round";
  ctx.lineWidth = 78;
  ctx.strokeStyle = mix(rim, 26, "white");
  ctx.stroke(tip);

  ctx.translate(-12, -16);
  ctx.lineWidth = 16;
  ctx.strokeStyle = "#ffffff";
  ctx.globalAlpha = 0.5;
  ctx.stroke(shine);
  ctx.restore();
}

/**
 * Paint BEFORE the opaque bubble, as a sibling inside its positioned wrapper.
 * The bubble hides the root of the tail. No zero-size views or negative z-index.
 */
export function Tail(props: TailProps) {
  const wag = createMotion();
  const size = () => props.size ?? "md";
  const g = () => GEOMETRY[size()];
  const side = () => props.side ?? "right";
  const color = () => (props.ink ? "ink" : (props.color ?? "sakura"));
  const rim = () => props.rim ?? String(token(`yan-${color()}`));
  const edge = () => {
    const shade = color();
    return (
      props.edge ?? (shade === "ink" ? "oklch(0.22 0.06 335)" : String(token(`yan-${shade}-edge`)))
    );
  };
  const pivotY = () => g().padY + g().height * 0.785;
  const pivotX = () => (side() === "right" ? g().padX : g().width + g().padX);
  const w = () => g().width + g().padX * 2;
  const h = () => g().height + g().padY * 2;
  // The tail has a real box. Only its root crosses the surface edge.
  const edgeOffset = () => props.surfaceInset ?? 0;
  const allowed = () =>
    (props.intensity ?? "kawaii") === "kawaii" &&
    motionAllowed(props.intensity) &&
    !prefersReducedMotion();

  effect(() => {
    const direction = side() === "right" ? 1 : -1;
    wag.reset();
    if (allowed())
      void wag.play({
        duration: 1600,
        iterations: "infinite",
        easing: "easeInOut",
        keyframes: { rotate: [0, direction * 9, 0, -direction * 7, 0] },
      });
    return () => wag.stop();
  });
  cleanup(() => wag.stop());

  return (
    <View
      testID={props.testID}
      class={cx("absolute pointer-events-none overflow-visible", props.class)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width: w(),
          height: h(),
          overflow: "visible",
          top: props.top === undefined ? undefined : props.top - pivotY(),
          bottom: props.top !== undefined ? undefined : (props.bottom ?? 22) - (h() - pivotY()),
          right: side() === "right" ? edgeOffset() - (w() - pivotX()) : undefined,
          left: side() === "left" ? edgeOffset() - pivotX() : undefined,
          transformOrigin: [pivotX(), pivotY()],
        },
        wag.style,
        props.style,
      ]}
    >
      <Canvas
        accessible={false}
        class="pointer-events-none"
        style={{ width: w(), height: h() }}
        draw={(ctx) => paint(ctx, size(), side(), rim(), edge())}
      />
    </View>
  );
}
