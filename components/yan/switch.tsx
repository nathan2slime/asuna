// Native adaptation of the Yan mochi switch by Meoki.
// https://github.com/meokisama/yan

import {
  Canvas,
  cleanup,
  createAnimatedValue,
  Easing,
  effect,
  signal,
  split,
  token,
  View,
} from "nsh";
import { Switch as BaseSwitch } from "nsh/base";

import { cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  createAnchor,
  emote,
  prefersReducedMotion,
  puff,
} from "~/components/yan/yan-fx";

type NativeSwitchProps = Parameters<typeof BaseSwitch>[0];

export interface SwitchProps extends Omit<NativeSwitchProps, "thumb"> {
  /** Initial value when checked is not controlled. */
  defaultChecked?: boolean;
  /** Radix-compatible callback, alongside the native onChange event. */
  onCheckedChange?: (checked: boolean) => void;
  /** How much moe. Defaults to kawaii. */
  intensity?: YanIntensity;
  /** Fine-tune the splash when the mochi lands. */
  fx?: BurstOptions;
  /** Optional web-compatible alias for the track class. */
  className?: string;
}

const TRACK_WIDTH = 56;
const TRACK_HEIGHT = 32;
const INSET = 4;

export function Switch(props: SwitchProps) {
  const [own, rest] = split(props, [
    "checked",
    "defaultChecked",
    "onCheckedChange",
    "onChange",
    "intensity",
    "fx",
    "class",
    "className",
    "trackClass",
    "trackStyle",
    "thumbClass",
    "thumbStyle",
    "children",
  ]);

  const local = signal(own.defaultChecked ?? false);
  const checked = () => own.checked ?? local();
  const mode = () => own.intensity ?? "kawaii";
  const animated = () => mode() !== "off" && motionAllowed(mode()) && !prefersReducedMotion();

  const size = signal({ width: TRACK_WIDTH, height: TRACK_HEIGHT });
  const thumbSize = () => Math.max(0, Math.min(size().width, size().height) - INSET * 2);
  const travelDistance = () => Math.max(0, size().width - thumbSize() - INSET * 2);

  // All moving values live on the native UI thread.
  const initial = checked() ? 1 : 0;
  const travel = createAnimatedValue(initial);
  const reveal = createAnimatedValue(initial);
  const wake = createAnimatedValue(initial);
  const squashX = createAnimatedValue(1);
  const squashY = createAnimatedValue(1);

  const asleepAlpha = wake.mul(-1).add(1);
  const blushAlpha = wake.mul(0.7);

  // Measure the stationary surface, not the rapidly moving/squashed mochi.
  const anchor = createAnchor();
  let previous = checked();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let disposed = false;

  function cancelLanding() {
    generation++;
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function snap(next: boolean) {
    const target = next ? 1 : 0;
    travel.set(target);
    reveal.set(target);
    wake.set(target);
    squashX.set(1);
    squashY.set(1);
  }

  // Watch the actual value so controlled updates animate as well.
  // An initially checked switch stays at rest.
  effect(() => {
    const next = checked();
    const intensity = mode();
    const allow = animated();
    const disabled = rest.disabled;
    const changed = next !== previous;
    previous = next;

    if (!allow || disabled) {
      snap(next);
      cancelLanding();
      return;
    }

    if (!changed) return;

    const target = next ? 1 : 0;

    void travel.timing(target, {
      duration: 200,
      easing: Easing.bezier(0.5, 0, 0.2, 1),
    });
    void reveal.timing(target, { duration: 500, easing: "easeOut" });
    void wake.timing(target, { duration: 200, easing: "easeOut" });

    if (intensity === "kawaii") {
      void squashX.keyframes(
        [
          { offset: 0, value: 1 },
          { offset: 0.3, value: 1.75 },
          { offset: 0.58, value: 0.78 },
          { offset: 0.8, value: 1.08 },
          { offset: 1, value: 1 },
        ],
        { duration: 430, easing: "easeOut" },
      );

      void squashY.keyframes(
        [
          { offset: 0, value: 1 },
          { offset: 0.3, value: 0.72 },
          { offset: 0.58, value: 1.2 },
          { offset: 0.8, value: 0.94 },
          { offset: 1, value: 1 },
        ],
        { duration: 430, easing: "easeOut" },
      );
    } else {
      void squashX.keyframes([1, 1.2, 1], { duration: 240, easing: "easeOut" });
      void squashY.keyframes([1, 0.9, 1], { duration: 240, easing: "easeOut" });
    }
  });

  cleanup(() => {
    disposed = true;
    cancelLanding();
    void travel.stop();
    void reveal.stop();
    void wake.stop();
    void squashX.stop();
    void squashY.stop();
  });

  function land(next: boolean) {
    cancelLanding();
    if (disposed || rest.disabled || !animated()) return;

    const intensity = mode();
    const kawaii = intensity === "kawaii";
    const options = own.fx;
    const request = generation;

    timer = setTimeout(
      () => {
        timer = undefined;
        if (
          disposed ||
          request !== generation ||
          checked() !== next ||
          rest.disabled ||
          !animated()
        )
          return;

        void anchor.at((track) => {
          if (
            disposed ||
            request !== generation ||
            checked() !== next ||
            rest.disabled ||
            !animated()
          )
            return;

          const d = Math.max(0, Math.min(track.width, track.height) - INSET * 2);
          const x = track.x + (next ? track.width - INSET - d : INSET);
          const y = track.y + (track.height - d) / 2;
          const r = { x, y, width: d, height: d };

          const wall = {
            x: next ? r.x + r.width + 3 : r.x - 3,
            y: r.y + r.height / 2,
          };

          if (!kawaii) {
            if (next) {
              burst(wall, {
                shapes: ["sparkle"],
                count: 4,
                power: 0.4,
                size: 6,
                ...options,
              });
            }
            return;
          }

          burst(wall, {
            shapes: next ? ["heart", "dot", "sparkle"] : ["dot", "bubble"],
            count: next ? 8 : 5,
            power: 0.55,
            size: 8,
            angle: next ? 0 : Math.PI,
            spread: 2,
            colors: next ? ["--yan-fx-1", "--yan-fx-4"] : ["--yan-fx-2", "--yan-fx-5"],
            ...options,
          });

          puff(
            { x: wall.x, y: r.y + r.height },
            {
              count: 2,
              size: 8,
              angle: next ? -0.5 : -Math.PI + 0.5,
              spread: 0.8,
            },
          );

          emote(r, next ? "！" : "Zzz", {
            side: next ? "right" : "left",
            color: next ? "--yan-fx-ink" : "--yan-fx-2",
          });
        });
      },
      kawaii ? 190 : 120,
    );
  }

  return (
    <BaseSwitch
      {...rest}
      checked={checked()}
      class={cx(
        "group flex-row items-center gap-2 self-start cursor-pointer",
        "disabled:cursor-not-allowed disabled:opacity-50",
        own.class,
      )}
      trackClass={cx(
        "relative h-8 w-14 shrink-0 items-center justify-center rounded-full overflow-visible",
        "group-focus-visible:ring-4 group-focus-visible:ring-yan-ring/50",
        own.trackClass,
        own.className,
      )}
      trackStyle={[
        {
          backgroundColor: token("yan-muted"),
          boxShadow: [
            { x: 0, y: 2, blur: 5, inset: true, color: "#00000024" },
            { x: 0, y: 0, spread: 2, inset: true, color: token("yan-border") },
          ],
        },
        own.trackStyle,
      ]}
      // Use the full-size native thumb slot as a visual layer. The custom
      // mochi moves inside it, allowing the circular fill to stay behind it.
      thumbClass="relative w-full h-full shrink-0 overflow-visible"
      thumb={
        <View
          ref={anchor.ref}
          accessible={false}
          class="relative w-full h-full overflow-visible pointer-events-none"
          onLayout={(event) => {
            const { width, height } = event.bounds.size;
            const old = size();
            if (width > 0 && height > 0 && (width !== old.width || height !== old.height)) {
              size.set({ width, height });
            }
          }}
        >
          <Canvas
            accessible={false}
            class="absolute inset-0 pointer-events-none"
            draw={(ctx, { width, height }) => {
              if (width <= 0 || height <= 0) return;

              const corner = Math.min(width, height) / 2;
              const originX = height / 2;
              const originY = height / 2;
              const reach = Math.hypot(Math.max(originX, width - originX), originY) + 1;
              const sakura = String(token("yan-sakura"));
              const edge = String(token("yan-sakura-edge"));

              ctx.save();

              // The rounded track masks the circular color reveal.
              ctx.beginPath();
              ctx.roundRect(0, 0, width, height, corner);
              ctx.clip();

              // Animated CanvasNumber: NSH animates this radius natively.
              ctx.beginPath();
              ctx.arc(originX, originY, reveal.mul(reach), 0, Math.PI * 2);
              ctx.clip();

              ctx.fillStyle = sakura;
              ctx.fillRect(0, 0, width, height);

              const shade = ctx.createLinearGradient(0, 0, 0, height * 0.45);
              shade.addColorStop(0, edge);
              shade.addColorStop(1, sakura);
              ctx.fillStyle = shade;
              ctx.fillRect(0, 0, width, height * 0.45);

              ctx.beginPath();
              ctx.roundRect(0, 0, width, height, corner);
              ctx.strokeStyle = edge;
              ctx.lineWidth = 4;
              ctx.stroke();

              ctx.restore();
            }}
          />

          <View
            accessible={false}
            class={cx(
              "absolute items-center justify-center rounded-full bg-white pointer-events-none",
              own.thumbClass,
            )}
            style={[
              {
                boxShadow: [
                  { x: 0, y: -2, inset: true, color: "#0000000f" },
                  { x: 0, y: 2, color: "#0000001f" },
                  { x: 0, y: 3, blur: 6, color: "#00000029" },
                ],
              },
              own.thumbStyle,
              {
                left: INSET,
                top: (size().height - thumbSize()) / 2,
                width: thumbSize(),
                height: thumbSize(),
                translate: [travel.mul(travelDistance()), 0],
                scale: [squashX, squashY],
              },
            ]}
          >
            <Canvas
              accessible={false}
              class="size-5 pointer-events-none"
              draw={(ctx, { width, height }) => {
                ctx.save();
                ctx.scale(width / 24, height / 24);

                // Sleeping face: close the eyes with two soft curves.
                ctx.globalAlpha = asleepAlpha;
                ctx.strokeStyle = "#9a7b92";
                ctx.lineWidth = 1.8;
                ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(6.5, 12.5);
                ctx.quadraticCurveTo(8.25, 14.1, 10, 12.5);
                ctx.moveTo(14, 12.5);
                ctx.quadraticCurveTo(15.75, 14.1, 17.5, 12.5);
                ctx.stroke();

                // Awake face: rosy cheeks, glossy eyes and a tiny mochi smile.
                ctx.globalAlpha = blushAlpha;
                ctx.fillStyle = "#ff9cc9";
                for (const x of [5.4, 18.6]) {
                  ctx.beginPath();
                  ctx.ellipse(x, 14.6, 2.2, 1.3, 0, 0, Math.PI * 2);
                  ctx.fill();
                }

                ctx.globalAlpha = wake;
                ctx.fillStyle = "#451c3d";
                for (const x of [8.3, 15.7]) {
                  ctx.beginPath();
                  ctx.ellipse(x, 11.4, 1.5, 2, 0, 0, Math.PI * 2);
                  ctx.fill();
                }

                ctx.fillStyle = "#ffffff";
                for (const x of [8.8, 16.2]) {
                  ctx.beginPath();
                  ctx.arc(x, 10.7, 0.6, 0, Math.PI * 2);
                  ctx.fill();
                }

                ctx.strokeStyle = "#451c3d";
                ctx.lineWidth = 1.1;
                ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(10.2, 14.6);
                ctx.quadraticCurveTo(11.1, 15.9, 12, 14.6);
                ctx.quadraticCurveTo(12.9, 15.9, 13.8, 14.6);
                ctx.stroke();

                ctx.restore();
              }}
            />
          </View>
        </View>
      }
      onChange={(event) => {
        if (rest.disabled) return;

        const next = event.checked;
        const changed = next !== checked();

        if (own.checked === undefined) local.set(next);
        own.onCheckedChange?.(next);
        own.onChange?.(event);

        if (changed) land(next);
      }}
    >
      {own.children}
    </BaseSwitch>
  );
}
