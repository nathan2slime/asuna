// Yan mobile navigation bar, inspired by Material's bottom-navigation layout.
// Custom native surface: it does not replace the OS's system navigation bar.

import {
  Canvas,
  cleanup,
  context,
  createAnimatedValue,
  Easing,
  effect,
  type JSX,
  Path2D,
  platform,
  safeAreaInsets,
  signal,
  split,
  Text,
  token,
  View,
  type ViewProps,
} from "nsh";
import { Tab as NativeTab, Tabs as NativeTabs } from "nsh/base";

import { cx, focusRing, motionAllowed, type YanIntensity } from "./shared";
import { type BurstOptions, burst, createAnchor, prefersReducedMotion, puff } from "./yan-fx";

type NativeTabsProps = Parameters<typeof NativeTabs>[0];
type NativeTabProps = Parameters<typeof NativeTab>[0];

const palette = {
  sakura: { fill: "yan-sakura", edge: "yan-sakura-edge", ink: "yan-sakura-foreground" },
  lavender: { fill: "yan-lavender", edge: "yan-lavender-edge", ink: "yan-lavender-foreground" },
  mint: { fill: "yan-mint", edge: "yan-mint-edge", ink: "yan-mint-foreground" },
  sky: { fill: "yan-sky", edge: "yan-sky-edge", ink: "yan-sky-foreground" },
  lemon: { fill: "yan-lemon", edge: "yan-lemon-edge", ink: "yan-lemon-foreground" },
  peach: { fill: "yan-peach", edge: "yan-peach-edge", ink: "yan-peach-foreground" },
} as const;

export type TabBarColor = keyof typeof palette;
export type TabBarVariant = "default" | "floating";
export type TabBarLabelVisibility = "always" | "selected" | "never";

export interface TabBarProps
  extends Omit<ViewProps, "children" | "onChange" | "accessibilityLabel"> {
  children?: JSX.Element;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Fires when tapping the current destination, e.g. to scroll to top. */
  onReselect?: (value: string) => void;
  color?: TabBarColor;
  variant?: TabBarVariant;
  intensity?: YanIntensity;
  fx?: BurstOptions;
  disabled?: boolean;
  labelVisibility?: TabBarLabelVisibility;
  /** The height of the bar itself, excluding safe-area insets. */
  height?: number;
  /** Width of the active icon capsule, limited by the available item width. */
  indicatorWidth?: number;
  /** Set false when the surrounding layout already handles the safe area. */
  safeArea?: boolean;
  /** True by default; false lets you preview it on desktop as well. */
  mobileOnly?: boolean;
  className?: string;
  barClass?: string;
  barStyle?: ViewProps["style"];
  /** Native tablist label. */
  accessibilityLabel?: NativeTabsProps["accessibilityLabel"];
}

export interface TabBarItemProps extends Omit<NativeTabProps, "selected" | "children" | "onPress"> {
  value: string;
  label: string;
  icon?: JSX.Element;
  /** Optional different icon for the active destination (e.g. a filled heart). */
  activeIcon?: JSX.Element;
  color?: TabBarColor;
  badge?: number | string | boolean;
  showZeroBadge?: boolean;
  badgeAccessibilityLabel?: string;
  onPress?: NativeTabProps["onPress"];
  onClick?: NativeTabProps["onPress"];
  className?: string;
}

const BAR_HEIGHT = 76;
const INDICATOR_HEIGHT = 34;
const INDICATOR_WIDTH = 64;
const SHADOW_ROOM = 12;
const DEPTH = 3;
const SPARKLE = new Path2D(
  "M8 1c.6 3.6 1.4 5.4 6 7-4.6 1.6-5.4 3.4-6 7-.6-3.6-1.4-5.4-6-7 4.6-1.6 5.4-3.4 6-7Z",
);

type Frame = { x: number; y: number; width: number; height: number };
type Box = { left: number; top: number; right: number; bottom: number };
const EDGES = ["left", "top", "right", "bottom"] as const;

