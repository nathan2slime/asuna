import { cleanup, context, type JSX, signal, split, Text, token, View, type ViewProps } from "nsh";

import { Avatar as BaseAvatar } from "nsh/base";
import { cx } from "~/components/yan/shared";
import {
  createAnchor,
  emote as popEmote,
  prefersReducedMotion,
  type YanIntensity,
} from "~/components/yan/yan-fx";

/* -------------------------------------------------------------------------- */
/* Variants                                                                   */
/* -------------------------------------------------------------------------- */

export type AvatarColor = "sakura" | "lavender" | "mint" | "sky" | "lemon" | "peach";

export type AvatarSize = "sm" | "default" | "lg";

const COLORS = {
  sakura: {
    class: "bg-yan-sakura",
    base: "yan-sakura",
    edge: "yan-sakura-edge",
    fallback: "#f5b4d2",
    fallbackEdge: "#d780a9",
  },
  lavender: {
    class: "bg-yan-lavender",
    base: "yan-lavender",
    edge: "yan-lavender-edge",
    fallback: "#d9c4f4",
    fallbackEdge: "#ad8dd6",
  },
  mint: {
    class: "bg-yan-mint",
    base: "yan-mint",
    edge: "yan-mint-edge",
    fallback: "#bcebd6",
    fallbackEdge: "#79ba9f",
  },
  sky: {
    class: "bg-yan-sky",
    base: "yan-sky",
    edge: "yan-sky-edge",
    fallback: "#b9def6",
    fallbackEdge: "#7faed6",
  },
  lemon: {
    class: "bg-yan-lemon",
    base: "yan-lemon",
    edge: "yan-lemon-edge",
    fallback: "#f7e5a6",
    fallbackEdge: "#d8b85e",
  },
  peach: {
    class: "bg-yan-peach",
    base: "yan-peach",
    edge: "yan-peach-edge",
    fallback: "#ffd4bb",
    fallbackEdge: "#da9e7e",
  },
} as const;

const SIZES = {
  sm: { root: "size-8 text-xs", text: "text-xs" },
  default: { root: "size-11 text-base", text: "text-base" },
  lg: { root: "size-16 text-2xl", text: "text-2xl" },
} as const;

const INK = "oklch(0.3 0.08 335)";

function themeColor(name: string, fallback: string) {
  try {
    const value = token(name as Parameters<typeof token>[0]);
    if (typeof value === "string" && value.trim()) return value;
  } catch {
    // Allow the component to render if a custom token is missing.
  }
  return fallback;
}

/** Native equivalent of the original CVA variants. */
export function avatarVariants(
  options: {
    color?: AvatarColor | null;
    size?: AvatarSize | null;
    class?: string;
    className?: string;
  } = {},
) {
  const color = options.color ?? "sakura";
  const size = options.size ?? "default";

  return cx(
    "relative shrink-0 rounded-full overflow-visible",
    "border-[3px] border-white dark:border-white/30",
    COLORS[color].class,
    SIZES[size].root,
    options.class,
    options.className,
  );
}

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

type NativeAvatarProps = Parameters<typeof BaseAvatar>[0];

type AvatarStatusEvent = Parameters<NonNullable<NativeAvatarProps["onStatusChange"]>>[0];

export type AvatarProps = Omit<
  NativeAvatarProps,
  "children" | "ref" | "onMouseEnter" | "onMouseLeave" | "color" | "size"
> &
  Pick<ViewProps, "ref" | "onMouseEnter" | "onMouseLeave"> & {
    color?: AvatarColor;
    size?: AvatarSize;
    emote?: string;
    intensity?: YanIntensity;
    children?: JSX.Element;
  };

export interface AvatarImageProps {
  src?: NativeAvatarProps["src"];
  alt?: string;
  class?: NativeAvatarProps["imageClass"];
  style?: NativeAvatarProps["imageStyle"];
  onLoadingStatusChange?: (status: AvatarStatusEvent["status"]) => void;
}

export interface AvatarFallbackProps {
  delayMs?: number;
  class?: NativeAvatarProps["fallbackClass"];
  style?: NativeAvatarProps["fallbackStyle"];
  children?: JSX.Element;
}

export interface AvatarGroupProps extends ViewProps {
  intensity?: YanIntensity;
}

/* -------------------------------------------------------------------------- */
/* Parts                                                                      */
/* -------------------------------------------------------------------------- */

interface Parts {
  setImage: (props?: AvatarImageProps) => void;
  image: () => AvatarImageProps | undefined;
  setFallback: (props?: AvatarFallbackProps) => void;
  fallback: () => AvatarFallbackProps | undefined;
}

const AvatarParts = context<Parts | null>(null);
const AvatarGroupIntensity = context<(() => YanIntensity) | null>(null);

function useAvatar() {
  const parts = AvatarParts();
  if (!parts) throw new Error("Avatar parts require an Avatar");
  return parts;
}

/**
 * Register the picture with nsh/base, which owns loading and error state.
 * Defer registration until the child is inside its Avatar provider.
 */
export function AvatarImage(props: AvatarImageProps) {
  return () => {
    const parts = useAvatar();
    parts.setImage(props);
    cleanup(() => {
      if (parts.image() === props) parts.setImage();
    });
    return null;
  };
}

