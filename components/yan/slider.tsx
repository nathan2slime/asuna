// Native adaptation of the Yan mochi slider by Meoki.
// https://github.com/meokisama/yan

import {
  Canvas,
  cleanup,
  createAnimatedValue,
  effect,
  Path2D,
  signal,
  split,
  token,
  View,
  type ViewProps,
} from "nsh";
import { Slider as BaseSlider } from "nsh/base";

import { cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  createAnchor,
  emote,
  prefersReducedMotion,
} from "~/components/yan/yan-fx";

type NativeSliderProps = Parameters<typeof BaseSlider>[0];
type NativeValue = number | [number, number];
type ChangeEvent = Parameters<NonNullable<NativeSliderProps["onChange"]>>[0];
type EndEvent = Parameters<NonNullable<NativeSliderProps["onChangeEnd"]>>[0];
type ThumbIndex = 0 | 1;

/** The web API uses an array. Native number/tuple values work too. */
export type SliderValue = number | readonly number[];

type CaptureProps = Pick<
  ViewProps,
  | "onTouchStartCapture"
  | "onTouchEndCapture"
  | "onTouchCancelCapture"
  | "onMouseUp"
  | "onKeyDown"
  | "onLayout"
  | "ref"
>;

export interface SliderProps
  extends Omit<
      NativeSliderProps,
      | keyof CaptureProps
      | "value"
      | "defaultValue"
      | "renderThumb"
      | "onValueChange"
      | "onValueCommit"
      | "orientation"
      | "thumb"
      | "className"
      | "onPointerDown"
    >,
    CaptureProps {
  /** Controlled value: one thumb or a two-thumb range. */
  value?: SliderValue;
  defaultValue?: SliderValue;
  /** Radix-compatible array callbacks. */
  onValueChange?: (value: number[]) => void;
  onValueCommit?: (value: number[]) => void;
  /** Alias of the native axis. */
  orientation?: "horizontal" | "vertical";
  /** Alias of the native pointer-start capture event, not a DOM event. */
  onPointerDown?: ViewProps["onTouchStartCapture"];
  "aria-label"?: string;
  className?: string;
  intensity?: YanIntensity;
  fx?: BurstOptions;
  thumbLabels?: readonly string[];
  thumb?: "heart" | "paw";
}

const HEART_PATH = new Path2D(
  "M8 14.2C2.2 10.3 1 7.4 1 5.2 1 3.3 2.5 2 4.3 2 5.8 2 7.1 2.9 8 4.3 8.9 2.9 10.2 2 11.7 2C13.5 2 15 3.3 15 5.2c0 2.2-1.2 5.1-7 9Z",
);

const PAW_PAD = new Path2D(
  "M80 76C104 76 124 98 124 118C124 134 110 140 98 136C86 132 74 132 62 136C50 140 36 134 36 118C36 98 56 76 80 76Z",
);

const TOES = [
  {
    x: 34,
    y: 66,
    rx: 15,
    ry: 19,
    rotate: -20,
    spread: "group-data-dragging:-translate-x-[1.575px] group-data-dragging:-translate-y-[0.675px]",
  },
  {
    x: 63,
    y: 39,
    rx: 15,
    ry: 20,
    rotate: 0,
    spread:
      "group-data-dragging:-translate-x-[0.5625px] group-data-dragging:-translate-y-[1.4625px]",
  },
  {
    x: 97,
    y: 39,
    rx: 15,
    ry: 20,
    rotate: 0,
    spread:
      "group-data-dragging:translate-x-[0.5625px] group-data-dragging:-translate-y-[1.4625px]",
  },
  {
    x: 126,
    y: 66,
    rx: 15,
    ry: 19,
    rotate: 20,
    spread: "group-data-dragging:translate-x-[1.575px] group-data-dragging:-translate-y-[0.675px]",
  },
] as const;

const PAW_SCALE = 18 / 160;
const RELEASE_GRACE_MS = 150;

