// Native adaptation of the Yan candy button by Meoki.
// https://github.com/meokisama/yan

import {
  cleanup,
  context,
  createAnimatedValue,
  Easing,
  effect,
  type JSX,
  split,
  Text,
  token,
  View,
  type ViewProps,
} from "nsh";
import { Button as BaseButton, type ButtonProps as BaseButtonProps } from "nsh/base";

import { candySurface, cx, focusRing, motionAllowed, type YanColor } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  createAnchor,
  type FxPoint,
  fxPresets,
  impact,
  pickWord,
  prefersReducedMotion,
  type YanIntensity,
} from "~/components/yan/yan-fx";

export type ButtonColor = YanColor;
export type ButtonSize = "sm" | "default" | "lg" | "icon";
export type ButtonVariant = "default" | "destructive" | "outline" | "ghost" | "link";

export interface ButtonVariantProps {
  color?: ButtonColor;
  size?: ButtonSize;
  variant?: ButtonVariant;
  intensity?: YanIntensity;
  hasIcon?: boolean;
  invalid?: boolean;
  class?: string;
  className?: string;
}

export interface ButtonProps
  extends Omit<BaseButtonProps, keyof ButtonVariantProps | "render" | "onClick">,
    ButtonVariantProps {
  /** Fine-tune the click burst. */
  fx?: BurstOptions;
  /** Kawaii onomatopoeia; false explicitly suppresses it. */
  sfx?: string | false;
  /** Alias for onPress. If both are given, onPress takes precedence. */
  onClick?: BaseButtonProps["onPress"];
  /** Native alternative to Radix Slot. Forward the prepared button props. */
  render?: (props: BaseButtonProps) => JSX.Element;
}

// Used by the existing compound components to compose a trigger action.
export const ChildAction = context<(() => void) | null>(null);

const sizes = {
  sm: { text: "text-xs", height: "h-8", padding: "px-4", iconPadding: "px-3", depth: 3 },
  default: { text: "text-sm", height: "h-10", padding: "px-6", iconPadding: "px-5", depth: 4 },
  lg: { text: "text-base", height: "h-[52px]", padding: "px-9", iconPadding: "px-7", depth: 6 },
  icon: { text: "text-sm", height: "size-10", padding: "", iconPadding: "", depth: 4 },
} as const;

const colors: Record<string, string[]> = {
  sakura: ["--yan-fx-1", "--yan-fx-4", "--yan-fx-2"],
  lavender: ["--yan-fx-2", "--yan-fx-5", "--yan-fx-1"],
  mint: ["--yan-fx-3", "--yan-fx-5", "--yan-fx-4"],
  sky: ["--yan-fx-5", "--yan-fx-2", "--yan-fx-4"],
  lemon: ["--yan-fx-4", "--yan-fx-1", "--yan-fx-3"],
  peach: ["--yan-fx-1", "--yan-fx-4"],
  coral: ["--yan-fx-1", "--yan-fx-4"],
};

const variantOf = (p: ButtonVariantProps) => p.variant ?? "default";
const sizeOf = (p: ButtonVariantProps) => p.size ?? "default";
const modeOf = (p: ButtonVariantProps) => p.intensity ?? "kawaii";
const colorOf = (p: ButtonVariantProps): YanColor =>
  variantOf(p) === "destructive" ? "coral" : (p.color ?? "sakura");

const isCandy = (v: ButtonVariant) => v === "default" || v === "destructive";
const isSquishable = (v: ButtonVariant) => isCandy(v) || v === "outline";
const animated = (p: ButtonVariantProps) =>
  modeOf(p) !== "off" && motionAllowed(modeOf(p)) && !prefersReducedMotion();

