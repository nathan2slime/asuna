import { View } from "nsh";
import { NavPage, NavStack } from "nsh/base";
import { isAvailable } from "nsh/desktop";
import type { MediaDetectionState } from "~/hooks/use-media-detection";
import { useNavigation } from "~/hooks/use-navigation";
import { pages } from "~/pages";

type Props = { media: MediaDetectionState };

export function AppRoutes(props: Props) {
  const { stack } = useNavigation();

  return (
    <NavStack state={stack} class="flex-1" testID="app-routes">
      {(path) => {
        const page = pages.find((item) => item.path === path);
        if (!page) throw new Error(`Unknown route: ${path}`);

        return (
          <NavPage
            animation="fade"
            title={page.label}
            // headerVisible={false}
            testID={`route:${path}`}
            statusBar={{ animated: true, foreground: "dark" }}
          >
            <View class={`bg-background p-4 w-full h-full ${isAvailable ? "rounded-ss-4xl" : ""}`}>
              {page.render(props.media)}
            </View>
          </NavPage>
        );
      }}
    </NavStack>
  );
}
