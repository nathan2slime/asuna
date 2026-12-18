import type { MediaSession, PlaybackState } from "media-detection";
import { Text, View } from "nsh";
import { Card } from "~/components/yan";

const stateLabels: Record<PlaybackState, string> = {
  playing: "Reproduzindo",
  paused: "Pausada",
  stopped: "Parada",
  changing: "Em transição",
  unknown: "Desconhecido",
};

export function MediaCard(props: { session: MediaSession }) {
  return (
    <Card color="lavender" intensity="off">
      <View class="p-5 gap-1">
        <Text class="font-bold text-yan-ink">{props.session.title || "Sem título"}</Text>
        <Text class="text-sm text-yan-ink">Estado: {stateLabels[props.session.state]}</Text>
        <Text class="text-sm text-yan-ink">
          Artistas: {props.session.artists.join(", ") || "-"}
        </Text>
        <Text class="text-sm text-yan-ink">ID: {props.session.sourceId}</Text>
        <Text class="text-sm text-yan-ink">Álbum: {props.session.album || "-"}</Text>
      </View>
    </Card>
  );
}
