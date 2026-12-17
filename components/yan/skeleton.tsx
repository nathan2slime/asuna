// Native adaptation of the Yan cotton-candy skeleton by Meoki.
// https://github.com/meokisama/yan

import {
  Canvas,
  cleanup,
  colorScheme,
  createAnimatedValue,
  effect,
  type JSX,
  split,
  Text,
  token,
  View,
  type ViewProps,
} from "nsh";

import { cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  createAnchor,
  prefersReducedMotion,
} from "~/components/yan/yan-fx";

export interface SkeletonProps extends ViewProps {
  /** Kawaii shimmer and sleeping face, subtle pulse, or a static block. */
  intensity?: YanIntensity;
  /** False shows the placeholder; true reveals children. Omit for a standalone skeleton. */
  loaded?: boolean;
  /** Fine-tune the particles emitted when the content arrives. */
  fx?: BurstOptions;
  /** Web-compatible placeholder class. Like class, this does not style the loaded content. */
  className?: string;
  /** Independently style the loaded content. */
  contentClass?: string;
  contentStyle?: ViewProps["style"];
}

const SHIMMER_MS = 2200;
const SLEEP_MS = 2400;
const MIN_FACE_SIZE = 48;
const TAU = Math.PI * 2;

// NSH resolves color tokens to #rrggbbaa. Mix the resolved colors here so
// gradient stops work on native Canvas without a CSS color-mix parser.
function rgba(color: string): [number, number, number, number] | undefined {
  const match = /^#([\da-f]{6})([\da-f]{2})?$/i.exec(color);
  if (!match) return;

  const hex = match[1];
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
    match[2] ? parseInt(match[2], 16) : 255,
  ];
}

