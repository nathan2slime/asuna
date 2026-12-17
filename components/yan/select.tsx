// Native adaptation of the Yan candy select by Meoki.
// https://github.com/meokisama/yan

import {
  Canvas,
  cleanup,
  context,
  createAnimatedValue,
  createMotion,
  Easing,
  effect,
  type JSX,
  Path2D,
  signal,
  split,
  Text,
  type TextProps,
  token,
  View,
  type ViewProps,
} from "nsh";
import { Select as BaseSelect } from "nsh/base";

import { candySurface, cx, motionAllowed, type YanIntensity } from "~/components/yan/shared";
import {
  type BurstOptions,
  createAnchor,
  type FxRect,
  fly,
  prefersReducedMotion,
} from "~/components/yan/yan-fx";

type NativeSelectProps = Parameters<typeof BaseSelect>[0];
type NativeItem = NonNullable<NativeSelectProps["items"]>[number];
type Entry = Parameters<NonNullable<NativeSelectProps["renderItem"]>>[0];

export type SelectOption = NativeItem;
export type SelectEntry = Entry;

export interface SelectProps extends Omit<NativeSelectProps, "trigger" | "onOpenChange"> {
  children?: JSX.Element;
  /** How much moe: kawaii, subtle, or off. */
  intensity?: YanIntensity;
  /** Override the menu's visual intensity independently of the trigger. */
  contentIntensity?: YanIntensity;
  /** Customize the burst when the heart arrives at the trigger. */
  fx?: BurstOptions;
  /** Convenience callbacks matching the Yan web component. */
  onValueChange?: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
  /** Full native event, including the reason for opening or closing. */
  onOpenStateChange?: NativeSelectProps["onOpenChange"];
  /** Style the visual trigger independently of the native root. */
  triggerClass?: string;
  triggerStyle?: ViewProps["style"];
  triggerRef?: ViewProps["ref"];
  triggerTestID?: string;
  className?: string;
  invalid?: boolean;
  /** Style the popup independently of the trigger. */
  contentClass?: string;
  contentStyle?: ViewProps["style"];
  /** Radix-compatible positioning aliases. */
  side?: NativeSelectProps["placement"];
  sideOffset?: number;
  position?: "popper" | "item-aligned";
  /** Custom content for the chosen value in the trigger. */
  renderValue?: (item: SelectOption | undefined) => JSX.Element;
}

export interface SelectTriggerProps extends ViewProps {
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
}

export interface SelectContentProps
  extends Pick<ViewProps, "class" | "style" | "children">,
    Pick<
      NativeSelectProps,
      | "placement"
      | "align"
      | "offset"
      | "cover"
      | "presentation"
      | "popupClass"
      | "popupStyle"
      | "popupStartingClass"
      | "popupStartingStyle"
      | "popupEndingClass"
      | "popupEndingStyle"
      | "listClass"
      | "listStyle"
      | "itemClass"
      | "itemStyle"
      | "groupClass"
      | "groupStyle"
      | "margin"
    > {
  className?: string;
  intensity?: YanIntensity;
  side?: NativeSelectProps["placement"];
  sideOffset?: number;
  position?: "popper" | "item-aligned";
}

export interface SelectGroupProps {
  children?: JSX.Element;
  title?: string;
}

export interface SelectItemProps
  extends Pick<ViewProps, "class" | "style" | "children" | "testID"> {
  value: string;
  disabled?: boolean;
  textValue?: string;
  className?: string;
  onSelect?: () => void;
}

export interface SelectLabelProps extends TextProps {
  className?: string;
}

export interface SelectSeparatorProps extends Pick<ViewProps, "class" | "style" | "testID"> {
  className?: string;
}

/* -------------------------------------------------------------------------- */
/* Compound API: declare the native Select's data without drawing extra views. */
/* -------------------------------------------------------------------------- */

type GroupDefinition = { props: SelectGroupProps; label?: SelectLabelProps };
type Definition =
  | { kind: "item"; props: SelectItemProps; group: GroupDefinition | null }
  | { kind: "separator"; props: SelectSeparatorProps }
  | { kind: "label"; props: SelectLabelProps };

type HeaderDefinition = {
  label?: SelectLabelProps;
  separator?: SelectSeparatorProps;
};

