import { NavPage, NavStack } from "nsh/base";
import type { MediaDetectionState } from "~/hooks/use-media-detection";
import { useNavigation } from "~/hooks/use-navigation";
import { MediaScreen } from "~/screens/media-screen";

type Props = { media: MediaDetectionState }

export function AppRoutes(props: Props) {
  const navigation = useNavigation();
  const screens = {
    media: () => <MediaScreen media={props.media} />,
  };

  return (
    <NavStack state={navigation} class="flex-1" testID="app-routes">
      {(route) => (
        <NavPage headerVisible={false} testID={`route-${route}`}>
          {screens[route]()}
        </NavPage>
      )}
    </NavStack>
  );
}
