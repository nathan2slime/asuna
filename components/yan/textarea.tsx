// Native adaptation of the Yan mochi textarea by Meoki.
// https://github.com/meokisama/yan

import {
  Canvas,
  cleanup,
  createAnimatedValue,
  Easing,
  effect,
  Path2D,
  signal,
  split,
  token,
  View,
  type ViewProps,
} from "nsh";
import { Input as BaseInput } from "nsh/base";

import { cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  burst,
  createAnchor,
  emote,
  prefersReducedMotion,
  puff,
} from "~/components/yan/yan-fx";

type NativeInputProps = Parameters<typeof BaseInput>[0];
type ChangeEvent = Parameters<NonNullable<NativeInputProps["onChange"]>>[0];
type CaretEvent = Parameters<NonNullable<NativeInputProps["onCaretMove"]>>[0];
type Mood = "asleep" | "awake" | "happy";
type EditKind = "delete" | "newline" | "insert";
type Point = { x: number; y: number };
type FieldBox = { x: number; y: number; width: number; height: number };

export interface TextareaProps extends Omit<NativeInputProps, "multiline"> {
  intensity?: YanIntensity;
  fx?: BurstOptions;
  className?: string;
  /** Native change event, not a DOM InputEvent. */
  onInput?: NativeInputProps["onChange"];
  /** Convenience callback in addition to the native onChange event. */
  onValueChange?: (value: string) => void;
  /** HTML spelling of the NSH readonly prop. */
  readOnly?: boolean;
  "aria-label"?: string;
  "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
  invalid?: boolean;

  /** Grow to fit wrapped text, then scroll if maxHeight is reached. */
  autoGrow?: boolean;
  minHeight?: number;
  maxHeight?: number;
  /** Minimum height calculated from approximately this many lines. */
  rows?: number;
  /** Combined vertical padding and borders, for autogrow. Defaults to 28pt. */
  contentInset?: number;

  /** Style the container separately from the real native input. */
  wrapperClass?: string;
  wrapperStyle?: ViewProps["style"];
}

const MOCHI_WIDTH = 48;
const MOCHI_HEIGHT = 30;
const MOCHI_RIGHT = 20;
const SLEEP_PEEK = MOCHI_HEIGHT * 0.58;
const AWAKE_PEEK = 3;
const MIN_HEIGHT = 96;
const CALM_MS = 900;
const THROTTLE_MS = 45;
const CARET_WAIT_MS = 28;
const INK = "#451c3d"; // oklch(0.3 0.08 335), on the white mochi

const BODY = new Path2D("M3 31C3 12 13 3 24 3s21 9 21 28Z");
const SLEEP_EYES = new Path2D("M15 17.4q3 2.6 6 0M27 17.4q3 2.6 6 0");
const HAPPY_EYES = new Path2D("M15 18.4q3-3.8 6 0M27 18.4q3-3.8 6 0");
const MOUTH = new Path2D("M21.5 21.6q1.25 1.7 2.5 0q1.25 1.7 2.5 0");

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

