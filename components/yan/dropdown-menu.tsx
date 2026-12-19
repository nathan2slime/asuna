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
  Text,
  type TextProps,
  token,
  View,
  type ViewProps,
} from "nsh";
import {
  MenuItem as BaseItem,
  Menu as BaseMenu,
  MenuSeparator as BaseSeparator,
  Submenu as BaseSubmenu,
} from "nsh/base";

import { type Trigger, TriggerButton } from "~/components/yan/bubble-parts";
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

type NativeMenuProps = Parameters<typeof BaseMenu>[0];
type NativeItemProps = Parameters<typeof BaseItem>[0];
type NativeSubProps = Parameters<typeof BaseSubmenu>[0];
type Side = NonNullable<NativeMenuProps["placement"]>;
type Align = NonNullable<NativeMenuProps["align"]>;
type Mode = "default" | "destructive";

export interface DropdownMenuProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}

export interface DropdownMenuContentProps
  extends Omit<
      NativeMenuProps,
      | "open"
      | "defaultOpen"
      | "trigger"
      | "children"
      | "onOpenChange"
      | "class"
      | "style"
      | "testID"
    >,
    Pick<ViewProps, "class" | "style" | "testID"> {
  children?: JSX.Element;
  side?: Side;
  sideOffset?: number;
  intensity?: YanIntensity;
  fx?: BurstOptions;
  hideArrow?: boolean;
  tail?: boolean;
}

export interface DropdownMenuItemProps extends Omit<NativeItemProps, "onSelect"> {
  inset?: boolean;
  variant?: Mode;
  onSelect?: () => void;
}

export interface DropdownMenuCheckboxItemProps extends Omit<DropdownMenuItemProps, "checked"> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

export interface DropdownMenuRadioGroupProps extends ViewProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

export interface DropdownMenuRadioItemProps extends Omit<DropdownMenuItemProps, "checked"> {
  value: string;
}

export interface DropdownMenuSubProps
  extends Pick<NativeSubProps, "open" | "onOpenChange" | "disabled"> {
  children?: JSX.Element;
}
export interface DropdownMenuSubTriggerProps extends ViewProps {
  inset?: boolean;
}
export interface DropdownMenuSubContentProps extends Pick<ViewProps, "class" | "style" | "testID"> {
  sideOffset?: number;
  children?: JSX.Element;
}

const MenuParts = createParts<Trigger, DropdownMenuContentProps>("DropdownMenu");
const SubParts = createParts<DropdownMenuSubTriggerProps, DropdownMenuSubContentProps>(
  "DropdownMenuSub",
);

export function DropdownMenuTrigger(props: Trigger) {
  return () => MenuParts.Trigger(props);
}
export function DropdownMenuContent(props: DropdownMenuContentProps) {
  return () => MenuParts.Content(props);
}
export function DropdownMenuSubTrigger(props: DropdownMenuSubTriggerProps) {
  return () => SubParts.Trigger(props);
}
export function DropdownMenuSubContent(props: DropdownMenuSubContentProps) {
  return () => SubParts.Content(props);
}

/* -------------------------------------------------------------------------- */
/* Candy guide: one shared highlight per menu level                           */
/* -------------------------------------------------------------------------- */
type Anchor = ReturnType<typeof createAnchor>;

interface Level {
  intensity: () => YanIntensity;
  fx: () => BurstOptions | undefined;
  active: () => number | undefined;
  next: () => number;
  show: (id: number, anchor: Anchor, variant: Mode) => void;
  hide: (id: number) => void;
}

const CurrentLevel = context<Level | null>(null);
function useLevel() {
  const level = CurrentLevel();
  if (!level) throw new Error("DropdownMenu items require DropdownMenuContent");
  return level;
}

const motion = (intensity: YanIntensity) =>
  intensity !== "off" && motionAllowed(intensity) && !prefersReducedMotion();
const ease = (t: number) => 1 - (1 - t) ** 3;
function easeBack(t: number) {
  const u = t - 1;
  return 1 + 2.35 * u * u * u + 1.35 * u * u;
}
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function pick(level: Level, rect: FxRect, variant: Mode) {
  const intensity = level.intensity();
  if (!motion(intensity)) return;
  const point = { x: rect.x + 26, y: rect.y + rect.height / 2 };
  if (variant === "destructive") {
    if (intensity === "kawaii") puff(point, { count: 3, size: 9, color: "--yan-fx-1" });
    return;
  }
  burst(
    point,
    intensity === "kawaii"
      ? { shapes: ["sparkle", "heart", "dot"], count: 7, power: 0.5, size: 7, ...level.fx() }
      : { shapes: ["sparkle"], count: 3, power: 0.35, size: 6, ...level.fx() },
  );
}

