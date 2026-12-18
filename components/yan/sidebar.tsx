// Native Shell port of the supplied compound sidebar, styled for Yan.
// No React, Radix, DOM, CSS variables, or web cookies.

import {
  Canvas,
  cleanup,
  context,
  createAnimatedValue,
  effect,
  type JSX,
  keymap,
  platform,
  Scroll,
  Storage,
  signal,
  split,
  Text,
  token,
  View,
  type ViewProps,
  windowSize,
} from "nsh";
import {
  Button as NativeButton,
  Input as NativeInput,
  Link as NativeLink,
  Sheet as NativeSheet,
  Tooltip as NativeTooltip,
} from "nsh/base";
import type { BadgeColor } from "./badge";
import { Button, type ButtonProps } from "./button";
import { cx, focusRing, motionAllowed, type YanColor, type YanIntensity } from "./shared";
import { Skeleton } from "./skeleton";
import {
  type BurstOptions,
  burst,
  createAnchor,
  type FxPoint,
  type FxRect,
  fxPresets,
  pickWord,
  prefersReducedMotion,
  puff,
} from "./yan-fx";

/* -------------------------------------------------------------------------- */
/* State and responsive layout                                                */
/* -------------------------------------------------------------------------- */

const DEFAULT_WIDTH = 256;
const DEFAULT_MOBILE_WIDTH = 288;
// A slightly wider icon rail makes room for Yan's raised candy buttons.
const DEFAULT_ICON_WIDTH = 64;
const DEFAULT_BREAKPOINT = 768;
const DEFAULT_STORAGE_KEY = "sidebar_state";
const DEFAULT_SHORTCUT = "mod+b";
const FRAME_PADDING = 8;

export type SidebarSide = "left" | "right";
export type SidebarVariant = "sidebar" | "floating" | "inset";
export type SidebarCollapsible = "offcanvas" | "icon" | "none";
export type SidebarState = "expanded" | "collapsed";
export type SidebarFxPreset = "dropdown" | "button";
export type SidebarFxOptions = BurstOptions | false;

/** Same particle configuration API as the other Yan components. */
export interface SidebarFxProps {
  intensity?: YanIntensity;
  /** Merge over the inherited preset; false disables particles, not the candy guide. */
  fx?: SidebarFxOptions;
  /** Dropdown preserves the original MenuRow burst; button uses Yan's fxPresets. */
  fxPreset?: SidebarFxPreset;
  /** Optional onomatopoeia, or false to suppress it. */
  sfx?: string | false;
}

type ResolvedSidebarFx = {
  intensity: YanIntensity;
  fx?: SidebarFxOptions;
  fxPreset: SidebarFxPreset;
  sfx?: string | false;
};

function mergeSidebarFx(
  parent: SidebarFxOptions | undefined,
  own: SidebarFxOptions | undefined,
): SidebarFxOptions | undefined {
  if (own === false) return false;
  if (own === undefined) return parent;
  return { ...(parent === false ? {} : parent), ...own };
}

function resolveSidebarFx(parent: ResolvedSidebarFx, own: SidebarFxProps): ResolvedSidebarFx {
  return {
    intensity: own.intensity ?? parent.intensity,
    fx: mergeSidebarFx(parent.fx, own.fx),
    fxPreset: own.fxPreset ?? parent.fxPreset,
    sfx: own.sfx ?? parent.sfx,
  };
}

type SetOpen = (next: boolean | ((previous: boolean) => boolean)) => void;
type PanelConfig = {
  side: SidebarSide;
  variant: SidebarVariant;
  collapsible: SidebarCollapsible;
};

type NativeButtonProps = Parameters<typeof NativeButton>[0];
type NativeLinkProps = Parameters<typeof NativeLink>[0];
type NativeInputProps = Parameters<typeof NativeInput>[0];
type NativeTooltipProps = Parameters<typeof NativeTooltip>[0];
type NativeScrollProps = Parameters<typeof Scroll>[0];

export interface SidebarViewProps extends ViewProps {
  className?: string;
}

export interface SidebarProviderProps extends SidebarViewProps, SidebarFxProps {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;

  defaultOpenMobile?: boolean;
  openMobile?: boolean;
  onOpenMobileChange?: (open: boolean) => void;
  /** Explicitly force/disable the mobile drawer. */
  isMobile?: boolean;
  /** Opt into width-based mode on a native desktop; phones and web are responsive by default. */
  breakpoint?: number;
  width?: number;
  mobileWidth?: number;
  iconWidth?: number;
  /** Set these here as well as on Sidebar to avoid a first-frame layout change. */
  side?: SidebarSide;
  variant?: SidebarVariant;
  color?: YanColor;
  /** Show the built-in sidebar/inset frame and submenu borders (default true). */
  border?: boolean;
  /** Raised shadow edge for floating/inset panels; defaults to the border setting. */
  shadow?: boolean;
  /** Opt in to saving uncontrolled desktop state using NSH Storage. Defaults to false. */
  persist?: boolean;
  storageKey?: string;
  /** Application-scoped shortcut; works even when mounted outside Window. Use false to disable. */
  keyboardShortcut?: string | false;
}

export interface SidebarContextProps {
  readonly state: SidebarState;
  readonly open: boolean;
  readonly openMobile: boolean;
  readonly isMobile: boolean;
  readonly width: number;
  readonly mobileWidth: number;
  readonly iconWidth: number;
  readonly viewportWidth: number;
  readonly intensity: YanIntensity;
  readonly color: YanColor;
  readonly fx: SidebarFxOptions | undefined;
  readonly fxPreset: SidebarFxPreset;
  readonly sfx: string | false | undefined;
  readonly border: boolean;
  readonly shadow: boolean | undefined;
  readonly side: SidebarSide;
  readonly variant: SidebarVariant;
  readonly collapsible: SidebarCollapsible;
  setOpen: SetOpen;
  setOpenMobile: SetOpen;
  toggleSidebar(): void;
}

type InternalSidebar = SidebarContextProps & {
  defaultSide: () => SidebarSide;
  defaultVariant: () => SidebarVariant;
  setPanel(config: PanelConfig): void;
};

type Panel = {
  side: () => SidebarSide;
  variant: () => SidebarVariant;
  collapsed: () => boolean;
  mobile: () => boolean;
  contentStyle: () => ViewProps["style"];
  border: () => boolean;
  effects: () => ResolvedSidebarFx;
};

const SidebarContext = context<InternalSidebar | null>(null);
const PanelContext = context<Panel | null>(null);

function useInternalSidebar() {
  const state = SidebarContext();
  if (!state) throw new Error("Sidebar components require SidebarProvider");
  return state;
}

/** Getters remain reactive in native TSX. Do not destructure once into constants. */
export function useSidebar(): SidebarContextProps {
  return useInternalSidebar();
}

function panelState(): Panel {
  const sidebar = useInternalSidebar();
  return (
    PanelContext() ?? {
      side: () => sidebar.side,
      variant: () => sidebar.variant,
      collapsed: () => !sidebar.isMobile && sidebar.collapsible === "icon" && !sidebar.open,
      mobile: () => sidebar.isMobile,
      contentStyle: () => undefined,
      border: () => sidebar.border,
      effects: () => sidebarEffects(sidebar),
    }
  );
}

function sidebarEffects(state: SidebarContextProps): ResolvedSidebarFx {
  return {
    intensity: state.intensity,
    fx: state.fx,
    fxPreset: state.fxPreset ?? "dropdown",
    sfx: state.sfx,
  };
}

function numberOr(input: number | undefined, fallback: number, minimum = 0) {
  return typeof input === "number" && Number.isFinite(input) ? Math.max(minimum, input) : fallback;
}

function resolveOpen(next: Parameters<SetOpen>[0], before: boolean) {
  return typeof next === "function" ? next(before) : next;
}

function responsiveMobile(
  explicit: boolean | undefined,
  measuredWidth: number,
  breakpoint: number | undefined,
  responsivePlatform: boolean,
) {
  if (explicit !== undefined) return explicit;
  if (breakpoint === undefined && !responsivePlatform) return false;
  return measuredWidth < numberOr(breakpoint, DEFAULT_BREAKPOINT, 1);
}

function hasFrame(variant: SidebarVariant) {
  return variant === "floating" || variant === "inset";
}

function desktopWidth(
  expanded: boolean,
  collapsible: SidebarCollapsible,
  width: number,
  iconWidth: number,
  framed: boolean,
) {
  if (!expanded && collapsible === "offcanvas") return 0;
  return (
    (expanded || collapsible === "none" ? width : iconWidth) + (framed ? FRAME_PADDING * 2 : 0)
  );
}

function canAnimate(intensity: YanIntensity) {
  return intensity !== "off" && motionAllowed(intensity) && !prefersReducedMotion();
}