type CompoundSnapshot = {
  ready: boolean;
  trigger?: SelectTriggerProps;
  content?: SelectContentProps;
  placeholder?: string;
  items: SelectOption[];
  definitions: Map<string, SelectItemProps>;
  headers: Map<string, HeaderDefinition>;
  separators: Map<string, SelectSeparatorProps>;
};

function plainText(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim() || undefined;
  }

  if (Array.isArray(value)) {
    const result = value.map(plainText).filter(Boolean).join(" ").trim();
    return result || undefined;
  }

  return undefined;
}

function itemTitle(props: SelectItemProps): string {
  // textValue is required when the item's content is more than plain text.
  return props.textValue ?? plainText(props.children) ?? props.value;
}

function makeCompound() {
  const snapshot = signal<CompoundSnapshot>({
    ready: false,
    items: [],
    definitions: new Map(),
    headers: new Map(),
    separators: new Map(),
  });

  const declarations = new Map<symbol, Definition>();
  let trigger: SelectTriggerProps | undefined;
  let content: SelectContentProps | undefined;
  let placeholder: string | undefined;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  // No signal writes while the TSX graph is collecting the declarations.
  // Publish once outside that pass, after all the siblings have registered.
  function publish() {
    pending = undefined;
    if (disposed) return;

    const items: SelectOption[] = [];
    const definitions = new Map<string, SelectItemProps>();
    const headers = new Map<string, HeaderDefinition>();
    const separators = new Map<string, SelectSeparatorProps>();

    let pendingSeparator: SelectSeparatorProps | undefined;
    let looseLabel: SelectLabelProps | undefined;

    for (const entry of declarations.values()) {
      if (entry.kind === "separator") {
        pendingSeparator = entry.props;
        continue;
      }

      if (entry.kind === "label") {
        looseLabel = entry.props;
        continue;
      }

      const option = entry.props;
      const label = entry.group ? entry.group.label : looseLabel;
      const group = entry.group?.props.title ?? plainText(label?.children);
      const title = itemTitle(option);

      if (definitions.has(option.value)) continue;
      definitions.set(option.value, option);

      items.push({
        value: option.value,
        title,
        disabled: option.disabled,
        ...(group ? { group } : {}),
      });

      if (group && !headers.has(group)) {
        headers.set(group, { label, separator: pendingSeparator });
      } else if (pendingSeparator) {
        separators.set(option.value, pendingSeparator);
      }

      pendingSeparator = undefined;
    }

    snapshot.set({
      ready: true,
      trigger,
      content,
      placeholder,
      items,
      definitions,
      headers,
      separators,
    });
  }

  function invalidate() {
    if (disposed || pending !== undefined) return;
    pending = setTimeout(publish, 0);
  }

  function register(entry: Definition) {
    const id = Symbol();
    declarations.set(id, entry);
    invalidate();
    return () => {
      declarations.delete(id);
      invalidate();
    };
  }

  cleanup(() => {
    disposed = true;
    if (pending !== undefined) clearTimeout(pending);
    declarations.clear();
  });

  invalidate();

  return {
    snapshot,
    invalidate,
    register,
    setTrigger(props: SelectTriggerProps) {
      trigger = props;
      invalidate();
      return () => {
        if (trigger === props) {
          trigger = undefined;
          invalidate();
        }
      };
    },
    setContent(props: SelectContentProps) {
      content = props;
      invalidate();
      return () => {
        if (content === props) {
          content = undefined;
          invalidate();
        }
      };
    },
    setPlaceholder(next: string | undefined) {
      if (placeholder === next) return;
      placeholder = next;
      invalidate();
    },
  };
}

type Compound = ReturnType<typeof makeCompound>;

const CompoundContext = context<Compound | null>(null);
const GroupContext = context<GroupDefinition | null>(null);
const InContent = context<boolean>(false);
const ValueContext = context<{
  title: () => string | undefined;
  placeholder: () => string;
  setPlaceholder: (placeholder: string | undefined) => void;
} | null>(null);

function useCompound(part: string) {
  const compound = CompoundContext();
  if (!compound) throw new Error(`${part} requires Select`);
  return compound;
}

function useContent(part: string) {
  const compound = useCompound(part);
  if (!InContent()) throw new Error(`${part} requires SelectContent`);
  return compound;
}

export function SelectTrigger(props: SelectTriggerProps) {
  const compound = useCompound("SelectTrigger");
  cleanup(compound.setTrigger(props));
  // The actual trigger is drawn by BaseSelect, not by this declaration.
  return null;
}

