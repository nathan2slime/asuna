import { Image, reduceMotion, split, Text, type TextProps, View } from "nsh";
import { animateWhen } from "~/components/yan/effects";
import { fieldFor } from "~/components/yan/field-focus";
import { cx, type YanIntensity } from "~/components/yan/shared";

/* -------------------------------------------------------------------------- */
/* Assets                                                                     */
/* -------------------------------------------------------------------------- */

const REQUIRED_STAR = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
    <path
      fill="#FFFFFF"
      d="M8 1c.6 3.6 1.4 5.4 6 7-4.6 1.6-5.4 3.4-6 7-.6-3.6-1.4-5.4-6-7 4.6-1.6 5.4-3.4 6-7Z"
    />
  </svg>`,
)}`;

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export interface LabelProps extends TextProps {
  htmlFor?: string;
  required?: boolean;
  focused?: boolean;
  intensity?: YanIntensity;
}

/* -------------------------------------------------------------------------- */
/* Label                                                                      */
/* -------------------------------------------------------------------------- */

export function Label(props: LabelProps) {
  const [p, rest] = split(props, [
    "htmlFor",
    "onPress",
    "class",
    "required",
    "focused",
    "intensity",
    "children",
    "style",
    "disabled",
  ]);

  const intensity = () => p.intensity ?? "kawaii";

  const kawaii = () => intensity() === "kawaii";

  const motion = () => kawaii() && !reduceMotion();

  const focused = () => p.focused ?? fieldFor(p.htmlFor)?.focused() ?? false;

  const active = () => intensity() !== "off" && !p.disabled && focused();

  /* ------------------------------------------------------------------------ */
  /* Animations                                                               */
  /* ------------------------------------------------------------------------ */

  const hop = animateWhen(
    active,
    () => (motion() ? "kawaii" : "off"),
    {
      duration: 380,
      easing: "easeOut",
      keyframes: {
        translateY: [0, -5, 1, 0],
      },
    },
    null,
  );

  /* ------------------------------------------------------------------------ */
  /* Render                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <View
      disabled={p.disabled}
      style={hop}
      class={cx(
        "self-start flex-row items-center gap-1.5",
        "select-none",
        p.htmlFor && "cursor-pointer",
        p.disabled && "opacity-50 cursor-not-allowed",
      )}
      onPress={
        p.htmlFor
          ? (e) => {
              fieldFor(p.htmlFor)?.focus();
              p.onPress?.(e);
            }
          : p.onPress
      }
    >
      <Text
        {...rest}
        disabled={p.disabled}
        style={p.style}
        class={cx(
          "text-sm font-extrabold leading-none",
          "text-foreground select-none",

          // Sakura underline
          "decoration-yan-sakura decoration-wavy",
          "decoration-2 underline-offset-4",

          // Focus color
          active() && "text-yan-sakura-edge dark:text-yan-sakura",

          // Color transition
          intensity() !== "off" && "transition-colors duration-200",

          // Kawaii underline
          active() && kawaii() && "underline",

          p.class,
        )}
      >
        {p.children}
      </Text>

      {p.required && (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          class="size-3 shrink-0 items-center justify-center"
          style={{
            rotate: motion() && active() ? 180 : 0,
            scale: motion() && active() ? 1.4 : 1,

            transitionProperty: motion() ? "transform" : "none",

            transitionDuration: 500,

            transitionTimingFunction: "cubic-bezier(.34,1.7,.5,1)",
          }}
        >
          <Image
            src={REQUIRED_STAR}
            class={cx("size-3", "tint-yan-sakura-edge dark:tint-yan-sakura")}
            style={{
              animationName: motion() ? "pulse" : "none",
              animationDuration: 1800,
              animationTimingFunction: "ease-in-out",
              animationIterationCount: "infinite",
            }}
          />
        </View>
      )}
    </View>
  );
}
