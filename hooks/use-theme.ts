import { cleanup, Storage, setColorScheme, signal } from "nsh";

const storageKey = "appearance";
type ThemeMode = Parameters<typeof setColorScheme>[0];

function isThemeMode(value: string | null): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

export function useTheme() {
  const mode = signal<ThemeMode>("light");
  let restoring = true;

  function apply(value: ThemeMode) {
    setColorScheme(value);
    mode.set(value);
  }

  void Storage.getItem(storageKey)
    .then((saved) => {
      if (restoring && isThemeMode(saved)) apply(saved);
    })
    .catch((error) => console.warn("Could not restore theme", error));

  cleanup(() => {
    restoring = false;
  });

  function select(value: string) {
    if (!isThemeMode(value)) return;
    restoring = false;
    apply(value);
    void Storage.setItem(storageKey, value).catch((error) =>
      console.warn("Could not save theme", error),
    );
  }

  return { mode, select };
}
