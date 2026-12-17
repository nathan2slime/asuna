// Native adaptation of the Yan mochi progress bar by Meoki.
// https://github.com/meokisama/yan

import {
  type AnimatedNode,
  Canvas,
  cleanup,
  createAnimatedValue,
  Easing,
  effect,
  signal,
  split,
  token,
  View,
  type ViewProps,
} from "nsh";

import { cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  createAnchor,
  type FxRect,
  prefersReducedMotion,
  puff,
  speedLines,
} from "~/components/yan/yan-fx";

export interface ProgressProps
  extends Omit<
    ViewProps,
    "children" | "value" | "role" | "accessibilityRole" | "accessibilityValue" | "className"
  > {
  /** Current progress. Null or undefined means the extent is unknown. */
  value?: number | null;
  max?: number;
  /** Explicitly report an unknown extent, without changing the caller's value. */
  indeterminate?: boolean;
  /** Override the accessible value label, with the original units. */
  getValueLabel?: (value: number, max: number) => string;
  className?: string;
  /** Kawaii: rolling mochi, clouds and a party. Subtle: quiet mochi. Off: plain bar. */
  intensity?: YanIntensity;
  /** Completion sticker; false hides the onomatopoeia. */
  sfx?: string | false;
  fx?: BurstOptions;
}

const RIDER_SIZE = 28;
const RIDER_EDGE_OFFSET = 4;
const MIN_FILL = 14;
const STRIPE_PERIOD = 14;
const TAU = Math.PI * 2;

function normalize(value: number | null | undefined, max: number | undefined) {
  const limit = typeof max === "number" && Number.isFinite(max) && max > 0 ? max : 100;
  const current =
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, Math.min(limit, value))
      : null;
  return { value: current, max: limit, fraction: (current ?? 0) / limit };
}

// Use exactly the same geometry for the Canvas, the rider and the particles.
// Keep the original 14pt minimum at zero, but never exceed the track.
function fillWidth(fraction: number, width: number): number {
  const w = Math.max(0, width);
  const f = Math.max(0, Math.min(1, fraction));
  return Math.min(w, Math.max(Math.min(MIN_FILL, w), w * f));
}

function animatedFillWidth(fraction: AnimatedNode, width: number): AnimatedNode | number {
  const minimum = Math.min(MIN_FILL, Math.max(0, width));
  if (width <= minimum) return minimum;

  return fraction.interpolate({
    inputRange: [0, minimum / width, 1],
    outputRange: [minimum, minimum, width],
    extrapolate: "clamp",
  });
}

function riderBounds(track: FxRect, fraction: number): FxRect {
  return {
    x: track.x + fillWidth(fraction, track.width) - RIDER_EDGE_OFFSET - RIDER_SIZE / 2,
    y: track.y + (track.height - RIDER_SIZE) / 2,
    width: RIDER_SIZE,
    height: RIDER_SIZE,
  };
}

