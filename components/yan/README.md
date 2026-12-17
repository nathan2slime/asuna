# Yan para NSH

Adaptação nativa dos [21 componentes e dois adornos do Yan](https://github.com/meokisama/yan/blob/1a11fbfe813b59115f5f659dcf9768de11c6f978/registry/index.ts), de Meoki, sob [licença MIT](./LICENSE).

## Imports

Importe os componentes pela [entrada do Yan](./index.ts) ou diretamente pelo arquivo em `kebab-case`, como em `import { DropdownMenu, DropdownMenuTrigger } from "~/components/yan/dropdown-menu"`.

O tema Sakura fica em [theme.json](./theme.json). O NSH carrega esse arquivo pelo campo `theme` do projeto. Os componentes usam `nsh`, `nsh/base`, `nsh-icon` e [`icon-solar`](../../ext/icon-solar/README.md). Os [Solar Icons](https://www.figma.com/community/file/1166831539721848736) são de 480 Design, sob [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Exemplo

```tsx
import { signal, View } from "nsh";
import { Button, Input, Label, Toaster, toast, YanEffects } from "~/components/yan";

function Greeting() {
  const name = signal("");
  return (
    <View class="gap-3 p-6">
      <Label required>Nome</Label>
      <Input accessibilityLabel="Nome" value={name()} onChange={(e) => name.set(e.value)} />
      <Button
        color="peach"
        disabled={!name().trim()}
        onPress={() => toast.success("Olá, " + name() + "!")}
      >
        Cumprimentar
      </Button>
      <Toaster />
      <YanEffects />
    </View>
  );
}
```

## Componentes

| Grupo        | Exportações e uso                                                                                                                                                                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ações        | `Button` aceita `onPress`, `color`, `size`, `variant` e `intensity`. As variantes são `default`, `outline`, `destructive`, `ghost` e `link`.                                                                                                                               |
| Identidade   | `Avatar` recebe `name`, `src`, `fallback` e `emote`. Agrupe com `AvatarGroup`. `Badge` oferece `dot` e a variante `outline`.                                                                                                                                               |
| Cartões      | Combine `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent` e `CardFooter`. Use `ears="neko"`, `"kitsune"` ou `"kuma"`.                                                                                                                                    |
| Texto        | `Label` recebe `required` e `focused`. Use `htmlFor` com o mesmo `id` do `Input` ou `Textarea` para focar o campo ao pressionar o rótulo. Passe `accessibilityLabel` ao campo. `Input` e `Textarea` usam `value` ou `defaultValue` e `onChange({ value })`.                |
| Escolhas     | `Switch` e `Checkbox` aceitam `checked`, `defaultChecked` e `onChange({ checked })`. Combine `RadioGroup` e `RadioGroupItem` com valores de texto.                                                                                                                         |
| Seleção      | `Select` usa `items={[{ value: "a", title: "A" }]}`, com `group` e `disabled` opcionais em cada item. Para ativar a busca, passe `searchable`.                                                                                                                             |
| Medição      | `Slider` aceita `value` e `defaultValue` como número, `[valor]` ou `[início, fim]`. `onValueChange` e `onValueCommit` recebem uma lista. `Progress` usa percentual de 0 a 100 ou `indeterminate`.                                                                          |
| Carregamento | `Skeleton` mostra o conteúdo quando `loaded` passa a ser verdadeiro.                                                                                                                                                                                                       |
| Abas         | Use `Tabs` com `defaultValue` ou `value` e `onValueChange`. Coloque `TabsTrigger` em `TabsList` e associe cada `TabsContent` pelo mesmo `value`.                                                                                                                           |
| Seções       | `Accordion type="single"` recebe um texto e aceita `collapsible`. Use `type="multiple"` para abrir vários itens com uma lista. A API nativa com `multiple` e `onChange` continua aceitando listas. Dentro de `AccordionItem`, use `AccordionTrigger` e `AccordionContent`. |
| Diálogo      | `Dialog` contém `DialogTrigger` e `DialogContent`. Use `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter` e `DialogClose`. Informe `accessibilityLabel` em `DialogContent`.                                                                                |
| Menu         | `DropdownMenu` recebe `trigger` e filhos `DropdownMenuItem`, `DropdownMenuCheckboxItem`, `DropdownMenuRadioGroup`, `DropdownMenuRadioItem`, `DropdownMenuSub`, `DropdownMenuGroup`, `DropdownMenuLabel`, `DropdownMenuShortcut` e `DropdownMenuSeparator`.                 |
| Balões       | Use `<Popover trigger={<Button>Abrir</Button>}>` com `PopoverClose` e a prop `tooltip={<Tooltip>Ajuda</Tooltip>}` em um controle. `TooltipProvider` define o atraso em milissegundos.                                                                                      |
| Avisos       | Monte um `Toaster` na raiz. Use `toast("Texto")`, `toast.success`, `toast.error` e `toast.dismiss(id)`. Para controlar a apresentação manualmente, use `Toast`.                                                                                                            |
| Adornos      | `Ears`, também exportado como `CardEars`, e `Tail` são desenhados com `Canvas`. Reserve espaço em torno do contêiner para o desenho.                                                                                                                                       |

## Animações e partículas

Monte `<YanEffects />` uma vez na raiz da tela, como em [app.tsx](../../app.tsx). A camada usa o Canvas do NSH e só desenha enquanto há efeitos ativos. O diálogo instala uma camada própria enquanto estiver aberto. O código em [yan-fx.tsx](./yan-fx.tsx) adapta o [módulo original](https://github.com/meokisama/yan/blob/1a11fbfe813b59115f5f659dcf9768de11c6f978/registry/yan/lib/yan-fx.ts).

```tsx
import { Button, fxRecipes } from "~/components/yan";

<Button color="mint" fx={fxRecipes.confetti} sfx="やった！">Confetti</Button>
<Button intensity="subtle" fx={{ shapes: ["star"], count: 5 }}>Stars</Button>
<Button sfx={false}>Sem texto animado</Button>
```

O padrão `kawaii` usa o conjunto completo de efeitos. `subtle` suaviza a animação e `off` a desativa. A preferência do sistema por movimento reduzido prevalece. A prop `sfx` escolhe uma onomatopeia visual. As receitas de `fxRecipes` são `sparkles`, `hearts`, `stars`, `petals`, `bubbles` e `confetti`.

As funções de efeitos também estão disponíveis em [lib/yan-fx.ts](../../lib/yan-fx.ts). Para efeitos manuais, use `createAnchor()`, passe `ref={anchor.ref}` ao elemento e chame `anchor.at(rect => bloom(rect))`. A posição inclui o deslocamento da rolagem. Também estão disponíveis `burst`, `burstFromEvent`, `puff`, `speedLines`, `emote`, `fly`, `glow` e `impact`.

## Composição

```tsx
<DropdownMenu>
  <DropdownMenuTrigger asChild>
    <Button sfx={false}>Mochi menu</Button>
  </DropdownMenuTrigger>
  <DropdownMenuContent tail class="w-56">
    <DropdownMenuLabel>Order</DropdownMenuLabel>
    <DropdownMenuItem onSelect={() => toast("Adicionado")}>Add to box</DropdownMenuItem>
  </DropdownMenuContent>
</DropdownMenu>;
```

Também é possível compor `DropdownMenuSubTrigger` e `DropdownMenuSubContent`, `AvatarImage` e `AvatarFallback`, `DialogOverlay`, `PopoverAnchor`, `PopoverTrigger` e `PopoverContent`, `TooltipTrigger` e `TooltipContent`. O modo composto de `Select` aceita `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectGroup`, `SelectLabel`, `SelectItem`, `SelectSeparator`, `SelectScrollUpButton` e `SelectScrollDownButton`. Para listas grandes com busca, use a prop `items` do NSH.

Os exemplos web precisam de alguns ajustes para o NSH. Use `class`, `onPress`, `signal`, `Text` e `View`. Em gatilhos e ações de fechamento, `asChild` permite usar um `Button` do Yan. Os efeitos usam pontos ou retângulos medidos em vez de elementos do DOM. O NSH controla o posicionamento das janelas, a navegação por teclado e os painéis nativos em telas pequenas.

Confira os exemplos com `nsh check`, `nsh test` e `nsh test --target windows`.
