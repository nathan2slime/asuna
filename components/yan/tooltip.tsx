import { cleanup, context, type JSX, signal, split, Text, View } from "nsh";

import { Tooltip as BaseTooltip, type TooltipProps as BaseTooltipProps } from "nsh/base";
import { type BubbleOptions, type Trigger, TriggerButton } from "~/components/yan/bubble-parts";
import { Tail } from "~/components/yan/decorations";
import { animateWhen, jelly } from "~/components/yan/effects";
import { createParts } from "~/components/yan/parts";
import { cx, motionAllowed } from "~/components/yan/shared";
import { burst, createAnchor, puff } from "~/components/yan/yan-fx";

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

const TooltipDelay = context<() => number>(() => 350);

export function TooltipProvider(props: {
  delay?: number;
  delayDuration?: number;
  children?: JSX.Element;
}) {
  return (
    <TooltipDelay.Provider value={() => props.delayDuration ?? props.delay ?? 350}>
      {props.children}
    </TooltipDelay.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export interface TooltipProps extends BaseTooltipProps, BubbleOptions {
  delayDuration?: number;
  side?: BaseTooltipProps["placement"];
  sideOffset?: number;
}

export type TooltipContentProps = TooltipProps;

/* -------------------------------------------------------------------------- */
/* Parts                                                                      */
/* -------------------------------------------------------------------------- */

const Tips = createParts<Trigger, TooltipContentProps>("Tooltip");

export function TooltipTrigger(props: Trigger) {
  return () => Tips.Trigger(props);
}

export function TooltipContent(props: TooltipContentProps) {
  return () => Tips.Content(props);
}

/* -------------------------------------------------------------------------- */
/* Tooltip                                                                    */
/* -------------------------------------------------------------------------- */

export function Tooltip(props: TooltipProps) {
  if (typeof props.children === "string") {
    return <Tip {...props}>{props.children}</Tip>;
  }

  const parts = Tips.make();

  return (
    <Tips.Provider value={parts}>
      {props.children}

      <If when={parts.ready()}>
        <View
          tooltip={
            <Tip {...props} {...parts.content()}>
              {parts.content()?.children}
            </Tip>
          }
        >
          <TriggerButton {...parts.trigger()}>{parts.trigger()?.children}</TriggerButton>
        </View>
      </If>
    </Tips.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Tip                                                                        */
/* -------------------------------------------------------------------------- */

function Tip(props: TooltipProps) {
  const [p, rest] = split(props, [
    "class",
    "style",
    "tail",
    "delay",
    "delayDuration",
    "side",
    "sideOffset",
    "placement",
    "offset",
    "intensity",
    "fx",
    "children",
    "onOpen",
    "onClose",
  ]);

  const delay = TooltipDelay();

  const anchor = createAnchor();

  const open = signal(false);

  const intensity = () => p.intensity ?? "kawaii";

  const animated = () => motionAllowed(intensity());

  const kawaii = () => intensity() === "kawaii" && animated();

  /* ------------------------------------------------------------------------ */
  /* Jelly animation                                                          */
  /* ------------------------------------------------------------------------ */

  const motion = animateWhen(open, intensity, {
    ...jelly,
    duration: 300,
  });

  /* ------------------------------------------------------------------------ */
  /* Effects lifecycle                                                        */
  /* ------------------------------------------------------------------------ */

  let generation = 0;

  let frame = 0;

  let emitted = false;

  function cancelEffects() {
    generation++;

    cancelAnimationFrame(frame);

    frame = 0;
  }

  cleanup(cancelEffects);

  /* ------------------------------------------------------------------------ */
  /* Yan FX                                                                   */
  /* ------------------------------------------------------------------------ */

  function playEffects() {
    if (!open() || !kawaii() || emitted) {
      return;
    }

    cancelEffects();

    const current = generation;

    /*
     * Wait for the native overlay to finish its
     * initial placement before measuring it.
     */

    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0;

        if (current !== generation || !open() || !kawaii() || emitted) {
          return;
        }

        anchor.at((r) => {
          /*
           * Anchor measurement may complete after
           * the tooltip has already been closed.
           */

          if (current !== generation || !open() || !kawaii() || emitted) {
            return;
          }

          if (r.width <= 0 || r.height <= 0) {
            return;
          }

          emitted = true;

          const left = r.x;
          const right = r.x + r.width;
          const top = r.y;
          const bottom = r.y + r.height;

          const inset = Math.min(8, r.width / 4);

          /* -------------------------------------------------------------- */
          /* Left cloud                                                     */
          /* -------------------------------------------------------------- */

          puff(
            {
              x: left + inset,
              y: bottom - 2,
            },
            {
              count: 1,
              size: 6,
              power: 0.4,
              angle: -Math.PI * 0.8,
              spread: 0.7,
              color: "--yan-fx-2",
            },
          );

          /* -------------------------------------------------------------- */
          /* Right cloud                                                    */
          /* -------------------------------------------------------------- */

          puff(
            {
              x: right - inset,
              y: bottom - 2,
            },
            {
              count: 1,
              size: 6,
              power: 0.4,
              angle: -Math.PI * 0.2,
              spread: 0.7,
              color: "--yan-fx-2",
            },
          );

          /* -------------------------------------------------------------- */
          /* Sparkles                                                       */
          /* -------------------------------------------------------------- */

          burst(
            {
              x: right - 2,
              y: top + 2,
            },
            {
              shapes: ["sparkle"],
              count: 2,
              size: 7,
              power: 0.3,
              angle: -Math.PI / 3,
              spread: 1.3,
              ring: false,
              word: null,

              ...p.fx,
            },
          );
        });
      });
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Events                                                                   */
  /* ------------------------------------------------------------------------ */

  function onOpen() {
    if (open()) return;

    open.set(true);

    emitted = false;

    playEffects();

    p.onOpen?.();
  }

  function onClose() {
    cancelEffects();

    open.set(false);

    emitted = false;

    p.onClose?.();
  }

  /* ------------------------------------------------------------------------ */
  /* Render                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <BaseTooltip
      placement={p.side ?? p.placement ?? "top"}
      offset={p.sideOffset ?? p.offset ?? 8}
      startingClass={animated() ? "opacity-0" : undefined}
      endingClass={animated() ? "opacity-0" : undefined}
      class={cx(
        "overflow-visible",

        animated() && "transition-opacity duration-150",
      )}
      {...rest}
      delay={p.delayDuration ?? p.delay ?? delay()}
      onOpen={onOpen}
      onClose={onClose}
    >
      {/* Static anchor: measures the entire bubble. */}

      <View ref={anchor.ref} class="relative overflow-visible">
        {/* Animated bubble */}

        <View
          style={[
            {
              boxShadow: [
                {
                  x: 0,
                  y: 3,
                  color: "#00000033",
                },
                {
                  x: 0,
                  y: 8,
                  blur: 16,
                  spread: -6,
                  color: "#00000059",
                },
              ],
            },

            motion,

            p.style,
          ]}
          class={cx(
            "relative overflow-visible",
            "bg-yan-ink text-yan-background",
            "py-1.5 px-3 rounded-[28px]",
            "text-xs font-extrabold max-w-64",

            p.class,
          )}
        >
          {typeof p.children === "string" ? (
            <Text class="text-xs font-extrabold text-yan-background">{p.children}</Text>
          ) : (
            p.children
          )}

          {p.tail && <Tail size="sm" class="-right-6 bottom-1" ink intensity={intensity()} />}
        </View>
      </View>
    </BaseTooltip>
  );
}