export function Progress(props: ProgressProps) {
  const [own, rest] = split(props, [
    "value",
    "max",
    "indeterminate",
    "getValueLabel",
    "intensity",
    "sfx",
    "fx",
    "class",
    "className",
    "style",
  ]);

  const progress = () => normalize(own.value, own.max);
  const unknown = () => own.indeterminate === true || progress().value === null;
  const accessibilityValue = () => {
    const { value, max } = progress();
    if (own.indeterminate || value === null) return { min: 0, max };
    return { min: 0, max, now: value, text: own.getValueLabel?.(value, max) };
  };
  const fraction = () => (unknown() ? 0 : progress().fraction);
  const done = () => !unknown() && fraction() >= 1;
  const mode = () => own.intensity ?? "kawaii";
  const animated = () => mode() !== "off" && motionAllowed(mode()) && !prefersReducedMotion();

  const layout = signal({ width: 0, height: 0 });
  // A stationary anchor is reliable even while the mochi rolls or jumps.
  const anchor = createAnchor();

  // Native animation graph; no requestAnimationFrame loop or signal writes
  // in effects. Canvas, fill edge and rider share the same animated value.
  const travel = createAnimatedValue(fraction());
  const stripeOffset = createAnimatedValue(0);
  const rotation = createAnimatedValue(0);
  const lift = createAnimatedValue(0);
  const squashX = createAnimatedValue(1);
  const squashY = createAnimatedValue(1);

  let previous = fraction();
  let previousMode = mode();
  let previousAnimated = animated();
  let previousUnknown = unknown();
  let generation = 0;
  let disposed = false;
  let stripeRunning = false;
  let rollDirection: number | undefined;
  let rollGeneration = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const valid = (id: number) => !disposed && id === generation && animated() && !unknown();

  function cancelTimers() {
    generation++;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  function later(delay: number, fn: (id: number) => void) {
    const id = generation;
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (valid(id)) fn(id);
    }, delay);
    timers.add(timer);
  }

  function resetJump() {
    lift.set(0);
    squashX.set(1);
    squashY.set(1);
  }

  function resetRoll() {
    rollGeneration++;
    rollDirection = undefined;
    rotation.set(0);
  }

  function roll(forward: boolean) {
    const direction = forward ? 1 : -1;
    // Rapid download updates should not restart the same turn on every tick.
    if (rollDirection === direction) return;

    const id = ++rollGeneration;
    rollDirection = direction;
    rotation.set(0);
    void rotation
      .timing(direction * 360, {
        duration: 520,
        easing: Easing.bezier(0.3, 0.7, 0.3, 1),
      })
      .then(() => {
        if (disposed || id !== rollGeneration) return;
        rollDirection = undefined;
        rotation.set(0);
      });
  }

  function jump() {
    void lift.keyframes(
      [
        { offset: 0, value: 0 },
        { offset: 0.35, value: -16 },
        { offset: 0.7, value: 0 },
        { offset: 1, value: 0 },
      ],
      { duration: 520, easing: "easeOut" },
    );

    void squashX.keyframes(
      [
        { offset: 0, value: 1 },
        { offset: 0.35, value: 0.9 },
        { offset: 0.7, value: 1.2 },
        { offset: 1, value: 1 },
      ],
      { duration: 520, easing: "easeOut" },
    );

    void squashY.keyframes(
      [
        { offset: 0, value: 1 },
        { offset: 0.35, value: 1.12 },
        { offset: 0.7, value: 0.8 },
        { offset: 1, value: 1 },
      ],
      { duration: 520, easing: "easeOut" },
    );
  }

  async function atRider(id: number, run: (rect: FxRect) => void) {
    if (!valid(id)) return;

    // The eased fill can be between the previous and next percentages.
    // Sample the native value instead of using the target percentage.
    let position: number;
    try {
      position = await travel.getValue();
    } catch {
      return;
    }

    if (!valid(id) || !Number.isFinite(position)) return;
    await anchor.at((track) => {
      if (valid(id)) run(riderBounds(track, position));
    });
  }

  function trail(forward: boolean, id: number) {
    void atRider(id, (rect) => {
      puff(
        {
          x: forward ? rect.x + 2 : rect.x + rect.width - 2,
          y: rect.y + rect.height - 3,
        },
        {
          count: 1,
          size: 8,
          power: 0.5,
          angle: forward ? -Math.PI * 0.85 : -Math.PI * 0.15,
          spread: 0.6,
        },
      );
    });
  }

  function celebrate(kawaii: boolean, id: number) {
    if (!valid(id) || !done()) return;
    if (kawaii) {
      resetRoll();
      jump();
    }

    void atRider(id, (rect) => {
      if (!done()) return;

      // Read these at celebration time. Changing an inline fx object or
      // the sticker text must not cancel a scheduled celebration.
      const sfx = own.sfx === undefined ? "やった！" : own.sfx;
      const options: BurstOptions = {
        shapes: kawaii ? ["star", "heart", "sparkle"] : ["sparkle"],
        count: kawaii ? 16 : 6,
        power: kawaii ? 0.9 : 0.5,
        size: kawaii ? 10 : 6,
        ring: kawaii,
        word: kawaii && sfx ? sfx : null,
        wordStyle: "slam",
        ...own.fx,
      };

      if (!kawaii || sfx === false) options.word = null;
      if (kawaii) speedLines(rect);
      burst(rect, options);
    });
  }

  effect(() => {
    const next = fraction();
    const nextMode = mode();
    const allow = animated();
    const isUnknown = unknown();
    const was = previous;
    const changed = next !== was;
    const configChanged =
      nextMode !== previousMode || allow !== previousAnimated || isUnknown !== previousUnknown;

    previous = next;
    previousMode = nextMode;
    previousAnimated = allow;
    previousUnknown = isUnknown;

    // Mounting at 100% is already complete, not a new completion event.
    if (!changed && !configChanged) return;

    cancelTimers();
    resetJump();
    if (configChanged) resetRoll();

    if (!allow || isUnknown) {
      travel.set(next);
      resetRoll();
      return;
    }

    if (!changed) return;

    void travel.timing(next, {
      duration: 500,
      easing: Easing.bezier(0.34, 1.4, 0.5, 1),
    });

    const kawaii = nextMode === "kawaii";
    if (kawaii) {
      const forward = next > was;
      roll(forward);
      for (const delay of [60, 220]) later(delay, (id) => trail(forward, id));
    }

    // Only a crossing into the completed state may schedule a party.
    if (next >= 1 && was < 1) {
      later(480, (id) => celebrate(kawaii, id));
    }
  });

  effect(() => {
    const running = mode() === "kawaii" && !done() && animated();
    if (running === stripeRunning) return;
    stripeRunning = running;

    if (running) {
      void stripeOffset.keyframes([0, STRIPE_PERIOD], {
        duration: 900,
        easing: "linear",
        iterations: "infinite",
      });
    } else {
      stripeOffset.set(0);
    }
  });

  cleanup(() => {
    disposed = true;
    cancelTimers();
    rollGeneration++;
    void travel.stop();
    void stripeOffset.stop();
    void rotation.stop();
    void lift.stop();
    void squashX.stop();
    void squashY.stop();
  });

  return (
    <View
      {...rest}
      accessible={rest.accessible ?? true}
      role="progressbar"
      accessibilityValue={accessibilityValue()}
      class={cx(
        "relative h-5 w-full shrink-0 rounded-full bg-yan-muted p-[3px] overflow-visible",
        own.class,
        own.className,
      )}
      style={[
        {
          boxShadow: [
            { x: 0, y: 2, blur: 4, inset: true, color: "#0000001f" },
            { x: 0, y: 0, spread: 2, inset: true, color: token("yan-border") },
          ],
        },
        own.style,
      ]}
    >
      <View
        ref={anchor.ref}
        accessible={false}
        class="relative flex-1 self-stretch overflow-visible pointer-events-none"
        onLayout={({ bounds }) => {
          const { width, height } = bounds.size;
          const old = layout();
          if (width !== old.width || height !== old.height) layout.set({ width, height });
        }}
      >
        <Canvas
          accessible={false}
          class="absolute inset-0 pointer-events-none"
          draw={(ctx, { width, height }) => {
            if (width <= 0 || height <= 0) return;
            const edge = animatedFillWidth(travel, width);

            ctx.save();
            ctx.beginPath();
            // Canvas clipping accepts animated values. In particular, the
            // overshooting easing cannot draw outside the available track.
            ctx.roundRect(0, 0, edge, height, height / 2);
            ctx.clip();

            ctx.fillStyle = String(token("yan-sakura"));
            ctx.fillRect(0, 0, width, height);

            // The stripe texture remains visible in all intensity modes,
            // as in the original. Only kawaii mode animates it.
            ctx.save();
            ctx.translate(stripeOffset, 0);
            ctx.fillStyle = "#ffffff38";
            for (
              let x = -height - 2 * STRIPE_PERIOD;
              x <= width + 2 * STRIPE_PERIOD;
              x += STRIPE_PERIOD
            ) {
              ctx.beginPath();
              ctx.moveTo(x, height);
              ctx.lineTo(x + height, 0);
              ctx.lineTo(x + height + STRIPE_PERIOD / 2, 0);
              ctx.lineTo(x + STRIPE_PERIOD / 2, height);
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();

            // Original inset bottom shadow.
            ctx.fillStyle = "#00000014";
            ctx.fillRect(0, Math.max(0, height - 2), width, Math.min(2, height));
            ctx.restore();
          }}
        />

        <If when={mode() !== "off" && layout().width > 0 && layout().height > 0}>
          <View
            accessible={false}
            class="absolute size-7 items-center justify-center rounded-full bg-white pointer-events-none overflow-visible"
            style={{
              top: (layout().height - RIDER_SIZE) / 2,
              left: -RIDER_SIZE / 2 - RIDER_EDGE_OFFSET,
              translate: [animatedFillWidth(travel, layout().width), lift],
              rotate: rotation,
              scale: [squashX, squashY],
              boxShadow: [
                { x: 0, y: -2, inset: true, color: "#0000000f" },
                { x: 0, y: 2, color: token("yan-sakura-edge") },
                { x: 0, y: 4, blur: 8, spread: -2, color: token("yan-sakura-edge") },
              ],
            }}
          >
            <Canvas
              accessible={false}
              class="size-6 pointer-events-none"
              draw={(ctx, { width, height }) => {
                ctx.save();
                ctx.scale(width / 24, height / 24);

                // Blushing cheeks.
                ctx.globalAlpha = 0.7;
                ctx.fillStyle = "#ff9cc9";
                for (const x of [5.6, 18.4]) {
                  ctx.beginPath();
                  ctx.ellipse(x, 14.4, 2.2, 1.3, 0, 0, TAU);
                  ctx.fill();
                }

                ctx.globalAlpha = 1;
                ctx.strokeStyle = "#451c3d";
                ctx.fillStyle = "#451c3d";
                ctx.lineCap = "round";

                if (done()) {
                  // Happy eyes after the task finishes.
                  ctx.lineWidth = 1.5;
                  ctx.beginPath();
                  ctx.moveTo(6.4, 12);
                  ctx.quadraticCurveTo(8.4, 9.4, 10.4, 12);
                  ctx.moveTo(13.6, 12);
                  ctx.quadraticCurveTo(15.6, 9.4, 17.6, 12);
                  ctx.stroke();
                } else {
                  for (const x of [8.4, 15.6]) {
                    ctx.beginPath();
                    ctx.ellipse(x, 11.4, 1.4, 1.9, 0, 0, TAU);
                    ctx.fill();
                  }
                }

                // Tiny cat-like smile.
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.moveTo(10.2, 14.4);
                ctx.quadraticCurveTo(11.1, 15.7, 12, 14.4);
                ctx.quadraticCurveTo(12.9, 15.7, 13.8, 14.4);
                ctx.stroke();

                ctx.restore();
              }}
            />
          </View>
        </If>
      </View>
    </View>
  );
}
