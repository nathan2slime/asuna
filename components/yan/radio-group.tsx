// Native adaptation of the Yan candy radio group by Meoki.
// https://github.com/meokisama/yan

import {
  cleanup,
  context,
  createAnimatedValue,
  effect,
  type JSX,
  signal,
  split,
  Text,
  View,
  type ViewProps,
} from "nsh";
import { Radio as BaseRadio, RadioGroup as BaseRadioGroup } from "nsh/base";

import { candySurface, cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  createAnchor,
  type FxRect,
  fly,
  prefersReducedMotion,
  puff,
} from "~/components/yan/yan-fx";

type NativeGroupProps = Parameters<typeof BaseRadioGroup>[0];
type NativeRadioProps = Parameters<typeof BaseRadio>[0];

export interface RadioGroupProps
  extends Omit<
    NativeGroupProps,
    | "value"
    | "defaultValue"
    | "onChange"
    | "onValueChange"
    | "orientation"
    | "disabled"
    | "className"
  > {
  /** Controlled selection. Null is a controlled, empty selection. */
  value?: string | null;
  /** Initial selection when value is not controlled. */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Native-style alias for the group's change event. */
  onChange?: (event: { value: string }) => void;
  /** Disable every radio in the group. */
  disabled?: boolean;
  /** Radix-compatible alias for the native arrow-key axis. */
  orientation?: "horizontal" | "vertical";
  className?: string;
  /** Kawaii heart flight, subtle sparkles, or no effects. */
  intensity?: YanIntensity;
  /** Override the particles fired at the landing radio. */
  fx?: BurstOptions;
}

export interface RadioGroupItemProps
  extends Omit<NativeRadioProps, "value" | "checked" | "onChange" | "children" | "className"> {
  value: string;
  onChange?: NativeRadioProps["onChange"];
  /** Optional inline native label. External labels still work. */
  children?: JSX.Element;
  /** Web-compatible alias for the round radio's class. */
  className?: string;
  /** Optional styling of the round radio, independent of its label row. */
  ringClass?: string;
  ringStyle?: ViewProps["style"];
  /** Optional styling of the candy gumdrop. */
  indicatorClass?: string;
  indicatorStyle?: ViewProps["style"];
  invalid?: boolean;
}

const FLIGHT_MS = 260;
const FIRST_LAND_MS = 240;

type ItemAnchor = ReturnType<typeof createAnchor>;
type Item = {
  value: () => string;
  disabled: () => boolean;
  anchor: ItemAnchor;
  wobble: () => void;
};

type Group = {
  value: () => string | undefined;
  disabled: () => boolean;
  intensity: () => YanIntensity;
  animated: () => boolean;
  register: (item: Item) => () => void;
  select: (item: Item) => boolean;
};

const RadioGroupContext = context<Group | null>(null);

