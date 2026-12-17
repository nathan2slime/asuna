// Native adaptation of the Yan candy checkbox by Meoki.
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
} from "nsh";
import { Checkbox as BaseCheckbox } from "nsh/base";

import { candySurface, cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  bloom,
  burst,
  createAnchor,
  prefersReducedMotion,
} from "~/components/yan/yan-fx";

type NativeCheckboxProps = Parameters<typeof BaseCheckbox>[0];

export type CheckedState = boolean | "indeterminate";
export type CheckboxMark = "tick" | "paw";

export interface CheckboxProps extends Omit<NativeCheckboxProps, "checked" | "indicator"> {
  checked?: CheckedState;
  defaultChecked?: CheckedState;
  onCheckedChange?: (checked: boolean) => void;

  /** How much moe is allowed. Defaults to kawaii. */
  intensity?: YanIntensity;
  /** Customize the sparkles fired on checking the box. */
  fx?: BurstOptions;
  /** The visible mark in the checked state. */
  mark?: CheckboxMark;
  /** Use the coral border for an invalid value. */
  invalid?: boolean;
  /** Optional alias for styling the candy box, rather than the label row. */
  className?: string;
}

const PAW_PAD = new Path2D(
  "M80 76C104 76 124 98 124 118C124 134 110 140 98 136C86 132 74 132 62 136C50 140 36 134 36 118C36 98 56 76 80 76Z",
);

const PAW_TOES = [
  [34, 66, 15, 19, -20],
  [63, 39, 15, 20, 0],
  [97, 39, 15, 20, 0],
  [126, 66, 15, 19, 20],
] as const;

const TICK_LENGTH = Math.hypot(3.4, 3.2) + Math.hypot(6.2, 7);

