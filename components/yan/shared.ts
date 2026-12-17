import { createMotion, reduceMotion, signal, token, type ViewStyle } from "nsh";

export type YanColor = "sakura" | "lavender" | "mint" | "sky" | "lemon" | "peach" | "coral";
export type YanIntensity = "kawaii" | "subtle" | "off";

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2";
export const popup =
  "rounded-2xl border border-border bg-card text-foreground shadow-[0_6px_18px_0_#641d5521]";
export const field =
  "border-2 border-input bg-card text-sm font-semibold text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-4 focus:ring-ring/20 disabled:opacity-50";
export const cx = (...parts: (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(" ");

export function bubble(color: YanColor, depth = 6): ViewStyle {
  const edge = token(`yan-${color}-edge`);
  return {
    borderColor: token(`yan-${color}`),
    boxShadow: [
      { x: 0, y: depth, color: edge },
      { x: 0, y: 24, blur: 40, spread: -16, color: edge },
    ],
  };
}

export function candySurface(color: YanColor, depth: number): ViewStyle {
  const face = token(`yan-${color}`);
  const edge = token(`yan-${color}-edge`);
  return {
    backgroundColor: face,
    backgroundImage: `linear-gradient(180deg, color-mix(in oklch, ${face} 76%, white), ${face} 55%, color-mix(in oklch, ${face} 84%, ${edge}))`,
    boxShadow: [
      { x: 0, y: 1.5, inset: true, color: "#ffffffcc" },
      { x: 0, y: -7, blur: 8, spread: -6, inset: true, color: edge },
      { x: 0, y: depth, color: edge },
      { x: 0, y: depth * 2.8, blur: depth * 3.4, spread: -depth * 1.9, color: edge },
    ],
  };
}

// Only undefined means uncontrolled. A cleared select may deliberately hold null.
export function controllable<T>(read: () => T | undefined, initial: T) {
  const local = signal(initial);
  return {
    value: () => {
      const current = read();
      return current === undefined ? local() : current;
    },
    set: (next: T) => {
      if (read() === undefined) local.set(next);
    },
  };
}

export function motionAllowed(intensity?: YanIntensity) {
  return intensity !== "off" && !reduceMotion();
}

export function createPop(intensity: () => YanIntensity | undefined) {
  const motion = createMotion();
  return {
    style: motion.style,
    play() {
      const level = intensity();
      if (!motionAllowed(level)) return;
      const small = level === "subtle";
      motion.play({
        keyframes: { scale: small ? [0.97, 1.03, 1] : [0.84, 1.11, 0.98, 1] },
        duration: small ? 170 : 300,
        easing: "easeOut",
      });
    },
  };
}
