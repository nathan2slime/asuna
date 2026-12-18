import { Scroll, Text, View } from "nsh";

import { MediaCard } from "~/components/media-card";
import { Button } from "~/components/yan";
import type { MediaDetectionState } from "~/hooks/use-media-detection";

export function MediaScreen(props: { media: MediaDetectionState }) {
  const media = props.media;

  return (
    <Scroll class="flex-1" testID="media-screen">
      <View class="p-5 gap-4">
        {media.access() === false && (
          <Button color="sakura" onPress={media.openSettings}>
            Permitir acesso a notificações
          </Button>
        )}
        {media.error() !== "" && <Text class="text-sm text-destructive">{media.error()}</Text>}
        {media.sessions().map((session) => (
          <MediaCard session={session} />
        ))}
        {media.sessions().length === 0 && !media.error() && media.access() !== false && (
          <Text class="text-sm text-yan-ink">Nenhuma mídia encontrada.</Text>
        )}
      </View>
    </Scroll>
  );
}