export function SidebarProvider(props: SidebarProviderProps) {
  const [own, rest] = split(props, [
    "defaultOpen",
    "open",
    "onOpenChange",
    "defaultOpenMobile",
    "openMobile",
    "onOpenMobileChange",
    "isMobile",
    "breakpoint",
    "width",
    "mobileWidth",
    "iconWidth",
    "side",
    "variant",
    "intensity",
    "color",
    "fx",
    "fxPreset",
    "sfx",
    "border",
    "shadow",
    "persist",
    "storageKey",
    "keyboardShortcut",
    "class",
    "className",
    "children",
    "style",
    "onLayout",
  ]);

  const localOpen = signal(own.defaultOpen ?? true);
  const localMobile = signal(own.defaultOpenMobile ?? false);
  const measuredWidth = signal(0);
  const panel = signal<PanelConfig>({
    side: own.side ?? "left",
    variant: own.variant ?? "sidebar",
    collapsible: "offcanvas",
  });

  const viewport = () => measuredWidth() || windowSize().width || 1024;
  const isMobile = () =>
    responsiveMobile(
      own.isMobile,
      viewport(),
      own.breakpoint,
      platform.os === "android" ||
        (platform.os === "ios" && !platform.catalyst) ||
        platform.os === "web",
    );
  const open = () => own.open ?? localOpen();
  const openMobile = () => own.openMobile ?? localMobile();
  const mode = () => own.intensity ?? "kawaii";
  const storageKey = () => own.storageKey ?? DEFAULT_STORAGE_KEY;
  let revision = 0;
  let disposed = false;

  function setOpen(next: Parameters<SetOpen>[0]) {
    if (disposed) return;
    revision++;
    const before = open();
    const value = resolveOpen(next, before);
    if (value === before) return;

    // The panel itself owns the staged fade/resize animation, including
    // controlled open changes. Do not animate the entire window layout.
    if (own.open === undefined) {
      localOpen.set(value);
      if (own.persist === true) {
        void Storage.setItem(storageKey(), String(value)).catch(() => {});
      }
    }
    own.onOpenChange?.(value);
  }

  function setOpenMobile(next: Parameters<SetOpen>[0]) {
    if (disposed) return;
    const before = openMobile();
    const value = resolveOpen(next, before);
    if (before === value) return;
    if (own.openMobile === undefined) localMobile.set(value);
    own.onOpenMobileChange?.(value);
  }

  const state: InternalSidebar = {
    get state() {
      return open() ? "expanded" : "collapsed";
    },
    get open() {
      return open();
    },
    get openMobile() {
      return openMobile();
    },
    get isMobile() {
      return isMobile();
    },
    get width() {
      return numberOr(own.width, DEFAULT_WIDTH, 80);
    },
    get mobileWidth() {
      return numberOr(own.mobileWidth, DEFAULT_MOBILE_WIDTH, 80);
    },
    get iconWidth() {
      return numberOr(own.iconWidth, DEFAULT_ICON_WIDTH, 48);
    },
    get viewportWidth() {
      return viewport();
    },
    get intensity() {
      return mode();
    },
    get color() {
      return own.color ?? "sakura";
    },
    get fx() {
      return own.fx;
    },
    get fxPreset() {
      return own.fxPreset ?? "dropdown";
    },
    get sfx() {
      return own.sfx;
    },
    get border() {
      return own.border ?? true;
    },
    get shadow() {
      return own.shadow;
    },
    get side() {
      return panel().side;
    },
    get variant() {
      return panel().variant;
    },
    get collapsible() {
      return panel().collapsible;
    },
    defaultSide: () => own.side ?? "left",
    defaultVariant: () => own.variant ?? "sidebar",
    setPanel(next) {
      if (disposed) return;
      const current = panel();
      if (
        next.side !== current.side ||
        next.variant !== current.variant ||
        next.collapsible !== current.collapsible
      )
        panel.set(next);
    },
    setOpen,
    setOpenMobile,
    toggleSidebar() {
      if (panel().collapsible === "none") return;
      if (isMobile()) setOpenMobile((value) => !value);
      else setOpen((value) => !value);
    },
  };

  // Restore outside an effect. An early user click wins over a late read.
  // Controlled state is owned (and persisted, if desired) by the application.
  if (own.persist === true && own.open === undefined) {
    const key = storageKey();
    const startRevision = revision;
    void Storage.getItem(key)
      .then((value) => {
        if (
          disposed ||
          revision !== startRevision ||
          own.open !== undefined ||
          own.persist !== true ||
          key !== storageKey()
        )
          return;
        if (value === "true" || value === "false") localOpen.set(value === "true");
      })
      .catch(() => {});
  }

  let unbind: (() => void) | undefined;
  effect(() => {
    const shortcut = own.keyboardShortcut;
    unbind?.();
    unbind = undefined;
    if (shortcut !== false) {
      unbind = keymap.bind(shortcut ?? DEFAULT_SHORTCUT, () => state.toggleSidebar(), {
        scope: "app",
        when: "notEditing",
      });
    }
  });

  // An open mobile drawer should not unexpectedly reappear after a
  // desktop -> mobile round trip. Defer the write outside the reactive run.
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const mobile = isMobile();
    if (closeTimer !== undefined) clearTimeout(closeTimer);
    if (!mobile && openMobile()) {
      closeTimer = setTimeout(() => {
        if (!disposed && !isMobile()) setOpenMobile(false);
      }, 0);
    }
  });

  cleanup(() => {
    disposed = true;
    revision++;
    unbind?.();
    if (closeTimer !== undefined) clearTimeout(closeTimer);
  });

  return (
    <SidebarContext.Provider value={state}>
      <View
        {...rest}
        class={cx(
          "relative flex-1 min-h-0 min-w-0 w-full bg-yan-background overflow-visible",
          state.side === "right" ? "flex-row-reverse" : "flex-row",
          own.class,
          own.className,
        )}
        style={[
          {
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            flexDirection: state.side === "right" ? "row-reverse" : "row",
            alignItems: "stretch",
            minWidth: 0,
            minHeight: 0,
          },
          own.style,
        ]}
        onLayout={(event) => {
          const width = event.bounds.size.width;
          if (width > 0 && width !== measuredWidth()) measuredWidth.set(width);
          own.onLayout?.(event);
        }}
      >
        {own.children}
      </View>
    </SidebarContext.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Sidebar surface, drawer, rail, and workspace                               */
/* -------------------------------------------------------------------------- */

export interface SidebarProps extends SidebarViewProps, SidebarFxProps {
  side?: SidebarSide;
  variant?: SidebarVariant;
  collapsible?: SidebarCollapsible;
  /** Visible rail used to reopen a fully hidden offcanvas sidebar. */
  reopenRail?: boolean;
  mobileAccessibilityLabel?: string;
  /** Override SidebarProvider's frame border setting. */
  border?: boolean;
  /** Override the raised edge independently of the border. */
  shadow?: boolean;
}

// A separate, non-interactive layer gives the rounded Yan panel a solid
// three-point edge. Avoid native multi-layer blur/spread shadows on a view
// hosting Scroll: some backends render those inconsistently.
function PanelDepth(props: { radius?: number; depth?: number }) {
  const depth = () => props.depth ?? 3;
  return (
    <View
      accessible={false}
      class="absolute pointer-events-none"
      style={{
        left: 0,
        right: 0,
        top: depth(),
        bottom: -depth(),
        borderRadius: props.radius ?? 26,
        backgroundColor: token("yan-border"),
      }}
    />
  );
}

type PanelVisual = {
  width: number;
  compact: boolean;
  visible: boolean;
};

function panelDestination(
  open: boolean,
  collapsible: SidebarCollapsible,
  width: number,
  iconWidth: number,
  framed: boolean,
): PanelVisual {
  const compact = !open && collapsible !== "none";
  return {
    width: desktopWidth(open, collapsible, width, iconWidth, framed),
    compact,
    visible: open || collapsible !== "offcanvas",
  };
}

const unit = (value: number) => Math.max(0, Math.min(1, value));
const easeOut = (value: number) => 1 - Math.pow(1 - unit(value), 3);

function widthDuration(from: number, to: number, intensity: YanIntensity) {
  return Math.abs(to - from) < 0.1 ? 0 : intensity === "kawaii" ? 240 : 175;
}

function sampleWidth(from: number, to: number, elapsed: number, duration: number) {
  if (duration <= 0 || elapsed >= duration) return to;
  return from + (to - from) * easeOut(elapsed / duration);
}

export function Sidebar(props: SidebarProps) {
  const state = useInternalSidebar();
  const [own, rest] = split(props, [
    "side",
    "variant",
    "collapsible",
    "class",
    "className",
    "style",
    "children",
    "reopenRail",
    "mobileAccessibilityLabel",
    "border",
    "shadow",
    "intensity",
    "fx",
    "fxPreset",
    "sfx",
  ]);

  const side = () => own.side ?? state.defaultSide();
  const variant = () => own.variant ?? state.defaultVariant();
  const collapsible = () => own.collapsible ?? "offcanvas";
  const mobile = () => state.isMobile && collapsible() !== "none";
  const framed = () => hasFrame(variant());
  const bordered = () => own.border ?? state.border ?? true;
  const withDepth = () => own.shadow ?? state.shadow ?? bordered();
  const effects = () => resolveSidebarFx(sidebarEffects(state), own);
  const destination = () =>
    panelDestination(state.open, collapsible(), state.width, state.iconWidth, framed());
  const initial = destination();
  const visual = signal<PanelVisual>(initial);
  const collapsed = () => !mobile() && visual().compact;
  const hidden = () => !visual().visible;
  const width = () => visual().width;

  // Keep the existing native views mounted throughout the exit. A single
  // UI-thread animation drives opacity and horizontal translation for every
  // expanded-only slot, independently from the sidebar's measured width.
  const contentProgress = createAnimatedValue(initial.compact ? 0 : 1);
  const leftShift = contentProgress.interpolate({ inputRange: [0, 1], outputRange: [-18, 0] });
  const rightShift = contentProgress.interpolate({ inputRange: [0, 1], outputRange: [18, 0] });
  const panel: Panel = {
    side,
    variant,
    collapsed,
    mobile,
    border: bordered,
    effects,
    contentStyle: () =>
      mobile()
        ? undefined
        : {
            opacity: contentProgress,
            translate: [side() === "left" ? leftShift : rightShift, 0],
          },
  };

  let animationFrame = 0;
  let animationTimer: ReturnType<typeof setTimeout> | undefined;
  let animationGeneration = 0;
  let previousMobile = mobile();
  let disposed = false;

  function stopAnimation() {
    animationGeneration++;
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    if (animationTimer !== undefined) clearTimeout(animationTimer);
    animationTimer = undefined;
    // Stop at the actual native value, allowing rapid reversals to start
    // from the visible position instead of snapping opacity back to 0 or 1.
    void contentProgress.stop();
  }

  const current = (generation: number) => !disposed && generation === animationGeneration;

  function reveal(
    next: PanelVisual,
    generation: number,
    intensity: YanIntensity,
    wasCompact: boolean,
  ) {
    if (!current(generation)) return;
    // Width has reached its final size. Mount the expanded-only native
    // children at opacity 0, then let their UI-thread animation begin.
    visual.set(next);
    if (next.compact) {
      contentProgress.set(0);
      return;
    }

    const enter = () => {
      if (!current(generation)) return;
      void contentProgress.timing(1, {
        duration: intensity === "kawaii" ? 220 : 150,
        easing: "easeOut",
      });
    };
    // A newly inserted subtree needs a frame to attach native bindings
    // before they can animate; an already-mounted one can reverse now.
    if (wasCompact)
      animationFrame = requestAnimationFrame(() => {
        animationFrame = requestAnimationFrame(enter);
      });
    else enter();
  }

  function resize(next: PanelVisual, generation: number, intensity: YanIntensity) {
    if (!current(generation)) return;
    const from = visual();
    const compact = from.compact || next.compact;
    const duration = widthDuration(from.width, next.width, intensity);

    if (compact) {
      // The exit animation is complete: only now exchange the expanded
      // subtree for the rail. No label ever receives a narrower layout.
      contentProgress.set(0);
      visual.set({ ...from, visible: true, compact: true });
    }

    if (duration === 0) {
      reveal(next, generation, intensity, compact);
      return;
    }

    let began: number | undefined;
    function tick(now: number) {
      if (!current(generation)) return;
      began ??= now;
      const elapsed = Math.max(0, now - began);
      if (elapsed >= duration) {
        animationFrame = 0;
        reveal(next, generation, intensity, compact);
        return;
      }
      visual.set({
        width: sampleWidth(from.width, next.width, elapsed, duration),
        compact,
        visible: true,
      });
      animationFrame = requestAnimationFrame(tick);
    }
    // Give the compact subtree one native commit before shrinking.
    animationFrame = requestAnimationFrame(tick);
  }

  effect(() => {
    const next = destination();
    const nowMobile = mobile();
    const intensity = own.intensity ?? state.intensity;
    const animate = canAnimate(intensity) && !nowMobile && !previousMobile;
    previousMobile = nowMobile;
    stopAnimation();
    const generation = animationGeneration;

    // Do not write signals inside an effect. The native animation's
    // completion callback, timer and frame handlers own the updates.
    animationTimer = setTimeout(() => {
      if (!current(generation)) return;
      const from = visual();
      if (!animate) {
        contentProgress.set(next.compact ? 0 : 1);
        visual.set(next);
        return;
      }

      if (
        next.compact &&
        from.compact &&
        from.width === next.width &&
        from.visible === next.visible
      ) {
        contentProgress.set(0);
        return;
      }

      if (next.compact && !from.compact) {
        // A real exit animation at full layout width, not an If toggle or
        // an opacity style reconstructed on every engine-thread frame.
        void contentProgress
          .timing(0, {
            duration: intensity === "kawaii" ? 190 : 130,
            easing: "easeInOut",
          })
          .then(() => {
            if (current(generation)) resize(next, generation, intensity);
          });
      } else {
        resize(next, generation, intensity);
      }
    }, 0);
  });
  cleanup(() => {
    disposed = true;
    stopAnimation();
  });

  // Supply the inset and the provider's row direction without writing a
  // signal inside an NSH effect.
  let configTimer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const config = { side: side(), variant: variant(), collapsible: collapsible() };
    if (configTimer !== undefined) clearTimeout(configTimer);
    configTimer = setTimeout(() => state.setPanel(config), 0);
  });
  cleanup(() => {
    if (configTimer !== undefined) clearTimeout(configTimer);
  });

  const surfaceClass = () =>
    cx(
      "relative flex-1 min-h-0 min-w-0 flex-col bg-yan-card text-yan-ink overflow-visible",
      framed() && "rounded-[26px]",
      bordered()
        ? framed()
          ? "border-2 border-yan-border"
          : side() === "left"
            ? "border-r-2 border-yan-border"
            : "border-l-2 border-yan-border"
        : "border-0",
      own.class,
      own.className,
    );
  const surfaceLayout = (): ViewProps["style"] => ({
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    alignSelf: "stretch",
    flexDirection: "column",
    alignItems: "stretch",
    minHeight: 0,
    minWidth: 0,
  });

  return (
    <PanelContext.Provider value={panel}>
      <If when={mobile()}>
        <NativeSheet
          open={state.openMobile}
          side={side()}
          accessibilityLabel={own.mobileAccessibilityLabel ?? "Sidebar"}
          closeOnEscape
          closeOnBackdropPress
          autoFocus={false}
          onOpenChange={({ open }) => state.setOpenMobile(open)}
          backdropClass="bg-yan-ink/25"
          popupClass={cx(
            "bg-yan-card overflow-hidden",
            !bordered() && "border-0",
            side() === "left" ? "rounded-r-[28px]" : "rounded-l-[28px]",
          )}
          popupStyle={{
            width: Math.min(state.mobileWidth, Math.max(80, state.viewportWidth - 24)),
            maxWidth: "100%",
            ...(!bordered() ? { borderWidth: 0 } : {}),
          }}
        >
          <View
            {...rest}
            class={cx(
              "flex-1 min-h-0 w-full flex-col bg-yan-card text-yan-ink",
              own.class,
              own.className,
            )}
            style={[surfaceLayout(), own.style]}
          >
            {own.children}
          </View>
        </NativeSheet>
      </If>
      <If when={!mobile()}>
        <View
          class={cx(
            "relative self-stretch shrink-0 min-h-0",
            collapsible() === "offcanvas" &&
              !hidden() &&
              (visual().compact || width() < destination().width)
              ? "overflow-hidden"
              : "overflow-visible",
          )}
          style={{
            width: width(),
            flexGrow: 0,
            flexShrink: 0,
            alignSelf: "stretch",
            alignItems: "stretch",
            flexDirection: "column",
            padding: framed() && !hidden() ? Math.min(FRAME_PADDING, width() / 2) : 0,
          }}
        >
          {/* Keep decoration as a sibling of the real, bounded panel. */}
          <If when={!hidden()}>
            <View class="relative flex-1 min-h-0 min-w-0 overflow-visible" style={surfaceLayout()}>
              <If when={framed() && withDepth()}>
                <PanelDepth />
              </If>
              <View {...rest} class={surfaceClass()} style={[surfaceLayout(), own.style]}>
                {own.children}
              </View>
            </View>
          </If>
          <If when={hidden() && own.reopenRail !== false}>
            <SidebarRail />
          </If>
        </View>
      </If>
    </PanelContext.Provider>
  );
}

