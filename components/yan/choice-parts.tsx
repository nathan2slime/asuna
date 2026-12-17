import { type JSX, Text } from "nsh";
import type { FxProps } from "~/components/yan/effects";

export const row =
  "flex-row items-center gap-2.5 text-sm font-bold text-foreground disabled:opacity-50";
export function Caption(props: { children?: JSX.Element }) {
  return <>{typeof props.children === "string" ? <Text>{props.children}</Text> : props.children}</>;
}

export interface ToggleOptions extends FxProps {
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}