function finite(value: number | undefined, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

// NSH supplies the resulting text, not the web InputEvent.inputType.
// Compare the unchanged prefix and suffix to isolate the actual edit.
// Array.from keeps an emoji or supplementary CJK character together.
function editKind(before: string, after: string): EditKind | undefined {
  if (before === after) return;
  const a = Array.from(before);
  const b = Array.from(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;

  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const inserted = b.slice(start, endB).join("");
  if (!inserted && endA > start) return "delete";
  if (inserted === "\n" || inserted === "\r\n") return "newline";
  return "insert";
}

function desiredHeight(textHeight: number, minimum: number, maximum: number, inset: number) {
  return clamp(Math.ceil(Math.max(0, textHeight) + inset), minimum, maximum);
}

function watcherLeft(width: number) {
  return Math.max(0, width - MOCHI_RIGHT - MOCHI_WIDTH);
}

// Caret bounds are supplied by the native text editor, and already reflect
// scrolling, native fonts, wrapping, IME, bidi text and selection movement.
function caretPosition(event: CaretEvent, field: FieldBox) {
  const { origin, size } = event.bounds;
  const { origin: page } = event.pageBounds;

  const x = origin.x + size.width / 2;
  const y = origin.y;
  const left = Math.min(8, field.width / 2);
  const local = {
    x: field.width > 0 ? clamp(x, left, field.width - left) : x,
    y: field.height > 0 ? clamp(y, 0, Math.max(0, field.height - 8)) : y,
  };

  const point = {
    x: page.x - origin.x + local.x,
    y: page.y - origin.y + local.y,
  };

  if (![point.x, point.y, local.x, local.y].every(Number.isFinite)) return;
  return { point, local };
}

function watcherMotion() {
  return {
    peek: createAnimatedValue(SLEEP_PEEK),
    scaleX: createAnimatedValue(1),
    scaleY: createAnimatedValue(1),
    eyesX: createAnimatedValue(0),
    eyesY: createAnimatedValue(0),
    blink: createAnimatedValue(1),
  };
}

type WatcherMotion = ReturnType<typeof watcherMotion>;

function Watcher(props: {
  mood: Mood;
  motion: WatcherMotion;
  anchor: ReturnType<typeof createAnchor>;
  field: FieldBox;
}) {
  const m = props.motion;

  return (
    <View
      ref={props.anchor.ref}
      accessible={false}
      class="absolute pointer-events-none overflow-visible"
      style={{
        left: props.field.x + watcherLeft(props.field.width),
        top: props.field.y - MOCHI_HEIGHT,
        width: MOCHI_WIDTH,
        height: MOCHI_HEIGHT,
        translate: [0, m.peek],
        scale: [m.scaleX, m.scaleY],
      }}
    >
      <Canvas
        accessible={false}
        class="absolute inset-0 pointer-events-none"
        draw={(ctx, { width, height }) => {
          if (width <= 0 || height <= 0) return;
          const mood = props.mood;
          const sakura = String(token("yan-sakura"));
          const edge = String(token("yan-sakura-edge"));

          ctx.save();
          ctx.scale(width / MOCHI_WIDTH, height / MOCHI_HEIGHT);

          // The input paints over the lower half, just like the web original.
          ctx.fillStyle = "#ffffff";
          ctx.fill(BODY);
          ctx.strokeStyle = edge;
          ctx.lineWidth = 2;
          ctx.stroke(BODY);

          // Five sakura petals and the lemon-yellow center.
          ctx.fillStyle = sakura;
          ctx.strokeStyle = edge;
          ctx.lineWidth = 0.6;
          for (let i = 0; i < 5; i++) {
            const angle = (i * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(36 + Math.sin(angle) * 2.6, 7 - Math.cos(angle) * 2.6, 2.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.fillStyle = String(token("yan-lemon"));
          ctx.beginPath();
          ctx.arc(36, 7, 1.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Blush.
          ctx.save();
          ctx.globalAlpha = 0.75;
          ctx.fillStyle = sakura;
          for (const x of [12.5, 35.5]) {
            ctx.beginPath();
            ctx.ellipse(x, 22, 3.4, 2, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // Native animated translation tracks the actual caret.
          ctx.save();
          ctx.translate(m.eyesX, m.eyesY);
          if (mood === "awake") {
            ctx.translate(0, 17);
            ctx.scale(1, m.blink);
            ctx.translate(0, -17);
            for (const x of [18, 30]) {
              ctx.fillStyle = INK;
              ctx.beginPath();
              ctx.ellipse(x, 17, 2, 2.7, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = "#ffffff";
              ctx.beginPath();
              ctx.arc(x + 0.7, 16, 0.8, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            ctx.strokeStyle = INK;
            ctx.lineWidth = 1.7;
            ctx.lineCap = "round";
            ctx.stroke(mood === "happy" ? HAPPY_EYES : SLEEP_EYES);
          }
          ctx.restore();

          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.2;
          ctx.lineCap = "round";
          ctx.stroke(MOUTH);
          ctx.restore();
        }}
      />
    </View>
  );
}

export function Textarea(props: TextareaProps) {
  const [own, rest] = split(props, [
    "class",
    "className",
    "style",
    "intensity",
    "fx",
    "value",
    "defaultValue",
    "disabled",
    "readonly",
    "readOnly",
    "aria-label",
    "aria-invalid",
    "accessibilityLabel",
    "invalid",
    "autoGrow",
    "minHeight",
    "maxHeight",
    "rows",
    "contentInset",
    "wrapperClass",
    "wrapperStyle",
    "scrollbar",
    "onChange",
    "onInput",
    "onValueChange",
    "onFocus",
    "onBlur",
    "onCaretMove",
    "onContentSizeChange",
    "onLayout",
    "submitBehavior",
  ]);

  const mode = () => own.intensity ?? "kawaii";
  const kawaii = () => mode() === "kawaii";
  const animated = () => kawaii() && motionAllowed(mode()) && !prefersReducedMotion();
  const enabled = () => own.disabled !== true;
  const focused = signal(false);
  const happy = signal(false);
  const mood = (): Mood => (!enabled() || !focused() ? "asleep" : happy() ? "happy" : "awake");

  const invalid = () =>
    own.invalid === true ||
    (own["aria-invalid"] !== undefined &&
      own["aria-invalid"] !== false &&
      own["aria-invalid"] !== "false");

  const field = signal<FieldBox>({ x: 0, y: 0, width: 0, height: 0 });
  const textHeight = signal(0);
  const inset = () => Math.max(0, finite(own.contentInset, 28));
  const minimum = () =>
    Math.max(1, finite(own.minHeight, Math.max(MIN_HEIGHT, finite(own.rows, 0) * 20 + inset())));
  const maximum = () => Math.max(minimum(), finite(own.maxHeight, Infinity));
  const height = () =>
    own.autoGrow === false ? minimum() : desiredHeight(textHeight(), minimum(), maximum(), inset());

  const anchor = createAnchor();
  const motion = watcherMotion();
  let lastValue = own.value ?? own.defaultValue ?? "";
  let lastBurst = -Infinity;
  let caret: ReturnType<typeof caretPosition>;
  let disposed = false;
  let session = 0;
  let calm: ReturnType<typeof setTimeout> | undefined;
  let wake: ReturnType<typeof setTimeout> | undefined;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let pendingKind: EditKind | undefined;

  function cancelPending() {
    session++;
    if (calm !== undefined) clearTimeout(calm);
    if (wake !== undefined) clearTimeout(wake);
    if (pending !== undefined) clearTimeout(pending);
    calm = wake = pending = undefined;
    pendingKind = undefined;
    lastBurst = -Infinity;
    caret = undefined;
  }

  function canReact(id = session) {
    return !disposed && id === session && focused() && enabled() && kawaii();
  }

  function look(point: Point) {
    if (!canReact()) return;
    const bounds = field();
    if (bounds.width <= 0) return;
    const dx = clamp((point.x - watcherLeft(bounds.width) - MOCHI_WIDTH / 2) / 70, -2, 2);
    const dy = clamp((point.y - AWAKE_PEEK) / 40, -0.5, 1.8);

    if (animated()) {
      void motion.eyesX.timing(dx, { duration: 150, easing: "easeOut" });
      void motion.eyesY.timing(dy, { duration: 150, easing: "easeOut" });
    } else {
      motion.eyesX.set(dx);
      motion.eyesY.set(dy);
    }
  }

  function scheduleBurst(kind: EditKind) {
    if (!animated()) return;
    // The native change and caret events can arrive in either order.
    // Coalesce them briefly instead of bursting at the previous caret.
    if (pending !== undefined) {
      pendingKind = kind;
      return;
    }
    if (Date.now() - lastBurst < THROTTLE_MS) return;
    pendingKind = kind;
    const id = session;

    pending = setTimeout(() => {
      pending = undefined;
      const edit = pendingKind;
      pendingKind = undefined;
      if (!edit || !canReact(id) || !animated() || !caret) return;
      const point = caret.point;
      lastBurst = Date.now();

      if (edit === "delete") {
        puff(point, { count: 1, size: 6, power: 0.35, color: "--yan-fx-2" });
      } else {
        burst(point, {
          shapes: edit === "newline" ? ["heart"] : ["sparkle", "heart", "dot"],
          count: 2,
          power: 0.38,
          size: 7,
          angle: -Math.PI / 2,
          spread: 1.3,
          gravity: 300,
          ...own.fx,
        });
      }
    }, CARET_WAIT_MS);
  }

  function handleChange(event: ChangeEvent) {
    const before = own.value ?? lastValue;
    lastValue = event.value;
    const kind = editKind(before, event.value);

    own.onChange?.(event);
    own.onInput?.(event);
    own.onValueChange?.(event.value);

    if (!kind || !canReact()) return;
    happy.set(true);
    if (calm !== undefined) clearTimeout(calm);
    const id = session;
    calm = setTimeout(() => {
      calm = undefined;
      if (!disposed && id === session && focused()) happy.set(false);
    }, CALM_MS);

    scheduleBurst(kind);
  }

  function handleCaret(event: CaretEvent) {
    if (canReact()) {
      const next = caretPosition(event, field());
      if (next) {
        caret = next;
        look(next.local);
      }
    }
    own.onCaretMove?.(event);
  }

  function handleFocus(...args: Parameters<NonNullable<NativeInputProps["onFocus"]>>) {
    cancelPending();
    focused.set(true);
    happy.set(false);
    own.onFocus?.(...args);

    if (!canReact() || !animated()) return;
    const id = session;
    // Let the watcher peek out before measuring its native position.
    wake = setTimeout(() => {
      wake = undefined;
      if (!canReact(id) || !animated()) return;
      void anchor.at((rect) => {
        if (canReact(id) && animated()) emote(rect, "！", { size: 14 });
      });
    }, 125);
  }

  function handleBlur(...args: Parameters<NonNullable<NativeInputProps["onBlur"]>>) {
    cancelPending();
    focused.set(false);
    happy.set(false);
    motion.eyesX.set(0);
    motion.eyesY.set(0);
    own.onBlur?.(...args);
  }

  let previousMood: Mood = "asleep";
  let previousAnimation = false;
  effect(() => {
    const next = mood();
    const allow = animated();
    const show = kawaii();
    const enteredHappy = next === "happy" && previousMood !== "happy";
    const moved = next !== previousMood;
    const configChanged = allow !== previousAnimation;

    previousMood = next;
    previousAnimation = allow;

    if (!show || !allow) {
      motion.peek.set(next === "asleep" ? SLEEP_PEEK : AWAKE_PEEK);
      motion.scaleX.set(1);
      motion.scaleY.set(1);
      if (!show || next === "asleep") {
        motion.eyesX.set(0);
        motion.eyesY.set(0);
      }
      return;
    }

    if (moved || configChanged) {
      void motion.peek.timing(next === "asleep" ? SLEEP_PEEK : AWAKE_PEEK, {
        duration: 300,
        easing: Easing.bezier(0.34, 1.7, 0.5, 1),
      });
    }

    if (next === "asleep") {
      motion.scaleX.set(1);
      motion.scaleY.set(1);
      motion.eyesX.set(0);
      motion.eyesY.set(0);
    }

    if (enteredHappy) {
      void motion.scaleX.keyframes(
        [
          { offset: 0, value: 1 },
          { offset: 0.28, value: 1.12 },
          { offset: 0.6, value: 0.96 },
          { offset: 1, value: 1 },
        ],
        { duration: 420, easing: "easeOut" },
      );
      void motion.scaleY.keyframes(
        [
          { offset: 0, value: 1 },
          { offset: 0.28, value: 0.87 },
          { offset: 0.6, value: 1.08 },
          { offset: 1, value: 1 },
        ],
        { duration: 420, easing: "easeOut" },
      );
    }
  });

  effect(() => {
    const blink = animated() && mood() === "awake";
    if (!blink) {
      motion.blink.set(1);
      return;
    }
    void motion.blink.keyframes(
      [
        { offset: 0, value: 1 },
        { offset: 0.9, value: 1 },
        { offset: 0.93, value: 0.12 },
        { offset: 0.97, value: 1 },
        { offset: 1, value: 1 },
      ],
      { duration: 4000, easing: "linear", iterations: "infinite" },
    );
  });

  cleanup(() => {
    disposed = true;
    cancelPending();
    for (const node of Object.values(motion)) void node.stop();
  });

  return (
    <View
      class={cx("relative w-full min-w-0 overflow-visible", own.wrapperClass)}
      style={own.wrapperStyle}
    >
      {/* Keep the input mounted when intensity changes, preserving native
          focus, selection, the keyboard, composition, and undo history. */}
      <If when={kawaii() && field().width > 0}>
        <Watcher mood={mood()} motion={motion} anchor={anchor} field={field()} />
      </If>
      <BaseInput
        {...rest}
        multiline
        value={own.value}
        defaultValue={own.defaultValue}
        disabled={own.disabled}
        readonly={own.readonly ?? own.readOnly}
        accessibilityLabel={own.accessibilityLabel ?? own["aria-label"]}
        submitBehavior={own.submitBehavior ?? "newline"}
        scrollbar={
          own.scrollbar ?? {
            mode: "always",
            vertical: {
              class: "absolute inset-y-7 right-1 w-1.5 items-end",
              thumbClass: "w-1.5 rounded-full bg-yan-sakura",
            },
          }
        }
        class={cx(
          "relative min-h-24 w-full min-w-0 rounded-[36px] border-2 border-yan-input bg-yan-card",
          "px-4 py-3 text-base font-bold text-yan-ink outline-none",
          "placeholder:text-yan-muted-foreground/70 selection:bg-yan-sakura",
          "hover:border-yan-sakura focus:border-yan-sakura focus:ring-4 focus:ring-yan-ring/35",
          "disabled:cursor-not-allowed disabled:opacity-50",
          motionAllowed(mode()) &&
            mode() !== "off" &&
            "transition-colors duration-200 motion-reduce:transition-none",
          invalid() &&
            "border-yan-coral focus:border-yan-coral ring-4 ring-yan-coral/30 focus:ring-yan-coral/30",
          own.class,
          own.className,
        )}
        style={[
          {
            height: own.autoGrow === false ? undefined : height(),
            minHeight:
              own.minHeight !== undefined || own.rows !== undefined ? minimum() : undefined,
            maxHeight: own.maxHeight !== undefined ? maximum() : undefined,
            boxShadow: [{ x: 0, y: 2, blur: 4, inset: true, color: "#00000012" }],
            caretColor: token("yan-sakura-edge"),
            selectionColor: token("yan-sakura"),
          },
          own.style,
        ]}
        onLayout={(event) => {
          const { origin, size } = event.bounds;
          const next = { x: origin.x, y: origin.y, width: size.width, height: size.height };
          const old = field();
          if (
            next.x !== old.x ||
            next.y !== old.y ||
            next.width !== old.width ||
            next.height !== old.height
          )
            field.set(next);
          own.onLayout?.(event);
        }}
        onContentSizeChange={(event) => {
          const next = event.size.height;
          if (Number.isFinite(next) && Math.abs(next - textHeight()) > 0.5) textHeight.set(next);
          own.onContentSizeChange?.(event);
        }}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onCaretMove={handleCaret}
        onChange={handleChange}
      />
    </View>
  );
}