function PanelIcon(props: { side: SidebarSide }) {
  return (
    <Canvas
      accessible={false}
      class="size-[18px] pointer-events-none"
      draw={(ctx, { width, height }) => {
        ctx.save();
        ctx.scale(width / 24, height / 24);
        ctx.strokeStyle = String(token("yan-ink"));
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.roundRect(3, 4, 18, 16, 3);
        ctx.stroke();
        const x = props.side === "right" ? 15 : 9;
        ctx.beginPath();
        ctx.moveTo(x, 4);
        ctx.lineTo(x, 20);
        ctx.stroke();
        ctx.restore();
      }}
    />
  );
}

export function SidebarTrigger(props: ButtonProps) {
  const sidebar = useInternalSidebar();
  const [own, rest] = split(props, [
    "children",
    "onPress",
    "onClick",
    "class",
    "className",
    "variant",
    "size",
    "intensity",
    "sfx",
    "accessibilityLabel",
  ]);

  return (
    <Button
      {...rest}
      variant={own.variant ?? "ghost"}
      size={own.size ?? "icon"}
      intensity={own.intensity ?? sidebar.intensity}
      sfx={own.sfx ?? false}
      accessibilityLabel={own.accessibilityLabel ?? "Toggle sidebar"}
      class={cx("shrink-0 size-9", own.class, own.className)}
      onPress={(...args) => {
        (own.onPress ?? own.onClick)?.(...args);
        sidebar.toggleSidebar();
      }}
    >
      {own.children ?? <PanelIcon side={sidebar.side} />}
    </Button>
  );
}

