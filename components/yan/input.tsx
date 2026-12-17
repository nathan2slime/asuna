import {
  Canvas,
  type CanvasRenderingContext2D,
  cleanup,
  effect,
  type InputRef,
  signal,
  split,
  token,
  View,
} from "nsh";

import { Input as BaseInput, type InputProps as BaseInputProps } from "nsh/base";

import { bindField } from "~/components/yan/field-focus";
import { cx, motionAllowed } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  type FxPoint,
  prefersReducedMotion,
  puff,
  type YanIntensity,
} from "~/components/yan/yan-fx";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export interface InputProps extends BaseInputProps {
  id?: string;
  disabled?: boolean;
  invalid?: boolean;

  /** Kawaii adds caret particles and the shy password Mochi. */
  intensity?: YanIntensity;

  /** Fine-tune the per-keystroke burst. */
  fx?: BurstOptions;
}

type Mood = "hidden" | "awake" | "shy" | "peek";

const INK = "oklch(0.3 0.08 335)";
const DESIGN_WIDTH = 480;
const DESIGN_HEIGHT = 300;

function color(name: string, fallback: string) {
  try {
    const value = token(name as Parameters<typeof token>[0]);
    return typeof value === "string" && value.trim() ? value : fallback;
  } catch {
    return fallback;
  }
}

/* -------------------------------------------------------------------------- */
/* Shy Mochi — same geometry as the original React SVG                        */
/* -------------------------------------------------------------------------- */

