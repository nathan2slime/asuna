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

export type EarsColor = "sakura" | "lavender" | "mint" | "sky" | "lemon" | "peach";

export type EarsKind = "neko" | "kitsune" | "kuma";

export const EAR_HEADROOM = 60;
const CANVAS_PAD = 10;

const EAR_GEOMETRY = {
  neko: { width: 60, height: 52, boxWidth: 60, boxHeight: 52, inset: "13%", under: 12 },
  kitsune: { width: 52, height: 52, boxWidth: 60, boxHeight: 60, inset: "12%", under: 10 },
  kuma: { width: 48, height: 48, boxWidth: 48, boxHeight: 48, inset: "0%", under: 22 },
} as const;

const NEKO = new Path2D("M4 52C4 34 12 14 25 4.5C28 2.3 32 2.3 35 4.5C48 14 56 34 56 52Z");
const NEKO_INNER = new Path2D(
  "M15 52C15 39 20 25 27.5 17.5C29 16 31 16 32.5 17.5C40 25 45 39 45 52Z",
);
const NEKO_FLUFF = new Path2D(
  "M18 52C18 44 19.5 37.5 22 34Q23.5 32 24.8 34.5C25.8 36.8 26.6 38.6 27.6 40C28 36 28.8 32.6 29.6 30.4Q30.6 28.2 31.6 30.6C32.6 33.5 33.2 37 33.6 40C34.4 38.6 35.2 37.4 36 36.4Q37.4 34.8 38.4 36.8C40.6 41 42 46 42 52Z",
);
const NEKO_SHINE = new Path2D("M10.5 38C12.5 28 17.5 18 25 11");

const KITSUNE = new Path2D("M6 60C6 40 14 16 26.5 4C28.5 2.2 31.5 2.2 33.5 4C46 16 54 40 54 60Z");
const KITSUNE_INNER = new Path2D(
  "M16 60C16 45 21 28 28 19C29.2 17.6 30.8 17.6 32 19C39 28 44 45 44 60Z",
);
const KITSUNE_FLUFF = new Path2D(
  "M19 60C19 51 20.5 43.5 23 39Q24.5 37 25.8 39.8C26.8 42.6 27.6 45 28.6 46.6C29 42 29.6 37.6 30.2 34.6Q31 32 32 34.8C33 38.6 33.4 43 33.8 46.4C34.6 44.4 35.4 41.4 36.2 41.4Q37.6 39.6 38.6 42C40.4 47 41 54 41 60Z",
);
const KITSUNE_SHINE = new Path2D("M12 45C14 33 19 21 26 12.5");
const KUMA_SHINE = new Path2D("M7 18C9 11.5 13.5 7 19.5 5.5");

// Resolve the theme before drawing. NSH token() returns native CSS colors,
// so no unresolvable browser custom properties or SVG gradient IDs are needed.
const mix = (a: string, percent: number, b: string) =>
  `color-mix(in oklch, ${a} ${percent}%, ${b})`;