function tint(base: string, color: string, amount = 0.42): string {
  const a = rgba(base);
  const b = rgba(color);
  if (!a || !b) return base;

  return (
    "#" +
    a
      .map((channel, i) =>
        Math.round(channel * (1 - amount) + b[i] * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function faceGeometry(width: number, height: number) {
  if (width < MIN_FACE_SIZE || height < MIN_FACE_SIZE) return null;
  // Match the original 42% of height, up to 36pt, without clipping the face.
  const faceHeight = Math.min(height * 0.42, 36, width * 0.47);
  const faceWidth = faceHeight * 2;

  return {
    x: (width - faceWidth) / 2,
    y: (height - faceHeight) / 2,
    width: faceWidth,
    height: faceHeight,
    scale: faceHeight / 240,
  };
}

function SkeletonShimmer(props: { animated: boolean }) {
  const phase = createAnimatedValue(0);
  const zzz = [createAnimatedValue(0), createAnimatedValue(0), createAnimatedValue(0)];

  effect(() => {
    const allow = props.animated;
    if (!allow) {
      phase.set(0);
      for (const z of zzz) z.set(0);
      return;
    }

    void phase.keyframes([0, 1], {
      duration: SHIMMER_MS,
      easing: "linear",
      iterations: "infinite",
    });

    for (let i = 0; i < zzz.length; i++) {
      void zzz[i].keyframes([0, 1], {
        duration: SLEEP_MS,
        delay: i * 800,
        easing: "linear",
        iterations: "infinite",
      });
    }
  });

  cleanup(() => {
    void phase.stop();
    for (const z of zzz) void z.stop();
  });

  return (
    <Canvas
      accessible={false}
      class="absolute inset-0 pointer-events-none"
      draw={(ctx, { width, height }) => {
        if (width <= 0 || height <= 0) return;

        // All colors react to the currently active Yan theme.
        const muted = String(token("yan-muted"));
        const a = tint(muted, String(token("yan-sakura")));
        const b = tint(muted, String(token("yan-lavender")));
        const c = tint(muted, String(token("yan-sky")));
        const ink = String(token("yan-ink"));
        const blush = String(token("yan-sakura-edge"));
        const shine = colorScheme() === "dark" ? "#ffffff29" : "#ffffffbf";
        const period = Math.max(96, width * 2, height * 0.4);

        ctx.save();

        // One complete native translation per cycle. The first and last
        // colors match; the tiled stripes therefore wrap without a jump.
        ctx.translate(phase.mul(-period), 0);
        ctx.transform(1, 0, -0.176, 1, 0, 0);

        for (let x = -period; x <= width + 2 * period; x += period) {
          const candy = ctx.createLinearGradient(x, 0, x + period, 0);
          candy.addColorStop(0, a);
          candy.addColorStop(1 / 3, b);
          candy.addColorStop(2 / 3, c);
          candy.addColorStop(1, a);
          ctx.fillStyle = candy;
          ctx.fillRect(x, 0, period, height);

          const glint = ctx.createLinearGradient(x, 0, x + period, 0);
          glint.addColorStop(0, "#ffffff00");
          glint.addColorStop(0.35, "#ffffff00");
          glint.addColorStop(0.5, shine);
          glint.addColorStop(0.65, "#ffffff00");
          glint.addColorStop(1, "#ffffff00");
          ctx.fillStyle = glint;
          ctx.fillRect(x, 0, period, height);
        }

        ctx.restore();

        // Text placeholders do not have enough space for a sleeping face.
        const face = faceGeometry(width, height);
        if (!face) return;

        ctx.save();
        ctx.translate(face.x, face.y);
        ctx.scale(face.scale, face.scale);
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = ink;
        ctx.lineCap = "round";

        // These paths are the same sleeping expression as the source SVG.
        ctx.lineWidth = 26;
        ctx.beginPath();
        ctx.moveTo(110, 105);
        ctx.quadraticCurveTo(150, 150, 190, 105);
        ctx.moveTo(290, 105);
        ctx.quadraticCurveTo(330, 150, 370, 105);
        ctx.stroke();

        ctx.lineWidth = 18;
        ctx.beginPath();
        ctx.moveTo(214, 168);
        ctx.quadraticCurveTo(227, 188, 240, 168);
        ctx.quadraticCurveTo(253, 188, 266, 168);
        ctx.stroke();

        ctx.globalAlpha = 0.6;
        ctx.fillStyle = blush;
        for (const x of [80, 400]) {
          ctx.beginPath();
          ctx.ellipse(x, 170, 34, 20, 0, 0, TAU);
          ctx.fill();
        }

        ctx.restore();

        if (!props.animated) return;

        // Staggered, drifting Zs. Every coordinate/opacity is evaluated by
        // native animation nodes; JS does not run on every frame.
        ctx.fillStyle = ink;
        ctx.font = "900 10px system-ui";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";

        for (const z of zzz) {
          const alpha = z.interpolate({
            inputRange: [0, 0.16, 0.55, 1],
            outputRange: [0, 0.72, 0.48, 0],
          });
          const scale = z.interpolate({
            inputRange: [0, 1],
            outputRange: [0.75, 1.15],
          });

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(
            z.mul(7).add(Math.min(face.x + face.width - 1, width - 15)),
            z.mul(-12).add(Math.max(17, face.y + 1)),
          );
          ctx.scale(scale, scale);
          ctx.fillText("z", 0, 0);
          ctx.restore();
        }
      }}
    />
  );
}

function contentChildren(children: JSX.Element | undefined): JSX.Element {
  if (typeof children === "string" || typeof children === "number") {
    return <Text>{children}</Text>;
  }
  if (Array.isArray(children))
    return children.map((child) => contentChildren(child as JSX.Element));
  return children ?? null;
}

type Arrival = {
  id: number;
  mode: "kawaii" | "subtle";
  deadline: number;
  measuring: boolean;
};

export function Skeleton(props: SkeletonProps) {
  const [own, rest] = split(props, [
    "loaded",
    "intensity",
    "fx",
    "class",
    "className",
    "contentClass",
    "contentStyle",
    "style",
    "children",
    "ref",
    "onLayout",
  ]);

  const loaded = () => own.loaded === true;
  const intensity = () => own.intensity ?? "kawaii";
  const animated = () =>
    intensity() !== "off" && motionAllowed(intensity()) && !prefersReducedMotion();

  // The outer native View is stable across the swap. Forward the ref and
  // measure the newly laid-out content, not the placeholder's old geometry.
  const anchor = createAnchor(own.ref);

  const pulse = createAnimatedValue(1);
  const revealOpacity = createAnimatedValue(1);
  const revealX = createAnimatedValue(1);
  const revealY = createAnimatedValue(1);

  let previous = own.loaded;
  let previousMode = intensity();
  let previousAnimated = animated();
  let pulsing = false;
  let disposed = false;
  let generation = 0;
  let pending: Arrival | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function resetReveal() {
    revealOpacity.set(1);
    revealX.set(1);
    revealY.set(1);
  }

  function cancelArrival() {
    generation++;
    pending = undefined;
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function valid(job: Arrival) {
    return (
      !disposed &&
      pending === job &&
      job.id === generation &&
      loaded() &&
      animated() &&
      intensity() === job.mode &&
      Date.now() <= job.deadline
    );
  }

  function queueBurst() {
    if (!pending || pending.measuring || timer !== undefined) return;
    const job = pending;
    if (!valid(job)) {
      if (pending === job) pending = undefined;
      return;
    }

    timer = setTimeout(() => {
      timer = undefined;
      if (!valid(job)) return;
      job.measuring = true;

      // Measuring is asynchronous and runs outside the signal effect. A
      // repeated layout cannot emit a second burst for the same arrival.
      void anchor
        .at((rect) => {
          if (!valid(job)) return;
          pending = undefined;

          // An inline fx object may change while loading; read it at arrival.
          burst(
            rect,
            job.mode === "kawaii"
              ? {
                  shapes: ["sparkle", "star", "dot"],
                  count: 9,
                  power: 0.6,
                  size: 8,
                  colors: ["--yan-fx-4", "--yan-fx-1", "--yan-fx-5"],
                  ...own.fx,
                }
              : {
                  shapes: ["sparkle"],
                  count: 3,
                  power: 0.35,
                  size: 6,
                  ...own.fx,
                },
          );
        })
        .finally(() => {
          job.measuring = false;
          // If the first measurement had no size, onLayout can try again
          // within the short arrival window, never minutes after loading.
          if (pending === job && !valid(job)) pending = undefined;
        });
    }, 0);
  }

  function reveal(mode: "kawaii" | "subtle") {
    revealOpacity.set(0);
    if (mode === "subtle") {
      revealX.set(1);
      revealY.set(1);
      void revealOpacity.timing(1, { duration: 250, easing: "easeOut" });
      return;
    }

    // A jelly-like reveal with the same 450ms duration as the web version.
    revealX.set(0.86);
    revealY.set(0.86);
    void revealOpacity.timing(1, { duration: 180, easing: "easeOut" });

    void revealX.keyframes(
      [
        { offset: 0, value: 0.86 },
        { offset: 0.34, value: 1.1 },
        { offset: 0.62, value: 0.97 },
        { offset: 0.83, value: 1.02 },
        { offset: 1, value: 1 },
      ],
      { duration: 450, easing: "easeOut" },
    );

    void revealY.keyframes(
      [
        { offset: 0, value: 0.86 },
        { offset: 0.34, value: 0.94 },
        { offset: 0.62, value: 1.06 },
        { offset: 0.83, value: 0.99 },
        { offset: 1, value: 1 },
      ],
      { duration: 450, easing: "easeOut" },
    );
  }

  effect(() => {
    const next = own.loaded;
    const mode = intensity();
    const allow = animated();
    const arrived = next === true && previous === false;
    const changed = next !== previous;
    const configChanged = mode !== previousMode || allow !== previousAnimated;

    previous = next;
    previousMode = mode;
    previousAnimated = allow;

    if (!changed && !configChanged) return;

    cancelArrival();
    resetReveal();

    // Initially loaded content and a plain standalone skeleton never pop.
    if (!arrived || !allow || mode === "off") return;

    reveal(mode);
    pending = {
      id: generation,
      mode,
      deadline: Date.now() + 500,
      measuring: false,
    };
    queueBurst();
  });

  effect(() => {
    const running = !loaded() && intensity() === "subtle" && animated();
    if (running === pulsing) return;
    pulsing = running;

    if (running) {
      void pulse.keyframes([1, 0.5, 1], {
        duration: 2000,
        easing: "easeInOut",
        iterations: "infinite",
      });
    } else {
      pulse.set(1);
    }
  });

  cleanup(() => {
    disposed = true;
    cancelArrival();
    void pulse.stop();
    void revealOpacity.stop();
    void revealX.stop();
    void revealY.stop();
  });

  return (
    <View
      {...rest}
      ref={anchor.ref}
      class={
        loaded()
          ? own.contentClass
          : cx(
              "relative shrink-0 rounded-[28px] bg-yan-muted overflow-hidden",
              own.class,
              own.className,
            )
      }
      style={
        loaded()
          ? [{ opacity: revealOpacity, scale: [revealX, revealY] }, own.style, own.contentStyle]
          : [intensity() === "subtle" && { opacity: pulse }, own.style]
      }
      onLayout={(event) => {
        own.onLayout?.(event);
        if (pending) queueBurst();
      }}
    >
      <If when={!loaded() && intensity() === "kawaii"}>
        <SkeletonShimmer animated={animated()} />
      </If>

      <If when={loaded()}>{contentChildren(own.children)}</If>
    </View>
  );
}
