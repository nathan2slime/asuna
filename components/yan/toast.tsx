import { CloseBold } from "icon-solar";
import { effect, Overlay, signal, Text, View, windowSize } from "nsh";
import {
  Toast as BaseToast,
  Button as NativeButton,
  type ToastEntry,
  ToastManager,
  type ToastTransitionStatus,
} from "nsh/base";
import { Icon } from "nsh-icon";
import { animateWhen } from "~/components/yan/effects";
import { cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";

import { type BurstOptions, burst, createAnchor, puff } from "~/components/yan/yan-fx";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type ToastVariant = "default" | "success" | "error";

export interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  fx?: BurstOptions;
  sfx?: string | false;
  duration?: number;
}

export interface ToasterProps {
  limit?: number;

  position?: "topRight" | "topCenter" | "bottomRight" | "bottomCenter";

  intensity?: YanIntensity;
  paws?: boolean;
}

export interface ToastProps extends Omit<ToastOptions, "duration"> {
  id?: string;
  intensity?: YanIntensity;
  paws?: boolean;
  transitionStatus?: ToastTransitionStatus;
  onDismiss?: () => void;
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

const timing = {
  duration: 480,
  exitDuration: 250,
};

const DEFAULT_DURATION = 4000;
const DEFAULT_LIMIT = 4;
const MAX_WIDTH = 384;
const FX_DELAY = 230;

/* -------------------------------------------------------------------------- */
/* Store                                                                      */
/* -------------------------------------------------------------------------- */

let nextId = 0;
let store: ToastManager | undefined;

const manager = () => (store ??= new ToastManager(timing));

const entries = signal<ToastEntry[]>([]);

const playedEffects = new Set<string>();
const dismissedEffects = new Set<string>();

function refresh() {
  const current = manager().entries();

  const activeIds = new Set(current.map((entry) => entry.id));

  for (const id of playedEffects) {
    if (!activeIds.has(id)) {
      playedEffects.delete(id);
    }
  }

  for (const id of dismissedEffects) {
    if (!activeIds.has(id)) {
      dismissedEffects.delete(id);
    }
  }

  entries.set([...current]);
}

function show(options: string | ToastOptions) {
  const data: ToastOptions = typeof options === "string" ? { title: options } : options;

  const id = String(++nextId);

  manager().push(id, data, {
    timeout: data.duration ?? DEFAULT_DURATION,
  });

  refresh();

  return id;
}

function dismiss(id?: string) {
  if (id === undefined) {
    for (const entry of manager().entries()) {
      dismissedEffects.add(entry.id);
    }

    manager().dismissAll();
  } else {
    dismissedEffects.add(id);

    manager().dismiss(id);
  }

  refresh();
}

type ToastDetails = Omit<ToastOptions, "title" | "variant">;

export const toast = Object.assign(show, {
  success: (title: string, options?: ToastDetails) =>
    show({
      ...options,
      title,
      variant: "success",
    }),

  error: (title: string, options?: ToastDetails) =>
    show({
      ...options,
      title,
      variant: "error",
    }),

  dismiss,
});

/* -------------------------------------------------------------------------- */
/* Appearance                                                                 */
/* -------------------------------------------------------------------------- */

interface ToastAppearance {
  border: string;
  edge: string;
  candy: string;
  candyBorder: string;
  pawBorder: string;
  pawLine: string;
  face: string;
  sfx: string;
  colors: string[];
}

const looks: Record<ToastVariant, ToastAppearance> = {
  default: {
    border: "border-yan-sakura",
    edge: "bg-yan-sakura-edge",
    candy: "bg-yan-sakura",
    candyBorder: "border-yan-sakura-edge",
    pawBorder: "border-yan-sakura-edge",
    pawLine: "bg-yan-sakura-edge",

    face: "• ω •",
    sfx: "ぽんっ",

    colors: ["--yan-fx-1", "--yan-fx-2", "--yan-fx-4"],
  },

  success: {
    border: "border-yan-mint",
    edge: "bg-yan-mint-edge",
    candy: "bg-yan-mint",
    candyBorder: "border-yan-mint-edge",
    pawBorder: "border-yan-mint-edge",
    pawLine: "bg-yan-mint-edge",

    face: "^ ▽ ^",
    sfx: "やった！",

    colors: ["--yan-fx-3", "--yan-fx-4", "--yan-fx-5"],
  },

  error: {
    border: "border-yan-coral",
    edge: "bg-yan-coral-edge",
    candy: "bg-yan-coral",
    candyBorder: "border-yan-coral-edge",
    pawBorder: "border-yan-coral-edge",
    pawLine: "bg-yan-coral-edge",

    face: "> ﹏ <",
    sfx: "あわわ",

    colors: ["--yan-fx-1", "--yan-fx-4"],
  },
};

const placements = {
  topRight: "top-0 right-0 items-end",

  bottomRight: "bottom-0 right-0 items-end",

  topCenter: "top-0 left-0 right-0 items-center",

  bottomCenter: "bottom-0 left-0 right-0 items-center",
};

/* -------------------------------------------------------------------------- */
/* Decorative Paw                                                             */
/* -------------------------------------------------------------------------- */

interface ToastPawProps {
  variant: ToastVariant;
  position: string;
  intensity?: YanIntensity;
}

function ToastPaw(props: ToastPawProps) {
  const look = () => looks[props.variant];

  const entrance = animateWhen(
    () => true,

    () => (props.intensity === "kawaii" ? "kawaii" : "off"),

    {
      duration: 300,
      easing: "easeOut",

      keyframes: [
        {
          offset: 0,
          opacity: 0,
          scaleX: 0.5,
          scaleY: 0.5,
          translateY: -6,
        },
        {
          offset: 0.7,
          opacity: 1,
          scaleX: 1.15,
          scaleY: 1.15,
          translateY: 1,
        },
        {
          offset: 1,
          opacity: 1,
          scaleX: 1,
          scaleY: 1,
          translateY: 0,
        },
      ],
    },
  );

  return (
    <View
      style={entrance}
      class={cx(
        "absolute top-0 z-50",
        "w-6 h-[18px]",
        "rounded-t-[12px]",
        "rounded-b-[8px]",
        "bg-white border-2",
        "items-center justify-center",
        look().pawBorder,
        props.position,
      )}
    >
      {/* Left finger */}

      <View
        class={cx(
          "absolute bottom-[2px]",
          "left-[6px]",
          "w-[2px] h-[5px]",
          "rounded-full",
          look().pawLine,
        )}
      />

      {/* Right finger */}

      <View
        class={cx(
          "absolute bottom-[2px]",
          "right-[6px]",
          "w-[2px] h-[5px]",
          "rounded-full",
          look().pawLine,
        )}
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Candy Mark                                                                 */
/* -------------------------------------------------------------------------- */

interface ToastMarkProps {
  variant: ToastVariant;
  anchor: ReturnType<typeof createAnchor>;
}
function ToastMark(props: ToastMarkProps) {
  const look = () => looks[props.variant];

  const foreground = () => {
    switch (props.variant) {
      case "success":
        return "text-yan-mint-foreground";

      case "error":
        return "text-yan-coral-foreground";

      default:
        return "text-yan-sakura-foreground";
    }
  };

  return (
    <View ref={props.anchor.ref} class="relative size-10 shrink-0">
      {/* Candy depth */}
      <View class={cx("absolute inset-0 top-[3px]", "rounded-full", look().edge)} />

      {/* Candy surface */}
      <View
        class={cx(
          "absolute inset-0 bottom-[3px]",
          "rounded-full border",
          "items-center justify-center",
          look().candy,
          look().candyBorder,
        )}
      >
        {/* Top highlight */}
        <View
          class={cx(
            "absolute top-1 left-2 right-2",
            "h-[2px] rounded-full",
            "bg-white/40 dark:bg-white/20",
          )}
        />

        {/* Left cheek */}
        <View
          class={cx(
            "absolute left-1 bottom-[9px]",
            "w-[6px] h-[3px] rounded-full",
            "bg-white/50 dark:bg-white/25",
          )}
        />

        {/* Right cheek */}
        <View
          class={cx(
            "absolute right-1 bottom-[9px]",
            "w-[6px] h-[3px] rounded-full",
            "bg-white/50 dark:bg-white/25",
          )}
        />

        {/* Kawaii expression */}
        <Text class={cx("text-[12px] font-black", foreground())}>{look().face}</Text>

        {/* Error sweat drop */}
        {props.variant === "error" && (
          <View
            class={cx(
              "absolute top-1 right-1",
              "size-[6px] rounded-full",
              "bg-yan-sky",
              "border border-yan-sky-edge",
            )}
          />
        )}
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Toast                                                                      */
/* -------------------------------------------------------------------------- */

export function Toast(props: ToastProps) {
  const variant = () => props.variant ?? "default";

  const intensity = () => props.intensity ?? "kawaii";

  const paws = () => props.paws !== false;

  const look = () => looks[variant()];

  const isExiting = () => props.transitionStatus === "ending";

  const mark = createAnchor();
  const card = createAnchor();

  let fxPlayed = false;
  let fxCancelled = false;

  /* ------------------------------------------------------------------------ */
  /* Effect guards                                                            */
  /* ------------------------------------------------------------------------ */

  function hasPlayedEffects() {
    return fxPlayed || (props.id !== undefined && playedEffects.has(props.id));
  }

  function effectsBlocked() {
    return fxCancelled || isExiting() || (props.id !== undefined && dismissedEffects.has(props.id));
  }

  function markEffectsAsPlayed() {
    fxPlayed = true;

    if (props.id !== undefined) {
      playedEffects.add(props.id);
    }
  }

  function handleDismiss() {
    if (isExiting() || fxCancelled) return;

    fxCancelled = true;

    if (props.id !== undefined) {
      dismissedEffects.add(props.id);
    }

    props.onDismiss?.();
  }

  /* ------------------------------------------------------------------------ */
  /* Kawaii entrance                                                          */
  /* ------------------------------------------------------------------------ */

  const kawaiiEntrance = animateWhen(
    () => true,

    () => (intensity() === "kawaii" ? "kawaii" : "off"),

    {
      duration: timing.duration,
      easing: "easeOut",

      keyframes: [
        {
          offset: 0,
          opacity: 0,
          translateX: 400,
          scaleX: 1.35,
          scaleY: 0.8,
        },
        {
          offset: 0.45,
          opacity: 1,
          translateX: -10,
          scaleX: 0.92,
          scaleY: 1.08,
        },
        {
          offset: 0.7,
          opacity: 1,
          translateX: 3,
          scaleX: 1.03,
          scaleY: 0.97,
        },
        {
          offset: 1,
          opacity: 1,
          translateX: 0,
          scaleX: 1,
          scaleY: 1,
        },
      ],
    },
  );

  /* ------------------------------------------------------------------------ */
  /* Subtle entrance                                                          */
  /* ------------------------------------------------------------------------ */

  const subtleEntrance = animateWhen(
    () => true,

    () => (intensity() === "subtle" ? "subtle" : "off"),

    {
      duration: 200,
      easing: "easeOut",

      keyframes: [
        {
          offset: 0,
          opacity: 0,
        },
        {
          offset: 1,
          opacity: 1,
        },
      ],
    },
  );

  /* ------------------------------------------------------------------------ */
  /* Exit animation                                                           */
  /* ------------------------------------------------------------------------ */

  const exitAnimation = animateWhen(
    isExiting,

    intensity,

    {
      duration: timing.exitDuration,
      easing: "easeOut",

      keyframes: [
        {
          offset: 0,
          opacity: 1,
        },
        {
          offset: 1,
          opacity: 0,
        },
      ],
    },
  );

  /* ------------------------------------------------------------------------ */
  /* One-shot particle effects                                                */
  /* ------------------------------------------------------------------------ */

  effect(() => {
    if (effectsBlocked()) return;
    if (hasPlayedEffects()) return;
    if (!motionAllowed(intensity())) return;

    const kawaii = intensity() === "kawaii";

    const appearance = look();
    const sfx = props.sfx;
    const fx = props.fx;
    const id = props.id;

    let cancelled = false;

    const timer = setTimeout(() => {
      if (cancelled || effectsBlocked()) return;
      if (hasPlayedEffects()) return;

      if (
        id !== undefined &&
        !manager()
          .entries()
          .some((entry) => entry.id === id && entry.status !== "ending")
      ) {
        return;
      }

      mark.at((r) => {
        if (cancelled || effectsBlocked()) return;
        if (hasPlayedEffects()) return;

        // Lock before triggering any effects.

        markEffectsAsPlayed();

        /* Corner puffs */

        if (kawaii) {
          card.at((bounds) => {
            if (cancelled || effectsBlocked()) {
              return;
            }

            puff(
              {
                x: bounds.x + 10,
                y: bounds.y + bounds.height,
              },
              {
                count: 2,
                size: 9,
                angle: -Math.PI * 0.85,
                spread: 0.7,
                color: appearance.colors[0],
              },
            );

            puff(
              {
                x: bounds.x + bounds.width - 10,

                y: bounds.y + bounds.height,
              },
              {
                count: 2,
                size: 9,
                angle: -Math.PI * 0.15,
                spread: 0.7,
                color: appearance.colors[0],
              },
            );
          });
        }

        /* Candy burst and onomatopoeia */

        burst(r, {
          shapes: kawaii ? ["sparkle", "heart", "star"] : ["sparkle"],

          colors: appearance.colors,

          count: kawaii ? 10 : 4,
          power: kawaii ? 0.7 : 0.4,
          size: kawaii ? 9 : 6,

          wordStyle: "slam",

          ...fx,

          word: kawaii && sfx !== false ? (fx?.word ?? sfx ?? appearance.sfx) : null,
        });
      });
    }, FX_DELAY);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  /* ------------------------------------------------------------------------ */
  /* Render                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <BaseToast
      transitionStatus={props.transitionStatus ?? "present"}
      onDismissRequest={props.onDismiss ? handleDismiss : undefined}
      accessibilityLabel={[props.title, props.description].filter(Boolean).join(". ")}
      class={cx("relative w-full shrink-0", "overflow-visible")}
    >
      {/* Independent exit opacity layer */}

      <View style={exitAnimation} class="relative w-full overflow-visible">
        {/* Independent entrance animation layer */}

        <View
          style={
            isExiting()
              ? undefined
              : intensity() === "kawaii"
                ? kawaiiEntrance
                : intensity() === "subtle"
                  ? subtleEntrance
                  : undefined
          }
          class={cx("relative w-full overflow-visible", paws() ? "pt-[12px]" : "pt-0")}
        >
          {/* Toast body */}

          <View class={cx("relative w-full", "pb-[6px]", "overflow-visible")}>
            {/* Bottom depth */}

            <View
              class={cx(
                "absolute none inset-0 top-[6px]",
                "rounded-[36px]",
                "shadow-lg",
                look().edge,
              )}
            />

            {/* Main surface */}

            <View
              ref={card.ref}
              class={cx(
                "relative w-full",
                "flex-row items-start gap-3",
                "rounded-[36px]",
                "bg-yan-card",
                "border-2",
                "p-4 pr-10",
                look().border,
              )}
            >
              {/* Inset highlight */}

              <View class={cx("absolute top-[2px]", "left-6 right-6", "h-[2px] rounded-full")} />

              {/* Candy face */}

              <ToastMark variant={variant()} anchor={mark} />

              {/* Content */}

              <View class="min-w-0 flex-1 pt-0.5">
                <Text class={cx("text-sm font-black", "text-yan-ink")}>{props.title}</Text>

                {props.description && (
                  <Text class={cx("mt-0.5", "text-sm font-medium", "text-yan-muted-foreground")}>
                    {props.description}
                  </Text>
                )}
              </View>

              {/* Native close button — no Yan FX */}

              {props.onDismiss && (
                <View class="absolute top-3 right-3">
                  <NativeButton
                    accessibilityLabel="Dispensar"
                    onPress={handleDismiss}
                    class={cx(
                      "size-6 rounded-full p-0",
                      "items-center duration-200 transition-all justify-center cursor-pointer",
                      "bg-transparent",
                      "text-yan-muted-foreground",
                      "hover:bg-yan-accent",
                      "hover:text-yan-ink",
                    )}
                  >
                    <Icon icon={CloseBold} size={14} />
                  </NativeButton>
                </View>
              )}
            </View>
          </View>

          {/* Paws above the card border */}

          {paws() && (
            <>
              <ToastPaw variant={variant()} intensity={intensity()} position="left-10" />

              <ToastPaw variant={variant()} intensity={intensity()} position="left-[68px]" />
            </>
          )}
        </View>
      </View>
    </BaseToast>
  );
}

/* -------------------------------------------------------------------------- */
/* Toaster                                                                    */
/* -------------------------------------------------------------------------- */

export function Toaster(props: ToasterProps) {
  const position = () => props.position ?? "bottomRight";

  const intensity = () => props.intensity ?? "kawaii";

  const limit = () => Math.max(1, props.limit ?? DEFAULT_LIMIT);

  const visible = () => {
    const current = entries();

    const active = current.filter((entry) => entry.status !== "ending");

    const activeIds = new Set(active.slice(-limit()).map((entry) => entry.id));

    // Preserve exiting notifications until
    // their fade-out animation is completed.

    return current.filter((entry) => entry.status === "ending" || activeIds.has(entry.id));
  };

  const width = () => Math.min(MAX_WIDTH, Math.max(0, windowSize().width - 32));

  /* ------------------------------------------------------------------------ */
  /* Notification lifecycle                                                   */
  /* ------------------------------------------------------------------------ */

  effect(() => {
    if (!entries().length) return;

    const timer = setInterval(() => {
      const result = manager().advance(false);

      if (result.changed) {
        refresh();
      }
    }, 16);

    return () => clearInterval(timer);
  });

  /* ------------------------------------------------------------------------ */
  /* Vertical notification stack                                              */
  /* ------------------------------------------------------------------------ */

  return (
    <If when={entries().length > 0}>
      <Overlay
        class={cx("p-4 pb-6", "overflow-visible", placements[position()])}
        style={{
          pointerEvents: "box-none",
        }}
      >
        <View
          class={cx(
            "flex-col gap-4",
            "overflow-visible",

            position().startsWith("bottom") ? "justify-end" : "justify-start",
          )}
          style={{
            width: width(),
            pointerEvents: "box-none",
          }}
        >
          <Each of={visible()} key={(entry) => entry.id}>
            {(entry) => (
              <Toast
                {...(entry().value as ToastOptions)}
                id={entry().id}
                transitionStatus={entry().status}
                intensity={intensity()}
                paws={props.paws ?? true}
                onDismiss={() => dismiss(entry().id)}
              />
            )}
          </Each>
        </View>
      </Overlay>
    </If>
  );
}