export function buttonVariants(props: ButtonVariantProps = {}) {
  const v = variantOf(props);
  const s = sizes[sizeOf(props)];
  const c = colorOf(props);
  const animate = animated(props);

  return cx(
    "relative flex-row shrink-0 items-center justify-center gap-2",
    "whitespace-nowrap font-sans font-extrabold tracking-wide select-none overflow-visible",
    "cursor-pointer disabled:cursor-default disabled:opacity-50",
    v === "link" ? "rounded-[14px]" : "rounded-full",
    focusRing,
    s.height,
    s.text,
    props.hasIcon ? s.iconPadding : s.padding,

    // Scale is driven independently by native animated values.
    animate ? "transition-all duration-150 motion-reduce:transition-none" : "transition-none",
    animate && isSquishable(v) && "hover:-translate-y-0.5",
    animate && isCandy(v) && "active:translate-y-[4px]",
    animate && v === "outline" && "active:translate-y-[3px]",

    isCandy(v) && `text-yan-${c}-foreground hover:brightness-104 active:brightness-100`,
    v === "outline" && "border-2 bg-yan-card text-yan-ink hover:bg-yan-accent",
    v === "ghost" && "text-yan-ink hover:bg-yan-accent active:bg-yan-accent",
    v === "link" &&
      "text-yan-sakura-edge underline decoration-transparent decoration-wavy underline-offset-4 hover:decoration-yan-sakura",
    props.invalid && "ring-4 ring-yan-coral/40",
    props.class,
    props.className,
  );
}

/** Static visual styles; can also be used by other Yan components. */
export function buttonStyle(props: ButtonVariantProps = {}, pressed = false): ViewProps["style"] {
  const v = variantOf(props);
  const c = colorOf(props);

  if (isCandy(v)) {
    return candySurface(c, pressed ? 1 : sizes[sizeOf(props)].depth);
  }

  if (v === "outline") {
    return {
      borderColor: token(`yan-${c}`),
      boxShadow: [{ x: 0, y: pressed ? 1 : 4, color: token(`yan-${c}`) }],
    };
  }

  return undefined;
}

/** Native Views do not render bare text children. Keep native icons intact. */
function labelChildren(children: JSX.Element | undefined): JSX.Element {
  if (typeof children === "string" || typeof children === "number") {
    return <Text class="font-extrabold tracking-wide whitespace-nowrap">{children}</Text>;
  }
  if (Array.isArray(children)) return children.map((c) => labelChildren(c as JSX.Element));
  return children ?? null;
}

type PointerEvent = { pagePosition?: FxPoint; position?: FxPoint };

function pointerFrom(event: unknown): FxPoint | undefined {
  if (typeof event !== "object" || event === null) return;
  const e = event as PointerEvent;
  const p = e.pagePosition;
  // Keyboard and accessibility activations can report the view origin.
  if (e.position?.x === 0 && e.position?.y === 0) return;
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return p;
}

