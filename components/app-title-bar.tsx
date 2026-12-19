import { CloseLinear, CopyLinear, MinusLinear, StopLinear } from "icon-solar";
import { Image, platform, Text, View } from "nsh";
import { TitleBar } from "nsh/base";
import { currentWindow, type WindowControl } from "nsh/desktop";
import { Icon } from "nsh-icon";
import logo from "~/assets/asuna.png";
import { Notifications } from "~/components/notifications";
import { Button } from "~/components/yan";

const controlColors = { minimize: "peach", maximize: "mint", close: "sakura" } as const;

type WindowButtonProps = {
  control: WindowControl;
  label: string;
  icon: string;
};

const WindowButton = (props: WindowButtonProps) => {
  const win = currentWindow();

  const activate = () => {
    if (props.control === "close") {
      if (platform.os === "windows" || platform.os === "linux") {
        win.hide();
      } else {
        win.close();
      }
      return;
    } else if (props.control === "maximize") {
      const state = win.state();

      if (state) {
        win.setMode(state.mode === "maximized" ? "normal" : "maximized");
      }

      return;
    } else if (props.control === "minimize") {
      win.minimize();
      return;
    }
  };

  return (
    <Button
      desktop={{ windowControl: props.control }}
      onPress={activate}
      accessibilityLabel={props.label}
      tooltip={props.label}
      color={controlColors[props.control]}
      size="icon"
      variant="ghost"
      class={`${props.control === "close" ? "hover:bg-destructive" : ""} h-9 rounded-none`}
      intensity="off"
    >
      <Icon icon={props.icon} size={15} strokeWidth={2} />
    </Button>
  );
};

export const AppTitleBar = () => {
  const win = currentWindow();
  const maximized = () => win.state()?.mode === "maximized";

  return (
    <TitleBar class="h-10 flex justify-between items-center shrink-0 bg-card">
      <View class="flex-row items-center gap-2 justify-center">
        <Image src={logo} class="h-6 w-6 ml-2" />

        <Text>Asuna</Text>
      </View>
      <View class="flex-row flex h-full gap-2 items-center">
        <Notifications />

        <View class="flex-row flex h-full items-center">
          <WindowButton control="minimize" label="Minimizar" icon={MinusLinear} />
          <WindowButton
            control="maximize"
            label={maximized() ? "Restaurar" : "Maximizar"}
            icon={maximized() ? CopyLinear : StopLinear}
          />
          <WindowButton control="close" label="Fechar" icon={CloseLinear} />
        </View>
      </View>
    </TitleBar>
  );
};