export function SelectContent(props: SelectContentProps) {
  const compound = useCompound("SelectContent");
  cleanup(compound.setContent(props));

  return (
    <InContent.Provider value={true}>
      <GroupContext.Provider value={null}>{props.children}</GroupContext.Provider>
    </InContent.Provider>
  );
}

export function SelectGroup(props: SelectGroupProps) {
  const compound = useContent("SelectGroup");
  const group: GroupDefinition = { props };

  effect(() => {
    void props.title;
    compound.invalidate();
  });

  return <GroupContext.Provider value={group}>{props.children}</GroupContext.Provider>;
}

export function SelectItem(props: SelectItemProps) {
  const compound = useContent("SelectItem");
  const group = GroupContext();

  cleanup(compound.register({ kind: "item", props, group }));

  effect(() => {
    void props.value;
    void props.disabled;
    void itemTitle(props);
    compound.invalidate();
  });

  return null;
}

export function SelectSeparator(props: SelectSeparatorProps) {
  const compound = useContent("SelectSeparator");
  cleanup(compound.register({ kind: "separator", props }));
  return null;
}

/** BaseSelect manages its own scrolling; no Radix scroll buttons are needed. */
export function SelectScrollUpButton(_props: ViewProps) {
  return null;
}
export function SelectScrollDownButton(_props: ViewProps) {
  return null;
}

const HEART = new Path2D(
  "M8 14.2C2.2 10.3 1 7.4 1 5.2 1 3.3 2.5 2 4.3 2 5.8 2 7.1 2.9 8 4.3 8.9 2.9 10.2 2 11.7 2 13.5 2 15 3.3 15 5.2c0 2.2-1.2 5.1-7 9Z",
);

const allowsMotion = (intensity: YanIntensity) =>
  intensity !== "off" && motionAllowed(intensity) && !prefersReducedMotion();

type Anchor = ReturnType<typeof createAnchor>;
type RowRecord = { anchor: Anchor; rect?: FxRect };
type RowRegistry = Map<string, RowRecord>;

export interface SelectValueProps extends TextProps {
  placeholder?: string;
  title?: string;
  className?: string;
}

export function SelectValue(props: SelectValueProps) {
  const selection = ValueContext();
  const [own, rest] = split(props, ["title", "placeholder", "class", "className", "children"]);
  const title = () => own.title ?? selection?.title();

  effect(() => {
    if (selection && own.placeholder !== undefined) {
      selection.setPlaceholder(own.placeholder);
    }
  });

  return (
    <Text
      {...rest}
      class={cx(
        "flex-1 min-w-0 text-sm truncate",
        title() === undefined
          ? "font-bold text-yan-muted-foreground/70"
          : "font-extrabold text-yan-ink",
        own.class,
        own.className,
      )}
    >
      {own.children ??
        title() ??
        own.placeholder ??
        selection?.placeholder() ??
        "Selecione uma opção"}
    </Text>
  );
}

export function SelectLabel(props: SelectLabelProps) {
  const compound = useContent("SelectLabel");
  const group = GroupContext();

  if (group) {
    group.label = props;
    compound.invalidate();
    cleanup(() => {
      if (group.label === props) {
        group.label = undefined;
        compound.invalidate();
      }
    });
  } else {
    cleanup(compound.register({ kind: "label", props }));
  }

  effect(() => {
    void plainText(props.children);
    compound.invalidate();
  });

  return null;
}

function LabelVisual(props: SelectLabelProps) {
  const [own, rest] = split(props, ["class", "className", "children"]);

  return (
    <Text
      {...rest}
      class={cx(
        "px-5 pt-3 pb-1 text-[11px] font-extrabold tracking-widest text-yan-muted-foreground uppercase",
        own.class,
        own.className,
      )}
    >
      {own.children}
    </Text>
  );
}

function SeparatorVisual(props: SelectSeparatorProps) {
  return (
    <View
      accessible={false}
      testID={props.testID}
      class={cx("border-t-2 border-dashed border-yan-border", props.class, props.className)}
      style={props.style}
    />
  );
}

