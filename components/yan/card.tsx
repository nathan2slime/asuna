import {
  Canvas,
  cleanup,
  context,
  createMotion,
  effect,
  signal,
  split,
  Text,
  type TextProps,
  token,
  View,
  type ViewProps,
} from "nsh";

import { ChildAction } from "~/components/yan/button";
import {
  createEarsMotion,
  EAR_HEADROOM,
  Ears,
  type EarsColor,
  type EarsKind,
  type EarsProps,
} from "~/components/yan/ears";
import { cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  burstFromEvent,
  createAnchor,
  impact,
  prefersReducedMotion,
} from "~/components/yan/yan-fx";

export type CardColor = EarsColor;

const colors = {
  sakura: "--yan-fx-1",
  lavender: "--yan-fx-2",
  mint: "--yan-fx-3",
  sky: "--yan-fx-5",
  lemon: "--yan-fx-4",
  peach: "--yan-fx-1",
} as const;

export interface CardProps extends Omit<ViewProps, "color"> {
  color?: CardColor;
  /** Delegate activation to a child that consumes Button's ChildAction context. */
  asChild?: boolean;
  interactive?: boolean;
  intensity?: YanIntensity;
  fx?: BurstOptions;
  /** Direct alternative to <CardEars />; both use the shared ear renderer. */
  ears?: EarsKind | CardEarsProps;
  /** Set false when the parent already provides room for shadows and ears. */
  reserveSpace?: boolean;
  /** Style the rounded candy surface independently of the layout container. */
  surfaceClass?: string;
  surfaceStyle?: ViewProps["style"];
}

export type CardEarsProps = Omit<
  EarsProps,
  "twitch" | "controller" | "surfaceTop" | "surfaceInset"
>;

interface CardState {
  register: (props: CardEarsProps) => () => void;
}
const CurrentCard = context<CardState | null>(null);

/**
 * Register the ears with the card so their artwork can be painted behind its
 * surface, independently of where this part appears among the children.
 */
export function CardEars(props: CardEarsProps) {
  const card = CurrentCard();
  if (!card) throw new Error("CardEars requires a Card");
  cleanup(card.register(props));
  return null;
}

function CornerStar() {
  return (
    <Canvas
      class="size-6 pointer-events-none"
      accessible={false}
      draw={(ctx) => {
        ctx.beginPath();
        ctx.moveTo(12, 1.7);
        ctx.quadraticCurveTo(14.2, 9.4, 22.3, 12);
        ctx.quadraticCurveTo(14.2, 14.6, 12, 22.3);
        ctx.quadraticCurveTo(9.8, 14.6, 1.7, 12);
        ctx.quadraticCurveTo(9.8, 9.4, 12, 1.7);
        ctx.closePath();
        ctx.fillStyle = String(token("yan-lemon"));
        ctx.strokeStyle = String(token("yan-lemon-edge"));
        ctx.lineWidth = 1.5;
        ctx.lineJoin = "round";
        ctx.fill();
        ctx.stroke();
      }}
    />
  );
}