export interface SidebarRailProps extends NativeButtonProps {
  className?: string;
  onClick?: NativeButtonProps["onPress"];
}

export function SidebarRail(props: SidebarRailProps) {
  const state = useInternalSidebar();
  const panel = panelState();
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "children",
    "onPress",
    "onClick",
    "accessibilityLabel",
  ]);
  return (
    <If when={!panel.mobile() && state.collapsible !== "none"}>
      <NativeButton
        {...rest}
        accessibilityLabel={own.accessibilityLabel ?? "Toggle sidebar"}
        class={cx(
          "group absolute z-20 inset-y-2 w-[12px] items-center justify-center cursor-pointer",
          focusRing,
          own.class,
          own.className,
        )}
        style={[
          panel.side() === "left"
            ? { right: state.state === "collapsed" && state.collapsible === "offcanvas" ? -12 : -6 }
            : { left: state.state === "collapsed" && state.collapsible === "offcanvas" ? -12 : -6 },
          own.style,
        ]}
        onPress={(...args) => {
          (own.onPress ?? own.onClick)?.(...args);
          state.toggleSidebar();
        }}
      >
        {own.children ?? (
          <View
            accessible={false}
            class="w-1 h-12 rounded-full bg-yan-border group-hover:bg-yan-sakura group-active:bg-yan-sakura-edge pointer-events-none"
          />
        )}
      </NativeButton>
    </If>
  );
}

export interface SidebarInsetProps extends SidebarViewProps {
  /** Overrides the active sidebar variant, if required. */
  variant?: SidebarVariant;
  border?: boolean;
  shadow?: boolean;
}

export function SidebarInset(props: SidebarInsetProps) {
  const state = useInternalSidebar();
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "variant",
    "children",
    "border",
    "shadow",
  ]);
  const bordered = () => own.border ?? state.border;
  const withDepth = () => own.shadow ?? state.shadow ?? bordered();
  const inset = () => !state.isMobile && (own.variant ?? state.variant) === "inset";
  return (
    <View
      class={cx("relative flex-1 min-w-0 min-h-0 overflow-visible", inset() && "m-2")}
      style={{
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        alignSelf: "stretch",
        alignItems: "stretch",
      }}
    >
      <If when={inset() && withDepth()}>
        <PanelDepth />
      </If>
      <View
        {...rest}
        class={cx(
          "relative flex-1 min-w-0 min-h-0 flex-col overflow-visible",
          inset()
            ? cx(
                "rounded-[26px] bg-yan-card",
                bordered() ? "border-2 border-yan-border" : "border-0",
              )
            : "bg-yan-background",
          own.class,
          own.className,
        )}
        style={[
          {
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            flexDirection: "column",
            alignItems: "stretch",
          },
          own.style,
        ]}
      >
        {own.children}
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Header, footer, search, content, and groups                                 */
/* -------------------------------------------------------------------------- */

function labelChildren(children: JSX.Element | undefined, className: string): JSX.Element {
  if (typeof children === "string" || typeof children === "number") {
    return <Text class={className}>{children}</Text>;
  }
  if (Array.isArray(children))
    return children.map((child) => labelChildren(child as JSX.Element, className));
  // NSH passes changing child expressions as getters. Normalize their
  // primitive text result without evaluating or building them twice.
  if (typeof children === "function") {
    return () => labelChildren((children as () => JSX.Element)(), className);
  }
  return children ?? null;
}

function slot(props: SidebarViewProps, classes: string) {
  const [own, rest] = split(props, ["class", "className", "children"]);
  return (
    <View {...rest} class={cx(classes, own.class, own.className)}>
      {labelChildren(own.children, "text-sm font-bold text-yan-ink")}
    </View>
  );
}

export interface SidebarSectionProps extends SidebarViewProps {
  /** Optional icon-only replacement while the rail is collapsed. */
  collapsedContent?: JSX.Element;
}

function SidebarSection(props: SidebarSectionProps, header = false) {
  const panel = panelState();
  const [own, rest] = split(props, ["collapsedContent", "children", "class", "className", "style"]);
  return (
    <>
      <If when={!panel.collapsed()}>
        <View
          {...rest}
          class={cx("flex-col shrink-0 gap-2 p-2", own.class, own.className)}
          style={[own.style, panel.contentStyle()]}
        >
          {labelChildren(own.children, "text-sm font-bold text-yan-ink")}
        </View>
      </If>
      <If when={panel.collapsed()}>
        {() => {
          const content = own.collapsedContent;
          if (content == null && !header) return null;
          return (
            <View class="flex-col shrink-0 gap-2 p-2 items-start">
              {content ?? <SidebarTrigger />}
            </View>
          );
        }}
      </If>
    </>
  );
}

export function SidebarHeader(props: SidebarSectionProps) {
  return SidebarSection(props, true);
}

export function SidebarFooter(props: SidebarSectionProps) {
  return SidebarSection(props);
}

/** Use for arbitrary custom content that must disappear in the icon rail. */
export function SidebarExpanded(props: SidebarViewProps) {
  const panel = panelState();
  const [own, rest] = split(props, ["children", "class", "className", "style"]);
  return (
    <If when={!panel.collapsed()}>
      <View
        {...rest}
        class={cx("min-w-0 flex-col", own.class, own.className)}
        style={[own.style, panel.contentStyle()]}
      >
        {own.children}
      </View>
    </If>
  );
}

export interface SidebarSeparatorProps extends SidebarViewProps {
  orientation?: "horizontal" | "vertical";
  decorative?: boolean;
}

export function SidebarSeparator(props: SidebarSeparatorProps) {
  const [own, rest] = split(props, ["class", "className", "orientation", "decorative"]);
  return (
    <View
      {...rest}
      accessible={own.decorative === false}
      class={cx(
        "shrink-0 rounded-full bg-yan-border",
        own.orientation === "vertical"
          ? "w-[2px] self-stretch my-2"
          : "h-[2px] self-stretch mx-3 my-1",
        own.class,
        own.className,
      )}
    />
  );
}

export interface SidebarContentProps extends NativeScrollProps {
  className?: string;
}

export function SidebarContent(props: SidebarContentProps) {
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "contentClass",
    "scrollbar",
    "keyboardShouldPersistTaps",
    "children",
  ]);
  return (
    <Scroll
      {...rest}
      class={cx("flex-1 min-h-0 min-w-0 w-full", own.class, own.className)}
      style={[
        { flexGrow: 1, flexShrink: 1, flexBasis: 0, alignSelf: "stretch", minHeight: 0 },
        own.style,
      ]}
      contentClass={own.contentClass}
      scrollbar={own.scrollbar ?? false}
      keyboardShouldPersistTaps={own.keyboardShouldPersistTaps ?? "handled"}
    >
      {/* Native Scroll needs a bounded viewport and unconstrained content. */}
      <View
        class="w-full flex-col gap-1 pb-2"
        style={{ flexDirection: "column", flexGrow: 0, flexShrink: 0, alignItems: "stretch" }}
      >
        {own.children}
      </View>
    </Scroll>
  );
}

export interface SidebarInputProps extends NativeInputProps {
  className?: string;
  "aria-label"?: string;
}
export function SidebarInput(props: SidebarInputProps) {
  const panel = panelState();
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "accessibilityLabel",
    "aria-label",
  ]);
  return (
    <If when={!panel.collapsed()}>
      <NativeInput
        {...rest}
        accessibilityLabel={own.accessibilityLabel ?? own["aria-label"]}
        class={cx(
          "h-9 w-full rounded-full border-2 border-yan-input bg-yan-background px-3 font-bold text-sm text-yan-ink",
          "placeholder:text-yan-muted-foreground hover:border-yan-sakura focus:border-yan-sakura",
          "focus:ring-4 focus:ring-yan-ring/35 disabled:opacity-50 outline-none",
          own.class,
          own.className,
        )}
        style={[own.style, panel.contentStyle()]}
      />
    </If>
  );
}

