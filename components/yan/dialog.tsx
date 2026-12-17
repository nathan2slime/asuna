import { CloseBold } from "icon-solar";
import {
  Canvas,
  cleanup,
  context,
  createMotion,
  effect,
  type JSX,
  Scroll,
  signal,
  split,
  Text,
  type TextProps,
  token,
  View,
  type ViewProps,
  windowSize,
} from "nsh";
import {
  Button as BaseButton,
  Dialog as BaseDialog,
  type DialogProps as BaseDialogProps,
} from "nsh/base";
import { Icon } from "nsh-icon";

import { Button, type ButtonProps, ChildAction } from "~/components/yan/button";
import { createEarsMotion, Ears, type EarsKind } from "~/components/yan/ears";

export type { EarsKind as DialogEarsKind } from "~/components/yan/ears";

import type { FxProps } from "~/components/yan/effects";
import { controllable, cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import { createFxLayer, prefersReducedMotion, YanEffects } from "~/components/yan/yan-fx";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type DialogColor = "sakura" | "lavender" | "mint" | "sky" | "lemon" | "peach";

export interface DialogOverlayProps extends Pick<ViewProps, "style" | "class" | "testID"> {
  intensity?: YanIntensity;
}

export interface DialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}

export interface DialogContentProps extends Omit<BaseDialogProps, "open">, FxProps {
  color?: DialogColor;
  ears?: EarsKind;
  hideClose?: boolean;
  intensity?: YanIntensity;
}

/* -------------------------------------------------------------------------- */
/* Context                                                                    */
/* -------------------------------------------------------------------------- */

interface DialogState {
  open: () => boolean;
  set: (open: boolean) => void;
  overlay: () => DialogOverlayProps | undefined;
  setOverlay: (props?: DialogOverlayProps) => void;
}

const CurrentDialog = context<DialogState | null>(null);

function useDialog() {
  const dialog = CurrentDialog();
  if (!dialog) throw new Error("Dialog parts require a Dialog");
  return dialog;
}

/* -------------------------------------------------------------------------- */
/* Dialog Root                                                                */
/* -------------------------------------------------------------------------- */

export function Dialog(props: DialogProps) {
  const state = controllable(() => props.open, props.defaultOpen ?? false);
  const overlay = signal<DialogOverlayProps | undefined>(undefined);

  const dialog: DialogState = {
    overlay,
    setOverlay: (next) => overlay.set(next),
    open: state.value,
    set(open) {
      if (open === state.value()) return;
      state.set(open);
      props.onOpenChange?.(open);
    },
  };

  return <CurrentDialog.Provider value={dialog}>{props.children}</CurrentDialog.Provider>;
}

export function DialogOverlay(props: DialogOverlayProps) {
  const dialog = useDialog();
  dialog.setOverlay(props);
  cleanup(() => {
    if (dialog.overlay() === props) dialog.setOverlay();
  });
  return null;
}

/* -------------------------------------------------------------------------- */
/* Trigger and Close                                                          */
/* -------------------------------------------------------------------------- */

export function DialogTrigger(props: ButtonProps & { asChild?: boolean }) {
  const dialog = useDialog();

  if (props.asChild) {
    return (
      <ChildAction.Provider
        value={() => {
          props.onPress?.();
          dialog.set(true);
        }}
      >
        {props.children}
      </ChildAction.Provider>
    );
  }

  return (
    <Button
      {...props}
      hasPopup
      expanded={dialog.open()}
      onPress={() => {
        props.onPress?.();
        dialog.set(true);
      }}
    />
  );
}

export function DialogClose(props: ButtonProps & { asChild?: boolean }) {
  const dialog = useDialog();

  if (props.asChild) {
    return (
      <ChildAction.Provider
        value={() => {
          props.onPress?.();
          dialog.set(false);
        }}
      >
        {props.children}
      </ChildAction.Provider>
    );
  }

  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        dialog.set(false);
      }}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Motion                                                                     */
/* -------------------------------------------------------------------------- */

const DROP_DURATION = 500;
const LANDING_DELAY = 225;
const EXIT_DURATION = 150;
const FADE_DURATION = 200;

const IMPACT_SCALE_X = 1.07;
const IMPACT_SCALE_Y = 0.9;

function canAnimate(intensity: YanIntensity) {
  return intensity !== "off" && motionAllowed(intensity) && !prefersReducedMotion();
}

