import { MonitorLinear, MoonLinear, SunLinear } from "icon-solar";
import { Text } from "nsh";
import { Icon } from "nsh-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/yan";
import { useTheme } from "~/hooks/use-theme";

const themes = {
  light: { label: "Claro", icon: SunLinear },
  dark: { label: "Escuro", icon: MoonLinear },
  system: { label: "Sistema", icon: MonitorLinear },
};

export function ThemeDropdown() {
  const { mode, select } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        size="icon"
        variant="ghost"
        intensity="off"
        accessibilityLabel="Alterar tema"
        tooltip={`Tema: ${themes[mode()].label}`}
      >
        <Icon icon={themes[mode()].icon} size={20} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" intensity="subtle" class="w-48">
        <DropdownMenuLabel>Tema</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={mode()} onValueChange={select}>
          {Object.entries(themes).map(([value, theme]) => (
            <DropdownMenuRadioItem value={value} accessibilityLabel={theme.label}>
              <Icon icon={theme.icon} size={18} />
              <Text>{theme.label}</Text>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