function sizeOr(n: number | undefined, fallback: number, minimum: number) {
  return typeof n === "number" && Number.isFinite(n) ? Math.max(minimum, n) : fallback;
}

function validFrame(frame: Frame | undefined): frame is Frame {
  return (
    !!frame &&
    [frame.x, frame.y, frame.width, frame.height].every(Number.isFinite) &&
    frame.width > 0 &&
    frame.height > 0
  );
}

function capsuleBox(tab: Frame | undefined, icon: Frame | undefined): Box | undefined {
  if (!validFrame(tab) || !validFrame(icon)) return;
  // Both are native layout frames. The icon is a direct child of the tab,
  // and the tab is a direct child of the native tablist.
  const left = tab.x + icon.x;
  const top = tab.y + icon.y;
  return { left, top, right: left + icon.width, bottom: top + icon.height };
}

function sameBox(a: Box, b: Box) {
  return EDGES.every((edge) => Math.abs(a[edge] - b[edge]) < 0.15);
}

function formatBadge(
  value: TabBarItemProps["badge"],
  showZero: boolean,
): string | "dot" | undefined {
  if (value === true || value === "dot") return "dot";
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return;
    const count = Math.floor(value);
    if (count === 0 && !showZero) return;
    return count > 99 ? "99+" : String(count);
  }
  if (typeof value === "string" && value.trim()) return value;
}