const DROP_IN = [
  { offset: 0, opacity: 0, translateY: -70, scaleX: 0.86, scaleY: 1.14 },
  { offset: 0.45, opacity: 1, translateY: 0, scaleX: IMPACT_SCALE_X, scaleY: IMPACT_SCALE_Y },
  { offset: 0.68, opacity: 1, translateY: 0, scaleX: 0.97, scaleY: 1.04 },
  { offset: 1, opacity: 1, translateY: 0, scaleX: 1, scaleY: 1 },
];

/* -------------------------------------------------------------------------- */
/* Landing FX — one impact per open, in local non-transformed coordinates      */
/* -------------------------------------------------------------------------- */

interface LayoutSize {
  width: number;
  height: number;
}

function layoutSize(event: unknown): LayoutSize | undefined {
  // The current NSH layout event is flat; also accept the bounds-shaped
  // event used by previous releases of the user's native component.
  if (!event || typeof event !== "object") return;

  const e = event as Partial<LayoutSize> & {
    bounds?: { size?: Partial<LayoutSize> };
  };

  const size = e.bounds?.size ?? e;

  if (
    typeof size.width === "number" &&
    Number.isFinite(size.width) &&
    size.width > 0 &&
    typeof size.height === "number" &&
    Number.isFinite(size.height) &&
    size.height > 0
  ) {
    return { width: size.width, height: size.height };
  }
}