/** Displayed by the native Avatar only when the picture is unavailable. */
export function AvatarFallback(props: AvatarFallbackProps) {
  return () => {
    const parts = useAvatar();
    parts.setFallback(props);
    cleanup(() => {
      if (parts.fallback() === props) parts.setFallback();
    });
    return null;
  };
}

/* -------------------------------------------------------------------------- */
/* Avatar                                                                     */
/* -------------------------------------------------------------------------- */

export function Avatar(props: AvatarProps) {
  const [p, rest] = split(props, [
    "color",
    "size",
    "emote",
    "intensity",
    "class",
    "style",
    "ref",
    "onMouseEnter",
    "onMouseLeave",
    "children",
    "src",
    "fallback",
    "fallbackClass",
    "fallbackStyle",
    "fallbackDelay",
    "imageClass",
    "imageStyle",
    "accessibilityLabel",
    "onStatusChange",
  ]);

  const group = AvatarGroupIntensity();

  const color = () => p.color ?? "sakura";
  const size = () => p.size ?? "default";
  const intensity = () => p.intensity ?? "kawaii";
  const rim = () => themeColor(COLORS[color()].base, COLORS[color()].fallback);
  const edge = () => themeColor(COLORS[color()].edge, COLORS[color()].fallbackEdge);

  const image = signal<AvatarImageProps | undefined>(undefined);
  const fallback = signal<AvatarFallbackProps | undefined>(undefined);

  const parts: Parts = {
    image,
    fallback,
    setImage: (next) => image.set(next),
    setFallback: (next) => fallback.set(next),
  };

  const hovered = signal(false);
  const anchor = createAnchor(p.ref);
  let hoverGeneration = 0;
  cleanup(() => {
    hoverGeneration++;
  });

  const groupMotion = () => !!group && group() !== "off" && !prefersReducedMotion();

  function fallbackContent() {
    const content = fallback()?.children ?? p.fallback;
    if (typeof content === "string") {
      return (
        <Text
          class={cx("font-black uppercase select-none", SIZES[size()].text)}
          style={{ color: INK }}
        >
          {content.toUpperCase()}
        </Text>
      );
    }

    // If omitted, leave the native Avatar's automatic initials enabled.
    return content;
  }

  return (
    <AvatarParts.Provider value={parts}>
      {/* Outer ring and shadow remain visible while the picture is clipped. */}
      <View
        ref={anchor.ref}
        class={avatarVariants({ color: color(), size: size(), class: p.class })}
        style={[
          {
            boxShadow: [
              { x: 0, y: 3, color: edge() },
              { x: 0, y: 8, blur: 12, spread: -4, color: edge() },
            ],

            zIndex: group && hovered() ? 10 : 0,
            translate: [0, groupMotion() && hovered() ? -6 : 0],
            transitionProperty: groupMotion() ? "transform" : "none",
            transitionDuration: 300,
            transitionTimingFunction: "cubic-bezier(.34,1.7,.5,1)",
          },
          p.style,
        ]}
        onMouseEnter={(event) => {
          if (hovered()) return;
          hovered.set(true);
          const generation = ++hoverGeneration;

          p.onMouseEnter?.(event);

          if (!p.emote || intensity() === "off" || prefersReducedMotion()) return;

          anchor.at((r) => {
            if (
              generation === hoverGeneration &&
              hovered() &&
              p.emote &&
              intensity() !== "off" &&
              !prefersReducedMotion()
            ) {
              popEmote(r, p.emote);
            }
          });
        }}
        onMouseLeave={(event) => {
          hoverGeneration++;
          hovered.set(false);
          p.onMouseLeave?.(event);
        }}
      >
        <BaseAvatar
          {...rest}
          class="size-full rounded-full overflow-hidden"
          src={image()?.src ?? p.src}
          accessibilityLabel={p.accessibilityLabel ?? image()?.alt}
          imageClass={cx(
            "size-full rounded-full object-cover",
            COLORS[color()].class,
            p.imageClass,
            image()?.class,
          )}
          imageStyle={[p.imageStyle, image()?.style]}
          fallbackDelay={fallback()?.delayMs ?? p.fallbackDelay ?? 0}
          fallbackClass={cx(
            "size-full items-center justify-center rounded-full font-black uppercase select-none text-[oklch(0.3_0.08_335)]",
            SIZES[size()].text,
            p.fallbackClass,
            fallback()?.class,
          )}
          fallbackStyle={[
            {
              backgroundColor: rim(),
              backgroundImage: "linear-gradient(180deg, #ffffff73 0%, #ffffff00 60%)",
            },
            p.fallbackStyle,
            fallback()?.style,
          ]}
          fallback={fallbackContent()}
          onStatusChange={(event) => {
            p.onStatusChange?.(event);
            image()?.onLoadingStatusChange?.(event.status);
          }}
        >
          {/* The named parts register configuration and produce no views.
              Other children can be used as native overlays (presence badges). */}
          {p.children}
        </BaseAvatar>
      </View>
    </AvatarParts.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Avatar Group                                                               */
/* -------------------------------------------------------------------------- */

export function AvatarGroup(props: AvatarGroupProps) {
  const [p, rest] = split(props, ["intensity", "class", "children"]);

  return (
    <AvatarGroupIntensity.Provider value={() => p.intensity ?? "kawaii"}>
      <View {...rest} class={cx("flex-row items-center -space-x-3 overflow-visible", p.class)}>
        {p.children}
      </View>
    </AvatarGroupIntensity.Provider>
  );
}
