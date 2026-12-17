# Solar Icons para NSH

O módulo usa os SVGs de [Solar Icons](https://www.figma.com/community/file/1166831539721848736), de **480 Design**, sob [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Os arquivos vêm de [@solar-icons/static](https://github.com/saoudi-h/solar-icons/tree/main/packages/static), de Saoudi Hakim. O gerador preserva os desenhos e codifica cada SVG como uma URI de dados. O componente nativo aplica a cor do texto.

## Preparação

Na raiz do Asuna, em uma instalação nova, execute os comandos abaixo. O primeiro instala a versão de `@solar-icons/static` fixada no lockfile. O segundo executa o gerador e verifica os tipos.

```powershell
pnpm --dir ext install --frozen-lockfile
nsh check
```

Por padrão, [build.rs](./build.rs) lê `ext/node_modules/@solar-icons/static/dist/icons.json`. A variável opcional `SOLAR_ICONS_DIR` aponta para outra instalação do pacote, na pasta que contém `dist`.

## TSX

```tsx
import { Icon } from "nsh-icon";
import { HeartBoldDuotone, CloseLinear } from "icon-solar";

<Icon icon={HeartBoldDuotone} size={24} class="text-yan-sakura-edge" />
<Icon icon={CloseLinear} size={16} strokeWidth={2} label="Fechar" />
```

Passe `strokeWidth` diretamente ao `Icon`, em unidades do SVG (24 × 24). Em `Linear`, `Broken` e `LineDuotone`, o valor substitui a espessura do traço. Em `Bold`, `BoldDuotone` e `Outline`, ele acrescenta um contorno ao preenchimento. Sem a prop, o desenho mantém a aparência original. A classe `stroke-2` no botão não altera o SVG do ícone.

Use imports nomeados para o NSH incluir apenas as variantes referenciadas. Os nomes usam PascalCase e terminam em `Bold`, `BoldDuotone`, `Broken`, `Linear`, `LineDuotone` ou `Outline`. Por exemplo, `alt-arrow-down-bold` vira `AltArrowDownBold`. Nomes iniciados por algarismos recebem o prefixo `Icon`.

## Rust

A macro [define_solar_icons!](./src/macros.rs) cria as constantes do tipo `nsh_icon::Icon`. Os mesmos nomes e URIs alimentam os exports de TSX. O arquivo `tsx/generated.ts` é gerado durante a compilação.

```rust
use icon_solar::{icon_set, SolarIcons};

icon_set!(pub Controls, [SolarIcons::MinusBold, SolarIcons::CloseBold]);
assert_eq!(Controls::get("close-bold"), Some(SolarIcons::CloseBold));
let close = SolarIcons::CloseLinear.src_with_stroke_width(2.0);
```

A feature opcional `all` expõe a tabela completa em `ALL_ICONS`. Para testar as constantes e a tabela, execute `cargo test --manifest-path ext/icon-solar/Cargo.toml --all-features`.
