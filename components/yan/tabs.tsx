// Native adaptation of the Yan candy tabs by Meoki.
// https://github.com/meokisama/yan

import {
  Canvas,
  cleanup,
  context,
  createAnimatedValue,
  Easing,
  effect,
  type JSX,
  Path2D,
  signal,
  split,
  Text,
  token,
  View,
  type ViewProps,
} from "nsh";
import { Tab as BaseTab, Tabs as BaseTabs } from "nsh/base";

import { cx, focusRing, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  createAnchor,
  prefersReducedMotion,
  puff,
} from "~/components/yan/yan-fx";

type NativeTabsProps = Parameters<typeof BaseTabs>[0];
type NativeTabProps = Parameters<typeof BaseTab>[0];
type Orientation = "horizontal" | "vertical";

const tints = {
  sakura: { fill: "yan-sakura", edge: "yan-sakura-edge", text: "text-yan-sakura-foreground" },
  lavender: {
    fill: "yan-lavender",
    edge: "yan-lavender-edge",
    text: "text-yan-lavender-foreground",
  },
  mint: { fill: "yan-mint", edge: "yan-mint-edge", text: "text-yan-mint-foreground" },
  sky: { fill: "yan-sky", edge: "yan-sky-edge", text: "text-yan-sky-foreground" },
  lemon: { fill: "yan-lemon", edge: "yan-lemon-edge", text: "text-yan-lemon-foreground" },
  peach: { fill: "yan-peach", edge: "yan-peach-edge", text: "text-yan-peach-foreground" },
} as const;

export type TabsColor = keyof typeof tints;

export interface TabsProps extends Omit<ViewProps, "onChange"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  orientation?: Orientation;
  intensity?: YanIntensity;
  disabled?: boolean;
  className?: string;
}

export interface TabsListProps
  extends Omit<NativeTabsProps, "orientation" | "indicatorClass" | "indicatorStyle"> {
  className?: string;
  intensity?: YanIntensity;
  fx?: BurstOptions;
  orientation?: Orientation;
}

export interface TabsTriggerProps extends Omit<NativeTabProps, "selected"> {
  value: string;
  color?: TabsColor;
  className?: string;
  /** Optional alias for the native onPress event. */
  onClick?: NativeTabProps["onPress"];
  "aria-label"?: string;
}

export interface TabsContentProps extends ViewProps {
  value: string;
  className?: string;
  forceMount?: boolean;
}

type Group = {
  value: () => string | undefined;
  orientation: () => Orientation;
  intensity: () => YanIntensity;
  disabled: () => boolean;
  select: (value: string) => void;
};

type Item = {
  value: () => string;
  color: () => TabsColor;
  anchor: ReturnType<typeof createAnchor>;
  wobble: () => void;
};

type List = {
  register: (item: Item) => () => void;
  invalidate: () => void;
  intensity: () => YanIntensity;
  animated: () => boolean;
};

const GroupContext = context<Group | null>(null);
const ListContext = context<List | null>(null);

function useGroup() {
  const group = GroupContext();
  if (!group) throw new Error("Yan Tabs components require Tabs");
  return group;
}

function allowed(intensity: YanIntensity) {
  return intensity !== "off" && motionAllowed(intensity) && !prefersReducedMotion();
}