export function RadioGroup(props: RadioGroupProps) {
  const [own, rest] = split(props, [
    "value",
    "defaultValue",
    "onValueChange",
    "onChange",
    "disabled",
    "orientation",
    "axis",
    "intensity",
    "fx",
    "class",
    "className",
    "children",
  ]);

  const local = signal<string | undefined>(own.defaultValue);
  const value = () => (own.value === undefined ? local() : (own.value ?? undefined));
  const disabled = () => own.disabled === true;
  const intensity = () => own.intensity ?? "kawaii";
  const animated = () =>
    !disabled() && intensity() !== "off" && motionAllowed(intensity()) && !prefersReducedMotion();

  // A plain per-group registry: no DOM queries, no shared global selection,
  // and no signal mutations when a child registers or unregisters.
  const items = new Set<Item>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let generation = 0;
  let disposed = false;

  function cancelPending() {
    generation++;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  function later(delay: number, run: () => void) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!disposed) run();
    }, delay);
    timers.add(timer);
  }

  const find = (id: string | undefined) =>
    id === undefined ? undefined : Array.from(items).find((item) => item.value() === id);

  function valid(id: number, destination: string) {
    return !disposed && id === generation && animated() && value() === destination;
  }

  function registeredTarget(item: Item, destination: string, id: number) {
    return (
      valid(id, destination) && items.has(item) && item.value() === destination && !item.disabled()
    );
  }

  const group: Group = {
    value,
    disabled,
    intensity,
    animated,
    register(item) {
      items.add(item);
      return () => {
        items.delete(item);
      };
    },
    select(item) {
      const next = item.value();
      if (disposed || !items.has(item) || item.disabled() || disabled() || next === value()) {
        return false;
      }

      // Only an uncontrolled group changes its internal signal. A controlled
      // group displays what its owner passes back, even if a request is refused.
      if (own.value === undefined) local.set(next);
      own.onValueChange?.(next);
      own.onChange?.({ value: next });
      return true;
    },
  };

  function landOptions(): BurstOptions {
    return {
      shapes: ["heart", "dot", "sparkle"],
      count: 8,
      power: 0.55,
      size: 7,
      ring: true,
      ...own.fx,
    };
  }

  async function transition(fromValue: string | undefined, toValue: string, id: number) {
    if (!valid(id, toValue)) return;

    const to = find(toValue);
    if (!to || !registeredTarget(to, toValue, id)) return;
    const from = find(fromValue);

    if (intensity() === "subtle") {
      await to.anchor.at((rect) => {
        if (!registeredTarget(to, toValue, id)) return;
        burst(rect, { shapes: ["sparkle"], count: 4, power: 0.4, size: 6, ...own.fx });
      });
      return;
    }

    let landed = false;
    const finish = () => {
      if (landed || !registeredTarget(to, toValue, id)) return;
      landed = true;
      // The native wobble is independent of the existence of YanEffects.
      to.wobble();

      // Read the latest FX options at arrival, not at selection time.
      void to.anchor.at((rect) => {
        if (registeredTarget(to, toValue, id)) burst(rect, landOptions());
      });
    };

    let startedFlight = false;

    if (from && from !== to && items.has(from)) {
      // Measure the two stationary radio circles, not any animated gumdrop.
      const origin: FxRect | undefined = await from.anchor.rect();
      if (!registeredTarget(to, toValue, id)) return;

      if (origin && items.has(from)) {
        await to.anchor.at((destination) => {
          if (!registeredTarget(to, toValue, id)) return;

          startedFlight = true;
          puff(origin, { count: 1, size: 6, power: 0.35 });

          fly(origin, destination, {
            size: 6,
            duration: FLIGHT_MS / 1000,
            // Prevent fly's built-in burst: the guarded onArrive owns it.
            // An older comet may finish its flight, but cannot celebrate
            // or wobble a radio which is no longer the selected option.
            arrive: { count: 0, ring: false, lines: false, word: null },
            onArrive: finish,
          });
        });
      }
    }

    if (!startedFlight && registeredTarget(to, toValue, id)) {
      // First selection, missing measurement, or no active YanEffects layer.
      later(FIRST_LAND_MS, finish);
    }
  }

  let previous = value();
  let previousIntensity = intensity();
  let previousAnimated = animated();

  effect(() => {
    const next = value();
    const nextIntensity = intensity();
    const allow = animated();
    const was = previous;
    const changed = next !== was;
    const configChanged = nextIntensity !== previousIntensity || allow !== previousAnimated;

    previous = next;
    previousIntensity = nextIntensity;
    previousAnimated = allow;

    if (!changed && !configChanged) return;
    cancelPending();

    // An initially selected radio is already in place; no mount animation.
    if (!changed || !allow || next === undefined) return;
    const id = generation;

    // Effects can run before a new conditional item's view is laid out.
    // Defer measurement and particle emission outside the signal effect.
    later(0, () => {
      if (valid(id, next)) void transition(was, next, id);
    });
  });

  cleanup(() => {
    disposed = true;
    cancelPending();
    items.clear();
  });

  return (
    <RadioGroupContext.Provider value={group}>
      <BaseRadioGroup
        {...rest}
        axis={own.orientation ?? own.axis}
        class={cx(
          own.orientation === "horizontal" ||
            (own.orientation === undefined && own.axis === "horizontal")
            ? "flex-row items-center gap-3"
            : "flex-col gap-3",
          own.class,
          own.className,
        )}
      >
        {own.children}
      </BaseRadioGroup>
    </RadioGroupContext.Provider>
  );
}

function labelChildren(children: JSX.Element | undefined): JSX.Element {
  if (typeof children === "string" || typeof children === "number") {
    return <Text>{children}</Text>;
  }
  if (Array.isArray(children)) return children.map((child) => labelChildren(child as JSX.Element));
  return children ?? null;
}