function animatedMode(mode: YanIntensity) {
  return mode !== "off" && motionAllowed(mode) && !prefersReducedMotion();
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

function snap(m: CandyMotion, r: Box) {
  for (const edge of EDGES) m[edge].set(r[edge]);
}

function travel(m: CandyMotion, before: Box, next: Box, kawaii: boolean) {
  const forward = next.left + next.right >= before.left + before.right;
  if (!kawaii) {
    for (const edge of EDGES) void m[edge].timing(next[edge], { duration: 230, easing: "easeOut" });
    return forward;
  }

  // Stretch the leading edge, then pull the trailing edge after it.
  // Interrupted springs continue from the actual native animated value.
  const leading = forward ? "right" : "left";
  const trailing = forward ? "left" : "right";
  void m[leading].timing(next[leading], {
    duration: 190,
    easing: Easing.bezier(0.3, 0.9, 0.3, 1),
  });
  void m[trailing].timing(next[trailing], {
    delay: 65,
    duration: 330,
    easing: Easing.bezier(0.34, 1.5, 0.5, 1),
  });
  void m.top.timing(next.top, { duration: 200, easing: "easeOut" });
  void m.bottom.timing(next.bottom, { duration: 200, easing: "easeOut" });
  return forward;
}

function CandyIndicator(props: { motion: CandyMotion; color: TabBarColor; sparkle: boolean }) {
  const m = props.motion;
  // Native absolute children can be placed inside a parent's border.
  // Use the actual Canvas origin instead of assuming the nominal inset.
  const origin = signal({ x: -SHADOW_ROOM, y: -SHADOW_ROOM });
  const width = m.right.sub(m.left).interpolate({
    inputRange: [1, 10000],
    outputRange: [1, 10000],
    extrapolate: "clamp",
  });
  const height = m.bottom.sub(m.top).interpolate({
    inputRange: [1, 1000],
    outputRange: [1, 1000],
    extrapolate: "clamp",
  });
  const radius = height.mul(0.5);

  return (
    <Canvas
      accessible={false}
      class="absolute pointer-events-none"
      style={{ top: -SHADOW_ROOM, right: -SHADOW_ROOM, bottom: -SHADOW_ROOM, left: -SHADOW_ROOM }}
      onLayout={({ bounds }) => {
        const next = bounds.origin;
        const old = origin();
        if (next.x !== old.x || next.y !== old.y) origin.set({ x: next.x, y: next.y });
      }}
      draw={(ctx) => {
        const tint = palette[props.color];
        const edge = String(token(tint.edge));
        ctx.save();
        ctx.globalAlpha = m.visible;
        ctx.translate(m.left.sub(origin().x), m.top.sub(origin().y));

        // Raised mochi candy with its colored three-point lower edge.
        ctx.save();
        ctx.shadowColor = edge;
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 3;
        ctx.beginPath();
        ctx.roundRect(0, DEPTH, width, height, radius);
        ctx.fillStyle = edge;
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = String(token(tint.fill));
        ctx.beginPath();
        ctx.roundRect(0, 0, width, height, radius);
        ctx.fill();

        // Specular reflection and the soft lower inset shade.
        ctx.save();
        ctx.clip();
        const shine = ctx.createLinearGradient(0, 0, 0, 19);
        shine.addColorStop(0, "#ffffffc0");
        shine.addColorStop(0.32, "#ffffff50");
        shine.addColorStop(1, "#ffffff00");
        ctx.fillStyle = shine;
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = "#0000000c";
        ctx.fillRect(0, height.sub(2), width, 2);
        ctx.restore();

        // A tiny lemon sparkle: not an extra touch target.
        if (props.sparkle) {
          ctx.save();
          ctx.translate(width.sub(5), 2);
          ctx.scale(m.twinkle.mul(0.68), m.twinkle.mul(0.68));
          ctx.translate(-8, -8);
          ctx.fillStyle = String(token("yan-lemon"));
          ctx.strokeStyle = String(token("yan-lemon-edge"));
          ctx.lineWidth = 1.2;
          ctx.lineJoin = "round";
          ctx.fill(SPARKLE);
          ctx.stroke(SPARKLE);
          ctx.restore();
        }
        ctx.restore();
      }}
    />
  );
}

type Item = {
  value: () => string;
  color: () => TabBarColor;
  disabled: () => boolean;
  tab?: Frame;
  icon?: Frame;
  anchor: ReturnType<typeof createAnchor>;
  wobble: () => void;
};

type Group = {
  value: () => string | undefined;
  disabled: () => boolean;
  intensity: () => YanIntensity;
  color: () => TabBarColor;
  labels: () => TabBarLabelVisibility;
  indicatorWidth: () => number;
  register: (item: Item) => () => void;
  invalidate: () => void;
  select: (item: Item) => void;
};

const TabBarContext = context<Group | null>(null);

export function TabBar(props: TabBarProps) {
  const [own, rest] = split(props, [
    "children",
    "value",
    "defaultValue",
    "onValueChange",
    "onReselect",
    "color",
    "intensity",
    "fx",
    "disabled",
    "labelVisibility",
    "height",
    "indicatorWidth",
    "safeArea",
    "mobileOnly",
    "variant",
    "class",
    "className",
    "style",
    "barClass",
    "barStyle",
    "accessibilityLabel",
  ]);

  const local = signal<string | undefined>(own.defaultValue);
  const paint = signal<TabBarColor>(own.color ?? "sakura");
  const items = new Set<Item>();
  const m = candyMotion();
  const insets = safeAreaInsets();

  const floating = () => own.variant === "floating";
  const visible = () =>
    own.mobileOnly === false ||
    platform.os === "android" ||
    (platform.os === "ios" && !platform.catalyst);
  const useInsets = () => own.safeArea !== false;
  const mode = () => own.intensity ?? "kawaii";
  const allow = () => animatedMode(mode());
  const value = () => (own.value === undefined ? local() : own.value);

  let disposed = false;
  let placed: { item: Item; value: string; box: Box } | undefined;
  let queued: ReturnType<typeof setTimeout> | undefined;
  let arrival: ReturnType<typeof setTimeout> | undefined;
  let arrivalVersion = 0;
  let previousMode = mode();
  let previousAllowed = allow();

  function cancelArrival() {
    arrivalVersion++;
    if (arrival !== undefined) clearTimeout(arrival);
    arrival = undefined;
  }

  function hide() {
    placed = undefined;
    cancelArrival();
    m.visible.set(0);
  }

  function schedule() {
    if (disposed || queued !== undefined) return;
    // Coalesce selection and layout events, with all signal writes performed
    // in the scheduled event rather than from an NSH reactive effect.
    queued = setTimeout(() => {
      queued = undefined;
      updateIndicator();
    }, 0);
  }

  function valid(item: Item, id: string, version: number) {
    return (
      !disposed &&
      version === arrivalVersion &&
      items.has(item) &&
      visible() &&
      value() === id &&
      item.value() === id &&
      mode() === "kawaii" &&
      allow()
    );
  }

  function land(item: Item, id: string, forward: boolean) {
    cancelArrival();
    const version = arrivalVersion;
    item.wobble();
    arrival = setTimeout(() => {
      arrival = undefined;
      if (!valid(item, id, version)) return;
      void item.anchor.at((rect) => {
        if (!valid(item, id, version)) return;
        const point = {
          x: forward ? rect.x + rect.width - 3 : rect.x + 3,
          y: rect.y + rect.height - 3,
        };
        puff(point, { count: 1, size: 7, power: 0.4, angle: forward ? -0.45 : -Math.PI + 0.45 });
        burst(point, {
          shapes: ["sparkle", "heart"],
          count: 5,
          size: 7,
          power: 0.45,
          ...own.fx,
        });
      });
    }, 245);
  }

  function updateIndicator() {
    if (disposed || !visible()) {
      hide();
      return;
    }
    const id = value();
    const item = [...items].find((candidate) => candidate.value() === id);
    if (!item || id === undefined) {
      hide();
      // A bottom-navigation bar normally starts on the first enabled
      // destination. Do not override a controlled value.
      if (own.value === undefined) {
        const first = [...items].find((candidate) => !candidate.disabled());
        if (first && local() !== first.value()) local.set(first.value());
      }
      return;
    }

    const next = capsuleBox(item.tab, item.icon);
    if (!next) return;

    const before = placed;
    const changed = !!before && (before.item !== item || before.value !== id);
    const moved = !!before && !sameBox(before.box, next);
    placed = { item, value: id, box: next };
    if (paint() !== item.color()) paint.set(item.color());
    m.visible.set(1);

    if (!before) {
      snap(m, next);
      return;
    }
    if (!moved) return;

    if (!changed || !allow()) {
      // Rotation, resize and label-mode changes reposition immediately.
      cancelArrival();
      snap(m, next);
      return;
    }

    const forward = travel(m, before.box, next, mode() === "kawaii");
    if (mode() === "kawaii") land(item, id, forward);
  }

  const group: Group = {
    value,
    disabled: () => own.disabled === true,
    intensity: mode,
    color: () => own.color ?? "sakura",
    labels: () => own.labelVisibility ?? "always",
    indicatorWidth: () => sizeOr(own.indicatorWidth, INDICATOR_WIDTH, 28),
    invalidate: schedule,
    register(item) {
      items.add(item);
      schedule();
      return () => {
        items.delete(item);
        if (placed?.item === item) cancelArrival();
        schedule();
      };
    },
    select(item) {
      if (disposed || !items.has(item) || item.disabled() || group.disabled()) return;
      if (value() === item.value()) {
        own.onReselect?.(item.value());
        return;
      }
      if (own.value === undefined) local.set(item.value());
      own.onValueChange?.(item.value());
    },
  };

  effect(() => {
    const id = value();
    const intensity = mode();
    const animate = allow();
    visible();
    // An accepted controlled update (not the press itself) moves the pill.
    if (placed && placed.value !== id) cancelArrival();
    if (intensity !== previousMode || animate !== previousAllowed) {
      previousMode = intensity;
      previousAllowed = animate;
      cancelArrival();
      if (placed) snap(m, placed.box);
    }
    schedule();
  });

  effect(() => {
    if (visible() && mode() === "kawaii" && allow()) {
      void m.twinkle.keyframes(
        [
          { offset: 0, value: 0.86 },
          { offset: 0.5, value: 1.18 },
          { offset: 1, value: 0.86 },
        ],
        { duration: 1800, easing: "easeInOut", iterations: "infinite" },
      );
    } else {
      m.twinkle.set(1);
    }
  });

  cleanup(() => {
    disposed = true;
    if (queued !== undefined) clearTimeout(queued);
    cancelArrival();
    items.clear();
    for (const edge of EDGES) void m[edge].stop();
    void m.visible.stop();
    void m.twinkle.stop();
  });

  return (
    <TabBarContext.Provider value={group}>
      <If when={visible()}>
        <View
          {...rest}
          class={cx(
            "relative w-full shrink-0 min-w-0 overflow-visible",
            floating() ? "bg-transparent" : "bg-yan-card",
            own.class,
            own.className,
          )}
          style={[
            {
              paddingLeft: (useInsets() ? insets().left : 0) + (floating() ? 10 : 0),
              paddingRight: (useInsets() ? insets().right : 0) + (floating() ? 10 : 0),
              paddingBottom: (useInsets() ? insets().bottom : 0) + (floating() ? 8 : 2),
            },
            own.style,
          ]}
        >
          {/* The bar participates in the application's flex layout. No fixed
              positioning, OS navigation-bar hacks or web view are needed. */}
          <NativeTabs
            orientation="horizontal"
            accessibilityLabel={own.accessibilityLabel ?? "Navigation"}
            class={cx(
              "relative flex-row items-stretch w-full min-w-0 gap-1 px-1.5 bg-yan-card overflow-visible",
              floating()
                ? "rounded-[28px] border-2 border-yan-border"
                : "border-t-2 border-yan-border",
              own.barClass,
            )}
            style={[
              {
                height: sizeOr(own.height, BAR_HEIGHT, 60),
                boxShadow: floating()
                  ? [
                      { x: 0, y: 3, color: token("yan-border") },
                      { x: 0, y: 5, blur: 10, spread: -4, color: token("yan-sakura-edge") },
                    ]
                  : [{ x: 0, y: -3, blur: 9, color: "#0000000c" }],
              },
              own.barStyle,
            ]}
            onLayout={schedule}
          >
            {/* No indicatorClass: the native Canvas owns the small icon pill,
                instead of highlighting the full width of the tab. */}
            <CandyIndicator motion={m} color={paint()} sparkle={mode() === "kawaii"} />
            {own.children}
          </NativeTabs>
        </View>
      </If>
    </TabBarContext.Provider>
  );
}

export function TabBarItem(props: TabBarItemProps) {
  const group = TabBarContext();
  if (!group) throw new Error("TabBarItem requires TabBar");

  const [own, rest] = split(props, [
    "value",
    "label",
    "icon",
    "activeIcon",
    "color",
    "badge",
    "showZeroBadge",
    "badgeAccessibilityLabel",
    "class",
    "className",
    "style",
    "disabled",
    "onPress",
    "onClick",
    "onLayout",
    "accessibilityLabel",
    "accessibilityDescription",
  ]);

  const selected = () => group.value() === own.value;
  const disabled = () => group.disabled() || own.disabled === true;
  const color = () => own.color ?? group.color();
  const mode = () => group.intensity();
  const accent = () => palette[color()];
  const iconColor = () => (selected() ? `text-${accent().ink}` : "text-yan-muted-foreground");
  const labelColor = () => (selected() ? "text-yan-ink" : "text-yan-muted-foreground");
  const badge = () => formatBadge(own.badge, own.showZeroBadge === true);
  const anchor = createAnchor();
  const sx = createAnimatedValue(1);
  const sy = createAnimatedValue(1);
  const lift = createAnimatedValue(0);

  function wobble() {
    if (!selected() || !animatedMode(mode()) || mode() !== "kawaii") return;
    const timing = { duration: 400, delay: 85, easing: "easeOut" as const };
    void sx.keyframes([1, 0.83, 1.13, 1], timing);
    void sy.keyframes([1, 1.17, 0.91, 1], timing);
    void lift.keyframes(
      [
        { offset: 0, value: 0 },
        { offset: 0.42, value: -3 },
        { offset: 1, value: 0 },
      ],
      timing,
    );
  }

  const item: Item = { value: () => own.value, disabled, color, anchor, wobble };
  const unregister = group.register(item);

  effect(() => {
    own.value;
    color();
    group.invalidate();
  });

  effect(() => {
    if (!selected() || mode() !== "kawaii" || !animatedMode(mode())) {
      sx.set(1);
      sy.set(1);
      lift.set(0);
    }
  });

  cleanup(() => {
    unregister();
    void sx.stop();
    void sy.stop();
    void lift.stop();
  });

  const labelVisible = () => group.labels() === "always" || selected();
  const icon = () => (selected() && own.activeIcon !== undefined ? own.activeIcon : own.icon);

  return (
    <NativeTab
      {...rest}
      selected={selected()}
      disabled={disabled()}
      accessibilityLabel={own.accessibilityLabel ?? own.label}
      accessibilityDescription={
        own.accessibilityDescription ??
        (badge() !== undefined
          ? (own.badgeAccessibilityLabel ?? (badge() === "dot" ? "New notification" : badge()))
          : undefined)
      }
      class={cx(
        "group relative flex-col flex-1 min-w-0 items-center justify-center gap-1",
        "rounded-[20px] px-0.5 cursor-pointer overflow-visible",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        focusRing,
        own.class,
        own.className,
      )}
      style={[{ flexBasis: 0, flexGrow: 1, flexShrink: 1 }, own.style]}
      onLayout={(event) => {
        const { origin, size } = event.bounds;
        item.tab = { ...origin, ...size };
        group.invalidate();
        own.onLayout?.(event);
      }}
      onPress={(...args) => {
        if (disabled()) return;
        group.select(item);
        (own.onPress ?? own.onClick)?.(...args);
      }}
    >
      {/* Direct native child of Tab: its frame is the exact target of the
          shared candy, even with five destinations or a rotated phone. */}
      <View
        ref={anchor.ref}
        accessible={false}
        class="relative items-center justify-center rounded-full overflow-visible pointer-events-none"
        style={{ width: group.indicatorWidth(), maxWidth: "100%", height: INDICATOR_HEIGHT }}
        onLayout={({ bounds }) => {
          item.icon = { ...bounds.origin, ...bounds.size };
          group.invalidate();
        }}
      >
        {/* Soft feedback for pressing an inactive destination. */}
        <View
          accessible={false}
          class={cx(
            "absolute inset-0 rounded-full bg-yan-accent pointer-events-none",
            selected() ? "opacity-0" : "opacity-0 group-active:opacity-100",
          )}
        />
        <View
          accessible={false}
          class={cx("size-6 items-center justify-center overflow-visible", iconColor())}
          style={{ scale: [sx, sy], translate: [0, lift] }}
        >
          {icon() ?? (
            <Text class={cx("text-lg font-extrabold", iconColor())}>{own.label.slice(0, 1)}</Text>
          )}
        </View>
        <If when={badge() !== undefined}>
          <View
            accessible={false}
            class={cx(
              "absolute -top-0.5 right-1 z-10 rounded-full bg-yan-coral border-2 border-yan-card",
              "items-center justify-center pointer-events-none",
              badge() === "dot" ? "size-3" : "min-w-5 h-5 px-1",
            )}
            style={{ boxShadow: [{ x: 0, y: 1, color: token("yan-coral-edge") }] }}
          >
            <If when={badge() !== "dot"}>
              <Text class="text-[10px] font-extrabold text-yan-coral-foreground">{badge()}</Text>
            </If>
          </View>
        </If>
      </View>

      <If when={group.labels() !== "never"}>
        {/* Keep the label slot present for selected-only labels, so changing
            selection never jumps the icons up or down. */}
        <View
          class={cx(
            "h-4 w-full items-center justify-center px-0.5 pointer-events-none",
            labelVisible() ? "opacity-100" : "opacity-0",
            animatedMode(mode()) && "transition-opacity duration-150 motion-reduce:transition-none",
          )}
        >
          <Text
            class={cx(
              "max-w-full text-center text-xs truncate",
              selected() ? "font-extrabold" : "font-bold",
              labelColor(),
            )}
          >
            {own.label}
          </Text>
        </View>
      </If>
    </NativeTab>
  );
}