function drawBody(
  ctx: CanvasRenderingContext2D,
  { width, height }: { width: number; height: number },
) {
  const edge = color("yan-sakura-edge", "#d978a0");
  const sakura = color("yan-sakura", "#f4aacb");

  ctx.save();
  ctx.scale(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);

  // M30 310C30 120 130 30 240 30s210 90 210 280Z
  ctx.beginPath();
  ctx.moveTo(30, 310);
  ctx.bezierCurveTo(30, 120, 130, 30, 240, 30);
  ctx.bezierCurveTo(350, 30, 450, 120, 450, 310);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 20;
  ctx.stroke();

  // Blushing cheeks.
  ctx.save();
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = sakura;
  for (const x of [125, 355]) {
    ctx.beginPath();
    ctx.ellipse(x, 222, 34, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Eyes.
  ctx.fillStyle = INK;
  for (const x of [180, 300]) {
    ctx.beginPath();
    ctx.ellipse(x, 170, 20, 27, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eye highlights.
  ctx.fillStyle = "#ffffff";
  for (const x of [187, 307]) {
    ctx.beginPath();
    ctx.arc(x, 160, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // M214 218q13 17 26 0q13 17 26 0
  ctx.beginPath();
  ctx.moveTo(214, 218);
  ctx.quadraticCurveTo(227, 235, 240, 218);
  ctx.quadraticCurveTo(253, 235, 266, 218);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.stroke();

  ctx.restore();
}

function Paw(props: { side: "left" | "right"; offset: number; animated: boolean }) {
  return (
    <View
      class="absolute inset-0 pointer-events-none"
      style={{
        translate: [0, props.offset],
        transitionProperty: props.animated ? "transform" : "none",
        transitionDuration: 300,
        transitionTimingFunction: "cubic-bezier(.34,1.5,.5,1)",
      }}
    >
      <Canvas
        class="absolute inset-0 pointer-events-none"
        accessible={false}
        draw={(ctx, { width, height }) => {
          const center = props.side === "left" ? 176 : 304;
          const edge = color("yan-sakura-edge", "#d978a0");

          ctx.save();
          ctx.scale(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);

          ctx.beginPath();
          ctx.ellipse(center, 176, 46, 40, 0, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();

          ctx.strokeStyle = edge;
          ctx.lineWidth = 16;
          ctx.lineCap = "round";
          ctx.stroke();

          // Exact two finger lines from the source SVG.
          ctx.beginPath();
          ctx.moveTo(center - 16, 150);
          ctx.lineTo(center - 16, 174);
          ctx.moveTo(center + 16, 150);
          ctx.lineTo(center + 16, 174);
          ctx.lineWidth = 10;
          ctx.stroke();

          ctx.restore();
        }}
      />
    </View>
  );
}

function Shy(props: { mood: Mood; animated: boolean }) {
  const left = () => (props.mood === "shy" || props.mood === "peek" ? 0 : 17);

  const right = () => (props.mood === "shy" ? 0 : props.mood === "peek" ? 6.2 : 17);

  return (
    <View
      class="absolute right-6 pointer-events-none overflow-visible"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        top: -30,
        width: 48,
        height: 30,
        // Original: 58% hidden, 3px exposed, on a 30px-high mochi.
        translate: [0, props.mood === "hidden" ? 17.4 : 3],
        transitionProperty: props.animated ? "transform" : "none",
        transitionDuration: 300,
        transitionTimingFunction: "cubic-bezier(.34,1.7,.5,1)",
      }}
    >
      <Canvas class="absolute inset-0 pointer-events-none" accessible={false} draw={drawBody} />

      {/* The SVG's 170/62-unit offsets become 17/6.2 native points. */}
      <Paw side="left" offset={left()} animated={props.animated} />
      <Paw side="right" offset={right()} animated={props.animated} />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Original per-keystroke effects                                             */
/* -------------------------------------------------------------------------- */

const TYPE_FX = {
  shapes: ["sparkle", "heart", "dot"],
  count: 2,
  power: 0.38,
  size: 7,
  angle: -Math.PI / 2,
  spread: 1.3,
  gravity: 300,
} satisfies BurstOptions;

const FX_INTERVAL = 45;

function validPoint(point?: FxPoint): point is FxPoint {
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

/* -------------------------------------------------------------------------- */
/* Input                                                                      */
/* -------------------------------------------------------------------------- */

export function Input(props: InputProps) {
  const [p, rest] = split(props, [
    "id",
    "ref",
    "class",
    "style",
    "invalid",
    "intensity",
    "multiline",
    "disabled",
    "readonly",
    "onFocus",
    "onBlur",
    "onChange",
    "accessibilityState",
    "fx",
    "onCaretMove",
  ]);

  const focused = signal(false);
  const filled = signal(!!(rest.value ?? rest.defaultValue));
  const secret = signal(!!rest.masked);

  const intensity = () => p.intensity ?? "kawaii";
  const animated = () => motionAllowed(intensity()) && !prefersReducedMotion();

  // The latch keeps the Shy decoration mounted when a password is revealed.
  effect(() => {
    if (rest.masked && !secret()) secret.set(true);
  });

  const watched = () => (secret() || !!rest.masked) && intensity() === "kawaii";

  const hasValue = () => (rest.value == null ? filled() : !!rest.value);

  const mood = (): Mood =>
    !focused() ? "hidden" : !rest.masked ? "peek" : hasValue() ? "shy" : "awake";

  /* ------------------------------------------------------------------------ */
  /* Native field binding                                                     */
  /* ------------------------------------------------------------------------ */

  let input: InputRef | undefined;
  const ref =
    typeof p.ref === "object"
      ? p.ref
      : (node: InputRef) => {
          input = node;
          if (typeof p.ref === "function") p.ref(node);
        };

  effect(() => {
    if (p.id)
      return bindField(p.id, {
        focused,
        focus: () => {
          if (!p.disabled) (typeof ref === "function" ? input : ref)?.focus();
        },
      });
  });

  /* ------------------------------------------------------------------------ */
  /* Caret effect lifecycle                                                   */
  /* ------------------------------------------------------------------------ */

  let caret: FxPoint | undefined;
  let previous = rest.value ?? rest.defaultValue ?? "";
  let last = -Infinity;
  let frame: number | undefined;

  // Externally controlled values update the baseline without particles.
  effect(() => {
    if (rest.value != null) previous = rest.value;
  });

  function cancelPending() {
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
  }

  cleanup(cancelPending);

  const canEmit = () =>
    focused() && !p.disabled && !p.readonly && intensity() === "kawaii" && animated();

  effect(() => {
    if (!canEmit()) cancelPending();
  });

  function type(value: string) {
    const before = previous;
    previous = value;

    if (value === before || !canEmit()) return;

    // Unlike browser InputEvent, native onChange reports the resulting value.
    const deleting = value.length < before.length;
    const now = Date.now();

    if (now - last < FX_INTERVAL) return;
    last = now;

    cancelPending();

    // Wait for the native caret event after the edit. YanEffects owns the
    // actual animation loop; the input only schedules this one emission.
    frame = requestAnimationFrame(() => {
      frame = undefined;

      if (!canEmit() || !validPoint(caret)) return;

      if (deleting) {
        puff(caret, {
          count: 1,
          size: 6,
          power: 0.35,
          color: "--yan-fx-2",
        });
      } else {
        burst(caret, { ...TYPE_FX, ...p.fx });
      }
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Render                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <View class="relative flex w-full min-w-0 overflow-visible">
      {/* Render Shy first: the opaque input covers its lower half. */}
      {watched() && <Shy mood={mood()} animated={animated()} />}

      <BaseInput
        {...rest}
        ref={ref}
        multiline={p.multiline}
        readonly={p.disabled || p.readonly}
        accessibilityState={{
          ...p.accessibilityState,
          disabled: p.disabled || p.accessibilityState?.disabled,
          invalid: p.invalid ?? p.accessibilityState?.invalid,
        }}
        style={[
          {
            transitionProperty: animated() ? "colors, boxShadow" : "none",
            transitionDuration: 200,
          },
          p.style,
        ]}
        class={cx(
          "relative w-full min-w-0 border-2 border-yan-input bg-yan-card",
          "px-4 text-base font-bold text-yan-ink outline-none sm:text-sm",
          "inset-shadow-[0_2px_4px_0_rgba(0,0,0,0.07)]",
          "placeholder:text-yan-muted-foreground/70 selection:bg-yan-sakura",
          "hover:border-yan-sakura focus-visible:border-yan-sakura",
          "focus-visible:ring-4 focus-visible:ring-yan-ring/35",
          p.multiline ? "min-h-24 rounded-[36px] py-3" : "h-11 rounded-full",
          p.disabled && "cursor-not-allowed opacity-50",
          p.invalid &&
            "border-yan-coral ring-4 ring-yan-coral/30 hover:border-yan-coral focus-visible:border-yan-coral focus-visible:ring-yan-coral/30",
          p.class,
        )}
        onFocus={() => {
          if (!p.disabled) {
            focused.set(true);
            if (rest.value != null) filled.set(!!rest.value);
          }
          p.onFocus?.();
        }}
        onBlur={() => {
          focused.set(false);
          caret = undefined;
          cancelPending();
          p.onBlur?.();
        }}
        onCaretMove={(e) => {
          // NSH provides root coordinates, so no browser canvas measuring
          // text, password bullets, selectionStart or scrollLeft is needed.
          const origin = e.pageBounds.origin;
          if (validPoint(origin)) caret = { x: origin.x, y: origin.y };
          p.onCaretMove?.(e);
        }}
        onChange={(event) => {
          filled.set(!!event.value);
          type(event.value);
          p.onChange?.(event);
        }}
      />
    </View>
  );
}
