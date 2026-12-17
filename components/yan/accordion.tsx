import { FlowerBold } from "icon-solar";
import { context, effect, split, Text, View } from "nsh";
import {
  AccordionHeader,
  type AccordionItemProps,
  AccordionPanel,
  type AccordionPanelProps,
  type AccordionTriggerProps,
  Accordion as BaseAccordion,
  type AccordionProps as BaseAccordionProps,
  AccordionItem as BaseItem,
  AccordionTrigger as BaseTrigger,
} from "nsh/base";
import { Icon } from "nsh-icon";
import { animateWhen, type FxProps } from "~/components/yan/effects";
import {
  bubble,
  candySurface,
  controllable,
  cx,
  focusRing,
  motionAllowed,
} from "~/components/yan/shared";
import { burst, createAnchor, puff } from "~/components/yan/yan-fx";

export type { AccordionItemProps, AccordionTriggerProps };

type AccordionOptions = Omit<BaseAccordionProps, "value"> & FxProps;
export type AccordionProps = AccordionOptions &
  (
    | {
        type: "single";
        value?: string;
        defaultValue?: string;
        collapsible?: boolean;
        onValueChange?: (value: string) => void;
      }
    | {
        type?: "multiple";
        value?: string[];
        defaultValue?: string[];
        collapsible?: boolean;
        onValueChange?: (value: string[]) => void;
      }
  );
const toRows = (value: string | string[]) =>
  typeof value === "string" ? (value ? [value] : []) : value;
export type AccordionContentProps = AccordionPanelProps;
const AccordionMotion = context<{ options: FxProps; open: (value: string) => boolean }>({
  options: {},
  open: () => false,
});
const CurrentItem = context<() => string>(() => "");

export function Accordion(props: AccordionProps) {
  const [p, rest] = split(props, [
    "type",
    "collapsible",
    "multiple",
    "value",
    "defaultValue",
    "class",
    "intensity",
    "fx",
    "onChange",
    "onValueChange",
    "children",
  ]);
  const state = controllable(
    () => (p.value === undefined ? undefined : toRows(p.value)),
    toRows(p.defaultValue ?? []),
  );
  return (
    <AccordionMotion.Provider
      value={{ options: p, open: (value) => state.value()?.includes(value) ?? false }}
    >
      <BaseAccordion
        {...rest}
        multiple={p.type ? p.type === "multiple" : p.multiple}
        value={state.value()}
        class={cx("w-full gap-3", p.class)}
        onChange={(event) => {
          if (props.type === "single" && !p.collapsible && !event.value.length) return;
          state.set(event.value);
          if (props.type === "single") props.onValueChange?.(event.value[0] ?? "");
          else props.onValueChange?.(event.value);
          p.onChange?.(event);
        }}
      >
        {p.children}
      </BaseAccordion>
    </AccordionMotion.Provider>
  );
}
export function AccordionItem(props: AccordionItemProps) {
  const { options, open } = AccordionMotion();
  const active = () => open(props.value);
  const wobble = animateWhen(
    active,
    () => options.intensity,
    {
      duration: 440,
      easing: "easeOut",
      keyframes: { scaleX: [1, 1.02, 0.99, 1], scaleY: [1, 0.94, 1.04, 1] },
    },
    null,
  );
  return (
    <CurrentItem.Provider value={() => props.value}>
      <BaseItem
        {...props}
        class={cx("bg-card rounded-[36px] border-2 border-border", props.class)}
        style={[active() && bubble("sakura", 6), wobble, props.style]}
      >
        {props.children}
      </BaseItem>
    </CurrentItem.Provider>
  );
}

export function AccordionTrigger(props: AccordionTriggerProps) {
  const [p, rest] = split(props, ["class", "children"]);
  const { options, open } = AccordionMotion();
  const intensity = () => options.intensity;
  const current = CurrentItem();
  const anchor = createAnchor();
  let previous = open(current());
  effect(() => {
    const expanded = open(current());
    if (previous === expanded) return;
    previous = expanded;
    if (!motionAllowed(intensity())) return;
    anchor.at((r) => {
      if (!expanded) {
        if (intensity() !== "subtle") puff(r, { count: 1, size: 7, power: 0.4 });
      } else if (intensity() === "subtle") {
        burst(r, { shapes: ["sparkle"], count: 3, power: 0.35, size: 6, ...options.fx });
      } else
        burst(r, {
          shapes: ["petal", "petal", "sparkle"],
          count: 7,
          power: 0.4,
          size: 8,
          colors: ["--yan-fx-1", "--yan-sakura", "--yan-fx-4"],
          gravity: 160,
          ...options.fx,
        });
    });
  });
  return (
    <AccordionHeader>
      <BaseTrigger
        {...rest}
        class={cx(
          "group flex-row items-center justify-between px-5 py-4 gap-4 rounded-[36px] disabled:opacity-50",
          focusRing,
          p.class,
        )}
      >
        <View class="flex-1 min-w-0">
          {typeof p.children === "string" ? (
            <Text class="text-sm text-foreground font-extrabold">{p.children}</Text>
          ) : (
            p.children
          )}
        </View>
        <View
          ref={anchor.ref}
          style={candySurface("sakura", 2)}
          class={cx(
            "size-8 shrink-0 rounded-full items-center justify-center",
            open(current()) && "scale-[1.15]",
            motionAllowed(intensity()) && "transition-transform duration-300 group-hover:scale-110",
          )}
        >
          <Icon
            icon={FlowerBold}
            size={24}
            class={cx(
              "text-white",
              !open(current()) && "-rotate-90 scale-[0.42]",
              motionAllowed(intensity()) && "transition-transform duration-500",
            )}
          />
        </View>
      </BaseTrigger>
    </AccordionHeader>
  );
}
export function AccordionContent(props: AccordionContentProps) {
  const [p, rest] = split(props, ["children", "class", "reveal"]);
  const { options } = AccordionMotion();
  return (
    <AccordionPanel {...rest} reveal={motionAllowed(options.intensity) && p.reveal !== false}>
      <View class={cx("px-5 pb-5 gap-2 text-muted-foreground text-sm font-medium", p.class)}>
        {typeof p.children === "string" ? <Text>{p.children}</Text> : p.children}
      </View>
    </AccordionPanel>
  );
}
