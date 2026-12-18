# CI e releases do Asuna

O fluxo [CI](workflows/ci.yml) executa em paralelo as verificações de código, os testes Rust do Solar e a validação do app. Para reproduzir os testes localmente, use `pnpm test:solar` e `pnpm test:ui`. A suíte [ui.test.ts](../tests/ui.test.ts) registra os arquivos `.spec.tsx` para o NSH.

## Gerar os pacotes

Em **Actions → Release → Run workflow**, escolha a branch para gerar e validar os arquivos sem publicar. Eles ficam disponíveis nos artefatos da execução por 14 dias.

Ao publicar uma release ou pré-release no GitHub, o [fluxo Release](workflows/release.yml) executa a CI e compila as três plataformas em paralelo. Uma tag como `v1.2.3` ou `v1.2.3-rc.1` define a versão. Para outras tags e execuções manuais, vale a versão em `nsh.json`. O número de build soma o campo `build` ao número da execução.

Depois de validar todos os pacotes, o fluxo anexa seis arquivos e `SHA256SUMS.txt` à release. Reexecutar a publicação substitui anexos com os mesmos nomes.

| Plataforma     | Arquivos                                                                  |
| -------------- | ------------------------------------------------------------------------- |
| Android        | APK para ARM64 e ARMv7.                                                   |
| Windows x86_64 | Instalador `-setup.exe` e ZIP portátil com o executável e os recursos.    |
| Linux x86_64   | AppImage, binário ELF e arquivo `.tar.gz` com o binário e a pasta `nsh/`. |

No Linux, use `chmod +x` no AppImage após o download. Para usar o binário ELF, mantenha a pasta `nsh/` do arquivo `.tar.gz` ao lado dele. As duas formas usam GTK 4.14 ou superior e WebKitGTK 6.0 do sistema.

## Assinatura Android

Em **Settings → Secrets and variables → Actions**, configure os secrets do repositório para assinar o APK com uma chave estável.

| Secret                      | Conteúdo                                               |
| --------------------------- | ------------------------------------------------------ |
| `ANDROID_KEYSTORE_BASE64`   | Keystore codificado em Base64.                         |
| `ANDROID_KEY_ALIAS`         | Nome da chave dentro do keystore.                      |
| `ANDROID_KEYSTORE_PASSWORD` | Senha do keystore.                                     |
| `ANDROID_KEY_PASSWORD`      | Senha da chave, se for diferente da senha do keystore. |

Sem esses secrets, o fluxo publica um `-debug.apk` assinado com a chave temporária do runner. Esse arquivo serve para testes. Uma nova chave pode exigir a desinstalação da versão anterior. Se a configuração estiver incompleta, a publicação para antes de anexar os pacotes.