interface GlideState {
  top: number;
  bottom: number;
  visible: boolean;
  variant: Mode;
}

function makeLevel(
  intensity: () => YanIntensity,
  fx: () => BurstOptions | undefined,
  anchor: Anchor,
) {
  const active = signal<number | undefined>(undefined);
  const glide = signal<GlideState>({ top: 0, bottom: 0, visible: false, variant: "default" });
  let next = 0;
  let frame = 0;
  let clearTimer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let disposed = false;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function cancelClear() {
    if (clearTimer !== undefined) clearTimeout(clearTimer);
    clearTimer = undefined;
  }
  function place(top: number, bottom: number, variant: Mode) {
    stop();
    const from = glide();
    const mode = intensity();
    if (!from.visible || !motion(mode)) {
      glide.set({ top, bottom, visible: true, variant });
      return;
    }
    const down = top > from.top;
    const began = performance.now();
    function tick(now: number) {
      const elapsed = now - began;
      const lead = ease(clamp(elapsed / 140, 0, 1));
      const trail = easeBack(clamp((elapsed - 40) / 300, 0, 1));
      const simple = ease(clamp(elapsed / 150, 0, 1));
      const t = mode === "subtle" ? simple : down ? trail : lead;
      const b = mode === "subtle" ? simple : down ? lead : trail;
      glide.set({
        top: from.top + (top - from.top) * t,
        bottom: from.bottom + (bottom - from.bottom) * b,
        visible: true,
        variant,
      });
      const duration = mode === "subtle" ? 150 : 340;
      if (elapsed < duration) frame = requestAnimationFrame(tick);
      else {
        frame = 0;
        glide.set({ top, bottom, visible: true, variant });
      }
    }
    frame = requestAnimationFrame(tick);
  }

  const level: Level = {
    intensity,
    fx,
    active,
    next: () => next++,
    show(id, row, variant) {
      if (disposed || intensity() === "off") return;
      cancelClear();
      if (active() === id && glide().visible) return;
      active.set(id);
      const request = ++generation;
      void Promise.all([anchor.rect(), row.rect()]).then(([panel, r]) => {
        if (request !== generation || active() !== id || !panel || !r) return;
        place(r.y - panel.y + 1, r.y - panel.y + r.height - 4, variant);
      });
    },
    hide(id) {
      if (disposed || active() !== id) return;
      cancelClear();
      clearTimer = setTimeout(() => {
        if (active() !== id) return;
        generation++;
        stop();
        active.set(undefined);
        glide.set({ ...glide(), visible: false });
      }, 40);
    },
  };

  cleanup(() => {
    disposed = true;
    generation++;
    stop();
    cancelClear();
  });
  return { level, glide };
}