function Chevron(props: { cross?: boolean }) {
  return (
    <Canvas
      accessible={false}
      class="size-3.5 pointer-events-none"
      draw={(ctx, { width, height }) => {
        ctx.scale(width / 16, height / 16);
        ctx.strokeStyle = String(token("yan-sakura-foreground"));
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();

        if (props.cross) {
          ctx.moveTo(5, 5);
          ctx.lineTo(11, 11);
          ctx.moveTo(11, 5);
          ctx.lineTo(5, 11);
        } else {
          ctx.moveTo(3.5, 6);
          ctx.lineTo(8, 10.5);
          ctx.lineTo(12.5, 6);
        }

        ctx.stroke();
      }}
    />
  );
}

function Specular() {
  return (
    <View
      accessible={false}
      class="absolute top-[2px] left-[9%] right-[9%] h-[36%] rounded-full pointer-events-none"
      style={{ backgroundImage: "linear-gradient(180deg, #ffffffc7, #ffffff00)" }}
    />
  );
}

function Heart(props: { highlighted?: boolean; class?: string }) {
  return (
    <Canvas
      accessible={false}
      class={cx("size-3.5 pointer-events-none", props.class)}
      draw={(ctx, { width, height }) => {
        ctx.scale(width / 16, height / 16);
        ctx.fillStyle = String(
          token(props.highlighted ? "yan-sakura-foreground" : "yan-sakura-edge"),
        );
        ctx.fill(HEART);
      }}
    />
  );
}

function OptionRow(props: {
  item: Entry;
  intensity: YanIntensity;
  rows: RowRegistry;
  render?: NativeSelectProps["renderItem"];
  definition?: SelectItemProps;
  separator?: SelectSeparatorProps;
}) {
  const anchor = createAnchor();
  const record: RowRecord = { anchor };
  const value = props.item.value;
  props.rows.set(value, record);

  let alive = true;
  let dimensions = { width: 0, height: 0 };

  async function measure() {
    const rect = await anchor.rect();
    if (alive && rect) record.rect = rect;
  }

  cleanup(() => {
    alive = false;
    if (props.rows.get(value) === record) props.rows.delete(value);
  });

  return (
    <View
      ref={anchor.ref}
      class={cx(
        "relative flex-row w-full min-w-0 items-center gap-2 py-2.5 pl-5 pr-11",
        props.definition?.class,
        props.definition?.className,
      )}
      style={props.definition?.style}
      testID={props.definition?.testID}
      onLayout={(event) => {
        dimensions = event.bounds.size;
        void measure();
      }}
      onMouseEnter={() => {
        void measure();
      }}
      onMouseMove={(event) => {
        // The pointer gives the row's current root origin even after scrolling.
        const width = dimensions.width || record.rect?.width || 0;
        const height = dimensions.height || record.rect?.height || 0;
        if (width > 0 && height > 0) {
          record.rect = {
            x: event.pagePosition.x - event.position.x,
            y: event.pagePosition.y - event.position.y,
            width,
            height,
          };
        }
      }}
    >
      <If when={!!props.separator}>
        <View class="absolute inset-x-0 top-0 pointer-events-none">
          <SeparatorVisual {...props.separator} />
        </View>
      </If>
      <If when={props.intensity !== "off"}>
        {/* Native Select owns the highlighted row, including keyboard focus.
            Its virtualized rows cannot host one shared moving overlay, so this
            candy animates in each row using the native group-focus state. */}
        <View
          accessible={false}
          class={cx(
            "absolute inset-x-1.5 top-px bottom-1 rounded-[28px] pointer-events-none",
            "opacity-0 group-focus:opacity-100 group-disabled:opacity-0",
            allowsMotion(props.intensity) &&
              (props.intensity === "kawaii"
                ? "scale-95 group-focus:scale-100 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none"
                : "transition-opacity duration-150 motion-reduce:transition-none"),
          )}
          style={candySurface("sakura", 3)}
        >
          <Specular />
        </View>
      </If>

      <View
        class={cx(
          "flex-1 min-w-0 flex-row items-center gap-2",
          props.intensity !== "off" && "group-focus:translate-x-1.5",
          allowsMotion(props.intensity) &&
            "transition-transform duration-150 motion-reduce:transition-none",
        )}
      >
        {() => {
          if (props.render) return props.render(props.item);
          if (props.definition?.textValue !== undefined) {
            const children = props.definition.children;
            if (children != null && plainText(children) === undefined) return children;
          }
          return (
            <Text
              class={cx(
                "flex-1 min-w-0 text-sm font-bold truncate text-yan-ink",
                "group-selected:font-extrabold group-selected:text-yan-sakura-edge",
                props.intensity !== "off" && "group-focus:text-yan-sakura-foreground",
              )}
            >
              {props.item.title}
            </Text>
          );
        }}
      </View>

      <View
        accessible={false}
        class="absolute right-5 top-0 bottom-0 items-center justify-center opacity-0 group-selected:opacity-100 pointer-events-none"
      >
        <View class="relative size-3.5">
          <Heart
            class={cx("absolute inset-0", props.intensity !== "off" && "group-focus:opacity-0")}
          />
          <If when={props.intensity !== "off"}>
            <Heart highlighted class="absolute inset-0 opacity-0 group-focus:opacity-100" />
          </If>
        </View>
      </View>
    </View>
  );
}