export function Card(props: CardProps) {
  const [p, rest] = split(props, [
    "class",
    "style",
    "ref",
    "color",
    "interactive",
    "intensity",
    "fx",
    "asChild",
    "children",
    "onPress",
    "onLayout",
    "onMouseEnter",
    "onMouseLeave",
    "onMouseMove",
    "onMouseUp",
    "onTouchStartCapture",
    "onTouchEndCapture",
    "onTouchCancelCapture",
    "onPressDown",
    "onPressUp",
    "ears",
    "reserveSpace",
    "surfaceClass",
    "surfaceStyle",
  ]);

  const color = () => p.color ?? "sakura";
  const rim = () => token(`yan-${color()}`);
  const edge = () => token(`yan-${color()}-edge`);
  const card = () => token("yan-card");
  const intensity = () => p.intensity ?? "kawaii";
  const animated = () =>
    !!p.interactive &&
    intensity() !== "off" &&
    motionAllowed(intensity()) &&
    !prefersReducedMotion();
  const kawaii = () => animated() && intensity() === "kawaii";
  const hovering = signal(false);
  const glare = signal({ x: 50, y: 0 });
  const registeredEars = signal<CardEarsProps | undefined>(undefined);
  const ears = (): CardEarsProps | undefined => {
    const registered = registeredEars();
    if (registered) return registered;
    const direct = p.ears;
    return typeof direct === "string" ? { kind: direct } : direct;
  };
  const reserve = () => p.reserveSpace !== false;
  const topSpace = () =>
    reserve()
      ? ears()
        ? EAR_HEADROOM + 4
        : p.interactive && intensity() === "kawaii"
          ? 20
          : 0
      : 0;
  const sideSpace = () => (reserve() ? 20 : 0);
  const bottomSpace = () => (reserve() ? 44 : 0);
  const surfaceHeight = signal(0);

  const state: CardState = {
    register(next) {
      registeredEars.set(next);
      return () => {
        if (registeredEars() === next) registeredEars.set(undefined);
      };
    },
  };
  const earsMotion = createEarsMotion({
    enabled: () => !!ears(),
    intensity: () => ears()?.intensity ?? intensity(),
    twitch: () => "hover",
  });

  const anchor = createAnchor(p.ref);
  const tilt = createMotion();
  const jelly = createMotion();
  const star = createMotion();
  star.scaleX.set(0);
  star.scaleY.set(0);

  let width = 0;
  let height = 0;
  let pressed = false;
  const clamp = (x: number) => Math.max(0, Math.min(1, x));

  function lift() {
    if (!animated()) return;
    void tilt.translateY.timing(pressed ? 2 : hovering() ? -4 : 0, { duration: 200 });
  }

  function enter() {
    hovering.set(true);
    earsMotion.hover(true);
    lift();
    if (kawaii())
      void star.play({
        duration: 300,
        easing: "easeOut",
        keyframes: { scaleX: [0, 1.2, 1], scaleY: [0, 1.2, 1] },
      });
  }

  function leave() {
    hovering.set(false);
    pressed = false;
    earsMotion.hover(false);
    earsMotion.release(false);
    lift();
    void tilt.rotateX.timing(0, { duration: 200 });
    void tilt.rotateY.timing(0, { duration: 200 });
    void star.scaleX.timing(0, { duration: 180 });
    void star.scaleY.timing(0, { duration: 180 });
  }

  function down() {
    pressed = true;
    lift();
  }

  function up() {
    pressed = false;
    lift();
  }

  type PressEvent = Parameters<NonNullable<ViewProps["onPress"]>>[0];

  function activate(event?: PressEvent) {
    if (event) p.onPress?.(event);
    earsMotion.release(true);
    if (!animated()) return;
    const full = kawaii();
    const fxColor = colors[color()];
    const options: BurstOptions = {
      shapes: full ? ["sparkle", "heart", "star"] : ["sparkle"],
      count: full ? 12 : 4,
      power: full ? 0.85 : 0.4,
      size: full ? 10 : 6,
      ring: full,
      colors: [fxColor, "--yan-fx-4"],
      ...p.fx,
    };

    if (event) burstFromEvent(event, options);
    else void anchor.at((rect) => burst(rect, options));

    if (full) {
      jelly.stop();
      void jelly.play({
        duration: 480,
        easing: "easeOut",
        keyframes: [
          { offset: 0, scaleX: 1, scaleY: 1 },
          { offset: 0.28, scaleX: 1.04, scaleY: 0.93 },
          { offset: 0.6, scaleX: 0.98, scaleY: 1.04 },
          { offset: 1, scaleX: 1, scaleY: 1 },
        ],
      });
      void anchor.at((rect) => impact(rect, { color: fxColor }));
    }
  }

  effect(() => {
    if (!animated()) {
      tilt.reset();
      jelly.reset();
      star.reset();
      star.scaleX.set(0);
      star.scaleY.set(0);
    }
  });

  cleanup(() => {
    tilt.stop();
    jelly.stop();
    star.stop();
  });

  return (
    <CurrentCard.Provider value={state}>
      {/* An untransformed layout envelope prevents the parent's clip region
          from cutting off ear tips, the corner star or the candy shadow. */}
      <View
        class={cx("relative min-w-0 overflow-visible", p.class)}
        style={[p.style, { overflow: "visible" }]}
      >
        <View
          class="relative min-w-0 overflow-visible"
          style={{
            paddingTop: topSpace(),
            paddingHorizontal: sideSpace(),
            paddingBottom: bottomSpace(),
            overflow: "visible",
            transformOrigin:
              surfaceHeight() > 0 ? ["50%", topSpace() + surfaceHeight() / 2] : "center",
            transform: [
              { perspective: 900 },
              { translateY: tilt.translateY },
              { rotateX: tilt.rotateX },
              { rotateY: tilt.rotateY },
              { scaleX: jelly.scaleX },
              { scaleY: jelly.scaleY },
            ],
          }}
        >
          {/* Real, positive-size native layer; it sits behind the opaque
              card, not inside a zero-height or rounded/clipped surface. */}
          <If when={ears()}>
            <Ears
              {...ears()}
              color={ears()?.color ?? color()}
              intensity={ears()?.intensity ?? intensity()}
              controller={earsMotion}
              twitch="hover"
              surfaceTop={topSpace()}
              surfaceInset={sideSpace()}
            />
          </If>

          {/* The actual card owns its background, shadow and hit target. */}
          <View
            {...rest}
            ref={anchor.ref}
            class={cx(
              "relative flex-col min-w-0 rounded-[36px] gap-5 py-6",
              "overflow-visible bg-yan-card text-yan-ink",
              p.interactive &&
                "cursor-pointer outline-none focus-visible:ring-4 focus-visible:ring-yan-ring/50",
              p.surfaceClass,
            )}
            style={[
              {
                overflow: "visible",
                backgroundColor: card(),
                backgroundImage: `linear-gradient(180deg, color-mix(in oklch, ${rim()} 20%, ${card()}), ${card()} 46%)`,
                boxShadow: [
                  { x: 0, y: 2, color: "#ffffff80", inset: true },
                  { x: 0, y: 0, spread: 2, color: rim(), inset: true },
                  { x: 0, y: 6, color: edge() },
                  { x: 0, y: 22, blur: 36, spread: -16, color: edge() },
                ],
              },
              p.surfaceStyle,
            ]}
            onLayout={(event) => {
              const b = event.bounds as unknown as {
                size?: { width: number; height: number };
                width?: number;
                height?: number;
              };
              width = b.size?.width ?? b.width ?? 0;
              height = b.size?.height ?? b.height ?? 0;
              surfaceHeight.set(height);
              p.onLayout?.(event);
            }}
            onMouseEnter={(event) => {
              p.onMouseEnter?.(event);
              enter();
            }}
            onMouseLeave={(event) => {
              p.onMouseLeave?.(event);
              leave();
            }}
            onMouseMove={(event) => {
              p.onMouseMove?.(event);
              if (!kawaii() || !width || !height) return;
              const x = clamp(event.position.x / width);
              const y = clamp(event.position.y / height);
              void tilt.rotateY.timing((x - 0.5) * 12, { duration: 200 });
              void tilt.rotateX.timing((0.5 - y) * 12, { duration: 200 });
              glare.set({ x: x * 100, y: y * 100 });
            }}
            onTouchStartCapture={(event) => {
              p.onTouchStartCapture?.(event);
              earsMotion.handlers.onTouchStartCapture?.(event);
              down();
            }}
            onTouchEndCapture={(event) => {
              p.onTouchEndCapture?.(event);
              earsMotion.handlers.onTouchEndCapture?.(event);
              up();
            }}
            onTouchCancelCapture={(event) => {
              p.onTouchCancelCapture?.(event);
              earsMotion.handlers.onTouchCancelCapture?.(event);
              up();
            }}
            onMouseUp={(event) => {
              p.onMouseUp?.(event);
              earsMotion.handlers.onMouseUp?.(event);
              if (event.button === "left") up();
            }}
            onPressDown={
              p.interactive && !p.asChild
                ? (event) => {
                    p.onPressDown?.(event);
                    earsMotion.press();
                    down();
                  }
                : p.onPressDown
            }
            onPressUp={
              p.interactive && !p.asChild
                ? (event) => {
                    p.onPressUp?.(event);
                    up();
                  }
                : p.onPressUp
            }
            onPress={p.asChild ? undefined : p.interactive ? activate : p.onPress}
          >
            {p.asChild ? (
              <ChildAction.Provider value={() => activate()}>{p.children}</ChildAction.Provider>
            ) : (
              p.children
            )}

            <If when={kawaii()}>
              <View
                class="absolute inset-0 rounded-[36px] pointer-events-none transition-opacity duration-300"
                accessible={false}
                style={{
                  opacity: hovering() ? 1 : 0,
                  backgroundImage: `radial-gradient(256px circle at ${glare().x}% ${glare().y}%, #ffffffb3, transparent 60%)`,
                  mixBlendMode: "soft-light",
                }}
              />
            </If>
          </View>

          {/* The star is a sibling of the rounded surface, so it cannot be
              clipped by its corners. It shares the card's full transform. */}
          <If when={kawaii()}>
            <View
              class="absolute pointer-events-none z-10"
              accessible={false}
              style={{
                top: topSpace() - 12,
                right: sideSpace() - 8,
                transform: [{ rotate: 12 }, { scaleX: star.scaleX }, { scaleY: star.scaleY }],
              }}
            >
              <CornerStar />
            </View>
          </If>
        </View>
      </View>
    </CurrentCard.Provider>
  );
}

export function CardHeader(props: ViewProps) {
  return (
    <View {...props} class={cx("gap-1.5 px-6", props.class)}>
      {props.children}
    </View>
  );
}

export function CardTitle(props: TextProps) {
  return (
    <Text {...props} class={cx("text-xl leading-tight font-black", props.class)}>
      {props.children}
    </Text>
  );
}

export function CardDescription(props: TextProps) {
  return (
    <Text {...props} class={cx("text-sm font-medium text-yan-muted-foreground", props.class)}>
      {props.children}
    </Text>
  );
}

export function CardContent(props: ViewProps) {
  return (
    <View {...props} class={cx("px-6", props.class)}>
      {props.children}
    </View>
  );
}

export function CardFooter(props: ViewProps) {
  return (
    <View {...props} class={cx("flex-row items-center gap-3 px-6", props.class)}>
      {props.children}
    </View>
  );
}
