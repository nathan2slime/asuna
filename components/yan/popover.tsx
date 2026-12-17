import {
  Canvas,
  cleanup,
  context,
  createMotion,
  effect,
  type JSX,
  Path2D,
  signal,
  split,
  token,
  View,
  type ViewProps,
  type ViewRef,
  windowSize,
} from "nsh";
import { Popover as BasePopover } from "nsh/base";
import { type Trigger, TriggerButton } from "~/components/yan/bubble-parts";
import { Button, type ButtonProps, ChildAction } from "~/components/yan/button";
import { createParts } from "~/components/yan/parts";
import { controllable, cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import { TAIL_ROOM, Tail } from "~/components/yan/tail";
import {
  type BurstOptions,
  burst,
  createAnchor,
  type FxRect,
  prefersReducedMotion,
  puff,
} from "~/components/yan/yan-fx";

type NativePopoverProps = Parameters<typeof BasePopover>[0];
type Side = NonNullable<NativePopoverProps["placement"]>;
type Align = NonNullable<NativePopoverProps["align"]>;

export interface PopoverProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}

export interface PopoverContentProps
  extends Omit<
      NativePopoverProps,
      | "open"
      | "defaultOpen"
      | "trigger"
      | "children"
      | "onOpenChange"
      | "class"
      | "style"
      | "testID"
      | "ref"
    >,
    Pick<ViewProps, "class" | "style" | "testID" | "ref"> {
  children?: JSX.Element;
  side?: Side;
  sideOffset?: number;
  intensity?: YanIntensity;
  fx?: BurstOptions;
  hideArrow?: boolean;
  tail?: boolean;
}

export type PopoverTriggerProps = Trigger;
export type PopoverAnchorProps = ViewProps;
export type PopoverCloseProps = ButtonProps & { asChild?: boolean };

interface PopoverState {
  open: () => boolean;
  set: (open: boolean) => void;
  anchor: () => ViewRef | undefined;
  setAnchor: (anchor: ViewRef | undefined) => void;
}

const CurrentPopover = context<PopoverState | null>(null);
const Parts = createParts<Trigger, PopoverContentProps>("Popover");

function usePopover() {
  const state = CurrentPopover();
  if (!state) throw new Error("Popover parts require a Popover");
  return state;
}

export function Popover(props: PopoverProps) {
  const parts = Parts.make();
  const open = controllable(() => props.open, props.defaultOpen ?? false);
  const anchor = signal<ViewRef | undefined>(undefined);
  const state: PopoverState = {
    open: open.value,
    set(value) {
      if (value === open.value()) return;
      open.set(value);
      props.onOpenChange?.(value);
    },
    anchor,
    setAnchor: (value) => anchor.set(value),
  };

  return (
    <CurrentPopover.Provider value={state}>
      <Parts.Provider value={parts}>
        {props.children}
        <If when={parts.ready()}>
          <PopoverImpl
            state={state}
            trigger={parts.trigger() ?? {}}
            content={parts.content() ?? {}}
          />
        </If>
      </Parts.Provider>
    </CurrentPopover.Provider>
  );
}

export function PopoverTrigger(props: PopoverTriggerProps) {
  return () => Parts.Trigger(props);
}

export function PopoverContent(props: PopoverContentProps) {
  return () => Parts.Content(props);
}

/** Native external anchor; it can be a different element from the trigger. */
export function PopoverAnchor(props: PopoverAnchorProps) {
  const state = usePopover();
  const [p, rest] = split(props, ["ref", "children"]);
  let node: ViewRef | undefined;
  const forward = p.ref;
  const ref =
    typeof forward === "object" && forward !== null
      ? forward
      : (view: ViewRef) => {
          node = view;
          state.setAnchor(view);
          if (typeof forward === "function") forward(view);
        };
  if (typeof forward === "object" && forward !== null) {
    node = forward;
    state.setAnchor(forward);
  }
  cleanup(() => {
    if (state.anchor() === node) state.setAnchor(undefined);
  });
  return (
    <View {...rest} ref={ref}>
      {p.children}
    </View>
  );
}

export function PopoverClose(props: PopoverCloseProps) {
  const state = usePopover();
  const [p, rest] = split(props, ["asChild", "onPress", "children"]);
  function close() {
    p.onPress?.();
    state.set(false);
  }
  if (p.asChild) return <ChildAction.Provider value={close}>{p.children}</ChildAction.Provider>;
  return (
    <Button {...rest} onPress={close}>
      {p.children}
    </Button>
  );
}

