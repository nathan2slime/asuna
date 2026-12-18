import { mount } from "nsh";
import { createNavStack } from "nsh/base";
import "~/assets/fonts/signika.ttf";
import { AppLayout } from "~/components/app-layout";
import { useMediaDetection } from "~/hooks/use-media-detection";
import { NavigationContext } from "~/hooks/use-navigation";
import { useSystemTray } from "~/hooks/use-system-tray";
import { type AppRoute, homePath } from "~/pages";
import { AppRoutes } from "~/routes";

function App() {
  const navigation = createNavStack<AppRoute>([homePath]);
  const media = useMediaDetection(3000);
  useSystemTray(media.sessions);

  return (
    <NavigationContext.Provider value={navigation}>
      <AppLayout>
        <AppRoutes media={media} />
      </AppLayout>
    </NavigationContext.Provider>
  );
}

mount(App);