export function Select(props: SelectProps) {
  const compound = makeCompound();

  return (
    <CompoundContext.Provider value={compound}>
      {props.children}
      <If when={compound.snapshot().ready}>
        <SelectImpl root={props} compound={compound} />
      </If>
    </CompoundContext.Provider>
  );
}

function SelectImpl(props: { root: SelectProps; compound: Compound }) {
  const [own, rest] = split(props.root, [
    "children",
    "accessibilityLabel",
    "disabled",
    "items",
    "value",
    "defaultValue",
    "open",
    "defaultOpen",
    "onChange",
    "onValueChange",
    "onOpenChange",
    "onOpenStateChange",
    "intensity",
    "contentIntensity",
    "fx",
    "placeholder",
    "invalid",
    "class",
    "className",
    "triggerClass",
    "triggerStyle",
    "triggerRef",
    "triggerTestID",
    "contentClass",
    "contentStyle",
    "side",
    "sideOffset",
    "position",
    "placement",
    "align",
    "offset",
    "cover",
    "presentation",
    "popupClass",
    "popupStyle",
    "popupStartingClass",
    "popupStartingStyle",
    "popupEndingClass",
    "popupEndingStyle",
    "listClass",
    "itemClass",
    "groupClass",
    "searchClass",
    "searchPlaceholder",
    "empty",
    "renderValue",
    "renderItem",
    "renderGroup",
    "cleanable",
    "clearButton",
    "clearButtonClass",
    "clearButtonStyle",
    "clearButtonAccessibilityLabel",
  ]);

  const localValue = signal<string | null>(own.defaultValue || null);
  const localOpen = signal(own.defaultOpen ?? false);
  const value = () => (own.value !== undefined ? own.value || null : localValue());
  const open = () => own.open ?? localOpen();
  const metadata = props.compound.snapshot;
  const trigger = () => metadata().trigger;
  const content = () => metadata().content;
  const items = () => (content() ? metadata().items : (own.items ?? []));
  const chosen = () => items().find((item) => item.value === value());
  const placeholder = () => metadata().placeholder ?? own.placeholder ?? "Selecione uma opção";
  const invalid = () => trigger()?.invalid ?? own.invalid;
  const disabled = () => !!(own.disabled || trigger()?.disabled);

  const intensity = () => own.intensity ?? "kawaii";
  const menuMode = () => content()?.intensity ?? own.contentIntensity ?? intensity();
  const triggerLively = () => allowsMotion(intensity());
  const menuLively = () => allowsMotion(menuMode());
  const full = () => menuLively() && menuMode() === "kawaii";
  const clearableValue = () => !!own.cleanable && value() !== null;

  const anchor = createAnchor(trigger()?.ref ?? own.triggerRef);
  const rows: RowRegistry = new Map();
  const wobble = createMotion();
  const rotate = createAnimatedValue(open() ? 180 : 0);

  let lastOpen = open();
  let sequence = 0;
  let disposed = false;

  effect(() => {
    const next = open();
    const lively = triggerLively();

    if (!lively) {
      rotate.set(next ? 180 : 0);
    } else if (next !== lastOpen) {
      void rotate.timing(next ? 180 : 0, {
        duration: 300,
        easing: Easing.bezier(0.34, 1.7, 0.5, 1),
      });
    }

    lastOpen = next;
  });

  cleanup(() => {
    disposed = true;
    sequence++;
    rows.clear();
    wobble.stop();
    void rotate.stop();
  });

  function sendHeart(next: string | null) {
    const id = ++sequence;

    if (
      next === null ||
      next === value() ||
      !open() ||
      intensity() !== "kawaii" ||
      !triggerLively()
    )
      return;

    const row = rows.get(next);
    if (!row) return;

    // Cache from before BaseSelect closes and unmounts its virtualized list.
    const cached = row.rect;
    const arrive = own.fx;

    void row.anchor.rect().then((measured) => {
      const source = measured ?? cached;
      if (!source || disposed || id !== sequence) return;

      void anchor.at((target) => {
        if (
          disposed ||
          id !== sequence ||
          value() !== next ||
          intensity() !== "kawaii" ||
          !triggerLively()
        )
          return;

        fly(
          { x: source.x + source.width - 20, y: source.y + source.height / 2 },
          { x: target.x + 22, y: target.y + target.height / 2 },
          {
            arrive,
            onArrive: () => {
              if (disposed || id !== sequence || !triggerLively()) return;

              wobble.stop();
              void wobble.play({
                duration: 420,
                easing: "easeOut",
                keyframes: [
                  { offset: 0, scaleX: 1, scaleY: 1 },
                  { offset: 0.25, scaleX: 1.06, scaleY: 0.88 },
                  { offset: 0.55, scaleX: 0.97, scaleY: 1.07 },
                  { offset: 1, scaleX: 1, scaleY: 1 },
                ],
              });
            },
          },
        );
      });
    });
  }

  return (
    <BaseSelect
      {...rest}
      disabled={disabled()}
      accessibilityLabel={trigger()?.accessibilityLabel ?? own.accessibilityLabel}
      items={items()}
      value={value()}
      open={open()}
      placeholder={placeholder()}
      placement={content()?.side ?? content()?.placement ?? own.side ?? own.placement ?? "bottom"}
      align={content()?.align ?? own.align ?? "center"}
      offset={content()?.sideOffset ?? content()?.offset ?? own.sideOffset ?? own.offset ?? 8}
      cover={
        content()?.cover ?? own.cover ?? (content()?.position ?? own.position) === "item-aligned"
      }
      presentation={content()?.presentation ?? own.presentation ?? "popover"}
      margin={content()?.margin ?? props.root.margin}
      class={cx("relative w-full", own.class)}
      onChange={(event) => {
        const next = event.value;
        // Start measuring while the native popup is still mounted.
        sendHeart(next);
        if (own.value === undefined) localValue.set(next);
        if (next !== null) metadata().definitions.get(next)?.onSelect?.();
        // Radix's onValueChange is string-only; NSH's native event retains null.
        own.onValueChange?.(next ?? "");
        own.onChange?.(event);
      }}
      onOpenChange={(event) => {
        if (own.open === undefined) localOpen.set(event.open);
        own.onOpenChange?.(event.open);
        own.onOpenStateChange?.(event);
      }}
      popupClass={cx(
        "rounded-[36px] border-2 border-yan-sakura bg-yan-card text-yan-ink",
        menuLively() &&
          (full()
            ? "transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none"
            : "transition-opacity duration-150 motion-reduce:transition-none"),
        own.popupClass,
        own.contentClass,
        content()?.popupClass,
        content()?.class,
        content()?.className,
      )}
      popupStyle={[
        {
          backgroundColor: token("yan-card"),
          borderColor: token("yan-sakura"),
          boxShadow: [
            { x: 0, y: 6, color: token("yan-sakura-edge") },
            { x: 0, y: 24, blur: 40, spread: -16, color: token("yan-sakura-edge") },
          ],
        },
        own.popupStyle,
        own.contentStyle,
        content()?.popupStyle,
        content()?.style,
      ]}
      popupStartingClass={cx(own.popupStartingClass, content()?.popupStartingClass)}
      popupStartingStyle={[
        menuLively() ? { opacity: 0, ...(full() ? { scale: 0.88 } : {}) } : {},
        own.popupStartingStyle,
        content()?.popupStartingStyle,
      ]}
      popupEndingClass={cx(own.popupEndingClass, content()?.popupEndingClass)}
      popupEndingStyle={[
        menuLively() ? { opacity: 0, ...(full() ? { scale: 0.96 } : {}) } : {},
        own.popupEndingStyle,
        content()?.popupEndingStyle,
      ]}
      listClass={cx(
        "rounded-[34px]",
        menuMode() !== "off" && "py-1.5",
        own.listClass,
        content()?.listClass,
      )}
      listStyle={[props.root.listStyle, content()?.listStyle]}
      itemClass={cx(
        "group relative w-full cursor-pointer disabled:opacity-50 overflow-visible",
        menuMode() === "off" && "focus:bg-yan-accent",
        own.itemClass,
        content()?.itemClass,
      )}
      itemStyle={[props.root.itemStyle, content()?.itemStyle]}
      groupClass={cx(own.groupClass, content()?.groupClass)}
      groupStyle={[props.root.groupStyle, content()?.groupStyle]}
      renderItem={(item) => (
        <OptionRow
          item={item}
          intensity={menuMode()}
          rows={rows}
          render={own.renderItem}
          definition={metadata().definitions.get(item.value)}
          separator={metadata().separators.get(item.value)}
        />
      )}
      renderGroup={(group) => {
        const header = metadata().headers.get(group.title);
        return (
          <View>
            <If when={!!header?.separator}>
              <SeparatorVisual {...header?.separator} />
            </If>
            {own.renderGroup?.(group) ?? (
              <LabelVisual
                class={header?.label?.class}
                className={header?.label?.className}
                style={header?.label?.style}
              >
                {header?.label?.children ?? group.title}
              </LabelVisual>
            )}
          </View>
        );
      }}
      searchClass={cx(
        "mx-3 mt-3 mb-1 px-3 py-2 rounded-2xl border-2 border-yan-input bg-yan-card text-sm text-yan-ink",
        "focus:border-yan-sakura",
        own.searchClass,
      )}
      searchPlaceholder={own.searchPlaceholder ?? "Pesquisar..."}
      empty={
        own.empty ?? (
          <Text class="px-5 py-5 text-center text-sm text-yan-muted-foreground">
            Nenhuma opção encontrada
          </Text>
        )
      }
      cleanable={own.cleanable}
      clearButtonClass={cx(
        "absolute right-1.5 top-2 size-7 rounded-full items-center justify-center",
        own.clearButtonClass,
      )}
      clearButtonStyle={[candySurface("sakura", 2), own.clearButtonStyle]}
      clearButton={own.clearButton ?? <Chevron cross />}
      clearButtonAccessibilityLabel={own.clearButtonAccessibilityLabel ?? "Limpar seleção"}
      trigger={
        <View
          ref={anchor.ref}
          testID={trigger()?.testID ?? own.triggerTestID}
          class={cx(
            "relative h-11 w-full min-w-0 flex-row items-center justify-between gap-2",
            "rounded-full border-2 bg-yan-card pl-4 pr-1.5 cursor-pointer outline-none",
            invalid() ? "border-yan-coral" : "border-yan-sakura",
            "focus-visible:ring-4 focus-visible:ring-yan-ring/50 disabled:opacity-50 disabled:cursor-default",
            triggerLively() &&
              "transition-[translate,box-shadow] duration-150 motion-reduce:transition-none",
            triggerLively() && !open() && "hover:-translate-y-0.5",
            clearableValue() && "pr-10",
            own.triggerClass,
            own.className,
            trigger()?.class,
            trigger()?.className,
          )}
          style={[
            {
              backgroundColor: token("yan-card"),
              boxShadow: [
                {
                  x: 0,
                  y: open() ? 1 : 4,
                  color: token(invalid() ? "yan-coral-edge" : "yan-sakura-edge"),
                },
              ],
              translate: open() ? [0, 3] : undefined,
            },
            own.triggerStyle,
            trigger()?.style,
            { transform: wobble.transform },
          ]}
        >
          <ValueContext.Provider
            value={{
              title: () => chosen()?.title,
              placeholder,
              setPlaceholder: props.compound.setPlaceholder,
            }}
          >
            {() => {
              const children = trigger()?.children;
              if (children != null) return children;
              if (own.renderValue) {
                return <View class="flex-1 min-w-0">{own.renderValue(chosen())}</View>;
              }
              return <SelectValue />;
            }}
          </ValueContext.Provider>

          <If when={!clearableValue()}>
            <View
              accessible={false}
              class="relative size-7 shrink-0 items-center justify-center rounded-full pointer-events-none"
              style={candySurface("sakura", 2)}
            >
              <Specular />
              <View style={{ rotate }}>
                <Chevron />
              </View>
            </View>
          </If>
        </View>
      }
    />
  );
}
