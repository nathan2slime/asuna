import { context } from "nsh";
import type { NavStackState } from "nsh/base";
import { type AppRoute, homePath, pages } from "~/pages";

export const NavigationContext = context<NavStackState<AppRoute> | null>(null);

export function useNavigation() {
  const stack = NavigationContext();
  if (!stack) throw new Error("useNavigation requires a NavigationContext.Provider");

  const path = () => stack.routes().at(-1) ?? homePath;
  const navigate = (value: string) => {
    const page = pages.find((item) => item.path === value);
    if (!page || page.path === path()) return;
    // Keep Back pointing to Overview instead of stacking every tab selection.
    stack.setRoutes(page.path === homePath ? [homePath] : [homePath, page.path]);
  };

  return { stack, path, navigate };
}
