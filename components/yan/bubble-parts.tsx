import { split } from "nsh";
import { Button, type ButtonProps } from "~/components/yan/button";
import type { FxProps } from "~/components/yan/effects";

export interface BubbleOptions extends FxProps {
  tail?: boolean;
  hideArrow?: boolean;
}
export type Trigger = ButtonProps & { asChild?: boolean };
export function TriggerButton(props: Trigger) {
  const [p, rest] = split(props, ["asChild", "children"]);
  return p.asChild ? p.children : <Button {...rest}>{p.children}</Button>;
}
