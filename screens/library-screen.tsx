import { Text, View } from "nsh";

export function LibraryScreen(props: { category: "Anime" | "Manga" }) {
  return (
    <View class="flex-1 p-5 gap-2">
      <Text class="text-2xl font-extrabold text-yan-ink">{props.category}</Text>
      <Text class="text-sm text-yan-muted-foreground">Nenhum item na biblioteca.</Text>
    </View>
  );
}
