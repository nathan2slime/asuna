import { mount, View } from "nsh";

import { isAvailable as isDesktop } from "nsh/desktop";
import { isAvailable as isMobile } from "nsh/mobile";

import { AppTitleBar } from "~/components/app-title-bar";
import { Toaster, YanEffects } from "~/components/yan";

import "~/assets/fonts/signika.ttf";

const App = () => {
  return (
    <View class="bg-background h-screen w-screen flex flex-col font-sans text-foreground">
      {isMobile && <View testID="mobile-top-inset" style={{ height: 30 }} />}
      {isDesktop && <AppTitleBar />}

      <Toaster position="bottomRight" intensity="kawaii" paws={true} limit={4} />
      <YanEffects />
    </View>
  );
};

mount(App);