/* -------------------------------------------------------------------------- */
/* Layout: the rounded bubble never clips its external decorations.           */
/* -------------------------------------------------------------------------- */
const STAR = new Path2D(
  "M8 1c.6 3.6 1.4 5.4 6 7-4.6 1.6-5.4 3.4-6 7-.6-3.6-1.4-5.4-6-7 4.6-1.6 5.4-3.4 6-7Z",
);

const canAnimate = (intensity: YanIntensity) =>
  intensity !== "off" && motionAllowed(intensity) && !prefersReducedMotion();
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function insets(side: Side, tail: boolean, star: boolean, arrow: boolean) {
  const tailRoom = TAIL_ROOM.md + 10;
  return {
    left: tail && side === "left" ? tailRoom : 20,
    right: tail && side !== "left" ? tailRoom : star ? 24 : 20,
    top: star ? 22 : arrow && side === "bottom" ? 12 : 8,
    bottom: 42,
  };
}

function facingInset(side: Side, pad: ReturnType<typeof insets>) {
  if (side === "bottom") return pad.top;
  if (side === "top") return pad.bottom;
  if (side === "left") return pad.right;
  return pad.left;
}

function Arrow(props: { side: Side; x: number; y: number }) {
  const vertical = () => props.side === "left" || props.side === "right";
  return (
    <Canvas
      accessible={false}
      class="absolute pointer-events-none"
      style={{
        left: props.x,
        top: props.y,
        width: vertical() ? 9 : 18,
        height: vertical() ? 18 : 9,
      }}
      draw={(ctx) => {
        ctx.fillStyle = String(token("yan-sakura"));
        ctx.beginPath();
        switch (props.side) {
          case "bottom":
            ctx.moveTo(0, 9);
            ctx.lineTo(9, 0);
            ctx.lineTo(18, 9);
            break;
          case "top":
            ctx.moveTo(0, 0);
            ctx.lineTo(18, 0);
            ctx.lineTo(9, 9);
            break;
          case "right":
            ctx.moveTo(9, 0);
            ctx.lineTo(0, 9);
            ctx.lineTo(9, 18);
            break;
          case "left":
            ctx.moveTo(0, 0);
            ctx.lineTo(9, 9);
            ctx.lineTo(0, 18);
            break;
        }
        ctx.closePath();
        ctx.fill();
      }}
    />
  );
}