export function Button(props: ButtonProps) {
  const action = ChildAction();
  const [own, rest] = split(props, [
    "color",
    "variant",
    "size",
    "intensity",
    "hasIcon",
    "invalid",
    "class",
    "className",
    "style",
    "activeStyle",
    "children",
    "ref",
    "render",
    "fx",
    "sfx",
    "onClick",
    "onPress",
    "onPressDown",
    "onPressUp",
    "onMouseUp",
    "onMouseLeave",
  ]);

  const mode = () => modeOf(own);
  const variant = () => variantOf(own);
  const canSquish = () => !rest.disabled && animated(own) && isSquishable(variant());
  const anchor = createAnchor(own.ref);
  const sx = createAnimatedValue(1);
  const sy = createAnimatedValue(1);

  let pressMode: "subtle" | "kawaii" | undefined;
  let pending = false;
  let pointer: FxPoint | undefined;
  let disposed = false;

  function reset() {
    pressMode = undefined;
    sx.set(1);
    sy.set(1);
  }

  function press(event?: unknown) {
    if (rest.disabled || disposed) return;
    pending = true;
    pointer = pointerFrom(event);
    if (!canSquish() || pressMode) return;

    pressMode = mode() === "subtle" ? "subtle" : "kawaii";
    const kawaii = pressMode === "kawaii";
    const options = { duration: 110, easing: Easing.bezier(0.3, 0.7, 0.4, 1) };
    // timing starts at the current native value, also during rapid presses.
    void sx.timing(kawaii ? 1.07 : 1.02, options);
    void sy.timing(kawaii ? 0.88 : 0.96, options);
  }

  function release() {
    const current = pressMode;
    pressMode = undefined;
    if (!current) return;
    if (!canSquish()) {
      reset();
      return;
    }

    const kawaii = current === "kawaii";
    // No offset-0 frame: begin at the actual scale reached by the press,
    // not a forced maximum squash if the press ended early.
    void sx.keyframes(
      kawaii
        ? [
            { offset: 0.25, value: 0.94 },
            { offset: 0.5, value: 1.03 },
            { offset: 0.75, value: 0.99 },
            { offset: 1, value: 1 },
          ]
        : [
            { offset: 0.5, value: 0.99 },
            { offset: 1, value: 1 },
          ],
      { duration: kawaii ? 520 : 240, easing: "easeOut" },
    );
    void sy.keyframes(
      kawaii
        ? [
            { offset: 0.25, value: 1.08 },
            { offset: 0.5, value: 0.97 },
            { offset: 0.75, value: 1.01 },
            { offset: 1, value: 1 },
          ]
        : [
            { offset: 0.5, value: 1.01 },
            { offset: 1, value: 1 },
          ],
      { duration: kawaii ? 520 : 240, easing: "easeOut" },
    );
  }

  function cancel() {
    pending = false;
    pointer = undefined;
    release();
  }

  // Do not write JS signals from effects. Native values can be reset
  // directly when the button becomes disabled or motion is turned off.
  effect(() => {
    if (!canSquish()) reset();
    if (rest.disabled) {
      pending = false;
      pointer = undefined;
    }
  });

  cleanup(() => {
    disposed = true;
    pending = false;
    void sx.stop();
    void sy.stop();
  });

  function activate(...args: Parameters<NonNullable<BaseButtonProps["onPress"]>>) {
    if (disposed || rest.disabled) return;
    const origin = pointerFrom((args as readonly unknown[])[0]) ?? (pending ? pointer : undefined);
    pending = false;
    pointer = undefined;
    release();

    if (animated(own)) {
      const intensity = mode() === "subtle" ? "subtle" : "kawaii";
      const squishes = isSquishable(variant());
      const palette = squishes ? colors[colorOf(own)] : undefined;
      const options: BurstOptions = {
        ...fxPresets[intensity],
        colors: palette,
        word: intensity === "kawaii" && own.sfx !== false ? (own.sfx ?? pickWord()) : null,
        ...own.fx,
      };
      if (own.sfx === false) options.word = null;

      // Exactly one burst per activation, never on press-down/up.
      void anchor.at((rect) => {
        if (disposed || !animated(own) || rest.disabled) return;
        burst(origin ?? rect, options);
        if (intensity === "kawaii" && squishes) {
          impact(rect, { color: palette?.[0] });
        }
      });
    }

    (own.onPress ?? own.onClick)?.(...args);
    action?.();
  }

  // render is selected at construction, like a component type.
  const Root = own.render ?? BaseButton;

  return (
    <Root
      {...rest}
      ref={anchor.ref}
      class={buttonVariants(own)}
      style={[buttonStyle(own), canSquish() && { scale: [sx, sy] }, own.style]}
      activeStyle={[buttonStyle(own, true), own.activeStyle]}
      onPressDown={(...args) => {
        press((args as readonly unknown[])[0]);
        own.onPressDown?.(...args);
      }}
      onPressUp={(...args) => {
        if (pending) pointer = pointerFrom((args as readonly unknown[])[0]) ?? pointer;
        release();
        own.onPressUp?.(...args);
      }}
      onMouseUp={(e) => {
        if (pending && e.button === "left") pointer = pointerFrom(e) ?? pointer;
        own.onMouseUp?.(e);
      }}
      onMouseLeave={(e) => {
        cancel();
        own.onMouseLeave?.(e);
      }}
      onPress={activate}
    >
      <If when={isCandy(variant())}>
        <View
          accessible={false}
          class="absolute top-[2px] left-[9%] right-[9%] h-[36%] rounded-full pointer-events-none"
          style={{ backgroundImage: "linear-gradient(180deg, #ffffff00, #ffffff00)" }}
        />
      </If>
      {labelChildren(own.children)}
    </Root>
  );
}
