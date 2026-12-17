import { createAnimatedValue, signal, type TimingConfig, View } from "nsh";
import {
  candySurface,
  motionAllowed,
  type YanColor,
  type YanIntensity,
} from "~/components/yan/shared";
import { createAnchor, type FxRect } from "~/components/yan/yan-fx";

// Two independently timed edges stretch the candy in the direction of movement.
export function createGlide(level: () => YanIntensity | undefined) {
  const anchor = createAnchor();
  const tint = signal<YanColor>("sakura");
  const visible = signal(false);
  const left = createAnimatedValue(0);
  const right = createAnimatedValue(0);
  const top = createAnimatedValue(0);
  const bottom = createAnimatedValue(0);
  let previous: FxRect | undefined;
  let revision = 0;
  const lead: TimingConfig = { duration: 140, easing: [0.3, 0.9, 0.3, 1] };
  const trail: TimingConfig = { duration: 300, delay: 40, easing: [0.34, 1.6, 0.5, 1] };
  const gentle: TimingConfig = { duration: 150, easing: "easeOut" };
  function hide() {
    revision++;
    visible.set(false);
    previous = undefined;
  }
  async function move(rect: FxRect, color: YanColor) {
    const request = ++revision;
    const origin = await anchor.rect();
    if (!origin || request !== revision) return;
    const { width, height } = rect;
    const x = rect.x - origin.x,
      y = rect.y - origin.y;
    const subtle = level() === "subtle";
    if (previous && motionAllowed(level())) {
      const dx = x - previous.x,
        dy = y - previous.y;
      if (!dx && !dy && width === previous.width && height === previous.height && color === tint())
        return;
      left.timing(x, subtle ? gentle : dx > 0 ? trail : lead);
      right.timing(x + width, subtle ? gentle : dx > 0 ? lead : trail);
      top.timing(y, subtle ? gentle : dy > 0 ? trail : lead);
      bottom.timing(y + height, subtle ? gentle : dy > 0 ? lead : trail);
    } else {
      left.set(x);
      right.set(x + width);
      top.set(y);
      bottom.set(y + height);
    }
    previous = { x, y, width, height };
    tint.set(color);
    visible.set(true);
  }
  return {
    move,
    hide,
    anchor,
    tint,
    visible,
    transform: [
      { translateX: left.add(right).mul(0.5).sub(60) },
      { translateY: top.add(bottom).mul(0.5).sub(18) },
      { scaleX: right.sub(left).mul(1 / 120) },
      { scaleY: bottom.sub(top).mul(1 / 36) },
    ],
  };
}

export function Glide(props: { glide: ReturnType<typeof createGlide> }) {
  const glide = props.glide;
  return (
    <View
      ref={glide.anchor.ref}
      class="absolute left-0 top-0 pointer-events-none"
      accessible={false}
    >
      <View
        testID="yan-glide"
        class="absolute top-0 left-0 rounded-full w-[120px] h-9"
        style={{
          ...candySurface(glide.tint(), 3),
          opacity: glide.visible() ? 1 : 0,
          transform: glide.transform,
        }}
      >
        <View
          class="absolute top-[2px] left-[9%] right-[9%] h-[36%] rounded-full"
          style={{ backgroundImage: "linear-gradient(180deg, #ffffffc7, #ffffff00)" }}
        />
      </View>
    </View>
  );
}
