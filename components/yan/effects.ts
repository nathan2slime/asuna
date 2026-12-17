import { createMotion, effect, type MotionSpec } from "nsh";
import { motionAllowed, type YanColor, type YanIntensity } from "~/components/yan/shared";
import type { BurstOptions } from "~/components/yan/yan-fx";

export interface FxProps {
  intensity?: YanIntensity;
  fx?: BurstOptions;
}

export const palette: Record<YanColor, string[]> = {
  sakura: ["--yan-fx-1", "--yan-fx-4", "--yan-fx-2"],
  lavender: ["--yan-fx-2", "--yan-fx-5", "--yan-fx-1"],
  mint: ["--yan-fx-3", "--yan-fx-5", "--yan-fx-4"],
  sky: ["--yan-fx-5", "--yan-fx-2", "--yan-fx-4"],
  lemon: ["--yan-fx-4", "--yan-fx-1", "--yan-fx-3"],
  peach: ["--yan-fx-1", "--yan-fx-4"],
  coral: ["--yan-fx-1", "--yan-fx-4"],
};

export const jelly: MotionSpec = {
  duration: 400,
  easing: "easeOut",
  keyframes: [
    { offset: 0, opacity: 0, scaleX: 0.5, scaleY: 0.5 },
    { offset: 0.5, opacity: 1, scaleX: 1.08, scaleY: 0.92 },
    { offset: 0.72, opacity: 1, scaleX: 0.97, scaleY: 1.04 },
    { offset: 1, opacity: 1, scaleX: 1, scaleY: 1 },
  ],
};
export const fade: MotionSpec = {
  duration: 150,
  keyframes: { opacity: [0, 1] },
  easing: "easeOut",
};
export const plop: MotionSpec = {
  duration: 420,
  easing: "easeOut",
  keyframes: [
    { offset: 0, opacity: 0, scaleX: 0, scaleY: 0 },
    { offset: 0.45, opacity: 1, scaleX: 1.3, scaleY: 0.7 },
    { offset: 0.7, opacity: 1, scaleX: 0.88, scaleY: 1.14 },
    { offset: 1, opacity: 1, scaleX: 1, scaleY: 1 },
  ],
};

export function animateWhen(
  active: () => boolean,
  level: () => YanIntensity | undefined,
  spec: MotionSpec = jelly,
  subtle: MotionSpec | null = fade,
) {
  const motion = createMotion();
  effect(() => {
    const intensity = level();
    const animation = intensity === "subtle" ? subtle : spec;
    if (active() && animation && motionAllowed(intensity)) motion.play(animation);
    else motion.reset();
  });
  return motion.style;
}
