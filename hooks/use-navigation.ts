import { context } from "nsh";
import type { NavStackState } from "nsh/base";

export type AppRoute = "media";

export const NavigationContext = context<NavStackState<AppRoute> | null>(null);

export function useNavigation() {
  const navigation = NavigationContext();
  if (!navigation) throw new Error("useNavigation requires a NavigationContext.Provider");
  return navigation;
}
