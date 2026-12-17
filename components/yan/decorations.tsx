import { Canvas, token, type ViewProps } from "nsh";
import { animateWhen } from "~/components/yan/effects";
import { cx, type YanColor, type YanIntensity } from "~/components/yan/shared";

type DecorationProps = Pick<ViewProps, "class" | "style" | "testID"> & {
  color?: YanColor;
  intensity?: YanIntensity;
};
export type EarsKind = "neko" | "kitsune" | "kuma";
export interface EarsProps extends DecorationProps {
  kind?: EarsKind;
  twitch?: "hover" | "mount";
}

export interface TailProps extends DecorationProps {
  size?: "sm" | "md";
  ink?: boolean;
}

export function Tail(props: TailProps) {
  const wag = animateWhen(
    () => true,
    () => props.intensity,
    {
      duration: 1600,
      iterations: "infinite",
      easing: "easeInOut",
      keyframes: { rotate: [-9, 9, -9] },
    },
    null,
  );
  return (
    <Canvas
      accessible={false}
      testID={props.testID ?? "yan-tail"}
      class={cx(
        "absolute pointer-events-none",
        props.size === "sm" ? "w-7 h-[25px]" : "w-[52px] h-[46px]",
        props.class,
      )}
      style={[{ transformOrigin: "0% 78.5%" }, wag, props.style]}
      draw={(ctx, { width, height }) => {
        ctx.scale(width / 640, height / 560);
        ctx.lineCap = "round";
        const color = props.color ?? "sakura";
        for (const [paint, offset, thick] of [
          [props.ink ? token("yan-ink") : token(`yan-${color}-edge`), 18, 112],
          [props.ink ? token("yan-ink") : token(`yan-${color}`), 0, 108],
          ["#ffffffaa", -27, 21],
        ] as const) {
          ctx.save();
          ctx.translate(0, offset);
          ctx.strokeStyle = paint;
          ctx.lineWidth = thick;
          ctx.beginPath();
          ctx.moveTo(0, 447);
          ctx.bezierCurveTo(120, 470, 330, 450, 430, 310);
          ctx.bezierCurveTo(500, 210, 470, 70, 350, 70);
          ctx.bezierCurveTo(290, 70, 260, 110, 270, 150);
          ctx.stroke();
          ctx.restore();
        }
      }}
    />
  );
}

export function HeartMark(props: { intensity?: YanIntensity }) {
  const pop = animateWhen(
    () => true,
    () => props.intensity,
    { duration: 400, keyframes: { scale: [1, 0.78, 1.16, 1] }, easing: "easeOut" },
  );
  return (
    <Canvas
      class="size-3.5 pointer-events-none"
      accessible={false}
      style={pop}
      draw={(ctx, { width }) => {
        ctx.scale(width / 16, width / 16);
        ctx.fillStyle = token("yan-ink");
        ctx.beginPath();
        ctx.moveTo(8, 14.2);
        ctx.bezierCurveTo(2.2, 10.3, 1, 7.4, 1, 5.2);
        ctx.bezierCurveTo(1, 1.3, 6, 0.8, 8, 4.3);
        ctx.bezierCurveTo(10, 0.8, 15, 1.3, 15, 5.2);
        ctx.bezierCurveTo(15, 7.4, 13.8, 10.3, 8, 14.2);
        ctx.fill();
      }}
    />
  );
}

// A little face shared by the switch and text fields.
export function MochiFace(props: { awake: boolean; happy?: boolean }) {
  return (
    <Canvas
      accessible={false}
      class="w-5 h-3 pointer-events-none"
      draw={(ctx) => {
        ctx.strokeStyle = token("yan-ink");
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        for (const x of [5, 15]) {
          ctx.beginPath();
          if (props.awake) {
            ctx.moveTo(x, 4);
            ctx.lineTo(x, 6);
          } else {
            ctx.moveTo(x - 1.4, 6);
            ctx.lineTo(x + 1.4, 6);
          }
          ctx.stroke();
          ctx.fillStyle = token("yan-sakura");
          ctx.beginPath();
          ctx.ellipse(x < 10 ? 3 : 17, 8, 2, 1.1, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(8.5, 7);
        ctx.quadraticCurveTo(10, props.happy ? 10 : 8, 11.5, 7);
        ctx.stroke();
      }}
    />
  );
}