export function RadioGroupItem(props: RadioGroupItemProps) {
  const group = RadioGroupContext();
  if (!group) throw new Error("RadioGroupItem requires RadioGroup");

  const [own, rest] = split(props, [
    "value",
    "disabled",
    "onChange",
    "class",
    "className",
    "children",
    "ringClass",
    "ringStyle",
    "indicatorClass",
    "indicatorStyle",
    "invalid",
  ]);

  const checked = () => group.value() === own.value;
  const disabled = () => group.disabled() || own.disabled === true;
  const animated = () => !disabled() && group.animated();

  // This anchor is never scaled by the wobble or hover effect.
  const anchor = createAnchor();
  const dotX = createAnimatedValue(checked() ? 1 : 0);
  const dotY = createAnimatedValue(checked() ? 1 : 0);
  const wobbleX = createAnimatedValue(1);
  const wobbleY = createAnimatedValue(1);

  const wobble = () => {
    if (!checked() || !animated() || group.intensity() !== "kawaii") return;
    void wobbleX.keyframes(
      [
        { offset: 0, value: 1 },
        { offset: 0.3, value: 1.25 },
        { offset: 0.6, value: 0.9 },
        { offset: 1, value: 1 },
      ],
      { duration: 420, easing: "easeOut" },
    );
    void wobbleY.keyframes(
      [
        { offset: 0, value: 1 },
        { offset: 0.3, value: 0.8 },
        { offset: 0.6, value: 1.12 },
        { offset: 1, value: 1 },
      ],
      { duration: 420, easing: "easeOut" },
    );
  };

  const item: Item = { value: () => own.value, disabled, anchor, wobble };
  const unregister = group.register(item);

  // Keep the visual indicator driven by the actual selection, not by the
  // click event. A controlled parent's delayed/rejected request stays correct.
  let previous = checked();
  let previousMode = group.intensity();
  let previousAnimated = animated();

  effect(() => {
    const next = checked();
    const mode = group.intensity();
    const allow = animated();
    const entered = next && !previous;
    const changed = next !== previous;
    const configChanged = mode !== previousMode || allow !== previousAnimated;
    previous = next;
    previousMode = mode;
    previousAnimated = allow;

    if (!changed && !configChanged) return;
    wobbleX.set(1);
    wobbleY.set(1);

    if (!next || !allow || !entered) {
      dotX.set(next ? 1 : 0);
      dotY.set(next ? 1 : 0);
      return;
    }

    dotX.set(0);
    dotY.set(0);

    if (mode === "kawaii") {
      // The selection is semantically immediate; its gumdrop waits for the
      // heart to arrive before plopping into place, as in the web component.
      const timing = { duration: 420, delay: FLIGHT_MS, easing: "easeOut" as const };

      void dotX.keyframes(
        [
          { offset: 0, value: 0 },
          { offset: 0.35, value: 1.24 },
          { offset: 0.65, value: 0.91 },
          { offset: 1, value: 1 },
        ],
        timing,
      );
      void dotY.keyframes(
        [
          { offset: 0, value: 0 },
          { offset: 0.35, value: 0.82 },
          { offset: 0.65, value: 1.1 },
          { offset: 1, value: 1 },
        ],
        timing,
      );
    } else {
      const timing = { duration: 200, easing: "easeOut" as const };
      void dotX.keyframes([0, 1.1, 1], timing);
      void dotY.keyframes([0, 1.1, 1], timing);
    }
  });

  cleanup(() => {
    unregister();
    void dotX.stop();
    void dotY.stop();
    void wobbleX.stop();
    void wobbleY.stop();
  });

  return (
    <BaseRadio
      {...rest}
      checked={checked()}
      disabled={disabled()}
      class={cx(
        "group relative flex-row self-start shrink-0 items-center gap-2 overflow-visible",
        "cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        own.class,
      )}
      onChange={(event) => {
        if (!event.checked || disabled()) return;
        if (group.select(item)) own.onChange?.(event);
      }}
    >
      <View
        ref={anchor.ref}
        accessible={false}
        class={cx(
          "relative size-6 shrink-0 overflow-visible pointer-events-none",
          own.className,
          own.ringClass,
        )}
      >
        {/* A separate hover layer: animated wobble never overrides hover scale. */}
        <View
          accessible={false}
          class={cx(
            "absolute inset-0 overflow-visible pointer-events-none",
            animated() &&
              "group-hover:scale-110 transition-transform duration-200 ease-[cubic-bezier(.34,1.7,.5,1)] motion-reduce:transition-none",
          )}
        >
          <View
            accessible={false}
            class={cx(
              "absolute inset-0 items-center justify-center rounded-full border-2 overflow-visible pointer-events-none",
              checked() ? "border-yan-sakura bg-yan-accent" : "border-yan-input bg-yan-card",
              !disabled() && !own.invalid && "group-hover:border-yan-sakura",
              own.invalid && "border-yan-coral",
              "group-focus-visible:ring-4 group-focus-visible:ring-yan-ring/50",
              animated() && "transition-colors duration-200 motion-reduce:transition-none",
            )}
            style={[
              {
                boxShadow: [{ x: 0, y: 2, blur: 3, inset: true, color: "#00000012" }],
              },
              own.ringStyle,
              { scale: [wobbleX, wobbleY] },
            ]}
          >
            <View
              accessible={false}
              class={cx(
                "relative size-3.5 shrink-0 rounded-full items-center justify-center overflow-visible pointer-events-none",
                own.indicatorClass,
              )}
              style={[
                candySurface("sakura", 1.5),
                own.indicatorStyle,
                { opacity: checked() ? 1 : 0, scale: [dotX, dotY] },
              ]}
            >
              {/* The same specular highlight used by Yan's Button and MenuRow. */}
              <View
                accessible={false}
                class="absolute top-[1px] left-[12%] right-[12%] h-[36%] rounded-full pointer-events-none"
                style={{ backgroundImage: "linear-gradient(180deg, #ffffffc7, #ffffff00)" }}
              />
            </View>
          </View>
        </View>
      </View>

      {labelChildren(own.children)}
    </BaseRadio>
  );
}