export function Tabs(props: TabsProps) {
  const [own, rest] = split(props, [
    "value",
    "defaultValue",
    "onValueChange",
    "orientation",
    "intensity",
    "disabled",
    "class",
    "className",
    "children",
  ]);

  const local = signal<string | undefined>(own.defaultValue);
  const group: Group = {
    value: () => (own.value === undefined ? local() : own.value),
    orientation: () => own.orientation ?? "horizontal",
    intensity: () => own.intensity ?? "kawaii",
    disabled: () => own.disabled === true,
    select(next) {
      if (group.disabled() || group.value() === next) return;
      // A controlled group changes only when its owner accepts the request.
      if (own.value === undefined) local.set(next);
      own.onValueChange?.(next);
    },
  };

  return (
    <GroupContext.Provider value={group}>
      <View {...rest} class={cx("flex-col gap-4 overflow-visible", own.class, own.className)}>
        {own.children}
      </View>
    </GroupContext.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Candy geometry and native animation                                        */
/* -------------------------------------------------------------------------- */

type Box = { left: number; top: number; right: number; bottom: number };
type Edge = keyof Box;
const EDGES = ["left", "top", "right", "bottom"] as const;
const CANVAS_PAD = 12;
const DEPTH = 3;
const SPARKLE = new Path2D(
  "M8 1c.6 3.6 1.4 5.4 6 7-4.6 1.6-5.4 3.4-6 7-.6-3.6-1.4-5.4-6-7 4.6-1.6 5.4-3.4 6-7Z",
);

function equalBox(a: Box, b: Box) {
  return EDGES.every((edge) => Math.abs(a[edge] - b[edge]) < 0.15);
}

function validBox(box: Box) {
  return (
    EDGES.every((edge) => Number.isFinite(box[edge])) &&
    box.right > box.left &&
    box.bottom > box.top
  );
}

function candyMotion() {
  return {
    left: createAnimatedValue(0),
    top: createAnimatedValue(0),
    right: createAnimatedValue(1),
    bottom: createAnimatedValue(1),
    visible: createAnimatedValue(0),
    twinkle: createAnimatedValue(1),
  };
}

type CandyMotion = ReturnType<typeof candyMotion>;

function snap(motion: CandyMotion, box: Box) {
  for (const edge of EDGES) motion[edge].set(box[edge]);
}

function moveCandy(
  motion: CandyMotion,
  before: Box,
  next: Box,
  orientation: Orientation,
  intensity: YanIntensity,
) {
  if (intensity === "subtle") {
    for (const edge of EDGES) {
      void motion[edge].timing(next[edge], { duration: 250, easing: "easeOut" });
    }
    return;
  }

  const vertical = orientation === "vertical";
  const forward = vertical
    ? next.top + next.bottom >= before.top + before.bottom
    : next.left + next.right >= before.left + before.right;
  const leading: Edge = vertical ? (forward ? "bottom" : "top") : forward ? "right" : "left";
  const trailing: Edge = vertical ? (forward ? "top" : "bottom") : forward ? "left" : "right";

  // Each edge has its own native timeline. Rapid changes start from the
  // actual animated positions, not from the last selected tab's endpoint.
  for (const edge of EDGES) {
    const timing =
      edge === trailing
        ? { duration: 360, delay: 70, easing: Easing.bezier(0.34, 1.6, 0.5, 1) }
        : { duration: edge === leading ? 200 : 250, easing: Easing.bezier(0.3, 0.9, 0.3, 1) };
    void motion[edge].timing(next[edge], timing);
  }
}

function Candy(props: { motion: CandyMotion; color: () => TabsColor }) {
  const m = props.motion;
  const left = m.left.add(CANVAS_PAD);
  const top = m.top.add(CANVAS_PAD);
  const right = m.right.add(CANVAS_PAD);

  // The trailing spring can momentarily overtake the leading edge. Keep
  // every Canvas rectangle positive, including during interrupted motion.
  const width = m.right.sub(m.left).interpolate({
    inputRange: [1, 20000],
    outputRange: [1, 20000],
    extrapolate: "clamp",
  });
  const height = m.bottom.sub(m.top).interpolate({
    inputRange: [1, 20000],
    outputRange: [1, 20000],
    extrapolate: "clamp",
  });
  const radius = height.mul(0.5);

  return (
    <Canvas
      accessible={false}
      class="absolute pointer-events-none"
      style={{ top: -CANVAS_PAD, right: -CANVAS_PAD, bottom: -CANVAS_PAD, left: -CANVAS_PAD }}
      draw={(ctx) => {
        const tint = tints[props.color()];
        const fill = String(token(tint.fill));
        const edge = String(token(tint.edge));

        ctx.save();
        ctx.globalAlpha = m.visible;
        ctx.translate(left, top);

        // The three-point candy edge and soft cast shadow.
        ctx.save();
        ctx.shadowColor = edge;
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 3;
        ctx.fillStyle = edge;
        ctx.beginPath();
        ctx.roundRect(0, DEPTH, width, height, radius);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(0, 0, width, height, radius);
        ctx.fill();

        // Keep the specular highlight strictly inside the candy surface.
        ctx.save();
        ctx.clip();
        const shine = ctx.createLinearGradient(0, 0, 0, 20);
        shine.addColorStop(0, "#ffffffb3");
        shine.addColorStop(0.22, "#ffffff65");
        shine.addColorStop(0.7, "#ffffff10");
        shine.addColorStop(1, "#ffffff00");
        ctx.fillStyle = shine;
        ctx.fillRect(0, 0, width, height);

        const glintHeight = height.mul(0.24);
        ctx.beginPath();
        ctx.roundRect(width.mul(0.14), 3, width.mul(0.72), glintHeight, glintHeight.mul(0.5));
        const glint = ctx.createLinearGradient(0, 3, 0, 13);
        glint.addColorStop(0, "#ffffffbd");
        glint.addColorStop(1, "#ffffff00");
        ctx.fillStyle = glint;
        ctx.fill();

        ctx.fillStyle = "#0000000f";
        ctx.fillRect(0, height.sub(2), width, 2);
        ctx.restore();
        ctx.restore();

        // The original lemon sparkle, slightly outside the top-right edge.
        ctx.save();
        ctx.globalAlpha = m.visible.mul(
          m.twinkle.interpolate({
            inputRange: [0.74, 1.12],
            outputRange: [0.65, 1],
            extrapolate: "clamp",
          }),
        );
        ctx.translate(right.sub(12), top);
        ctx.scale(m.twinkle, m.twinkle);
        ctx.translate(-8, -8);
        ctx.fillStyle = String(token("yan-lemon"));
        ctx.strokeStyle = String(token("yan-lemon-edge"));
        ctx.lineWidth = 1.2;
        ctx.lineJoin = "round";
        ctx.fill(SPARKLE);
        ctx.stroke(SPARKLE);
        ctx.restore();
      }}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* TabsList                                                                   */
/* -------------------------------------------------------------------------- */

export function TabsList(props: TabsListProps) {
  const group = useGroup();
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "children",
    "intensity",
    "orientation",
    "fx",
    "ref",
    "onLayout",
  ]);

  const intensity = () => own.intensity ?? group.intensity();
  const orientation = () => own.orientation ?? group.orientation();
  const animated = () => allowed(intensity());
  const motion = candyMotion();
  const paint = signal<TabsColor>("sakura");
  const anchor = createAnchor(own.ref);
  const items = new Set<Item>();

  let disposed = false;
  let serial = 0;
  let queued: ReturnType<typeof setTimeout> | undefined;
  let landing: ReturnType<typeof setTimeout> | undefined;
  let landingVersion = 0;
  let placed: { item: Item; value: string; box: Box } | undefined;
  let previousMode = intensity();
  let previousOrientation = orientation();
  let previousAnimated = animated();

  function cancelLanding() {
    landingVersion++;
    if (landing !== undefined) clearTimeout(landing);
    landing = undefined;
  }

  function hide() {
    cancelLanding();
    placed = undefined;
    motion.visible.set(0);
  }

  function schedule() {
    if (disposed) return;
    serial++;
    if (queued !== undefined) return;

    // Layout and reactive selection may arrive in either order. Coalesce
    // their notifications and measure after the native commit.
    queued = setTimeout(() => {
      queued = undefined;
      void measure(serial);
    }, 0);
  }

  function stillSelected(item: Item, value: string) {
    return !disposed && items.has(item) && group.value() === value && item.value() === value;
  }

  function land(item: Item, value: string, forward: boolean, vertical: boolean) {
    cancelLanding();
    const version = landingVersion;
    item.wobble();

    landing = setTimeout(() => {
      landing = undefined;
      if (
        version !== landingVersion ||
        !stillSelected(item, value) ||
        intensity() !== "kawaii" ||
        !animated()
      )
        return;

      void item.anchor.at((rect) => {
        if (
          version !== landingVersion ||
          !stillSelected(item, value) ||
          intensity() !== "kawaii" ||
          !animated()
        )
          return;

        const point = vertical
          ? { x: rect.x + rect.width / 2, y: forward ? rect.y + rect.height - 2 : rect.y + 2 }
          : { x: forward ? rect.x + rect.width - 4 : rect.x + 4, y: rect.y + rect.height - 2 };

        puff(point, {
          count: 2,
          size: 8,
          spread: 0.9,
          angle: vertical
            ? forward
              ? Math.PI / 2
              : -Math.PI / 2
            : forward
              ? -0.4
              : -Math.PI + 0.4,
        });
        burst(point, { shapes: ["sparkle"], count: 3, power: 0.35, size: 6, ...own.fx });
      });
    }, 260);
  }

  async function measure(id: number) {
    if (disposed || id !== serial) return;
    const value = group.value();
    const item = [...items].find((candidate) => candidate.value() === value);
    if (!item || value === undefined) {
      hide();
      return;
    }

    let listRect: Awaited<ReturnType<typeof anchor.rect>>;
    let tabRect: Awaited<ReturnType<typeof anchor.rect>>;
    try {
      [listRect, tabRect] = await Promise.all([anchor.rect(), item.anchor.rect()]);
    } catch {
      // A view can detach between layout and the native measurement.
      return;
    }

    if (id !== serial || !stillSelected(item, value)) return;
    if (!listRect || !tabRect) return;

    // Both measurements share the same coordinate space, so outer padding,
    // custom trigger widths, and vertical lists are handled identically.
    const next: Box = {
      left: tabRect.x - listRect.x,
      top: tabRect.y - listRect.y,
      right: tabRect.x - listRect.x + tabRect.width,
      bottom: tabRect.y - listRect.y + tabRect.height,
    };
    if (!validBox(next)) return;

    const before = placed;
    const changed = !!before && (before.item !== item || before.value !== value);
    const moved = !!before && !equalBox(before.box, next);
    placed = { item, value, box: next };

    // This is deliberately outside a reactive effect. Theme selection does
    // not cause a signal-written-inside-effect warning in the NSH graph.
    if (paint() !== item.color()) paint.set(item.color());
    motion.visible.set(1);

    if (!before) {
      snap(motion, next);
      return;
    }
    if (!moved) return;

    if (!changed || !animated()) {
      // Resize of the same selected tab follows layout immediately.
      cancelLanding();
      snap(motion, next);
      return;
    }

    moveCandy(motion, before.box, next, orientation(), intensity());
    if (intensity() === "kawaii") {
      const vertical = orientation() === "vertical";
      const forward = vertical
        ? next.top + next.bottom >= before.box.top + before.box.bottom
        : next.left + next.right >= before.box.left + before.box.right;
      land(item, value, forward, vertical);
    }
  }

  const list: List = {
    intensity,
    animated,
    invalidate: schedule,
    register(item) {
      items.add(item);
      schedule();
      return () => {
        items.delete(item);
        if (placed?.item === item) cancelLanding();
        schedule();
      };
    },
  };

  effect(() => {
    const value = group.value();
    const mode = intensity();
    const direction = orientation();
    const allow = animated();

    // Guard delayed effects even when selection changes before measurement.
    if (placed && placed.value !== value) cancelLanding();
    if (mode !== previousMode || direction !== previousOrientation || allow !== previousAnimated) {
      cancelLanding();
      if (placed) snap(motion, placed.box);
      previousMode = mode;
      previousOrientation = direction;
      previousAnimated = allow;
    }

    schedule();
  });

  effect(() => {
    const twinkling = intensity() === "kawaii" && animated();
    if (!twinkling) {
      motion.twinkle.set(1);
      return;
    }
    void motion.twinkle.keyframes(
      [
        { offset: 0, value: 0.85 },
        { offset: 0.5, value: 1.12 },
        { offset: 1, value: 0.85 },
      ],
      { duration: 1800, easing: "easeInOut", iterations: "infinite" },
    );
  });

  cleanup(() => {
    disposed = true;
    serial++;
    if (queued !== undefined) clearTimeout(queued);
    cancelLanding();
    items.clear();
    for (const edge of EDGES) void motion[edge].stop();
    void motion.visible.stop();
    void motion.twinkle.stop();
  });

  return (
    <ListContext.Provider value={list}>
      <BaseTabs
        {...rest}
        ref={anchor.ref}
        orientation={orientation()}
        class={cx(
          "relative self-start gap-1 bg-yan-muted p-1.5 pb-2.5 overflow-visible",
          orientation() === "vertical"
            ? "flex-col items-stretch rounded-[36px]"
            : "flex-row items-center rounded-full",
          own.class,
          own.className,
        )}
        style={[
          {
            boxShadow: [
              { x: 0, y: 0, spread: 2, inset: true, color: token("yan-border") },
              { x: 0, y: 3, blur: 5, inset: true, color: "#00000019" },
            ],
          },
          own.style,
        ]}
        onLayout={(event) => {
          schedule();
          own.onLayout?.(event);
        }}
      >
        {/* Do not use indicatorClass: this Canvas is the only active pill. */}
        <Candy motion={motion} color={paint} />
        {own.children}
      </BaseTabs>
    </ListContext.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* TabsTrigger                                                                */
/* -------------------------------------------------------------------------- */

function labelChildren(children: JSX.Element | undefined, colorClass: string): JSX.Element {
  if (typeof children === "string" || typeof children === "number") {
    return <Text class={cx("text-sm font-extrabold", colorClass)}>{children}</Text>;
  }
  if (Array.isArray(children))
    return children.map((child) => labelChildren(child as JSX.Element, colorClass));
  return children ?? null;
}

export function TabsTrigger(props: TabsTriggerProps) {
  const group = useGroup();
  const list = ListContext();
  if (!list) throw new Error("TabsTrigger requires TabsList");

  const [own, rest] = split(props, [
    "value",
    "color",
    "class",
    "className",
    "children",
    "ref",
    "onLayout",
    "disabled",
    "onPress",
    "onClick",
    "accessibilityLabel",
    "aria-label",
  ]);

  const selected = () => group.value() === own.value;
  const disabled = () => group.disabled() || own.disabled === true;
  const color = () => own.color ?? "sakura";
  const anchor = createAnchor(own.ref);
  const scale = createAnimatedValue(1);

  const wobble = () => {
    if (!selected() || !list.animated() || list.intensity() !== "kawaii") return;

    void scale.keyframes(
      [
        { offset: 0, value: 1 },
        { offset: 0.3, value: 0.84 },
        { offset: 0.65, value: 1.12 },
        { offset: 1, value: 1 },
      ],
      { duration: 420, delay: 110, easing: "easeOut" },
    );
  };

  const item: Item = { value: () => own.value, color, anchor, wobble };
  const unregister = list.register(item);

  effect(() => {
    // A changed color/value also needs a repaint, without a layout change.
    own.value;
    color();
    list.invalidate();
  });
  effect(() => {
    if (!selected() || !list.animated() || list.intensity() !== "kawaii") scale.set(1);
  });

  cleanup(() => {
    unregister();
    void scale.stop();
  });

  return (
    <BaseTab
      {...rest}
      ref={anchor.ref}
      selected={selected()}
      disabled={disabled()}
      accessibilityLabel={own.accessibilityLabel ?? own["aria-label"]}
      class={cx(
        "group relative flex-row items-center justify-center shrink-0 rounded-full px-4 py-1.5",
        "cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        "text-sm font-extrabold whitespace-nowrap overflow-visible",
        focusRing,
        selected()
          ? tints[color()].text
          : "text-yan-muted-foreground hover:bg-yan-ink/[0.07] hover:text-yan-ink active:bg-yan-ink/[0.12]",
        own.class,
        own.className,
      )}
      onLayout={(event) => {
        list.invalidate();
        own.onLayout?.(event);
      }}
      onPress={(...args) => {
        if (disabled()) return;
        group.select(own.value);
        (own.onPress ?? own.onClick)?.(...args);
      }}
    >
      {/* Only the label wobbles; the stationary tab remains measurable. */}
      <View
        class={cx(
          "flex-row items-center justify-center gap-1.5 pointer-events-none",
          selected() ? tints[color()].text : "text-yan-muted-foreground group-hover:text-yan-ink",
        )}
        style={{ scale: [scale, scale] }}
      >
        {labelChildren(
          own.children,
          selected() ? tints[color()].text : "text-yan-muted-foreground group-hover:text-yan-ink",
        )}
      </View>
    </BaseTab>
  );
}

/* -------------------------------------------------------------------------- */
/* TabsContent                                                                */
/* -------------------------------------------------------------------------- */

export function TabsContent(props: TabsContentProps) {
  const group = useGroup();
  const [own, rest] = split(props, [
    "value",
    "class",
    "className",
    "children",
    "style",
    "forceMount",
  ]);
  const active = () => group.value() === own.value;
  const opacity = createAnimatedValue(1);
  const lift = createAnimatedValue(0);
  let was = false;

  effect(() => {
    const next = active();
    const animate = allowed(group.intensity());
    const entered = next && !was;
    was = next;

    if (!next || !animate) {
      opacity.set(1);
      lift.set(0);
      return;
    }
    if (!entered) return;

    opacity.set(0);
    lift.set(6);
    void opacity.timing(1, { duration: 300, easing: "easeOut" });
    void lift.timing(0, { duration: 300, easing: "easeOut" });
  });

  cleanup(() => {
    void opacity.stop();
    void lift.stop();
  });

  return (
    <If when={active() || own.forceMount === true}>
      <View
        {...rest}
        role="tabpanel"
        class={cx("outline-none", !active() && "hidden", own.class, own.className)}
        style={[{ opacity, translate: [0, lift] }, own.style, !active() && { display: "none" }]}
      >
        {own.children}
      </View>
    </If>
  );
}