function drawEar(
  ctx: CanvasRenderingContext2D,
  kind: EarsKind,
  side: "left" | "right",
  rim: string,
  edge: string,
) {
  const geometry = EAR_GEOMETRY[kind];
  const h = geometry.boxHeight;

  // Extra canvas room preserves the original SVG's overflow-visible artwork.
  ctx.save();
  ctx.translate(CANVAS_PAD, CANVAS_PAD);
  ctx.scale(geometry.width / geometry.boxWidth, geometry.height / h);
  if (side === "right") {
    ctx.translate(geometry.boxWidth, 0);
    ctx.scale(-1, 1);
  }

  if (kind !== "kuma") {
    ctx.translate(30, h);
    ctx.rotate((-8 * Math.PI) / 180);
    ctx.translate(-30, -h);
  }

  const fur = ctx.createLinearGradient(0, 0, 0, h);
  fur.addColorStop(0, mix(rim, 70, "white"));
  fur.addColorStop(0.55, rim);
  fur.addColorStop(1, mix(rim, 75, edge));

  const inner = ctx.createLinearGradient(0, 0, 0, h);
  inner.addColorStop(0, mix(rim, 62, edge));
  inner.addColorStop(1, mix(rim, 25, edge));

  function shine(path: Path2D) {
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.stroke(path);
    ctx.restore();
  }

  ctx.fillStyle = fur;
  ctx.strokeStyle = mix(rim, 55, edge);
  ctx.lineWidth = 1.2;
  ctx.lineJoin = "round";

  if (kind === "kuma") {
    ctx.beginPath();
    ctx.arc(24, 24, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(24, 25, 12, 0, Math.PI * 2);
    ctx.fill();
    shine(KUMA_SHINE);
  } else if (kind === "neko") {
    ctx.fill(NEKO);
    ctx.stroke(NEKO);
    ctx.fillStyle = inner;
    ctx.fill(NEKO_INNER);
    ctx.fillStyle = mix(rim, 20, "white");
    ctx.fill(NEKO_FLUFF);
    shine(NEKO_SHINE);
  } else {
    ctx.fill(KITSUNE);
    ctx.stroke(KITSUNE);

    const tip = ctx.createLinearGradient(0, 0, 0, h);
    tip.addColorStop(0.08, mix(edge, 78, "black"));
    tip.addColorStop(0.4, "transparent");
    ctx.fillStyle = tip;
    ctx.fill(KITSUNE);

    const cream = ctx.createLinearGradient(0, 0, 0, h);
    cream.addColorStop(0, mix(rim, 20, "white"));
    cream.addColorStop(1, mix(rim, 55, "white"));
    ctx.fillStyle = cream;
    ctx.fill(KITSUNE_INNER);
    ctx.fillStyle = mix(rim, 20, "white");
    ctx.fill(KITSUNE_FLUFF);
    shine(KITSUNE_SHINE);
  }

  ctx.restore();
}

function Ear(props: {
  kind: EarsKind;
  side: "left" | "right";
  rim: string;
  edge: string;
  motion: ReturnType<typeof createMotion>;
}) {
  const g = () => EAR_GEOMETRY[props.kind];
  return (
    <View
      class="absolute pointer-events-none overflow-visible"
      style={[
        {
          left: props.side === "left" ? g().inset : undefined,
          right: props.side === "right" ? g().inset : undefined,
          marginLeft: props.side === "left" ? -CANVAS_PAD : undefined,
          marginRight: props.side === "right" ? -CANVAS_PAD : undefined,
          top: EAR_HEADROOM + g().under - g().height - CANVAS_PAD,
          width: g().width + 2 * CANVAS_PAD,
          height: g().height + 2 * CANVAS_PAD,
          overflow: "visible",
          transformOrigin: [g().width / 2 + CANVAS_PAD, g().height + CANVAS_PAD],
        },
        props.motion.style,
      ]}
    >
      <Canvas
        accessible={false}
        class="pointer-events-none"
        style={{ width: g().width + 2 * CANVAS_PAD, height: g().height + 2 * CANVAS_PAD }}
        draw={(ctx) => drawEar(ctx, props.kind, props.side, props.rim, props.edge)}
      />
    </View>
  );
}

/** One controller per surface. No global state or event interception. */
export function createEarsMotion(options: {
  enabled: () => boolean;
  intensity: () => YanIntensity | undefined;
  twitch: () => "hover" | "mount";
}) {
  const left = createMotion();
  const right = createMotion();
  let timers: ReturnType<typeof setTimeout>[] = [];
  let pressed = false;
  let hovered = false;
  let lastRelease = -Infinity;
  let start: { x: number; y: number; at: number } | undefined;

  const mode = () => options.intensity() ?? "kawaii";
  const allowed = () =>
    options.enabled() && mode() !== "off" && motionAllowed(mode()) && !prefersReducedMotion();

  function cancelTimers() {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  }
  function stop() {
    cancelTimers();
    left.stop();
    right.stop();
    pressed = false;
    start = undefined;
  }
  function reset() {
    stop();
    left.reset();
    right.reset();
    lastRelease = -Infinity;
    hovered = false;
  }
  function flick(delay: number) {
    if (!allowed() || mode() !== "kawaii" || pressed) return;
    cancelTimers();
    for (const [motion, direction, offset] of [
      [left, -1, 0],
      [right, 1, 100],
    ] as const) {
      timers.push(
        setTimeout(() => {
          if (!allowed() || pressed || mode() !== "kawaii") return;
          void motion.play({
            duration: 500,
            easing: "easeInOut",
            keyframes: { rotate: [0, direction * 12, -direction * 6, direction * 4, 0] },
          });
        }, delay + offset),
      );
    }
  }
  function mount() {
    if (options.twitch() === "mount") flick(500);
  }
  function hover(value: boolean) {
    hovered = value;
    if (!allowed()) return;
    if (mode() === "subtle") {
      void left.rotate.timing(value ? -6 : 0, { duration: 200 });
      void right.rotate.timing(value ? 6 : 0, { duration: 200 });
    } else if (value && options.twitch() === "hover") {
      flick(0);
    } else if (!value && options.twitch() === "hover") {
      cancelTimers();
    }
  }
  function press() {
    if (!allowed() || pressed) return;
    stop();
    pressed = true;
    for (const ear of [left, right]) {
      if (mode() === "kawaii") ear.rotate.set(0);
      void ear.scaleY.timing(0.75, { duration: 200 });
    }
  }
  function release(tap: boolean) {
    if (!allowed()) {
      reset();
      return;
    }
    const now = Date.now();
    if (!pressed && (!tap || now - lastRelease < 100)) return;
    lastRelease = now;
    stop();
    for (const ear of [left, right]) {
      if (tap && mode() === "kawaii") {
        void ear.play({
          duration: 360,
          easing: "easeOut",
          keyframes: { scaleY: [1, 0.75, 1.1, 0.97, 1] },
        });
      } else {
        void ear.scaleY.timing(1, { duration: 200 });
      }
    }
    if (mode() === "subtle") {
      void left.rotate.timing(hovered ? -6 : 0, { duration: 200 });
      void right.rotate.timing(hovered ? 6 : 0, { duration: 200 });
    }
  }

  const handlers: Pick<
    ViewProps,
    | "onTouchStartCapture"
    | "onTouchEndCapture"
    | "onTouchCancelCapture"
    | "onMouseUp"
    | "onMouseEnter"
    | "onMouseLeave"
  > = {
    onTouchStartCapture(event) {
      press();
      if (pressed) start = { x: event.pageX, y: event.pageY, at: Date.now() };
    },
    onTouchEndCapture(event) {
      const tap =
        !!start &&
        Math.hypot(event.pageX - start.x, event.pageY - start.y) <= 8 &&
        Date.now() - start.at < 200;
      if (pressed) release(tap);
      start = undefined;
    },
    onTouchCancelCapture() {
      release(false);
    },
    onMouseUp(event) {
      if (event.button === "left") release(true);
    },
    onMouseEnter() {
      hover(true);
    },
    onMouseLeave() {
      hover(false);
      if (pressed) release(false);
    },
  };

  cleanup(stop);
  return { left, right, mount, hover, press, release, stop, reset, handlers };
}

export type EarsController = ReturnType<typeof createEarsMotion>;

export interface EarsProps extends Pick<ViewProps, "class" | "style" | "testID"> {
  kind?: EarsKind;
  color?: EarsColor;
  intensity?: YanIntensity;
  twitch?: "hover" | "mount";
  controller?: EarsController;
  /** Top edge of the surface relative to the containing view. */
  surfaceTop?: number;
  /** Horizontal padding of the surface inside that containing view. */
  surfaceInset?: number;
}

/**
 * Absolute decorative sibling. Render BEFORE the opaque surface.
 * Attach controller.handlers to that surface for hover and click reactions.
 */
export function Ears(props: EarsProps) {
  const local =
    props.controller ??
    createEarsMotion({
      enabled: () => true,
      intensity: () => props.intensity,
      twitch: () => props.twitch ?? "hover",
    });
  if (!props.controller)
    effect(() => {
      // Read settings so changing intensity cancels stale animations.
      const mode = props.intensity;
      const twitch = props.twitch;
      local.reset();
      if (mode !== "off" && twitch === "mount") local.mount();
      return local.stop;
    });
  const color = () => props.color ?? "sakura";
  const rim = () => String(token(`yan-${color()}`));
  const edge = () => String(token(`yan-${color()}-edge`));
  return (
    <View
      testID={props.testID}
      class={cx("absolute pointer-events-none overflow-visible", props.class)}
      style={[
        {
          top: (props.surfaceTop ?? 0) - EAR_HEADROOM,
          left: props.surfaceInset ?? 0,
          right: props.surfaceInset ?? 0,
          height: EAR_HEADROOM + 32,
          overflow: "visible",
        },
        props.style,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Ear kind={props.kind ?? "neko"} side="left" rim={rim()} edge={edge()} motion={local.left} />
      <Ear
        kind={props.kind ?? "neko"}
        side="right"
        rim={rim()}
        edge={edge()}
        motion={local.right}
      />
    </View>
  );
}