function MenuGlide(props: { state: () => GlideState }) {
  const color = () => (props.state().variant === "destructive" ? "coral" : "sakura");
  const rim = () => String(token(`yan-${color()}`));
  const edge = () => String(token(`yan-${color()}-edge`));
  return (
    <View
      accessible={false}
      class="absolute inset-x-1.5 rounded-[28px] pointer-events-none"
      style={{
        top: props.state().top,
        height: Math.max(0, props.state().bottom - props.state().top),
        opacity: props.state().visible ? 1 : 0,
        backgroundColor: rim(),
        backgroundImage: `linear-gradient(180deg, color-mix(in oklch, ${rim()} 72%, white), ${rim()} 70%)`,
        boxShadow: [
          { x: 0, y: 2, inset: true, color: "#ffffff80" },
          { x: 0, y: 3, color: edge() },
        ],
      }}
    >
      {/* The same specular highlight as the Yan candy button. */}
      <View
        accessible={false}
        class="absolute top-[2px] left-[9%] right-[9%] h-[36%] rounded-full pointer-events-none"
        style={{
          backgroundImage: "linear-gradient(180deg, #ffffffc7, #ffffff00)",
        }}
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Popup surface: decorations are siblings, not children of the item list.    */
/* -------------------------------------------------------------------------- */
const MENU_RADIUS = 36;
const ARROW_WIDTH = 18;
const ARROW_DEPTH = 12;
const ARROW_OVERLAP = 0;
const ARROW_CLEARANCE = 2;

function Arrow(props: { side: Side; x: number; y: number }) {
  const horizontal = () => props.side === "left" || props.side === "right";
  return (
    <Canvas
      accessible={false}
      class="absolute pointer-events-none"
      style={{
        left: props.x,
        top: props.y,
        width: horizontal() ? ARROW_DEPTH : ARROW_WIDTH,
        height: horizontal() ? ARROW_WIDTH : ARROW_DEPTH,
      }}
      draw={(ctx) => {
        const w = ARROW_WIDTH;
        const d = ARROW_DEPTH;
        ctx.fillStyle = String(token("yan-sakura"));
        ctx.beginPath();
        switch (props.side) {
          case "bottom":
            ctx.moveTo(0, d);
            ctx.lineTo(w / 2, 0);
            ctx.lineTo(w, d);
            break;
          case "top":
            ctx.moveTo(0, 0);
            ctx.lineTo(w / 2, d);
            ctx.lineTo(w, 0);
            break;
          case "right":
            ctx.moveTo(d, 0);
            ctx.lineTo(0, w / 2);
            ctx.lineTo(d, w);
            break;
          case "left":
            ctx.moveTo(0, 0);
            ctx.lineTo(d, w / 2);
            ctx.lineTo(0, w);
            break;
        }
        ctx.closePath();
        ctx.fill();
      }}
    />
  );
}

interface MenuSurfaceProps {
  open?: () => boolean;
  onPanelLayout?: (panel: Anchor) => void;
  intensity: () => YanIntensity;
  fx: () => BurstOptions | undefined;
  side?: Side;
  align?: Align;
  tail?: boolean;
  hideArrow?: boolean;
  sheet?: boolean;
  class?: string;
  style?: ViewProps["style"];
  testID?: string;
  children?: JSX.Element;
}

function MenuSurface(props: MenuSurfaceProps) {
  const panel = createAnchor();
  const { level, glide } = makeLevel(props.intensity, props.fx, panel);
  const entrance = createMotion();
  const size = signal({ width: 176, height: 100 });
  const side = () => props.side ?? "bottom";
  const tail = () => !!props.tail && !props.sheet;
  const tailSide = () => (side() === "left" ? "left" : "right");
  const arrow = () => !props.hideArrow && !props.sheet;
  // NSH aligns the entire popup, including the room reserved for decorations.
  // Symmetric cross-axis insets keep the visible panel centered on its anchor.
  const horizontal = () => side() === "left" || side() === "right";
  const sideRoom = () => (tail() ? Math.max(18, TAIL_ROOM.md + 10) : 18);
  const left = () => (!horizontal() || tailSide() === "left" ? sideRoom() : 18);
  const right = () => (!horizontal() || tailSide() === "right" ? sideRoom() : 18);
  const top = () => (horizontal() ? 42 : 12);
  const bottom = () => 42;
  const measured = signal(false);
  const radius = () => Math.min(MENU_RADIUS, size().width / 2, size().height / 2);
  const safe = () => radius() + ARROW_WIDTH / 2 + ARROW_CLEARANCE;
  const edgeLength = () => (horizontal() ? size().height : size().width);
  const showArrow = () => arrow() && measured() && edgeLength() >= safe() * 2;
  const position = (length: number) => {
    const alignment = props.align ?? "center";
    const limit = Math.min(safe(), length / 2);
    const desired = alignment === "start" ? 22 : alignment === "end" ? length - 22 : length / 2;
    return clamp(desired, limit, length - limit);
  };
  // Coordinates relative to the unpadded panel wrapper.
  const arrowX = () =>
    side() === "right"
      ? -ARROW_DEPTH + ARROW_OVERLAP
      : side() === "left"
        ? size().width - ARROW_OVERLAP
        : position(size().width) - ARROW_WIDTH / 2;
  const arrowY = () =>
    side() === "bottom"
      ? -ARROW_DEPTH + ARROW_OVERLAP
      : side() === "top"
        ? size().height - ARROW_OVERLAP
        : position(size().height) - ARROW_WIDTH / 2;

  effect(() => {
    const open = props.open?.() ?? true;
    entrance.stop();
    if (!open) return;
    entrance.reset();
    if (props.intensity() !== "kawaii" || !motion(props.intensity()) || props.sheet) return;
    entrance.opacity.set(0);
    void entrance.play({
      duration: 450,
      easing: "easeOut",
      keyframes: [
        { offset: 0, opacity: 0, scaleX: 0.82, scaleY: 0.7 },
        { offset: 0.36, opacity: 1, scaleX: 1.07, scaleY: 1.09 },
        { offset: 0.65, opacity: 1, scaleX: 0.97, scaleY: 0.96 },
        { offset: 1, opacity: 1, scaleX: 1, scaleY: 1 },
      ],
    });
    return () => entrance.stop();
  });
  cleanup(() => entrance.stop());

  return (
    <CurrentLevel.Provider value={level}>
      <View
        class="relative overflow-visible"
        style={[
          {
            paddingLeft: left(),
            paddingRight: right(),
            paddingTop: top(),
            paddingBottom: bottom(),
            overflow: "visible",
            transformOrigin:
              side() === "bottom"
                ? [left() + position(size().width), top()]
                : side() === "top"
                  ? [left() + position(size().width), top() + size().height]
                  : side() === "left"
                    ? [left() + size().width, top() + position(size().height)]
                    : [left(), top() + position(size().height)],
          },
          entrance.style,
        ]}
      >
        <If when={tail()}>
          <Tail
            intensity={props.intensity()}
            size="md"
            color="sakura"
            side={tailSide()}
            surfaceInset={tailSide() === "left" ? left() : right()}
            bottom={bottom() + 22}
          />
        </If>
        <View class="relative overflow-visible">
          <View
            ref={panel.ref}
            testID={props.testID}
            class={cx(
              "relative min-w-44 rounded-[36px] border-2 border-yan-sakura bg-yan-card text-yan-ink py-1.5 overflow-visible",
              props.class,
            )}
            style={[
              {
                backgroundColor: token("yan-card"),
                borderColor: token("yan-sakura"),
                boxShadow: [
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
              const width = b.size?.width ?? b.width;
              const height = b.size?.height ?? b.height;
              if (
                width === undefined ||
                height === undefined ||
                !Number.isFinite(width) ||
                !Number.isFinite(height) ||
                width <= 0 ||
                height <= 0
              )
                return;
              props.onPanelLayout?.(panel);
              if (!measured()) measured.set(true);
              const previous = size();
              if (previous.width !== width || previous.height !== height) {
                size.set({ width, height });
              }
            }}
          >
            <If when={props.intensity() !== "off"}>
              <MenuGlide state={glide} />
            </If>
            {props.children}
          </View>
          <If when={showArrow()}>
            <Arrow side={side()} x={arrowX()} y={arrowY()} />
          </If>
        </View>
      </View>
    </CurrentLevel.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Root / Trigger / Content                                                   */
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

function MenuImpl(props: {
  root: DropdownMenuProps;
  trigger: Trigger;
  content: DropdownMenuContentProps;
}) {
  const [p, rest] = split(props.content, [
    "class",
    "style",
    "testID",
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
    "presentation",
    "popupClass",
    "popupStyle",
    "popupStartingClass",
    "popupStartingStyle",
    "popupEndingClass",
    "popupEndingStyle",
    "onPosition",
  ]);
  const intensity = () => p.intensity ?? "kawaii";
  const preferred = () => p.side ?? p.placement ?? "bottom";
  const align = (): Align => p.align ?? "center";
  const placement = signal<Side>(preferred());
  const animated = () => motion(intensity());
  const full = () => animated() && intensity() === "kawaii";
  const open = controllable(() => props.root.open, props.root.defaultOpen ?? false);
  let cached: FxRect | undefined;
  let panel: Anchor | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let wasOpen = false;
  let landed = false;
  let modeAtOpen: YanIntensity = "off";
  let fxAtOpen: BurstOptions | undefined;
  function cancelTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  function capture(anchor: Anchor) {
    panel = anchor;
    const current = generation;
    void anchor.rect().then((r) => {
      if (r && current === generation && open.value()) cached = r;
    });
    if (!open.value() || !full() || p.presentation === "sheet" || landed || timer !== undefined)
      return;
    timer = setTimeout(() => {
      timer = undefined;
      void anchor.rect().then((r) => {
        if (current !== generation || !open.value() || landed || !full()) return;
        const rect = r ?? cached;
        if (!rect) return;
        cached = rect;
        landed = true;
        landing(rect, placement(), fxAtOpen);
      });
    }, 150);
  }
  effect(() => {
    const value = open.value();
    if (value === wasOpen) return;
    wasOpen = value;
    generation++;
    cancelTimer();
    if (value) {
      cached = undefined;
      landed = false;
      modeAtOpen = intensity();
      fxAtOpen = p.fx;
    } else if (cached && modeAtOpen === "kawaii" && full() && p.presentation !== "sheet") {
      cloud(cached);
    }
  });
  cleanup(() => {
    generation++;
    cancelTimer();
  });

  return (
    <BaseMenu
      {...rest}
      open={open.value()}
      onOpenChange={(event) => {
        if (event.open === open.value()) return;
        open.set(event.open);
        props.root.onOpenChange?.(event.open);
      }}
      presentation={p.presentation ?? "popover"}
      placement={preferred()}
      align={align()}
      offset={p.sideOffset ?? p.offset ?? 6}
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
        if (placement() !== event.placement) placement.set(event.placement);
        if (panel && open.value()) capture(panel);
        p.onPosition?.(event);
      }}
      trigger={<TriggerButton {...props.trigger}>{props.trigger.children}</TriggerButton>}
    >
      <MenuSurface
        open={open.value}
        onPanelLayout={capture}
        intensity={intensity}
        fx={() => p.fx}
        side={placement()}
        align={align()}
        tail={p.tail}
        hideArrow={p.hideArrow}
        sheet={p.presentation === "sheet"}
        class={p.class}
        style={p.style}
        testID={p.testID}
      >
        {p.children}
      </MenuSurface>
    </BaseMenu>
  );
}

export function DropdownMenu(props: DropdownMenuProps) {
  const parts = MenuParts.make();
  return (
    <MenuParts.Provider value={parts}>
      {props.children}
      <If when={parts.ready()}>
        <MenuImpl root={props} trigger={parts.trigger() ?? {}} content={parts.content() ?? {}} />
      </If>
    </MenuParts.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Menu items                                                                 */
/* -------------------------------------------------------------------------- */
const HEART = new Path2D(
  "M8 14.2C2.2 10.3 1 7.4 1 5.2 1 3.3 2.5 2 4.3 2 5.8 2 7.1 2.9 8 4.3 8.9 2.9 10.2 2 11.7 2 13.5 2 15 3.3 15 5.2c0 2.2-1.2 5.1-7 9Z",
);

function Heart(props: { intensity: YanIntensity; color: string }) {
  const pop = createMotion();
  effect(() => {
    if (motion(props.intensity))
      void pop.play({
        duration: 400,
        easing: "easeOut",
        keyframes: { scale: [0.2, 1.18, 0.96, 1] },
      });
    return () => pop.stop();
  });
  return (
    <View class="size-4 items-center justify-center pointer-events-none" style={pop.style}>
      <Canvas
        class="size-3.5 pointer-events-none"
        accessible={false}
        draw={(ctx) => {
          ctx.scale(14 / 16, 14 / 16);
          ctx.fillStyle = props.color;
          ctx.fill(HEART);
        }}
      />
    </View>
  );
}

type RowProps = DropdownMenuItemProps & { shouldBurst?: () => boolean; trailingHeart?: boolean };

function MenuRow(props: RowProps) {
  const level = useLevel();
  const [p, rest] = split(props, [
    "class",
    "style",
    "children",
    "onSelect",
    "inset",
    "variant",
    "destructive",
    "shouldBurst",
    "trailingHeart",
    "checked",
    "indicator",
    "indicatorClass",
    "indicatorStyle",
    "role",
  ]);
  const id = level.next();
  const anchor = createAnchor();
  const enter = createMotion();
  const active = () => level.active() === id;
  const variant = (): Mode =>
    p.variant === "destructive" || p.destructive ? "destructive" : "default";
  const coral = () => variant() === "destructive";
  const ink = () =>
    active() && level.intensity() !== "off"
      ? coral()
        ? "yan-coral-foreground"
        : "yan-sakura-foreground"
      : coral()
        ? "yan-coral-edge"
        : "yan-ink";
  let rect: FxRect | undefined;
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function measure() {
    const r = await anchor.rect();
    if (alive && r) rect = r;
  }
  function highlight() {
    if (rest.disabled) return;
    void measure();
    level.show(id, anchor, variant());
  }

  if (level.intensity() === "kawaii" && motion(level.intensity())) {
    enter.opacity.set(0);
    enter.translateY.set(-8);
    timer = setTimeout(
      () => {
        void enter.play({
          duration: 260,
          easing: "easeOut",
          keyframes: { opacity: [0, 1], translateY: [-8, 1, 0] },
        });
      },
      60 + Math.min(id, 12) * 32,
    );
  }
  cleanup(() => {
    alive = false;
    if (timer !== undefined) clearTimeout(timer);
    enter.stop();
    level.hide(id);
  });

  return (
    <BaseItem
      {...rest}
      role={p.role}
      destructive={coral()}
      checked={p.checked}
      indicator={p.trailingHeart ? null : p.indicator}
      indicatorClass={p.trailingHeart ? "hidden" : p.indicatorClass}
      indicatorStyle={p.indicatorStyle}
      class={cx(
        "group relative cursor-pointer outline-none disabled:opacity-50",
        level.intensity() === "off"
          ? coral()
            ? "hover:bg-yan-coral/15 focus:bg-yan-coral/15"
            : "hover:bg-yan-accent focus:bg-yan-accent"
          : level.active() === undefined
            ? coral()
              ? "focus:bg-yan-coral/15"
              : "focus:bg-yan-accent"
            : "focus-visible:bg-yan-accent",
        p.class,
      )}
      style={p.style}
      onSelect={() => {
        const fire = p.shouldBurst?.() ?? true;
        const hit = rect;
        if (fire) {
          if (hit) pick(level, hit, variant());
          else void anchor.at((r) => pick(level, r, variant()));
        }
        p.onSelect?.();
      }}
    >
      <View
        ref={anchor.ref}
        class={cx(
          "relative flex-row items-center gap-2 py-2.5 text-sm font-bold",
          `text-${ink()}`,
          motion(level.intensity()) && "transition-all duration-150",
        )}
        style={[
          {
            paddingLeft: (p.inset ? 44 : 20) + (active() && level.intensity() !== "off" ? 6 : 0),
            paddingRight: p.trailingHeart ? 44 : 20,
          },
          enter.style,
        ]}
        onLayout={() => {
          void measure();
        }}
        onMouseEnter={highlight}
        onMouseLeave={() => level.hide(id)}
        onMouseMove={(event) => {
          // Cache a real root-coordinate origin before the menu can unmount.
          if (rect)
            rect = {
              ...rect,
              x: event.pagePosition.x - event.position.x,
              y: event.pagePosition.y - event.position.y,
            };
          if (level.active() !== id) highlight();
        }}
      >
        {() => {
          const children = p.children;
          return typeof children === "string" ? (
            <Text class="text-sm font-bold">{children}</Text>
          ) : (
            children
          );
        }}
        <If when={p.trailingHeart && p.checked}>
          <View class="absolute right-5 top-0 bottom-0 justify-center pointer-events-none">
            <Heart intensity={level.intensity()} color={String(token(ink()))} />
          </View>
        </If>
      </View>
    </BaseItem>
  );
}

export function DropdownMenuItem(props: DropdownMenuItemProps) {
  return <MenuRow {...props} />;
}

export function DropdownMenuCheckboxItem(props: DropdownMenuCheckboxItemProps) {
  const [p, rest] = split(props, ["checked", "defaultChecked", "onCheckedChange", "onSelect"]);
  const local = signal(p.defaultChecked ?? false);
  const checked = () => p.checked ?? local();
  return (
    <MenuRow
      {...rest}
      checked={checked()}
      trailingHeart
      role="menuitemcheckbox"
      shouldBurst={() => !checked()}
      onSelect={() => {
        const next = !checked();
        if (p.checked === undefined) local.set(next);
        p.onCheckedChange?.(next);
        p.onSelect?.();
      }}
    />
  );
}

const RadioGroup = context<{
  value: () => string | undefined;
  set: (value: string) => void;
} | null>(null);
export function DropdownMenuRadioGroup(props: DropdownMenuRadioGroupProps) {
  const [p, rest] = split(props, ["value", "defaultValue", "onValueChange", "children"]);
  const local = signal(p.defaultValue);
  return (
    <RadioGroup.Provider
      value={{
        value: () => p.value ?? local(),
        set: (value) => {
          if (value === (p.value ?? local())) return;
          if (p.value === undefined) local.set(value);
          p.onValueChange?.(value);
        },
      }}
    >
      <View {...rest}>{p.children}</View>
    </RadioGroup.Provider>
  );
}

export function DropdownMenuRadioItem(props: DropdownMenuRadioItemProps) {
  const group = RadioGroup();
  if (!group) throw new Error("DropdownMenuRadioItem requires DropdownMenuRadioGroup");
  const [p, rest] = split(props, ["value", "onSelect"]);
  const checked = () => group.value() === p.value;
  return (
    <MenuRow
      {...rest}
      checked={checked()}
      trailingHeart
      role="menuitemradio"
      shouldBurst={() => !checked()}
      onSelect={() => {
        group.set(p.value);
        p.onSelect?.();
      }}
    />
  );
}

export function DropdownMenuGroup(props: ViewProps) {
  return <View {...props}>{props.children}</View>;
}
export function DropdownMenuLabel(props: TextProps) {
  return (
    <Text
      {...props}
      class={cx(
        "px-5 pt-3 pb-1 text-[11px] font-extrabold tracking-widest text-yan-muted-foreground uppercase",
        props.class,
      )}
    >
      {props.children}
    </Text>
  );
}
export function DropdownMenuSeparator(props: Parameters<typeof BaseSeparator>[0]) {
  return (
    <BaseSeparator
      {...props}
      class={cx("border-t-2 border-dashed border-yan-border", props.class)}
    />
  );
}
export function DropdownMenuShortcut(props: TextProps) {
  return (
    <Text
      {...props}
      class={cx(
        "ml-auto pl-4 text-xs font-bold tracking-widest text-yan-muted-foreground",
        props.class,
      )}
    >
      {props.children}
    </Text>
  );
}

/* -------------------------------------------------------------------------- */
/* Native cascading submenu                                                   */
/* -------------------------------------------------------------------------- */
function Chevron(props: { back?: boolean }) {
  return (
    <Canvas
      accessible={false}
      class="size-3.5 pointer-events-none"
      draw={(ctx) => {
        ctx.strokeStyle = String(token("yan-ink"));
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(props.back ? 9 : 5, 3);
        ctx.lineTo(props.back ? 5 : 9, 7);
        ctx.lineTo(props.back ? 9 : 5, 11);
        ctx.stroke();
      }}
    />
  );
}
function SubImpl(props: {
  state: DropdownMenuSubProps;
  trigger: DropdownMenuSubTriggerProps;
  content: DropdownMenuSubContentProps;
}) {
  const level = useLevel();
  const [p, rest] = split(props.trigger, ["class", "children", "inset", "ref"]);
  const id = level.next();
  const anchor = createAnchor(p.ref);
  return (
    <BaseSubmenu
      open={props.state.open}
      disabled={props.state.disabled}
      onOpenChange={props.state.onOpenChange}
      offset={props.content.sideOffset ?? 6}
      trigger={
        <View
          {...rest}
          ref={anchor.ref}
          class={cx(
            "flex-row items-center gap-2 px-5 py-2.5 text-sm font-bold cursor-pointer text-yan-ink",
            level.intensity() === "off"
              ? "hover:bg-yan-accent focus:bg-yan-accent"
              : "focus-visible:bg-yan-accent",
            p.inset && "pl-11",
            p.class,
          )}
          onMouseEnter={(e) => {
            rest.onMouseEnter?.(e);
            if (!props.state.disabled) level.show(id, anchor, "default");
          }}
          onMouseLeave={(e) => {
            rest.onMouseLeave?.(e);
            level.hide(id);
          }}
        >
          {() => {
            const children = p.children;
            return typeof children === "string" ? (
              <Text class="text-sm font-bold">{children}</Text>
            ) : (
              children
            );
          }}
          <View class="ml-auto">
            <Chevron />
          </View>
        </View>
      }
      back={
        <View class="flex-row items-center gap-2 px-5 py-2.5">
          <Chevron back />
          <Text class="text-sm font-bold">Voltar</Text>
        </View>
      }
    >
      <MenuSurface
        intensity={level.intensity}
        fx={level.fx}
        side="right"
        hideArrow
        class={props.content.class}
        style={props.content.style}
        testID={props.content.testID}
      >
        {props.content.children}
      </MenuSurface>
    </BaseSubmenu>
  );
}
export function DropdownMenuSub(props: DropdownMenuSubProps) {
  const parts = SubParts.make();
  return (
    <SubParts.Provider value={parts}>
      {props.children}
      <If when={parts.ready()}>
        <SubImpl state={props} trigger={parts.trigger() ?? {}} content={parts.content() ?? {}} />
      </If>
    </SubParts.Provider>
  );
}