export function SidebarGroup(props: SidebarViewProps) {
  return slot(props, "relative w-full min-w-0 flex-col gap-1 p-2");
}

export function SidebarGroupLabel(props: SidebarViewProps) {
  const panel = panelState();
  const [own, rest] = split(props, ["class", "className", "children", "style"]);
  return (
    <If when={!panel.collapsed()}>
      <View
        {...rest}
        style={[own.style, panel.contentStyle()]}
        class={cx(
          "flex-row h-8 shrink-0 items-center gap-2 px-2 rounded-full text-yan-muted-foreground",
          own.class,
          own.className,
        )}
      >
        {labelChildren(own.children, "text-xs font-extrabold text-yan-muted-foreground")}
      </View>
    </If>
  );
}

export interface SidebarActionProps extends NativeButtonProps {
  className?: string;
  onClick?: NativeButtonProps["onPress"];
  "aria-label"?: string;
}

export function SidebarGroupAction(props: SidebarActionProps) {
  const panel = panelState();
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "onClick",
    "onPress",
    "aria-label",
    "accessibilityLabel",
    "children",
  ]);
  return (
    <If when={!panel.collapsed()}>
      <NativeButton
        {...rest}
        accessibilityLabel={own.accessibilityLabel ?? own["aria-label"]}
        class={cx(
          "absolute z-10 top-3 right-3 size-6 items-center justify-center rounded-full",
          "text-yan-muted-foreground hover:bg-yan-accent hover:text-yan-ink active:scale-95 cursor-pointer",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          focusRing,
          own.class,
          own.className,
        )}
        style={[own.style, panel.contentStyle()]}
        onPress={(...args) => (own.onPress ?? own.onClick)?.(...args)}
      >
        {labelChildren(own.children, "text-xs font-bold text-yan-ink")}
      </NativeButton>
    </If>
  );
}

export function SidebarGroupContent(props: SidebarViewProps) {
  return slot(props, "w-full min-w-0 flex-col gap-1");
}

/* The DropdownMenu's candy guide, adapted to persistent navigation.
   One pill per menu level: hover wins, then the selected route. */
type MenuBox = { left: number; right: number; top: number; bottom: number };
type GuideItem = {
  anchor: ReturnType<typeof createAnchor>;
  selected: () => boolean;
  disabled: () => boolean;
  color: () => YanColor;
  intensity: () => YanIntensity;
};
type GuideState = MenuBox & { color: YanColor; visible: boolean };
type MenuLevel = {
  active: () => GuideItem | undefined;
  register: (item: GuideItem) => () => void;
  show: (item: GuideItem) => void;
  hide: (item: GuideItem) => void;
  invalidate: () => void;
  effects: () => ResolvedSidebarFx;
};
const SidebarMenuLevel = context<MenuLevel | null>(null);