function Landing(props: FxProps & { active: () => boolean }) {
  const layer = createFxLayer();
  let size: LayoutSize | undefined;
  let ready = false;
  let fired = false;
  let disposed = false;

  function play() {
    if (disposed || !props.active() || prefersReducedMotion() || !ready || fired || !size) return;

    // At 45% of the drop animation the card is 1.07x wide and 0.9x high.
    // Calculate its footprint around the center without transforming the FX.
    const width = size.width * IMPACT_SCALE_X;
    const height = size.height * IMPACT_SCALE_Y;
    const x = (size.width - width) / 2;
    const y = (size.height - height) / 2;

    fired = true;

    layer.speedLines({ x, y, width, height }, { reach: 34 });

    layer.puff(
      { x: x + 14, y: y + height },
      { count: 3, size: 13, angle: -Math.PI * 0.88, spread: 0.6 },
    );

    layer.puff(
      { x: x + width - 14, y: y + height },
      { count: 3, size: 13, angle: -Math.PI * 0.12, spread: 0.6 },
    );

    layer.burst(
      { x: x + width / 2, y },
      {
        shapes: ["star", "sparkle", "heart"],
        count: 12,
        power: 0.85,
        size: 10,
        spread: Math.PI * 1.1,
        ...props.fx,
      },
    );
  }

  // This component is created once per opening. If the first layout is late,
  // onLayout plays the already-due impact instead of dropping it.
  const timer = setTimeout(() => {
    ready = true;
    play();
  }, LANDING_DELAY);

  cleanup(() => {
    disposed = true;
    clearTimeout(timer);
  });

  return (
    <View
      class="absolute inset-0 overflow-visible pointer-events-none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      accessible={false}
      onLayout={(event) => {
        size = layoutSize(event);
        play();
      }}
    >
      <If when={layer.running()}>
        <Canvas
          class="absolute -inset-[180px] pointer-events-none"
          accessible={false}
          testID="yan-dialog-landing"
          draw={(ctx) => {
            ctx.save();
            ctx.translate(180, 180);
            layer.paint(ctx);
            ctx.restore();
          }}
        />
      </If>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Dialog Content                                                             */
/* -------------------------------------------------------------------------- */

export function DialogContent(props: DialogContentProps) {
  const dialog = useDialog();

  const [p, rest] = split(props, [
    "color",
    "fx",
    "intensity",
    "ears",
    "hideClose",
    "animation",
    "class",
    "style",
    "backdropClass",
    "backdropStyle",
    "backdropTestID",
    "onOpenChange",
    "onCancel",
    "closeOnBackdropPress",
    "closeOnEscape",
    "closeOnSwipe",
    "children",
  ]);

  const intensity = (): YanIntensity => p.intensity ?? "kawaii";
  const overlayIntensity = () => dialog.overlay()?.intensity ?? intensity();
  const animated = () => canAnimate(intensity());
  const kawaii = () => intensity() === "kawaii" && animated();

  const color = (): DialogColor => p.color ?? "sakura";
  const rim = () => token(`yan-${color()}`);
  const edge = () => token(`yan-${color()}-edge`);
  const card = () => token("yan-card");

  const maxWidth = () => Math.min(448, Math.max(0, windowSize().width - 32));
  const maxHeight = () => Math.max(0, windowSize().height - (p.ears ? 96 : 48));

  // Keep the modal present for the 150ms pop-out, but let the public open
  // state change immediately. This also works with a controlled Dialog.
  const present = signal(false);
  const landing = signal(false);

  const cardMotion = createMotion();
  const backdropMotion = createMotion();
  const earsMotion = createEarsMotion({
    enabled: () => !!p.ears && dialog.open(),
    intensity,
    twitch: () => "mount",
  });

  let requested: boolean | undefined;
  let generation = 0;
  let frame: number | undefined;

  function cancelFrame() {
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
  }

  effect(() => {
    const open = dialog.open();
    const mode = intensity();
    const animateCard = animated();
    const animateBackdrop = canAnimate(overlayIntensity());

    if (open === requested) return;

    requested = open;
    const current = ++generation;

    cancelFrame();
    landing.set(false);

    cardMotion.stop();
    backdropMotion.stop();
    earsMotion.stop();

    if (open) {
      cardMotion.reset();
      backdropMotion.reset();
      earsMotion.reset();

      if (animateCard) cardMotion.opacity.set(0);
      if (animateBackdrop) backdropMotion.opacity.set(0);

      present.set(true);

      // Start the card and backdrop together after the native modal mounts.
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (current !== generation || !dialog.open()) return;

        if (animateBackdrop) {
          void backdropMotion.play({
            duration: FADE_DURATION,
            easing: "easeOut",
            keyframes: { opacity: [0, 1] },
          });
        }

        if (animateCard && mode === "kawaii") {
          void cardMotion.play({
            duration: DROP_DURATION,
            easing: "easeOut",
            keyframes: DROP_IN,
          });

          landing.set(true);
          earsMotion.mount();
        } else if (animateCard && mode === "subtle") {
          void cardMotion.play({
            duration: FADE_DURATION,
            easing: "easeOut",
            keyframes: { opacity: [0, 1] },
          });
        }
      });

      return;
    }

    if (!present()) return;

    if (!animateCard && !animateBackdrop) {
      present.set(false);
      return;
    }

    const jobs: Promise<unknown>[] = [];

    if (animateCard && mode === "kawaii") {
      jobs.push(
        cardMotion.play({
          duration: EXIT_DURATION,
          easing: "easeIn",
          keyframes: [
            { offset: 0, opacity: 1, scaleX: 1, scaleY: 1, translateY: 0 },
            { offset: 1, opacity: 0, scaleX: 0.94, scaleY: 0.94, translateY: 6 },
          ],
        }),
      );
    } else if (animateCard) {
      jobs.push(
        cardMotion.play({
          duration: EXIT_DURATION,
          easing: "easeIn",
          keyframes: { opacity: [1, 0] },
        }),
      );
    } else {
      cardMotion.opacity.set(0);
    }

    if (animateBackdrop) {
      jobs.push(
        backdropMotion.play({
          duration: EXIT_DURATION,
          easing: "easeIn",
          keyframes: { opacity: [1, 0] },
        }),
      );
    } else {
      backdropMotion.opacity.set(0);
    }

    const finish = () => {
      if (current === generation && !dialog.open()) present.set(false);
    };

    void Promise.all(jobs).then(finish, finish);
  });

  cleanup(() => {
    generation++;
    cancelFrame();
    cardMotion.stop();
    backdropMotion.stop();
    earsMotion.stop();
  });

  // Native Shell dismisses the native window immediately if a closeOn*
  // flag is true. In the standard Yan dialog, intercept cancellation instead
  // and keep present() true until the same custom exit used by X completes.
  // onCancel has no reason; retain native per-source behavior if the caller
  // explicitly disables an individual cancellation source.
  const interceptCancel = () =>
    p.closeOnBackdropPress !== false && p.closeOnEscape !== false && p.closeOnSwipe !== false;

  function requestClose() {
    if (!dialog.open()) return;
    dialog.set(false);
    p.onOpenChange?.({ open: false, reason: "cancel" });
  }

  return (
    <BaseDialog
      autoFocus
      {...rest}
      closeOnBackdropPress={interceptCancel() ? false : (p.closeOnBackdropPress ?? true)}
      closeOnEscape={interceptCancel() ? false : (p.closeOnEscape ?? true)}
      closeOnSwipe={interceptCancel() ? false : (p.closeOnSwipe ?? true)}
      onCancel={() => {
        p.onCancel?.();
        if (interceptCancel()) requestClose();
      }}
      open={present()}
      // The independent card and backdrop motions replace the native default.
      animation={animated() ? (p.animation ?? "none") : "none"}
      backdropClass={cx("bg-[#3c103873]", dialog.overlay()?.class, p.backdropClass)}
      backdropStyle={[
        { backdropFilter: "blur(8px)", opacity: backdropMotion.opacity },
        dialog.overlay()?.style,
        p.backdropStyle,
      ]}
      backdropTestID={p.backdropTestID ?? dialog.overlay()?.testID}
      class="relative m-auto max-h-full shrink overflow-visible text-yan-ink"
      style={{ width: maxWidth(), maxHeight: maxHeight() }}
      onOpenChange={(event) => {
        dialog.set(event.open);
        p.onOpenChange?.(event);
      }}
    >
      <View
        class="relative min-h-0 shrink overflow-visible"
        style={[{ maxHeight: maxHeight() }, cardMotion.style]}
      >
        {/* Original stacking order: ears first, opaque rounded card second.
            Their bases deliberately sit under the card, not above its border. */}
        {p.ears && (
          <Ears
            kind={p.ears}
            color={color()}
            intensity={intensity()}
            twitch="mount"
            controller={earsMotion}
          />
        )}

        <View
          {...earsMotion.handlers}
          class={cx(
            "relative min-h-0 shrink overflow-visible rounded-[32px]",
            "bg-yan-card text-yan-ink pt-5 pr-2 pb-3",
            p.class,
          )}
          style={[
            {
              maxHeight: maxHeight(),
              backgroundImage: `linear-gradient(180deg, color-mix(in oklch, ${rim()} 20%, ${card()}), ${card()} 144px)`,
              boxShadow: [
                { x: 0, y: 2, color: "#ffffff80", inset: true },
                { x: 0, y: 0, spread: 2, color: rim(), inset: true },
                { x: 0, y: 8, color: edge() },
                { x: 0, y: 30, blur: 60, spread: -20, color: edge() },
              ],
            },
            p.style,
          ]}
        >
          {/* Only the body scrolls. Corners, ears and close stay in place. */}
          <Scroll
            class="min-h-0 shrink"
            contentClass="gap-4 pt-2 pr-5 pb-4 pl-7"
            scrollbar={{
              mode: "always",
              vertical: {
                class: "absolute inset-y-0 right-0 w-1.5 bg-transparent",
                thumbClass: "w-1.5 rounded-full",
                thumbStyle: { backgroundColor: rim() },
              },
            }}
          >
            {p.children}
          </Scroll>

          <If when={!p.hideClose}>
            <BaseButton
              onPress={requestClose}
              accessibilityLabel="Fechar diálogo"
              class={cx(
                "absolute top-5 right-5 size-8 cursor-pointer",
                "rounded-full items-center justify-center outline-none",
                "bg-yan-card text-yan-muted-foreground",
                "hover:bg-yan-accent hover:text-yan-ink",
                "focus-visible:ring-4 focus-visible:ring-yan-ring/50",
                animated() && "transition-all duration-300 hover:rotate-90",
              )}
            >
              <Icon icon={CloseBold} size={16} />
            </BaseButton>
          </If>
        </View>
      </View>

      {/* Paint the impact over the card in a stationary coordinate space. */}
      <If when={landing() && dialog.open() && kawaii()}>
        <Landing fx={p.fx} active={() => dialog.open() && landing() && kawaii()} />
      </If>

      {/* Effects from fields and buttons inside the native dialog root. */}
      <If when={present()}>
        <YanEffects />
      </If>
    </BaseDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Layout parts                                                               */
/* -------------------------------------------------------------------------- */

export function DialogHeader(props: ViewProps) {
  return (
    <View {...props} class={cx("flex-col gap-2 pr-8", props.class)}>
      {props.children}
    </View>
  );
}

export function DialogTitle(props: TextProps) {
  return (
    <Text
      role="header"
      {...props}
      class={cx("text-2xl leading-tight font-black text-yan-ink", props.class)}
    >
      {props.children}
    </Text>
  );
}

export function DialogDescription(props: TextProps) {
  return (
    <Text {...props} class={cx("text-sm font-medium text-yan-muted-foreground", props.class)}>
      {props.children}
    </Text>
  );
}

export function DialogFooter(props: ViewProps) {
  return (
    <View
      {...props}
      class={cx(
        "mt-2 gap-3",
        windowSize().width >= 640 ? "flex-row justify-end" : "flex-col-reverse",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}