function minOf(value?: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function maxOf(value: number | undefined, min: number) {
  return Math.max(min, typeof value === "number" && Number.isFinite(value) ? value : 100);
}

function nativeValue(input: SliderValue, min: number, max: number): NativeValue {
  const clamp = (n: number) => (Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);
  if (typeof input === "number") return clamp(input);
  if (input.length === 1) return clamp(input[0]);

  if (input.length === 2) {
    const a = clamp(input[0]);
    const b = clamp(input[1]);
    return a <= b ? [a, b] : [b, a];
  }

  throw new RangeError("Yan Slider on NSH requires exactly one or two values.");
}

function asArray(value: NativeValue): number[] {
  return typeof value === "number" ? [value] : [value[0], value[1]];
}

// Compare consecutive native requests, rather than DOM focus. This also
// identifies the correct thumb when both range endpoints initially coincide.
function changedThumb(before: number[], after: number[]): ThumbIndex | undefined {
  if (after.length === 1) return before[0] !== after[0] ? 0 : undefined;

  const start = Math.abs(after[0] - (before[0] ?? after[0]));
  const end = Math.abs(after[1] - (before[1] ?? after[1]));
  if (start === 0 && end === 0) return;
  return start >= end ? 0 : 1;
}

function trackFraction(
  value: number,
  min: number,
  max: number,
  scale?: NativeSliderProps["scale"],
) {
  if (max <= min) return 0;
  if (scale === "logarithmic" && min > 0) {
    return Math.log(Math.max(min, value) / min) / Math.log(max / min);
  }
  return (value - min) / (max - min);
}

function createThumbMotion() {
  return {
    anchor: createAnchor(),
    sx: createAnimatedValue(1),
    sy: createAnimatedValue(1),
    lag: createAnimatedValue(0),
  };
}

type ThumbMotion = ReturnType<typeof createThumbMotion>;

function resetThumb(thumb: ThumbMotion) {
  thumb.sx.set(1);
  thumb.sy.set(1);
  thumb.lag.set(0);
}

function stopThumb(thumb: ThumbMotion) {
  void thumb.sx.stop();
  void thumb.sy.stop();
  void thumb.lag.stop();
}

function stretchThumb(thumb: ThumbMotion, speed: number, amount: number, vertical: boolean) {
  const along = 1 + amount;
  const across = 1 - amount * 0.45;
  const reboundAlong = 1 - amount * 0.25;
  const reboundAcross = 1 + amount * 0.2;
  const timing = { duration: 420, easing: "easeOut" as const };

  void thumb.sx.keyframes(
    [
      { offset: 0, value: vertical ? across : along },
      { offset: 0.55, value: vertical ? reboundAcross : reboundAlong },
      { offset: 1, value: 1 },
    ],
    timing,
  );
  void thumb.sy.keyframes(
    [
      { offset: 0, value: vertical ? along : across },
      { offset: 0.55, value: vertical ? reboundAlong : reboundAcross },
      { offset: 1, value: 1 },
    ],
    timing,
  );
  void thumb.lag.keyframes(
    [
      { offset: 0, value: Math.sign(speed) * amount * 9 },
      { offset: 0.55, value: 0 },
      { offset: 1, value: 0 },
    ],
    timing,
  );
}

function settleThumb(thumb: ThumbMotion, kawaii: boolean, vertical: boolean) {
  const timing = { duration: kawaii ? 240 : 150, easing: "easeOut" as const };
  const a = kawaii ? 1.045 : 1.02;
  const b = kawaii ? 0.965 : 0.99;

  // A missing offset-zero frame starts at the actual current native scale.
  void thumb.sx.keyframes(
    [
      { offset: 0.55, value: vertical ? a : b },
      { offset: 1, value: 1 },
    ],
    timing,
  );
  void thumb.sy.keyframes(
    [
      { offset: 0.55, value: vertical ? b : a },
      { offset: 1, value: 1 },
    ],
    timing,
  );
  void thumb.lag.timing(0, timing);
}

function ThumbMark(props: { mark: "heart" | "paw"; animated: boolean }) {
  return () =>
    props.mark === "paw" ? (
      <View accessible={false} class="relative size-[18px] overflow-visible pointer-events-none">
        <Canvas
          accessible={false}
          class="absolute inset-0 pointer-events-none"
          draw={(ctx, { width, height }) => {
            ctx.save();
            ctx.scale(width / 160, height / 160);
            ctx.fillStyle = String(token("yan-sakura-edge"));
            ctx.fill(PAW_PAD);
            ctx.restore();
          }}
        />
        {TOES.map((toe) => (
          <View
            accessible={false}
            class={cx(
              "absolute rounded-full bg-yan-sakura-edge pointer-events-none",
              props.animated && "transition-transform duration-200 motion-reduce:transition-none",
              props.animated && toe.spread,
            )}
            style={{
              left: (toe.x - toe.rx) * PAW_SCALE,
              top: (toe.y - toe.ry) * PAW_SCALE,
              width: toe.rx * 2 * PAW_SCALE,
              height: toe.ry * 2 * PAW_SCALE,
              rotate: toe.rotate,
            }}
          />
        ))}
      </View>
    ) : (
      <Canvas
        accessible={false}
        class="size-3 pointer-events-none"
        draw={(ctx, { width, height }) => {
          ctx.save();
          ctx.scale(width / 16, height / 16);
          ctx.fillStyle = String(token("yan-sakura-edge"));
          ctx.fill(HEART_PATH);
          ctx.restore();
        }}
      />
    );
}

function SliderThumb(props: {
  motion: ThumbMotion;
  mark: "heart" | "paw";
  vertical: boolean;
  animated: boolean;
}) {
  const m = props.motion;
  const reverseLag = m.lag.mul(-1);

  return (
    <View
      ref={m.anchor.ref}
      accessible={false}
      class="relative size-full pointer-events-none overflow-visible"
    >
      {/* The native thumb remains positioned by NSH. Only the ball stretches. */}
      <View
        accessible={false}
        class="size-full items-center justify-center rounded-full border-[3px] border-yan-sakura bg-white pointer-events-none overflow-visible"
        style={{
          boxShadow: [
            { x: 0, y: 3, color: token("yan-sakura-edge") },
            { x: 0, y: 6, blur: 10, spread: -2, color: token("yan-sakura-edge") },
          ],
          scale: [m.sx, m.sy],
          translate: props.vertical ? [0, m.lag] : [reverseLag, 0],
        }}
      >
        <ThumbMark mark={props.mark} animated={props.animated} />
      </View>
    </View>
  );
}

type Drag = {
  id: number;
  last: number[];
  lastTime?: number;
  trailAt: number;
  index?: ThumbIndex;
  released: boolean;
};

export function Slider(props: SliderProps) {
  const [own, rest] = split(props, [
    "value",
    "defaultValue",
    "min",
    "max",
    "axis",
    "orientation",
    "scale",
    "intensity",
    "fx",
    "thumb",
    "thumbLabels",
    "aria-label",
    "accessibilityLabel",
    "startAccessibilityLabel",
    "class",
    "className",
    "style",
    "ref",
    "onLayout",
    "trackClass",
    "trackStyle",
    "indicatorClass",
    "indicatorStyle",
    "rangeClass",
    "rangeStyle",
    "thumbClass",
    "thumbStyle",
    "onChange",
    "onChangeEnd",
    "onValueChange",
    "onValueCommit",
    "onTouchStartCapture",
    "onTouchEndCapture",
    "onTouchCancelCapture",
    "onMouseUp",
    "onKeyDown",
    "onPointerDown",
  ]);

  const min = () => minOf(own.min);
  const max = () => maxOf(own.max, min());
  const local = signal<NativeValue>(nativeValue(own.defaultValue ?? min(), min(), max()));
  const value = () => nativeValue(own.value === undefined ? local() : own.value, min(), max());
  const vertical = () => (own.orientation ?? own.axis) === "vertical";
  const intensity = () => own.intensity ?? "kawaii";
  const animated = () =>
    !rest.disabled &&
    intensity() !== "off" &&
    motionAllowed(intensity()) &&
    !prefersReducedMotion();
  const range = () => typeof value() !== "number";

  // NSH labels its range's start/end thumbs separately. The web API labels
  // them by array index, so convert without exposing an extra focus target.
  const label = () => own.accessibilityLabel ?? own["aria-label"];
  const endLabel = () => own.thumbLabels?.[range() ? 1 : 0] ?? label();
  const startLabel = () => own.thumbLabels?.[0] ?? own.startAccessibilityLabel ?? label();

  // The single thumb is the native end thumb. Range start/end values each
  // receive independent motion and their own live anchor.
  const startMotion = createThumbMotion();
  const endMotion = createThumbMotion();
  const motionFor = (index: ThumbIndex, count: number) =>
    count === 2 && index === 0 ? startMotion : endMotion;

  let epoch = 0;
  let drag: Drag | undefined;
  let disposed = false;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  let previousVertical = vertical();

  function clearRelease() {
    if (releaseTimer !== undefined) {
      clearTimeout(releaseTimer);
      releaseTimer = undefined;
    }
  }

  function cancelDrag() {
    clearRelease();
    drag = undefined;
    epoch++;
    resetThumb(startMotion);
    resetThumb(endMotion);
  }

  function beginDrag() {
    if (disposed || rest.disabled || (drag && !drag.released)) return;
    cancelDrag();
    drag = {
      id: epoch,
      last: asArray(value()),
      trailAt: -Infinity,
      released: false,
    };
  }

  function pointerReleased() {
    const current = drag;
    if (!current || current.released) return;
    current.released = true;
    clearRelease();

    // A native onChangeEnd can be delivered just after the capture-phase up
    // event. Keep that pointer session briefly, but never for the next key.
    releaseTimer = setTimeout(() => {
      releaseTimer = undefined;
      if (drag === current) cancelDrag();
    }, RELEASE_GRACE_MS);
  }

  function move(next: NativeValue) {
    const current = drag;
    if (!current || current.released || !animated()) return;
    const values = asArray(next);
    const index = changedThumb(current.last, values);
    const before = current.last;
    current.last = values;
    if (index === undefined) return;

    const now = Date.now();
    const changedIndex = current.index !== index;
    if (current.index !== undefined && changedIndex) {
      resetThumb(motionFor(current.index, values.length));
    }

    const dt = Math.max(8, now - (current.lastTime ?? now)) / 1000;
    const speed =
      current.lastTime === undefined || changedIndex
        ? 0
        : (trackFraction(values[index], min(), max(), own.scale) -
            trackFraction(before[index], min(), max(), own.scale)) /
          dt;

    current.index = index;
    current.lastTime = now;

    const motion = motionFor(index, values.length);
    const kawaii = intensity() === "kawaii";
    const amount = Math.min(kawaii ? 0.7 : 0.25, Math.abs(speed) * (kawaii ? 0.5 : 0.2));

    if (amount > 0.04) stretchThumb(motion, speed, amount, vertical());

    // Do not emit a full particle burst for every slider step.
    if (kawaii && now - current.trailAt > 60 && Math.abs(speed) > 0.25) {
      current.trailAt = now;
      const fast = Math.abs(speed) > 1.2;

      void motion.anchor.at((rect) => {
        if (
          disposed ||
          drag !== current ||
          current.released ||
          !animated() ||
          current.index !== index
        )
          return;

        burst(rect, {
          shapes: fast ? ["heart", "sparkle"] : ["sparkle", "dot"],
          count: fast ? 3 : 2,
          power: 0.4,
          size: 7,
          gravity: 220,
          angle: vertical() ? (speed > 0 ? Math.PI / 2 : -Math.PI / 2) : speed > 0 ? Math.PI : 0,
          spread: 1.3,
        });
      });
    }
  }

  function change(event: ChangeEvent) {
    if (disposed || rest.disabled) return;
    const next = event.value;
    // Capture motion before the consumer's controlled value updates.
    move(next);
    if (own.value === undefined) local.set(next);
    own.onValueChange?.(asArray(next));
    own.onChange?.(event);
  }

  function commit(event: EndEvent) {
    if (disposed || rest.disabled) {
      cancelDrag();
      return;
    }

    const current = drag;
    const values = asArray(event.value);
    const index = current?.index;
    drag = undefined;
    clearRelease();
    const id = ++epoch;

    if (current && index !== undefined && animated()) {
      const motion = motionFor(index, values.length);
      const kawaii = intensity() === "kawaii";
      const options: BurstOptions = {
        shapes: kawaii ? ["heart", "sparkle"] : ["sparkle"],
        count: kawaii ? 7 : 4,
        power: kawaii ? 0.55 : 0.4,
        size: kawaii ? 9 : 6,
        ring: kawaii,
        ...own.fx,
      };
      settleThumb(motion, kawaii, vertical());

      void motion.anchor.at((rect) => {
        if (disposed || epoch !== id || !animated()) return;
        burst(rect, options);
        if (kawaii) emote(rect, "ぴたっ", { size: 13 });
      });
    } else {
      resetThumb(startMotion);
      resetThumb(endMotion);
    }

    // The Radix-compatible commit also fires for keyboard/accessibility
    // changes, but there is no pointer session to produce a release burst.
    own.onValueCommit?.(values);
    own.onChangeEnd?.(event);
  }

  effect(() => {
    const nextVertical = vertical();
    const allow = animated();
    if (!allow || nextVertical !== previousVertical) cancelDrag();
    previousVertical = nextVertical;
  });

  cleanup(() => {
    disposed = true;
    clearRelease();
    drag = undefined;
    epoch++;
    stopThumb(startMotion);
    stopThumb(endMotion);
  });

  return (
    // Passive capture on an ancestor observes the native track's touches
    // without claiming them or replacing the slider's own gesture handling.
    <View
      ref={own.ref}
      class={cx(
        "relative shrink-0 overflow-visible select-none",
        vertical() ? "w-8 h-full min-h-44 items-stretch" : "h-8 w-full justify-center",
        own.class,
        own.className,
      )}
      style={own.style}
      onLayout={own.onLayout}
      onTouchStartCapture={(event) => {
        beginDrag();
        (own.onTouchStartCapture ?? own.onPointerDown)?.(event);
      }}
      onTouchEndCapture={(event) => {
        pointerReleased();
        own.onTouchEndCapture?.(event);
      }}
      onTouchCancelCapture={(event) => {
        cancelDrag();
        own.onTouchCancelCapture?.(event);
      }}
      onMouseUp={(event) => {
        if (event.button === "left") pointerReleased();
        own.onMouseUp?.(event);
      }}
      onKeyDown={(event) => {
        // Native keyboard activity must not reuse a preceding pointer session.
        cancelDrag();
        own.onKeyDown?.(event);
      }}
    >
      <BaseSlider
        {...rest}
        value={value()}
        min={min()}
        max={max()}
        scale={own.scale}
        axis={vertical() ? "vertical" : "horizontal"}
        accessibilityLabel={endLabel()}
        startAccessibilityLabel={startLabel()}
        class="flex-1 self-stretch overflow-visible disabled:opacity-50"
        trackClass={cx(
          "relative overflow-visible",
          vertical() ? "w-full flex-1 items-center py-3.5" : "h-full w-full justify-center px-3.5",
          own.trackClass,
        )}
        trackStyle={own.trackStyle}
        indicatorClass={cx(
          "relative rounded-full bg-yan-muted overflow-visible",
          vertical() ? "w-3.5 h-full" : "h-3.5 w-full",
          own.indicatorClass,
        )}
        indicatorStyle={[
          {
            boxShadow: [
              { x: 0, y: 2, blur: 4, inset: true, color: "#0000001f" },
              { x: 0, y: 0, spread: 2, inset: true, color: token("yan-border") },
            ],
          },
          own.indicatorStyle,
        ]}
        rangeClass={cx("rounded-full", own.rangeClass)}
        rangeStyle={[
          {
            backgroundImage: `linear-gradient(${vertical() ? 0 : 90}deg, ${String(token("yan-lavender"))}, ${String(token("yan-sakura"))})`,
            boxShadow: [
              { x: 0, y: 2, inset: true, color: "#ffffff8c" },
              { x: 0, y: -2, inset: true, color: "#00000014" },
            ],
          },
          own.rangeStyle,
        ]}
        thumbClass={cx(
          "group size-7 rounded-full overflow-visible cursor-grab active:cursor-grabbing",
          "focus-visible:ring-4 focus-visible:ring-yan-ring/50 disabled:cursor-default",
          animated() &&
            "hover:scale-110 data-dragging:scale-125 transition-transform duration-200 ease-[cubic-bezier(.34,1.7,.5,1)] motion-reduce:transition-none",
          own.thumbClass,
        )}
        thumbStyle={own.thumbStyle}
        onChange={change}
        onChangeEnd={commit}
        renderThumb={({ start }) => (
          <SliderThumb
            motion={start ? startMotion : endMotion}
            mark={own.thumb ?? "heart"}
            vertical={vertical()}
            animated={animated()}
          />
        )}
      />
    </View>
  );
}