const lerpMenu = (a: number, b: number, t: number) => a + (b - a) * t;
function menuEaseBack(t: number) {
  const u = unit(t) - 1;
  return 1 + 2.35 * u * u * u + 1.35 * u * u;
}
function menuGuideFrame(
  from: MenuBox,
  to: MenuBox,
  elapsed: number,
  intensity: YanIntensity,
): MenuBox {
  const lead = easeOut(elapsed / 140);
  const trail = menuEaseBack((elapsed - 40) / 300);
  const simple = easeOut(elapsed / 150);
  const down = to.top > from.top;
  const top = intensity === "subtle" ? simple : down ? trail : lead;
  const bottom = intensity === "subtle" ? simple : down ? lead : trail;
  return {
    left: lerpMenu(from.left, to.left, simple),
    right: lerpMenu(from.right, to.right, simple),
    top: lerpMenu(from.top, to.top, top),
    bottom: lerpMenu(from.bottom, to.bottom, bottom),
  };
}
function menuBox(panel: FxRect, row: FxRect): MenuBox {
  // Same vertical inset as DropdownMenu: a 3-point raised edge and breathing room.
  return {
    left: row.x - panel.x + 2,
    right: row.x - panel.x + row.width - 2,
    top: row.y - panel.y + 1,
    bottom: row.y - panel.y + row.height - 4,
  };
}
function sameMenuBox(a: MenuBox, b: MenuBox) {
  return (
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.right - b.right) < 0.5 &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.bottom - b.bottom) < 0.5
  );
}
function makeSidebarMenuLevel(
  anchor: ReturnType<typeof createAnchor>,
  effects: () => ResolvedSidebarFx,
) {
  const active = signal<GuideItem | undefined>(undefined);
  const guide = signal<GuideState>({
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    color: "sakura",
    visible: false,
  });
  const items = new Set<GuideItem>();
  let hovered: GuideItem | undefined;
  let placed: { item: GuideItem; box: MenuBox } | undefined;
  let frame = 0;
  let generation = 0;
  let queued: ReturnType<typeof setTimeout> | undefined;
  let clearTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const valid = (item: GuideItem) =>
    items.has(item) && !item.disabled() && item.intensity() !== "off";
  function target() {
    if (hovered && valid(hovered)) return hovered;
    return [...items].find((item) => valid(item) && item.selected());
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function cancelClear() {
    if (clearTimer !== undefined) clearTimeout(clearTimer);
    clearTimer = undefined;
  }

  function place(item: GuideItem, box: MenuBox) {
    const before = placed;
    const mode = item.intensity();
    const paint = item.color();
    const from = guide();
    const next = { ...box, color: paint, visible: true };
    const changed = before?.item !== item;
    placed = { item, box };
    if (active() !== item) active.set(item);

    if (before && !changed && sameMenuBox(before.box, box) && from.visible && from.color === paint)
      return;
    stop();
    if (!before || !from.visible || !changed || !canAnimate(mode)) {
      // Resizing/collapsing the same row follows its real layout, rather than
      // replaying a selection animation on every native layout event.
      guide.set(next);
      return;
    }
    let began: number | undefined;
    const duration = mode === "subtle" ? 150 : 340;
    function tick(now: number) {
      if (disposed) return;
      began ??= now;
      const elapsed = Math.max(0, now - began);
      if (elapsed >= duration) {
        frame = 0;
        guide.set(next);
        return;
      }
      guide.set({ ...menuGuideFrame(from, box, elapsed, mode), color: paint, visible: true });
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  async function measure(request: number) {
    if (disposed || request !== generation) return;
    const item = target();
    if (!item) {
      stop();
      placed = undefined;
      if (active() !== undefined) active.set(undefined);
      if (guide().visible) guide.set({ ...guide(), visible: false });
      return;
    }
    try {
      const [menuRect, rowRect] = await Promise.all([anchor.rect(), item.anchor.rect()]);
      if (disposed || request !== generation || target() !== item || !menuRect || !rowRect) return;
      const box = menuBox(menuRect, rowRect);
      if (
        ![box.left, box.right, box.top, box.bottom].every(Number.isFinite) ||
        box.right <= box.left ||
        box.bottom <= box.top
      )
        return;
      place(item, box);
    } catch {
      // An item can detach while the drawer or sidebar is closing.
    }
  }

  function schedule() {
    if (disposed) return;
    generation++;
    if (queued !== undefined) return;
    queued = setTimeout(() => {
      queued = undefined;
      void measure(generation);
    }, 0);
  }

  const level: MenuLevel = {
    active,
    effects,
    register(item) {
      items.add(item);
      schedule();
      return () => {
        items.delete(item);
        if (hovered === item) hovered = undefined;
        schedule();
      };
    },
    show(item) {
      if (disposed || !valid(item)) return;
      cancelClear();
      if (hovered === item) return;
      hovered = item;
      schedule();
    },
    hide(item) {
      if (disposed || hovered !== item) return;
      cancelClear();
      clearTimer = setTimeout(() => {
        if (hovered !== item) return;
        hovered = undefined;
        schedule();
      }, 40);
    },
    invalidate: schedule,
  };
  cleanup(() => {
    disposed = true;
    generation++;
    stop();
    cancelClear();
    if (queued !== undefined) clearTimeout(queued);
    items.clear();
  });
  return { guide, level };
}

/** Three-point edge, pastel gradient and specular glint from DropdownMenu.
    Separate native layers avoid the previous Windows multi-shadow artifact. */
function MenuCandy(props: { color: YanColor }) {
  return (
    <>
      <View
        accessible={false}
        class="absolute inset-x-0 rounded-[28px] pointer-events-none"
        style={{ top: 3, bottom: -3, backgroundColor: token(`yan-${props.color}-edge`) }}
      />
      <View
        accessible={false}
        class="absolute inset-0 rounded-[28px] pointer-events-none"
        style={{
          backgroundColor: token(`yan-${props.color}`),
          backgroundImage: "linear-gradient(180deg, #ffffff55, #ffffff00 70%)",
        }}
      />
      <View
        accessible={false}
        class="absolute top-[2px] left-[9%] right-[9%] h-[36%] rounded-full pointer-events-none"
        style={{ backgroundImage: "linear-gradient(180deg, #ffffffc7, #ffffff00)" }}
      />
    </>
  );
}

function SidebarMenuGuide(props: { state: () => GuideState }) {
  return (
    <View
      accessible={false}
      class="absolute pointer-events-none overflow-visible"
      style={{
        left: props.state().left,
        top: props.state().top,
        width: Math.max(0, props.state().right - props.state().left),
        height: Math.max(0, props.state().bottom - props.state().top),
        opacity: props.state().visible ? 1 : 0,
      }}
    >
      <MenuCandy color={props.state().color} />
    </View>
  );
}

export interface SidebarMenuProps extends SidebarViewProps, SidebarFxProps {}

function SidebarMenuSurface(props: { view: SidebarMenuProps; classes: string }) {
  const parent = SidebarMenuLevel();
  const panel = panelState();
  const [own, rest] = split(props.view, [
    "class",
    "className",
    "children",
    "ref",
    "onLayout",
    "intensity",
    "fx",
    "fxPreset",
    "sfx",
  ]);
  const anchor = createAnchor(own.ref);
  const effects = () => resolveSidebarFx(parent?.effects() ?? panel.effects(), own);
  const { guide, level } = makeSidebarMenuLevel(anchor, effects);
  return (
    <SidebarMenuLevel.Provider value={level}>
      <View
        {...rest}
        ref={anchor.ref}
        class={cx("relative overflow-visible", props.classes, own.class, own.className)}
        onLayout={(event) => {
          level.invalidate();
          own.onLayout?.(event);
        }}
      >
        {/* Clip only the moving decoration, not the user's menu contents.
            During collapse an asynchronously measured guide cannot spill
            over the sidebar into the workspace. */}
        <View accessible={false} class="absolute inset-0 overflow-hidden pointer-events-none">
          <SidebarMenuGuide state={guide} />
        </View>
        {own.children}
      </View>
    </SidebarMenuLevel.Provider>
  );
}

export function SidebarMenu(props: SidebarMenuProps) {
  return <SidebarMenuSurface view={props} classes="w-full min-w-0 flex-col gap-1.5" />;
}

/* -------------------------------------------------------------------------- */
/* Menu items and accessory geometry                                          */
/* -------------------------------------------------------------------------- */

type Accessory = "action" | "badge";
type Row = {
  height: () => number;
  accessory: (type: Accessory) => number;
  setHeight(height: number): void;
  register(type: Accessory, width: number): () => void;
  measure(type: Accessory, width: number): void;
};
const RowContext = context<Row | null>(null);

export function SidebarMenuItem(props: SidebarViewProps) {
  const [own, rest] = split(props, ["class", "className", "children"]);
  const height = signal(40);
  const action = signal(0);
  const badge = signal(0);
  const slots = { action, badge };
  const registrations = { action: new Set<symbol>(), badge: new Set<symbol>() };
  let disposed = false;

  const row: Row = {
    height,
    accessory: (type) => slots[type](),
    setHeight(value) {
      if (!disposed && value > 0 && value !== height()) height.set(value);
    },
    register(type, width) {
      const identity = Symbol(type);
      registrations[type].add(identity);
      const timer = setTimeout(() => {
        if (!disposed && registrations[type].has(identity) && slots[type]() === 0)
          slots[type].set(width);
      }, 0);
      return () => {
        registrations[type].delete(identity);
        clearTimeout(timer);
        setTimeout(() => {
          if (!disposed && registrations[type].size === 0) slots[type].set(0);
        }, 0);
      };
    },
    measure(type, value) {
      if (!disposed && value > 0 && value !== slots[type]()) slots[type].set(value);
    },
  };

  cleanup(() => {
    disposed = true;
  });
  return (
    <RowContext.Provider value={row}>
      <View
        {...rest}
        class={cx(
          "group relative w-full min-w-0 flex-col overflow-visible",
          own.class,
          own.className,
        )}
      >
        {own.children}
      </View>
    </RowContext.Provider>
  );
}

export type SidebarMenuButtonSize = "sm" | "default" | "lg";
export type SidebarMenuButtonVariant = "default" | "outline" | "destructive";
export type SidebarTooltip = string | NativeTooltipProps;

export interface SidebarMenuButtonVariantProps {
  size?: SidebarMenuButtonSize;
  variant?: SidebarMenuButtonVariant;
  isActive?: boolean;
  color?: YanColor;
  collapsed?: boolean;
  border?: boolean;
  class?: string;
  className?: string;
}

export interface SidebarMenuButtonProps
  extends Omit<
      NativeButtonProps,
      keyof SidebarMenuButtonVariantProps | "tooltip" | "children" | "onPress" | "style"
    >,
    Omit<SidebarMenuButtonVariantProps, "collapsed">,
    SidebarFxProps {
  children?: JSX.Element;
  style?: ViewProps["style"];
  /** Explicit native icon slot, recommended for a collapsible sidebar. */
  icon?: JSX.Element;
  label?: JSX.Element;
  tooltip?: SidebarTooltip;
  href?: string;
  openWith?: NativeLinkProps["openWith"];
  onOpen?: NativeLinkProps["onOpen"];
  onPress?: NativeButtonProps["onPress"];
  onClick?: NativeButtonProps["onPress"];
  "aria-label"?: string;
  /** Close the mobile drawer after selecting a destination (default true). */
  closeOnSelect?: boolean;
}

const rowHeights = { sm: 32, default: 40, lg: 52 } as const;

function sidebarPointer(event: unknown, allowOrigin = false): FxPoint | undefined {
  if (!event || typeof event !== "object") return;
  const e = event as { pagePosition?: FxPoint; position?: FxPoint };
  if (!allowOrigin && e.position?.x === 0 && e.position?.y === 0) return;
  const p = e.pagePosition;
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: p.x, y: p.y };
}

function sidebarBurstOptions(
  settings: ResolvedSidebarFx,
  color: YanColor,
  destructive: boolean,
): BurstOptions | undefined {
  if (settings.fx === false || settings.intensity === "off") return;
  const kawaii = settings.intensity === "kawaii";
  const preset: BurstOptions =
    settings.fxPreset === "button"
      ? { ...fxPresets[kawaii ? "kawaii" : "subtle"] }
      : kawaii
        ? { shapes: ["sparkle", "heart", "dot"], count: 7, power: 0.5, size: 7 }
        : { shapes: ["sparkle"], count: 3, power: 0.35, size: 6 };
  const palettes: Partial<Record<YanColor, string[]>> = {
    sakura: ["--yan-fx-1", "--yan-fx-4", "--yan-fx-2"],
    lavender: ["--yan-fx-2", "--yan-fx-5", "--yan-fx-1"],
    mint: ["--yan-fx-3", "--yan-fx-5", "--yan-fx-4"],
    sky: ["--yan-fx-5", "--yan-fx-2", "--yan-fx-4"],
    lemon: ["--yan-fx-4", "--yan-fx-1", "--yan-fx-3"],
    peach: ["--yan-fx-1", "--yan-fx-4"],
    coral: ["--yan-fx-1", "--yan-fx-4"],
  };
  const custom = settings.fx;
  const options: BurstOptions = {
    ...preset,
    ...(settings.fxPreset === "button" ? { colors: palettes[destructive ? "coral" : color] } : {}),
    // The original dropdown has no sticker unless the caller requests one.
    word:
      kawaii && settings.sfx !== false
        ? (settings.sfx ?? (settings.fxPreset === "button" ? pickWord() : null))
        : null,
    ...custom,
  };
  if (settings.sfx === false) options.word = null;
  return options;
}

export function sidebarMenuButtonVariants(props: SidebarMenuButtonVariantProps = {}) {
  const size = props.size ?? "default";
  const color = props.variant === "destructive" ? "coral" : (props.color ?? "sakura");
  return cx(
    "group relative shrink-0 flex-row items-center rounded-[16px] cursor-pointer bg-transparent",
    "disabled:opacity-50 disabled:cursor-not-allowed outline-none",
    focusRing,
    "overflow-visible",
    props.collapsed
      ? "size-10 self-start justify-center p-0"
      : cx(
          "w-full min-w-0 justify-start px-3",
          size === "sm" ? "h-8" : size === "lg" ? "h-[52px]" : "h-10",
        ),
    props.variant === "outline" &&
      !props.isActive &&
      cx("bg-yan-card", props.border !== false && "border-2 border-yan-border"),
    props.isActive
      ? `text-yan-${color}-foreground`
      : `text-yan-ink hover:text-yan-${color}-foreground active:text-yan-${color}-foreground`,
    props.class,
    props.className,
  );
}

export function SidebarMenuButton(props: SidebarMenuButtonProps) {
  const state = useInternalSidebar();
  const panel = panelState();
  const row = RowContext();
  const level = SidebarMenuLevel();
  const [own, rest] = split(props, [
    "size",
    "variant",
    "color",
    "isActive",
    "class",
    "className",
    "style",
    "children",
    "icon",
    "label",
    "tooltip",
    "href",
    "openWith",
    "onOpen",
    "onPress",
    "onClick",
    "aria-label",
    "accessibilityLabel",
    "intensity",
    "fx",
    "fxPreset",
    "sfx",
    "border",
    "closeOnSelect",
    "ref",
    "hoverStyle",
    "activeStyle",
    "onLayout",
    "onMouseEnter",
    "onMouseLeave",
    "onMouseMove",
    "onMouseUp",
    "onPressDown",
    "onPressUp",
  ]);
  const anchor = createAnchor(own.ref);
  const destructive = () => own.variant === "destructive";
  const color = (): YanColor => (destructive() ? "coral" : (own.color ?? state.color));
  const effects = () => resolveSidebarFx(level?.effects() ?? panel.effects(), own);
  const mode = () => effects().intensity;
  const isActive = () => own.isActive === true;
  const collapsed = () => panel.collapsed();
  const size = () => own.size ?? "default";
  const extras = () => (row?.accessory("action") ?? 0) + (row?.accessory("badge") ?? 0);
  const padding = () => (extras() > 0 ? extras() + 16 : 12);
  let rect: FxRect | undefined;
  let pointer: FxPoint | undefined;
  let pointerTimer: ReturnType<typeof setTimeout> | undefined;
  const item: GuideItem = {
    anchor,
    selected: isActive,
    disabled: () => rest.disabled === true,
    color,
    intensity: mode,
  };
  const unregister = level?.register(item);
  const highlighted = () => mode() !== "off" && level?.active() === item;
  const standalone = () => !level && mode() !== "off";

  effect(() => {
    // Getters are tracked without writing signals inside the effect.
    isActive();
    color();
    mode();
    rest.disabled;
    collapsed();
    level?.invalidate();
  });

  const baseClass = () =>
    cx(
      sidebarMenuButtonVariants({
        size: size(),
        variant: own.variant,
        color: color(),
        collapsed: collapsed(),
        border: own.border ?? panel.border(),
        isActive: highlighted() || (standalone() && isActive()),
      }),
      // Shared candy is behind the row. Keep the row transparent when it
      // is traveling here; the selected route keeps a quiet fallback accent.
      highlighted() && "bg-transparent border-transparent",
      isActive() &&
        !highlighted() &&
        !standalone() &&
        cx(level?.active() === undefined && "bg-yan-accent", `text-yan-${color()}-edge`),
      mode() === "off" &&
        cx(
          isActive() ? "bg-yan-accent text-yan-ink" : "hover:bg-yan-accent active:bg-yan-accent",
          destructive() && "text-yan-coral-edge hover:bg-yan-coral/15 active:bg-yan-coral/15",
        ),
      destructive() && !highlighted() && !isActive() && "text-yan-coral-edge",
      canAnimate(mode()) && "transition-[padding,color] duration-150 motion-reduce:transition-none",
      own.class,
      own.className,
    );
  const baseStyle = (): ViewProps["style"] => [
    collapsed()
      ? { marginLeft: Math.max(0, (state.iconWidth - 60) / 2) }
      : { paddingLeft: 12 + (highlighted() ? 6 : 0), paddingRight: padding() },
    own.style,
  ];

  const name = () => {
    const explicit = own.accessibilityLabel ?? own["aria-label"];
    if (explicit) return explicit;
    const tooltip = own.tooltip;
    return typeof tooltip === "string" ? tooltip : undefined;
  };

  function hint() {
    const tooltip = own.tooltip;
    if (!tooltip) return undefined;
    const config: NativeTooltipProps =
      typeof tooltip === "string" ? { children: tooltip } : tooltip;
    const [options, other] = split(config, [
      "children",
      "disabled",
      "placement",
      "offset",
      "delay",
      "class",
      "style",
    ]);
    return (
      <NativeTooltip
        {...other}
        disabled={!collapsed() || panel.mobile() || options.disabled === true}
        placement={options.placement ?? (panel.side() === "left" ? "right" : "left")}
        offset={options.offset ?? 10}
        delay={options.delay ?? 350}
        class={cx(
          "rounded-[14px] border-2 border-yan-border bg-yan-card px-3 py-1.5",
          options.class,
        )}
        style={options.style}
      >
        {labelChildren(options.children, "text-sm font-bold text-yan-ink")}
      </NativeTooltip>
    );
  }

  const textClass = () =>
    cx(
      size() === "sm" ? "text-xs" : "text-sm",
      "font-extrabold truncate",
      highlighted() || (standalone() && isActive())
        ? `text-yan-${color()}-foreground`
        : cx(
            destructive() || (isActive() && mode() !== "off")
              ? `text-yan-${color()}-edge`
              : "text-yan-ink",
            standalone() &&
              `group-hover:text-yan-${color()}-foreground group-active:text-yan-${color()}-foreground`,
          ),
    );

  function rowContent() {
    const icon = own.icon;
    if (icon != null) {
      return (
        <>
          <View class="size-5 shrink-0 items-center justify-center pointer-events-none">
            {icon}
          </View>
          <If when={!collapsed()}>
            <View
              class="flex-1 min-w-0 flex-row items-center gap-2 overflow-hidden pointer-events-none"
              style={panel.contentStyle()}
            >
              {labelChildren(own.label ?? own.children, textClass())}
            </View>
          </If>
        </>
      );
    }

    // Legacy JSX children are never squeezed into a 20-point viewport.
    // An icon-first children array keeps only its first child in the rail;
    // explicit icon/label props avoid constructing unused native children.
    return (
      <>
        <If when={!collapsed()}>
          <View
            class="flex-1 min-w-0 flex-row items-center gap-2 pointer-events-none overflow-hidden"
            style={panel.contentStyle()}
          >
            {labelChildren(own.label ?? own.children, textClass())}
          </View>
        </If>
        <If when={collapsed()}>
          {() => {
            const content = own.label ?? own.children;
            const first = Array.isArray(content) ? content[0] : content;
            if (typeof first === "string" || typeof first === "number") {
              return (
                <Text class={cx(textClass(), "text-center")}>
                  {String(first).slice(0, 1).toUpperCase()}
                </Text>
              );
            }
            // Only an explicitly separate first child is safe to keep.
            // Arbitrary single JSX content can be a wide nested View.
            if (Array.isArray(content)) return first ?? null;
            return (
              <Text class={cx(textClass(), "text-center")}>
                {(name() ?? "•").slice(0, 1).toUpperCase()}
              </Text>
            );
          }}
        </If>
      </>
    );
  }

  function body() {
    return (
      <>
        <If when={standalone()}>
          {/* Compatibility for a button used without a SidebarMenu. */}
          <View
            accessible={false}
            class={cx(
              "absolute inset-0 pointer-events-none",
              isActive()
                ? "opacity-100"
                : "opacity-0 group-hover:opacity-100 group-active:opacity-100",
            )}
          >
            <MenuCandy color={color()} />
          </View>
        </If>
        <View
          class={cx(
            "flex-row items-center min-w-0 gap-2 pointer-events-none overflow-hidden",
            collapsed() ? "w-5 justify-center" : "flex-1",
            textClass(),
          )}
          style={{
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            flexGrow: collapsed() ? 0 : 1,
            flexShrink: collapsed() ? 0 : 1,
          }}
        >
          {rowContent()}
        </View>
      </>
    );
  }

  let disposed = false;
  let measureVersion = 0;
  cleanup(() => {
    disposed = true;
    measureVersion++;
    clearPointer();
    unregister?.();
  });

  async function measure() {
    const version = ++measureVersion;
    try {
      const hit = await anchor.rect();
      if (!disposed && version === measureVersion && hit) rect = hit;
    } catch {
      /* Native view may have detached. */
    }
  }

  function clearPointer() {
    pointer = undefined;
    if (pointerTimer !== undefined) clearTimeout(pointerTimer);
    pointerTimer = undefined;
  }
  function expirePointer() {
    if (pointerTimer !== undefined) clearTimeout(pointerTimer);
    // onPress can be dispatched just after onMouseUp. Never keep a
    // cancelled release around for the next keyboard activation.
    pointerTimer = setTimeout(clearPointer, 120);
  }

  const onMouseUp: NonNullable<ViewProps["onMouseUp"]> = (event) => {
    if (!rest.disabled && event.button === "left") {
      pointer = sidebarPointer(event, true);
      expirePointer();
    }
    own.onMouseUp?.(event);
  };

  function playPick(
    point: FxPoint,
    settings: ResolvedSidebarFx,
    tint: YanColor,
    isDestructive: boolean,
  ) {
    if (!canAnimate(settings.intensity) || settings.fx === false) return;
    if (
      isDestructive &&
      settings.fxPreset === "dropdown" &&
      settings.fx === undefined &&
      typeof settings.sfx !== "string"
    ) {
      if (settings.intensity === "kawaii") puff(point, { count: 3, size: 9, color: "--yan-fx-1" });
      return;
    }
    const options = sidebarBurstOptions(settings, tint, isDestructive);
    if (options) burst(point, options);
  }

  function activate(...args: Parameters<NonNullable<NativeButtonProps["onPress"]>>) {
    if (disposed || rest.disabled) {
      clearPointer();
      return;
    }
    const origin = sidebarPointer((args as readonly unknown[])[0]) ?? pointer;
    clearPointer();
    const settings = effects();
    if (canAnimate(settings.intensity) && settings.fx !== false) {
      const tint = color();
      const isDestructive = destructive();
      const play = (point: FxPoint) => playPick(point, settings, tint, isDestructive);
      // pagePosition is ALREADY in root coordinates: do not subtract the
      // local position or add the old DropdownMenu leading-edge offset.
      if (origin) play(origin);
      else if (rect) play({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
      else void anchor.at((hit) => play({ x: hit.x + hit.width / 2, y: hit.y + hit.height / 2 }));
    }
    (own.onPress ?? own.onClick)?.(...args);
    if (panel.mobile() && own.closeOnSelect !== false) state.setOpenMobile(false);
  }

  const onLayout: NonNullable<ViewProps["onLayout"]> = (event) => {
    row?.setHeight(event.bounds.size.height);
    void measure();
    level?.invalidate();
    own.onLayout?.(event);
  };

  const onMouseEnter: NonNullable<ViewProps["onMouseEnter"]> = (event) => {
    if (!rest.disabled) {
      void measure();
      level?.show(item);
    }
    own.onMouseEnter?.(event);
  };
  const onMouseMove: NonNullable<ViewProps["onMouseMove"]> = (event) => {
    if (!rest.disabled) level?.show(item);
    own.onMouseMove?.(event);
  };
  const onMouseLeave: NonNullable<ViewProps["onMouseLeave"]> = (event) => {
    clearPointer();
    level?.hide(item);
    own.onMouseLeave?.(event);
  };

  // Link and Button are genuine native elements, not a web anchor or a
  // manually simulated role. Internal paths go through the caller's onOpen.
  return () =>
    own.href !== undefined ? (
      <NativeLink
        {...rest}
        role={rest.role ?? undefined}
        ref={anchor.ref}
        href={own.href}
        openWith={own.openWith ?? "system"}
        current={isActive()}
        onOpen={own.onOpen}
        onPress={activate}
        onLayout={onLayout}
        onMouseEnter={onMouseEnter}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        onMouseUp={onMouseUp}
        accessibilityLabel={name()}
        // tooltip={hint()}
        class={baseClass()}
        style={baseStyle()}
        hoverStyle={own.hoverStyle}
        activeStyle={own.activeStyle}
      >
        {body()}
      </NativeLink>
    ) : (
      <NativeButton
        {...rest}
        ref={anchor.ref}
        onPress={activate}
        onLayout={onLayout}
        onMouseEnter={onMouseEnter}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        onPressDown={own.onPressDown}
        onPressUp={own.onPressUp}
        onMouseUp={onMouseUp}
        accessibilityLabel={name()}
        // tooltip={hint()}
        class={baseClass()}
        style={baseStyle()}
        hoverStyle={own.hoverStyle}
        activeStyle={own.activeStyle}
      >
        {body()}
      </NativeButton>
    );
}

export interface SidebarMenuActionProps extends SidebarActionProps {
  showOnHover?: boolean;
}

export function SidebarMenuAction(props: SidebarMenuActionProps) {
  const panel = panelState();
  const row = RowContext();
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "showOnHover",
    "onClick",
    "onPress",
    "accessibilityLabel",
    "aria-label",
    "children",
  ]);
  const unregister = row?.register("action", 24);
  if (unregister) cleanup(unregister);

  return (
    <If when={!panel.collapsed()}>
      <NativeButton
        {...rest}
        accessibilityLabel={own.accessibilityLabel ?? own["aria-label"]}
        class={cx(
          "absolute z-10 size-6 items-center justify-center rounded-full cursor-pointer",
          "text-yan-muted-foreground hover:bg-yan-card hover:text-yan-ink active:scale-95",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          focusRing,
          own.showOnHover &&
            !panel.mobile() &&
            "opacity-0 group-hover:opacity-100 focus:opacity-100",
          own.class,
          own.className,
        )}
        style={[
          { top: Math.max(0, ((row?.height() ?? rowHeights.default) - 24) / 2), right: 5 },
          own.style,
        ]}
        onPress={(...args) => (own.onPress ?? own.onClick)?.(...args)}
      >
        <View class="items-center justify-center" style={panel.contentStyle()}>
          {labelChildren(own.children, "text-xs font-bold text-yan-ink")}
        </View>
      </NativeButton>
    </If>
  );
}

export interface SidebarMenuBadgeProps extends Omit<SidebarViewProps, "color"> {
  color?: BadgeColor;
}

export function SidebarMenuBadge(props: SidebarMenuBadgeProps) {
  const panel = panelState();
  const row = RowContext();
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "color",
    "children",
    "onLayout",
  ]);
  const unregister = row?.register("badge", 24);
  if (unregister) cleanup(unregister);

  return (
    <If when={!panel.collapsed()}>
      <View
        {...rest}
        class={cx(
          "absolute h-5 min-w-5 px-1.5 z-10 pointer-events-none flex-row items-center justify-center rounded-full border-2 border-white dark:border-white/25",
          own.class,
          own.className,
        )}
        style={[
          {
            top: Math.max(0, ((row?.height() ?? rowHeights.default) - 20) / 2),
            right: (row?.accessory("action") ?? 0) + 6,
            backgroundColor: token(`yan-${own.color ?? "lemon"}`),
          },
          own.style,
          panel.contentStyle(),
        ]}
        onLayout={(event) => {
          row?.measure("badge", event.bounds.size.width);
          own.onLayout?.(event);
        }}
      >
        {labelChildren(
          own.children,
          `text-xs font-extrabold text-yan-${own.color ?? "lemon"}-foreground`,
        )}
      </View>
    </If>
  );
}