function Twinkle(props: { intensity: YanIntensity; x: number; y: number; open: boolean }) {
  const twinkle = createMotion();
  effect(() => {
    twinkle.reset();
    if (props.open && canAnimate(props.intensity)) {
      void twinkle.play({
        duration: 1800,
        iterations: "infinite",
        easing: "easeInOut",
        keyframes: { scale: [1, 0.82, 1.12, 1], opacity: [1, 0.65, 1, 1] },
      });
    }
    return () => twinkle.stop();
  });
  cleanup(() => twinkle.stop());

  return (
    <View
      class="absolute pointer-events-none overflow-visible"
      style={[{ left: props.x, top: props.y, width: 28, height: 28 }, twinkle.style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Canvas
        class="size-7 pointer-events-none"
        accessible={false}
        draw={(ctx) => {
          ctx.scale(28 / 16, 28 / 16);
          ctx.fillStyle = String(token("yan-lemon"));
          ctx.strokeStyle = String(token("yan-lemon-edge"));
          ctx.lineWidth = 1.1;
          ctx.lineJoin = "round";
          ctx.fill(STAR);
          ctx.stroke(STAR);
        }}
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Opening/closing FX — one landing and one cloud per open cycle.              */
/* -------------------------------------------------------------------------- */
function landing(r: FxRect, side: Side, fx?: BurstOptions) {
  const x = side === "left" ? r.x + r.width : side === "right" ? r.x : r.x + r.width / 2;
  const y = side === "bottom" ? r.y : side === "top" ? r.y + r.height : r.y + r.height / 2;
  puff({ x: x - 16, y }, { count: 2, size: 9, angle: -Math.PI * 0.8, spread: 0.7 });
  puff({ x: x + 16, y }, { count: 2, size: 9, angle: -Math.PI * 0.2, spread: 0.7 });
  burst(
    { x: r.x + r.width - 6, y: r.y + 4 },
    {
      shapes: ["star", "sparkle", "dot"],
      count: 9,
      power: 0.6,
      size: 9,
      colors: ["--yan-fx-4", "--yan-fx-1", "--yan-fx-2"],
      ...fx,
    },
  );
}

function cloud(r: FxRect) {
  puff(
    { x: r.x + r.width / 2, y: r.y + r.height / 2 },
    {
      count: 4,
      size: 13,
      power: 0.7,
      spread: Math.PI * 2,
    },
  );
}

function boundsRect(bounds: unknown): FxRect | undefined {
  const b = bounds as {
    origin?: { x: number; y: number };
    size?: { width: number; height: number };
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  };
  if (!b) return;
  const x = b.origin?.x ?? b.x,
    y = b.origin?.y ?? b.y;
  const width = b.size?.width ?? b.width,
    height = b.size?.height ?? b.height;
  if (
    x === undefined ||
    y === undefined ||
    width === undefined ||
    height === undefined ||
    ![x, y, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  )
    return;
  return { x, y, width, height };
}

interface BubbleProps {
  open: () => boolean;
  intensity: () => YanIntensity;
  side: Side;
  align: Align;
  tail: boolean;
  hideArrow: boolean;
  margin: number;
  maxAvailableWidth?: number;
  popupRect?: FxRect;
  externalAnchorRect?: FxRect;
  panel: ReturnType<typeof createAnchor>;
  onLayout: (width: number, height: number) => void;
  class?: string;
  style?: ViewProps["style"];
  testID?: string;
  children?: JSX.Element;
}

function Bubble(props: BubbleProps) {
  const jelly = createMotion();
  const size = signal({ width: 288, height: 100 });
  const kawaii = () => props.intensity() === "kawaii";
  const pad = () => insets(props.side, props.tail, kawaii(), !props.hideArrow);
  const side = () => props.side;
  const maxWidth = () =>
    Math.max(
      0,
      Math.min(windowSize().width - props.margin * 2, props.maxAvailableWidth ?? Infinity) -
        pad().left -
        pad().right,
    );

  // Match the anchor center (including an external PopoverAnchor) when known.
  // Otherwise use the native popup alignment and its physical envelope.
  const cross = (length: number, first: number, last: number, vertical: boolean) => {
    const external = props.externalAnchorRect;
    const popup = props.popupRect;
    let center: number;
    if (external && popup)
      center = vertical
        ? external.y + external.height / 2 - popup.y - first
        : external.x + external.width / 2 - popup.x - first;
    else if (props.align === "start") center = 22;
    else if (props.align === "end") center = length - 22;
    else center = (length + first + last) / 2 - first;
    const safe = Math.min(18, length / 2);
    return clamp(center, safe, Math.max(safe, length - safe));
  };

  const arrowX = () =>
    side() === "right"
      ? pad().left - 9
      : side() === "left"
        ? pad().left + size().width
        : pad().left + cross(size().width, pad().left, pad().right, false) - 9;
  const arrowY = () =>
    side() === "bottom"
      ? pad().top - 9
      : side() === "top"
        ? pad().top + size().height
        : pad().top + cross(size().height, pad().top, pad().bottom, true) - 9;

  // Only the inner motion runs the entrance. Native popup-ending styles
  // own the exit so outside presses, Escape and Close all behave identically.
  effect(() => {
    const open = props.open();
    jelly.stop();
    if (!open) return;
    jelly.reset();
    if (!kawaii() || !canAnimate(props.intensity())) return;
    jelly.opacity.set(0);
    void jelly.play({
      duration: 450,
      easing: "easeOut",
      keyframes: [
        { offset: 0, opacity: 0, scaleX: 0.82, scaleY: 0.7 },
        { offset: 0.36, opacity: 1, scaleX: 1.07, scaleY: 1.09 },
        { offset: 0.65, opacity: 1, scaleX: 0.97, scaleY: 0.96 },
        { offset: 1, opacity: 1, scaleX: 1, scaleY: 1 },
      ],
    });
    return () => jelly.stop();
  });
  cleanup(() => jelly.stop());

  return (
    <View
      class="relative min-w-0 overflow-visible"
      style={[
        {
          pointerEvents: "box-none",
          paddingLeft: pad().left,
          paddingRight: pad().right,
          paddingTop: pad().top,
          paddingBottom: pad().bottom,
          overflow: "visible",
          transformOrigin:
            side() === "bottom"
              ? [arrowX() + 9, pad().top]
              : side() === "top"
                ? [arrowX() + 9, pad().top + size().height]
                : side() === "left"
                  ? [pad().left + size().width, arrowY() + 9]
                  : [pad().left, arrowY() + 9],
        },
        jelly.style,
      ]}
    >
      {/* The native tail has a positive-size canvas; the opaque bubble hides
          its root. It never sits inside the rounded or scrollable panel. */}
      <If when={props.tail}>
        <Tail
          color="sakura"
          intensity={props.intensity()}
          size="md"
          side={side() === "left" ? "left" : "right"}
          surfaceInset={side() === "left" ? pad().left : pad().right}
          bottom={pad().bottom + 22}
        />
      </If>

      <View
        ref={props.panel.ref}
        testID={props.testID}
        class={cx(
          "relative w-72 min-w-0 rounded-[36px] border-2 border-yan-sakura p-5",
          "bg-yan-card text-sm text-yan-ink outline-none overflow-visible",
          props.class,
        )}
        style={[
          {
            maxWidth: maxWidth(),
            backgroundColor: token("yan-card"),
            backgroundImage: `linear-gradient(180deg, color-mix(in oklch, ${token("yan-sakura")} 14%, ${token("yan-card")}), ${token("yan-card")} 55%)`,
            boxShadow: [
              { x: 0, y: 2, color: "#ffffff99", inset: true },
              { x: 0, y: 6, color: token("yan-sakura-edge") },
              { x: 0, y: 24, blur: 40, spread: -16, color: token("yan-sakura-edge") },
            ],
          },
          props.style,
        ]}
        onLayout={(event) => {
          const b = event.bounds as unknown as {
            size?: { width: number; height: number };
            width?: number;
            height?: number;
          };
          const width = b.size?.width ?? b.width ?? 288;
          const height = b.size?.height ?? b.height ?? 100;
          const previous = size();
          if (previous.width !== width || previous.height !== height) size.set({ width, height });
          props.onLayout(width, height);
        }}
      >
        {props.children}
      </View>

      <If when={!props.hideArrow}>
        <Arrow side={side()} x={arrowX()} y={arrowY()} />
      </If>
      <If when={kawaii()}>
        <Twinkle
          intensity={props.intensity()}
          open={props.open()}
          x={pad().left + size().width - 18}
          y={pad().top - 14}
        />
      </If>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Native behavior + once-per-open FX/session                                 */
/* -------------------------------------------------------------------------- */
function PopoverImpl(props: {
  state: PopoverState;
  trigger: Trigger;
  content: PopoverContentProps;
}) {
  const [p, rest] = split(props.content, [
    "class",
    "style",
    "testID",
    "ref",
    "children",
    "intensity",
    "fx",
    "tail",
    "hideArrow",
    "side",
    "sideOffset",
    "placement",
    "offset",
    "align",
    "margin",
    "anchor",
    "popupClass",
    "popupStyle",
    "popupStartingClass",
    "popupStartingStyle",
    "popupEndingClass",
    "popupEndingStyle",
    "onPosition",
    "onOpen",
    "onClose",
  ]);
  const state = props.state;
  const intensity = (): YanIntensity => p.intensity ?? "kawaii";
  const animated = () => canAnimate(intensity());
  const full = () => intensity() === "kawaii" && animated();
  const preferred = (): Side => p.side ?? p.placement ?? "bottom";
  const side = signal<Side>(preferred());
  const availableWidth = signal<number | undefined>(undefined);
  const popupRect = signal<FxRect | undefined>(undefined);
  const externalRect = signal<FxRect | undefined>(undefined);
  const externalAnchor = () => p.anchor ?? state.anchor();
  const panel = createAnchor(p.ref);
  const pad = () => insets(side(), !!p.tail, intensity() === "kawaii", !p.hideArrow);
  const offset = () => p.sideOffset ?? p.offset ?? 12;

  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wasOpen = false;
  let started = false;
  let landed = false;
  let modeAtOpen: YanIntensity = "off";
  let fxAtOpen: BurstOptions | undefined;
  let cached: FxRect | undefined;
  let actualSize: { width: number; height: number } | undefined;
  let disposed = false;

  function cancelTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function frameFallback(): FxRect | undefined {
    const r = popupRect();
    if (!r) return;
    const i = pad();
    const width = actualSize?.width ?? r.width - i.left - i.right;
    const height = actualSize?.height ?? r.height - i.top - i.bottom;
    if (width <= 0 || height <= 0) return;
    return { x: r.x + i.left, y: r.y + i.top, width, height };
  }

  async function refresh() {
    const current = generation;
    const r = await panel.rect();
    if (disposed || generation !== current || !state.open()) return;
    if (r) cached = r;
    const anchor = externalAnchor();
    if (!anchor) {
      externalRect.set(undefined);
      return;
    }
    try {
      const m = await anchor.measure();
      if (!m || disposed || generation !== current || !state.open() || anchor !== externalAnchor())
        return;
      const b = boundsRect(m.bounds);
      if (b) externalRect.set({ ...b, ...m.pagePosition });
    } catch {
      /* An external anchor may have been removed. */
    }
  }

  // On a controlled close, external press, Escape or Close, this is the
  // same single state edge. Cache the last real panel rectangle before exit.
  effect(() => {
    const open = state.open();
    if (open === wasOpen) return;
    wasOpen = open;
    generation++;
    cancelTimer();

    if (open) {
      started = false;
      landed = false;
      cached = undefined;
      actualSize = undefined;
      popupRect.set(undefined);
      externalRect.set(undefined);
      availableWidth.set(undefined);
      side.set(preferred());
      modeAtOpen = intensity();
      fxAtOpen = p.fx;
    } else {
      const r = cached ?? frameFallback();
      if (modeAtOpen === "kawaii" && full() && r) cloud(r);
      started = false;
    }
  });

  function onOpened() {
    p.onOpen?.();
    if (!state.open() || started || modeAtOpen !== "kawaii" || !full()) return;
    started = true;
    void refresh();
    const current = generation;
    timer = setTimeout(() => {
      timer = undefined;
      if (disposed || current !== generation || !state.open() || landed || !full()) return;
      // Native onPosition/onLayout have already captured an unambiguous rect.
      // Measure again if possible, but fall back to the cached native frame.
      const fire = (r: FxRect | undefined) => {
        if (!r || disposed || current !== generation || !state.open() || landed || !full()) return;
        landed = true;
        cached = r;
        landing(r, side(), fxAtOpen);
      };
      void panel.rect().then((r) => fire(r ?? cached ?? frameFallback()));
    }, 150);
  }

  cleanup(() => {
    disposed = true;
    generation++;
    cancelTimer();
  });

  return (
    <BasePopover
      {...rest}
      open={state.open()}
      onOpenChange={(e) => state.set(e.open)}
      anchor={externalAnchor()}
      placement={preferred()}
      align={p.align ?? "center"}
      margin={p.margin ?? 16}
      offset={offset() - facingInset(side(), pad())}
      popupClass={cx(
        "relative overflow-visible bg-transparent",
        animated() &&
          (full()
            ? "transition-all duration-[120ms] ease-in"
            : "transition-opacity duration-150 ease-out"),
        p.popupClass,
      )}
      popupStyle={[{ overflow: "visible", opacity: 1, scale: 1 }, p.popupStyle]}
      popupStartingClass={p.popupStartingClass}
      popupStartingStyle={[animated() && !full() ? { opacity: 0 } : {}, p.popupStartingStyle]}
      popupEndingClass={p.popupEndingClass}
      popupEndingStyle={[
        animated() ? { opacity: 0, ...(full() ? { scale: 0.94 } : {}) } : {},
        p.popupEndingStyle,
      ]}
      onPosition={(event) => {
        side.set(event.placement);
        popupRect.set(boundsRect(event.bounds));
        const width = event.available.width;
        if (Number.isFinite(width) && width > 0) availableWidth.set(width);
        cached = frameFallback() ?? cached;
        void refresh();
        p.onPosition?.(event);
      }}
      onOpen={onOpened}
      onClose={() => p.onClose?.()}
      trigger={<TriggerButton {...props.trigger}>{props.trigger.children}</TriggerButton>}
    >
      <Bubble
        open={state.open}
        intensity={intensity}
        side={side()}
        align={p.align ?? "center"}
        tail={!!p.tail}
        hideArrow={!!p.hideArrow}
        margin={p.margin ?? 16}
        maxAvailableWidth={availableWidth()}
        popupRect={popupRect()}
        externalAnchorRect={externalRect()}
        panel={panel}
        onLayout={(width, height) => {
          actualSize = { width, height };
          cached = frameFallback() ?? cached;
          void refresh();
        }}
        class={p.class}
        style={p.style}
        testID={p.testID}
      >
        {p.children}
      </Bubble>
    </BasePopover>
  );
}
