# App para PC (Windows)

Janela própria do Bunker System, feita com [Tauri 2](https://v2.tauri.app). Abre o mesmo sistema publicado na Cloudflare: mesmos dados, mesmas telas, e o mesmo modo offline (as OS abertas sem internet ficam guardadas e são enviadas quando a conexão volta).

## Gerar o instalador

1. Publique o sistema na Cloudflare e copie o endereço (hoje: `https://bunker-the-system.bunkeraoficina.workers.dev`, já vem preenchido).
2. No GitHub: **Actions → App para PC → Run workflow**, cole o endereço e confirme.
3. Quando terminar (uns 10–15 min), baixe `bunker-system-windows` no fim da página da execução. Dentro tem o instalador `.exe` (e um `.msi`).

O instalador não é assinado, então o Windows pode mostrar "O Windows protegeu o computador": clique em **Mais informações → Executar assim mesmo**.

Se o endereço do site mudar, gere de novo.