export interface SidebarMenuSkeletonProps extends SidebarViewProps {
  showIcon?: boolean;
}
export function SidebarMenuSkeleton(props: SidebarMenuSkeletonProps) {
  const panel = panelState();
  const state = useInternalSidebar();
  const [own, rest] = split(props, ["showIcon", "class", "className"]);
  const width = 50 + Math.floor(Math.random() * 40);

  return (
    <View
      {...rest}
      class={cx(
        "h-10 flex-row items-center gap-2 rounded-[16px] px-3",
        panel.collapsed() && "justify-center px-0",
        own.class,
        own.className,
      )}
    >
      <If when={own.showIcon || panel.collapsed()}>
        <Skeleton intensity={state.intensity} class="size-5 rounded-[7px] shrink-0" />
      </If>
      <If when={!panel.collapsed()}>
        <View class="flex-1 min-w-0" style={panel.contentStyle()}>
          <Skeleton
            intensity={state.intensity}
            class="h-4 rounded-full"
            style={{ width: `${width}%` }}
          />
        </View>
      </If>
    </View>
  );
}

export function SidebarMenuSub(props: SidebarMenuProps) {
  const panel = panelState();
  return (
    <If when={!panel.collapsed()}>
      <RowContext.Provider value={null}>
        <View style={panel.contentStyle()}>
          <SidebarMenuSurface
            view={props}
            classes={cx(
              "flex-col gap-1 min-w-0 ml-[18px] mt-1 pl-2 py-1",
              panel.border() && "border-l-2 border-yan-border",
            )}
          />
        </View>
      </RowContext.Provider>
    </If>
  );
}

export function SidebarMenuSubItem(props: SidebarViewProps) {
  return slot(props, "relative flex-col min-w-0 w-full");
}

export interface SidebarMenuSubButtonProps extends Omit<SidebarMenuButtonProps, "size"> {
  size?: "sm" | "md";
}

export function SidebarMenuSubButton(props: SidebarMenuSubButtonProps) {
  const panel = panelState();
  const [own, rest] = split(props, ["size", "class", "className", "children"]);
  return (
    <If when={!panel.collapsed()}>
      <SidebarMenuButton
        {...rest}
        size="sm"
        class={cx(own.size === "sm" ? "text-xs h-7" : "text-sm h-8", own.class, own.className)}
      >
        {own.children}
      </SidebarMenuButton>
    </If>
  );
}
