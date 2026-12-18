import { type JSX, View } from "nsh";
import { isAvailable as isDesktop } from "nsh/desktop";
import { isAvailable as isMobile } from "nsh/mobile";
import { AppTitleBar } from "~/components/app-title-bar";
import { Toaster, YanEffects } from "~/components/yan";

type LayoutProps = { children: JSX.Element };

const DesktopLayout = (props: LayoutProps) => {
  return (
    <>
      <AppTitleBar />
      <View class="flex-1 flex-row">{props.children}</View>
    </>
  );
}

const MobileLayout = (props: LayoutProps) => {
  return (
    <>
      <View testID="mobile-top-inset" style={{ height: 30 }} />
      {props.children}
    </>
  );
}

export const AppLayout = (props: LayoutProps) => {
  return (
    <View class="bg-background h-screen w-screen flex flex-col font-sans text-foreground">
      {isDesktop ? (
        <DesktopLayout>{props.children}</DesktopLayout>
      ) : isMobile ? (
        <MobileLayout>{props.children}</MobileLayout>
      ) : (
        props.children
      )}

      <Toaster position="bottomRight" intensity="kawaii" paws={true} limit={4} />
      <YanEffects />
    </View>
  );
}