export function Checkbox(props: CheckboxProps) {
  const [own, rest] = split(props, [
    "checked",
    "defaultChecked",
    "indeterminate",
    "onCheckedChange",
    "onChange",
    "intensity",
    "fx",
    "mark",
    "invalid",
    "className",
    "class",
    "indicatorClass",
    "indicatorStyle",
    "children",
  ]);

  const local = signal<CheckedState>(own.defaultChecked ?? false);

  // Also support NSH's separate indeterminate prop.
  const state = (): CheckedState =>
    own.indeterminate ? "indeterminate" : (own.checked ?? local());

  const filled = () => state() !== false;
  const mode = () => own.intensity ?? "kawaii";
  const mark = () => own.mark ?? "tick";
  const animated = () => mode() !== "off" && motionAllowed(mode()) && !prefersReducedMotion();

  // Animate the box rather than the label, and measure the box for FX.
  const anchor = createAnchor();
  const boxScale = createAnimatedValue(1);
  const pawScale = createAnimatedValue(1);
  const tickOffset = createAnimatedValue(0);

  // Observe actual visual state changes, including controlled updates.
  // These are native animation values, not signal writes inside an effect.
  // A checkbox which starts checked is shown immediately, without popping.
  let previous = state();

  effect(() => {
    const next = state();
    const chosen = mark();
    const intensity = mode();
    const allow = animated();
    const entered = next === true && previous !== true;

    previous = next;

    boxScale.set(1);
    pawScale.set(1);
    tickOffset.set(0);

    if (!entered || !allow) return;

    if (intensity === "kawaii") {
      void boxScale.keyframes([0.78, 1.22, 0.94, 1.04, 1], {
        duration: 420,
        easing: "easeOut",
      });
    }

    if (chosen === "paw") {
      void pawScale.keyframes([0.25, 1.2, 0.92, 1], {
        duration: 320,
        easing: "easeOut",
      });
    } else {
      // Draw the original two-segment tick using a native animated dash offset.
      tickOffset.set(TICK_LENGTH);
      void tickOffset.keyframes([TICK_LENGTH, 0], {
        duration: 300,
        easing: "easeOut",
      });
    }
  });

  cleanup(() => {
    void boxScale.stop();
    void pawScale.stop();
    void tickOffset.stop();
  });

  function fireEffects() {
    const intensity = mode();
    if (!animated()) return;

    const fx = own.fx;

    void anchor.at((rect) => {
      if (intensity === "subtle") {
        burst(rect, {
          shapes: ["sparkle"],
          count: 4,
          power: 0.4,
          size: 6,
          ...fx,
        });
        return;
      }

      bloom(rect);

      if (fx) {
        burst(rect, {
          shapes: ["sparkle"],
          count: 6,
          power: 0.5,
          size: 7,
          ...fx,
        });
      }
    });
  }

  return (
    <BaseCheckbox
      {...rest}
      checked={state() === true}
      indeterminate={state() === "indeterminate"}
      class={cx(
        "group flex-row items-center gap-2 self-start cursor-pointer",
        "disabled:cursor-not-allowed disabled:opacity-50",
        own.class,
      )}
      indicatorClass={cx(
        "size-6 shrink-0 items-center justify-center overflow-visible",
        own.indicatorClass,
      )}
      indicatorStyle={own.indicatorStyle}
      onChange={(event) => {
        if (rest.disabled) return;

        const next = event.checked;
        const wasChecked = state() === true;

        if (own.checked === undefined) local.set(next);

        own.onCheckedChange?.(next);
        own.onChange?.(event);

        if (next && !wasChecked) fireEffects();
      }}
      indicator={
        <View
          ref={anchor.ref}
          accessible={false}
          class={cx(
            "relative w-full h-full shrink-0 items-center justify-center",
            "rounded-[10px] border-2 overflow-visible pointer-events-none",
            own.invalid
              ? "border-yan-coral"
              : filled()
                ? "border-transparent"
                : "border-yan-input group-hover:border-yan-sakura",
            "group-focus-visible:ring-4 group-focus-visible:ring-yan-ring/50",
            animated() && "transition-[border-color,background-color,box-shadow] duration-200",
            own.className,
          )}
          style={[
            filled()
              ? candySurface("sakura", 3)
              : {
                  backgroundColor: token("yan-card"),
                  boxShadow: [{ x: 0, y: 2, blur: 3, inset: true, color: "#00000012" }],
                },
            { scale: boxScale },
          ]}
        >
          <If when={filled()}>
            {/* Same specular highlight as the Yan candy button. */}
            <View
              accessible={false}
              class="absolute top-[2px] left-[9%] right-[9%] h-[36%] rounded-full pointer-events-none"
              style={{
                backgroundImage: "linear-gradient(180deg, #ffffffc7, #ffffff00)",
              }}
            />
          </If>

          <Canvas
            accessible={false}
            class="size-4 pointer-events-none"
            style={{
              scale: state() === true && mark() === "paw" ? pawScale : 1,
            }}
            draw={(ctx, { width, height }) => {
              const value = state();
              if (value === false) return;

              const ink = String(token("yan-sakura-foreground"));

              if (value === true && mark() === "paw") {
                ctx.save();
                ctx.scale(width / 160, height / 160);
                ctx.fillStyle = ink;

                for (const [x, y, rx, ry, degrees] of PAW_TOES) {
                  ctx.beginPath();
                  ctx.ellipse(x, y, rx, ry, (degrees * Math.PI) / 180, 0, 2 * Math.PI);
                  ctx.fill();
                }

                ctx.fill(PAW_PAD);
                ctx.restore();
                return;
              }

              ctx.save();
              ctx.scale(width / 16, height / 16);
              ctx.strokeStyle = ink;
              ctx.lineWidth = 2.6;
              ctx.lineCap = "round";
              ctx.lineJoin = "round";
              ctx.beginPath();

              if (value === "indeterminate") {
                ctx.moveTo(4, 8);
                ctx.lineTo(12, 8);
              } else {
                ctx.setLineDash([TICK_LENGTH, TICK_LENGTH]);
                ctx.lineDashOffset = tickOffset;
                ctx.moveTo(3.2, 8.6);
                ctx.lineTo(6.6, 11.8);
                ctx.lineTo(12.8, 4.8);
              }

              ctx.stroke();
              ctx.restore();
            }}
          />
        </View>
      }
    >
      {own.children}
    </BaseCheckbox>
  );
}
