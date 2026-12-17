// Native adaptation of the Yan badge by Meoki.
// https://github.com/meokisama/yan

import {
  cleanup,
  createAnimatedValue,
  effect,
  type JSX,
  reduceMotion,
  split,
  Text,
  token,
  View,
  type ViewProps,
} from "nsh";

import { cx } from "~/components/yan/shared";

export type BadgeColor = "sakura" | "lavender" | "mint" | "sky" | "lemon" | "peach";

export type BadgeVariant = "default" | "outline";

export interface BadgeVariantProps {
  color?: BadgeColor;
  variant?: BadgeVariant;
  class?: string;
  className?: string;
}

export interface BadgeProps
  extends Omit<ViewProps, "color" | "children" | "class" | "className" | "variant" | "render">,
    BadgeVariantProps {
  children?: JSX.Element;
  /** Show a little twinkling dot before the label. */
  dot?: boolean;
  /**
   * Native alternative to the web's Radix Slot/asChild: render a custom root
   * using the badge's prepared class, style, children and native View props.
   */
  render?: (props: ViewProps) => JSX.Element;
}

const palette = {
  sakura: {
    solid: "bg-yan-sakura text-yan-sakura-foreground",
    outline: "border-yan-sakura dark:border-yan-sakura",
    fill: "yan-sakura",
    edge: "yan-sakura-edge",
    ink: "yan-sakura-foreground",
  },
  lavender: {
    solid: "bg-yan-lavender text-yan-lavender-foreground",
    outline: "border-yan-lavender dark:border-yan-lavender",
    fill: "yan-lavender",
    edge: "yan-lavender-edge",
    ink: "yan-lavender-foreground",
  },
  mint: {
    solid: "bg-yan-mint text-yan-mint-foreground",
    outline: "border-yan-mint dark:border-yan-mint",
    fill: "yan-mint",
    edge: "yan-mint-edge",
    ink: "yan-mint-foreground",
  },
  sky: {
    solid: "bg-yan-sky text-yan-sky-foreground",
    outline: "border-yan-sky dark:border-yan-sky",
    fill: "yan-sky",
    edge: "yan-sky-edge",
    ink: "yan-sky-foreground",
  },
  lemon: {
    solid: "bg-yan-lemon text-yan-lemon-foreground",
    outline: "border-yan-lemon dark:border-yan-lemon",
    fill: "yan-lemon",
    edge: "yan-lemon-edge",
    ink: "yan-lemon-foreground",
  },
  peach: {
    solid: "bg-yan-peach text-yan-peach-foreground",
    outline: "border-yan-peach dark:border-yan-peach",
    fill: "yan-peach",
    edge: "yan-peach-edge",
    ink: "yan-peach-foreground",
  },
} as const;

const colorOf = (props: BadgeVariantProps) => props.color ?? "sakura";
const variantOf = (props: BadgeVariantProps) => props.variant ?? "default";

export function badgeVariants(props: BadgeVariantProps = {}) {
  const color = palette[colorOf(props)];
  const outline = variantOf(props) === "outline";

  return cx(
    "self-start flex-row shrink-0 items-center justify-center gap-1",
    "rounded-full border-2 px-2.5 py-0.5",
    "text-xs font-extrabold tracking-wide whitespace-nowrap overflow-visible",
    outline
      ? cx("bg-yan-card text-yan-ink", color.outline)
      : cx("border-white dark:border-white/25", color.solid),
    props.class,
    props.className,
  );
}

/** Native layered shadow matching the original badge's two shadows. */
export function badgeStyle(props: BadgeVariantProps = {}): ViewProps["style"] {
  const color = palette[colorOf(props)];
  const edge = token(variantOf(props) === "outline" ? color.fill : color.edge);

  return {
    boxShadow: [
      { x: 0, y: 2, color: edge },
      {
        x: 0,
        y: 4,
        blur: 8,
        spread: -2,
        color: `color-mix(in srgb, ${String(edge)} 45%, transparent)`,
      },
    ],
  };
}

function BadgeDot(props: { color: BadgeColor; variant: BadgeVariant }) {
  const opacity = createAnimatedValue(1);
  const scale = createAnimatedValue(1);

  effect(() => {
    if (reduceMotion()) {
      opacity.set(1);
      scale.set(1);
      return;
    }

    void opacity.keyframes([0.55, 1, 0.55], {
      duration: 1600,
      easing: "easeInOut",
      iterations: "infinite",
    });

    void scale.keyframes([0.85, 1.2, 0.85], {
      duration: 1600,
      easing: "easeInOut",
      iterations: "infinite",
    });
  });

  cleanup(() => {
    void opacity.stop();
    void scale.stop();
  });

  return (
    <View
      accessible={false}
      class="size-1.5 shrink-0 rounded-full pointer-events-none"
      style={{
        backgroundColor: token(props.variant === "outline" ? "yan-ink" : palette[props.color].ink),
        opacity,
        scale,
      }}
    />
  );
}

// Unlike HTML spans, a native View does not render bare strings.
// Wrap text children while leaving icons and other native elements intact.
function labelChildren(children: JSX.Element | undefined): JSX.Element {
  if (typeof children === "string" || typeof children === "number") {
    return <Text class="text-xs font-extrabold tracking-wide whitespace-nowrap">{children}</Text>;
  }

  if (Array.isArray(children)) {
    return children.map((child) => labelChildren(child as JSX.Element));
  }

  return children ?? null;
}

export function Badge(props: BadgeProps) {
  const [own, rest] = split(props, [
    "color",
    "variant",
    "dot",
    "class",
    "className",
    "style",
    "children",
    "render",
  ]);

  const classes = () => badgeVariants(own);
  const style = () => [badgeStyle(own), own.style];

  const content = () => (
    <>
      <If when={own.dot}>
        <BadgeDot color={colorOf(own)} variant={variantOf(own)} />
      </If>
      {labelChildren(own.children)}
    </>
  );

  return () => {
    if (own.render) {
      return own.render({
        ...rest,
        class: classes(),
        style: style(),
        children: content(),
      });
    }

    return (
      <View {...rest} class={classes()} style={style()}>
        {content()}
      </View>
    );
  };
}
