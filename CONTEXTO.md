# Contexto e registro de alterações

Regra do projeto: **toda alteração no plano ou no sistema entra aqui**, com data, o que mudou e por quê, a mais recente primeiro. O planejamento completo fica no documento [Bunker System — Planejamento](https://claude.ai/artifact/XRCfAnB5coUsJB1VBfW63u); este arquivo é o registro do que foi feito no código.

## Decisões em vigor

- Três formas de acesso, mesmo código e mesmo banco, mesmas funções: site no celular (iPhone/Android, atalho na tela inicial), site no PC e app para PC (Windows) feito com Tauri, que abre o sistema numa janela nativa e se atualiza sozinho. Sem app de loja para celular: o pai usa iPhone.
- Cadastro é feito no notebook, sem fotos. Checklist de entrada e fotos na OS são **opcionais e desligados por padrão** (Configurações).
- Supabase fica numa conta da própria oficina (organização "Bunker System", projeto `rsmkdpfjxtubxmiwugka`, região São Paulo (sa-east-1)), separada das contas pessoais.
- Visual segue o site da Bunker: fundo escuro, amarelo `#daab12`, fontes Big Shoulders Stencil, IBM Plex Sans e Share Tech Mono, logo do capacete com o símbolo de risco.
- Modo offline (pedido em 17/12/2026): cadastros e OS funcionam sem internet, ficam guardados no navegador (IndexedDB) e sobem sozinhos quando a conexão volta. OS offline recebe número provisório; o definitivo vem do servidor. Conflito: vale a última alteração de cada campo, histórico guarda as duas. Login, link de aprovação, WhatsApp e financeiro exigem internet.
- Perfis: dono, atendente, mecânico. Financeiro só para o dono.
- Toda tabela nova recebe o gatilho de histórico (`registrar_alteracao`).

## Fases

| Fase | Conteúdo | Situação |
|---|---|---|
| 0 | Fundação: repositório, banco, hospedagem (Cloudflare), login com perfis, histórico, layout com a marca | Pronta e publicada na Cloudflare (bunker-the-system.bunkeraoficina.workers.dev) |
| 1 | Cadastros, OS com checklist opcional, modo offline com sincronização, app para PC (Tauri), quadro da oficina, Lista de OS, orçamento por PDF/WhatsApp/link, caixa do dia | Pronta no código; falta publicar e testar com login de verdade |
| 2 | Lançamentos, contas a pagar/receber, dashboard financeiro, importação da planilha do Excel | Pronta no código; falta a planilha real para importar |
| 3 | Estoque, compras, kits de revisão, comissões, agenda, PDV | Pronta no código; banco aplicado no Supabase |
| 4 | Histórico da moto, lembretes, garantia, link de acompanhamento, pesquisa, DRE e relatórios | Pronta no código; banco aplicado no Supabase |
| 5 | Notas fiscais via emissor | Estrutura pronta (registro manual), banco aplicado; falta o contador definir regime e emissor |
| Virada | Importar dados do OficinaSystem | Publicada (Configurações > Importar dados) e SQL aplicado; falta o dono importar o ZIP |

## Registro de alterações

### 21/12/2026 — Frente D (3/3): inventário com segunda conferência e relatório de divergências

**O que mudou**
- Telas novas **Inventário** (`/estoque/inventario` e `/estoque/inventario/[id]`, dono e atendente; item no menu Peças e botão no Estoque).
- Abrir (`abrir_inventario`): as peças que mais saem primeiro (saídas por OS e balcão nos últimos 90 dias; padrão: as 50 de maior giro), todas as peças ativas, só as abaixo do mínimo ou uma prateleira. Um inventário aberto por vez.
- Contagem cega (`itens_para_contar`, `contar_item`): quem conta não vê o saldo do sistema (os itens só são lidos direto pelo dono). O banco guarda o saldo do sistema na hora de cada contagem; a diferença é contagem − esse saldo, então vendas feitas depois da contagem não se perdem no ajuste.
- **Segunda conferência**: peça com diferença precisa ser contada de novo por outra pessoa (a mesma pessoa é recusada). Vale a segunda contagem. O dono pode apagar as contagens de uma peça para recontar (`recontar_item`).
- **Relatório de divergências** (só dono): sistema, 1ª contagem e quem contou, 2ª e quem conferiu, diferença, valor em custo, ajuste e quem ajustou.
- **Concluir** (`concluir_inventario`, só dono, motivo obrigatório; recusado se faltar segunda conferência): lança um movimento de ajuste por peça com diferença, ligado ao inventário (`movimentos_estoque.inventario_id`), com quem ajustou e o motivo. Peça não contada fica como está. **Cancelar** fecha sem mexer em saldo.
- Tabelas novas `inventarios` e `inventario_itens` (RLS, gatilho de histórico; escrita só pelas funções).
- Migração `20261221000402_inventario.sql`. Teste: `tests/sql/t_d_inventario.sql` (alto giro, contagem cega, mesma pessoa recusada, venda no meio, ajuste pela diferença, responsável, prateleira, cancelar, permissões).

**Por quê**: relatório de auditoria, "Entregas funcionais recomendadas" (inventário com contagem física, segunda conferência, relatório de divergências, prioridade a alto giro e responsável pelo ajuste).

### 21/12/2026 — Frente D (2/3): conciliação bancária e de Pix

**O que mudou**
- Tela nova **Conciliação bancária** (`/financeiro/conciliacao`, só o dono, item no menu Dinheiro e botão no Dashboard). O dono escolhe a conta e importa o extrato do banco em **OFX** ou **CSV** (lido no navegador por `src/lib/extrato.ts`: formatos brasileiros de valor e data, Windows-1252, cabeçalho depois de linhas soltas, colunas de crédito/débito, linhas de saldo ignoradas).
- Tabelas novas `extratos` e `extrato_linhas` (RLS: só o dono lê; ninguém grava direto; gatilho de histórico). Linha repetida não entra duas vezes: chave única por conta (FITID do OFX, identificador do CSV ou data + valor + descrição + ordem).
- Casamento automático no banco (`conciliar_automatico`, roda a cada importação): lançamento pago da mesma conta, mesmo valor e sentido, até 3 dias de diferença (cartão e dinheiro ficam de fora); repasse do cartão casa com um recebível de mesmo valor ou com a soma dos recebíveis de um dia (da máquina ou de todas), até 5 dias antes, e dá baixa neles.
- O que sobra é resolvido à mão, com sugestões na tela (`src/lib/conciliacao.ts`): casar com um lançamento (`conciliar_linha`; se estava em aberto, fica pago na data do banco), casar com recebíveis (`conciliar_linha_recebiveis`, a soma tem de bater), criar o lançamento pago a partir da linha (`criar_lancamento_da_linha`, ex.: tarifa) ou deixar de fora com motivo (`ignorar_linha`). Tudo pode ser desfeito (`desfazer_conciliacao`). Lançamento apagado devolve a linha para pendente. Recebível baixado pelo extrato só volta pela conciliação.
- **Fechamento do período** (`fechamento_conciliacao`), mostrado no topo da tela: linhas do banco sem par, lançamentos pagos que o banco não mostra (só no período coberto pelos extratos), repasses de cartão atrasados e saldo do sistema x saldo do banco (OFX). O Dashboard avisa quando há linha do extrato pendente.
- Migração `20261221000401_conciliacao_bancaria.sql`. Testes: `tests/sql/t_d_conciliacao.sql` (Pix, boleto, repasse somado, reimportação, fechamento, manual, tarifa, ignorar, desfazer, permissões) e `tests/extrato.test.ts`, `tests/conciliacao.test.ts`.

**Pendente**
- Para o repasse do cartão casar com o extrato, o dono precisa dizer em cada máquina a "Conta onde cai" (hoje as 3 máquinas estão sem conta).

**Por quê**: relatório de auditoria, "Entregas funcionais recomendadas" (conciliação bancária e de Pix, divergências antes do fechamento).

### 21/12/2026 — Frente D (1/3): recebíveis da maquininha por operadora e bandeira

**O que mudou**
- Tabela nova `recebiveis_cartao` (RLS: só o dono lê; ninguém grava direto; gatilho de histórico): cada recebimento em cartão pago gera o que a operadora vai repassar, uma linha por parcela, com data prevista, bruto, taxa e líquido. Prazo e taxa vêm da máquina (`maquinas_cartao`, frente B): débito cai em `dias_debito`; crédito em `dias_credito` e cada parcela seguinte 30 dias depois. Sábado e domingo passam para segunda (feriados não). A taxa é a mesma já gravada no recebimento (`taxa_cartao`), dividida entre as parcelas em centavos exatos.
- Máquina ganhou **operadora** (Stone, Cielo...) e **Parcelado cai de uma vez** (antecipação: uma linha só). Recebimento em cartão ganhou **bandeira** (opcional, `lancamentos.bandeira`, gravada por `definir_bandeira`).
- Gatilho em `lancamentos`: mudar valor, taxa, máquina, forma, parcelas, data, conta ou bandeira refaz os recebíveis ainda não recebidos (os já recebidos não mudam). Estorno cancela as parcelas previstas; apagar o estorno volta para previsto.
- Tela nova **Recebíveis do cartão** (`/financeiro/recebiveis`, só o dono, item no menu Dinheiro): a receber, próximos 7 dias, atrasados, taxas; totais por operadora/máquina, por bandeira e por dia; marcar como recebido (um ou todos os atrasados) e desfazer (`liquidar_recebiveis`, `reabrir_recebivel`). A conciliação bancária (próximo PR) vai marcar sozinha quando achar o repasse no extrato.
- Recebimentos em cartão que já existiam ganharam recebíveis; o que devia ter caído antes de 21/12/2026 ficou como "Considerado recebido (anterior ao controle)".
- Migração `20261221000400_recebiveis_cartao.sql`. Testes: `tests/sql/t_d_recebiveis.sql` (débito, crédito 3x em centavos, antecipado, liquidar, estorno, permissões) e `tests/recebiveis.test.ts`.

**Por quê**: relatório de auditoria, "Entregas funcionais recomendadas" (recebíveis por operadora, prazos e taxas).

### 21/12/2026 — Frente E: cópia de segurança diária fora do banco (Cloudflare R2)

**O que mudou**
- **Cópia automática todo dia às 3h (Brasília)**: Cron Trigger do Worker (`wrangler.jsonc`, `"0 6 * * *"` UTC). O Worker agora entra por `worker-bunker.ts` (site do OpenNext + o horário agendado), que chama por dentro a rota `/api/copia-automatica` com a chave secreta do Supabase que o Worker já tem (de fora, sem a chave, a rota responde 404).
- A cópia é a **mesma exportação completa** do botão Exportar dados (PR 20): um CSV por tabela, manifesto com versão do formato, total por tabela e somas; se alguma contagem não bater, a cópia é recusada e registrada como falha. Vai para o bucket R2 `bunker-copias` com a contagem nos metadados.
- **Retenção**: 30 diárias, 12 mensais (a primeira diária de cada mês), 20 de antes de importar, 10 manuais. Arquivos fora dessas pastas nunca são apagados.
- **Cópia antes de cada importação** (tela Importar dados): se o R2 está ligado e a cópia falha, a importação não grava. Sem R2 ligado, segue (o Desfazer guarda a cópia dentro do banco) e avisa.
- **Alerta visível**: para o dono, faixa vermelha no topo de todas as telas se a última cópia falhou, se a diária nunca rodou ou se passou de 30 horas sem cópia.
- **Tela Configurações > Cópias de segurança** (`/configuracoes/copias`, no menu): situação, botão "Fazer cópia agora", lista do que está guardado com botão Baixar, últimas tentativas (tabelas, linhas, tamanho, versão) e **quem baixou** (cada download, da cópia ou do Exportar dados, fica registrado; sem registro não baixa).
- Banco (`20261221000500_copias_seguranca.sql`): `exportar_dados_interno()` (só service_role) com o corpo da exportação; `exportar_dados()` continua só para o dono e chama a mesma. Tabelas `copias_seguranca` e `copias_baixadas` com RLS (só o dono lê; gravação só pelas funções / pelo próprio dono) e gatilho de histórico; ficam fora do Sobrescrever/Desfazer.
- Testes: `tests/copias.test.ts` (nomes no fuso de SP, retenção, alerta, cópia com R2 e banco de mentira) e `tests/sql/t_e_copias.sql` (permissões). Testado também com `wrangler dev --test-scheduled`: o horário agendado chama a rota e, sem bucket, registra a falha.

**Falta (dono)**: criar o bucket R2 `bunker-copias` na Cloudflare. Depois disso, descomentar `r2_buckets` no `wrangler.jsonc` (com a linha ativa e sem o bucket, o deploy falha).

**Por quê**: relatório de auditoria de 21/12/2026, funções sugeridas ("cópia automática diária fora do banco"); o dono escolheu a Cloudflare.

### 21/12/2026 — Frente E: modo offline mostra o que falta subir

**O que mudou**
- Barra do modo offline mostra **quantas OS faltam subir, o horário da última sincronização e as falhas** (por OS e geral). Com tudo em dia, fica só um selo discreto "Sincronizado hoje 14:32" no canto; clicar abre o painel com a lista.
- **OS aberta offline aparece uma vez só**: o id criado no aparelho vira o id da OS no servidor. Se o envio chegou e a resposta se perdeu, o reenvio acha a mesma OS em vez de criar outra (antes podia duplicar).
- **Fila ligada a quem abriu a OS**: cada OS guarda o usuário que a abriu. Se outra pessoa entrar no mesmo aparelho, as OS do colega ficam em "De outro usuário" e só sobem quando ele entrar de novo (a OS sai no nome certo). OS antigas sem usuário registrado sobem com quem estiver logado.
- Cada OS da fila mostra quando foi aberta, por quem, quantas tentativas e o motivo do erro.
- Código: regras puras em `src/lib/offline/fila.ts` e `sincronizar.ts` (testáveis), parte do navegador em `navegador.ts`. Testes: `tests/offline.test.ts` (resposta perdida, queda no meio, troca de usuário, horário).

**Por quê**: relatório de auditoria de 21/12/2026, funções sugeridas ("no modo offline, mostrar o que falta sincronizar e o horário da última sincronização").

### 21/12/2026 — Frente B: SQL aplicado e PR 22 mesclado

- `20261221000201` e `20261221000202` aplicadas juntas pelo apply_migration daqui (o dono confirmou no PC) e conferidas no banco: funções novas presentes, `cancelar_venda(uuid)` antiga removida, RLS e gatilho de histórico nas 3 tabelas novas, sem acesso para anon. OS #109 ficou paga sem crédito.
- Achado nos dados importados: a OS #142 (total R$ 3.500,32) tem R$ 5.500,32 em recebimentos importados (dois pagamentos de R$ 2.000 no mesmo dia, 23/10/2026). A tela da OS agora mostra "crédito do cliente R$ 2.000,00". Falta o dono conferir no sistema antigo se foi pagamento em dobro; nada foi alterado.

### 21/12/2026 — Auditoria (frente B): recebimentos, caixa, estornos, relatórios e comissões

**O que mudou** (itens do relatório de auditoria de 21/12/2026)
- **01, 05, 10 — Saldo da OS numa função só** (`saldo_os` no banco): conta só recebimentos pagos e não estornados; reabrir uma entrada no financeiro devolve o valor ao saldo. Cada recebimento abate da dívida `valor − juros + desconto` (valor = dinheiro que entrou; juros = parte do valor que é juros; desconto = abatimento dado na hora). Tudo em centavos exatos: R$ 0,10 + R$ 0,70 quitam R$ 0,80. A OS mostra "crédito do cliente" se passar do total. A visão `os_recebido` usa a mesma regra.
- **02 — Recebimento pelo banco** (`receber_os`): trava a OS, recalcula o saldo na mesma transação e usa uma chave única por envio (clique duplo ou reenvio não duplica). Valor acima do que falta: em dinheiro vira troco (grava só o necessário e mostra o troco); nas outras formas é recusado. Testado com duas sessões ao mesmo tempo: a segunda espera e é recusada.
- **03 — Estorno sem apagar**: estornar recebimento (`estornar_recebimento`, só dono, motivo obrigatório) cria uma saída ligada ao original (`estorno_de`), na data de hoje. Cancelar venda do balcão (`cancelar_venda(p_venda, p_motivo)`) estorna os recebimentos e devolve as peças com movimentos novos; a venda fica "cancelada" com motivo, quem e quando. O fechamento do dia original não muda. Não dá para estornar ou cancelar duas vezes.
- **06 — Taxa de cartão**: continua registrada uma vez só, na coluna `taxa_cartao` do recebimento. Saldo das contas soma o repasse (R$ 100 com taxa de R$ 3 = R$ 97 na conta da máquina); painel, gráfico mensal e DRE mostram a taxa como despesa "Taxas de cartão (máquina)". Conferido em 21/12: nenhum lançamento manual na categoria "Taxas de cartão" (sem risco de contar duas vezes). Data de liquidação do cartão ainda não é controlada.
- **07 — Painel e DRE somados no banco** (`resumo_financeiro`, `dre_anual`, `resumo_mensal` com estornos e taxas): sem limite de linhas; erro de leitura mostra aviso em vez de zero. Estorno abate a receita no mês em que foi feito; juros têm linha própria na DRE. A lista de lançamentos avisa quando bate o limite de 1.000.
- **08 — Fechar caixa já fechado**: se outra pessoa fechou antes, a tela diz quem, quando e quanto contou, e avisa que a contagem não foi salva.
- **09 — Baixa em lote em dois passos**: "Ver quantas são" mostra quantidade e soma (inclusive contas fora da tela); a confirmação só passa se o conjunto ainda for o mesmo (`baixar_em_lote`). Cada lote fica registrado (`baixas_lote`) e pode ser desfeito inteiro (`desfazer_baixa_lote`).
- **11 — Parcelas**: nunca cria parcela de R$ 0 (R$ 0,02 em 3 é recusado); R$ 100 em 3 continua 33,34 + 33,33 + 33,33.
- **12, 13 — Comissões apuradas e congeladas** (`apurar_comissoes`, `lancar_comissao`, tabelas `comissoes` e `comissoes_itens`): ao lançar, guarda percentual, base e nome por serviço; mudar o percentual ou desativar o mecânico depois não muda o que foi lançado. Um serviço só entra numa comissão (repetir o mês ou lançar intervalo sobreposto só pega serviços novos). Apagar a conta a pagar da comissão libera os serviços.
- Dados: o único recebimento importado com o desconto da OS repetido (OS #109, R$ 394,67) teve esse desconto zerado (o importador da frente A já grava 0 daqui em diante).
- Migrações `20261221000201_recebimentos_estornos.sql` e `20261221000202_lote_relatorios_comissoes.sql`. Testes: `tests/sql/t_b_*.sql` (Postgres local, entrando como dono/atendente/mecânico, com concorrência via dblink) e `tests/unit/dinheiro.test.ts` (`npm test`).

**Pendente**
- Pequenos: a tela de relacionamento ainda soma entradas de OS sem descontar estornos; recebimento direto pela API (sem a função) ainda é aceito para o atendente.

**Por quê**: relatório de auditoria do código enviado pelo dono; itens de dinheiro com risco de liberar moto sem pagamento, esconder pagamento em dobro e mudar relatórios já fechados.

### 21/12/2026 — Auditoria (frente C): estoque, reajuste, compras, aviso no WhatsApp, agenda e notas

Itens do relatório de auditoria de 21/12/2026, conferidos no código da `main` antes de corrigir. Migração `20261221000301_estoque_avisos_agenda.sql`.

**O que mudou**
- **04 (última peça)**: com "bloquear estoque negativo" ligado, a condição de saldo vai no próprio `UPDATE` de `produtos` (que trava a linha). Duas vendas da última unidade ao mesmo tempo: só uma passa, estoque fica em zero.
- **14 (contagem física)**: função `ajustar_estoque_para(peça, saldo)` lê o saldo com a peça travada e lança só a diferença. Se a leitura falhar, nada é gravado (antes, falha virava saldo zero e a contagem somava). Usada na contagem do Estoque e no campo Estoque do cadastro da peça, que agora só mexe no saldo se a pessoa mudou o número que estava na tela.
- **15 (reajuste de preço)**: função `reajustar_precos(operação, %)`: um `UPDATE` só, tudo ou nada, sem limite de 5 mil peças. Cada abertura da tela gera um id de operação; repetir o clique não reajusta de novo. Tabela nova `reajustes_preco` (RLS, histórico) guarda os preços anteriores.
- **16 (cancelar compra)**: se outra pessoa já recebeu ou cancelou, a tela avisa a situação real em vez de terminar calada.
- **19 (aviso aberto x enviado)**: abrir o WhatsApp fica como "aberto"; aparece o botão **Já mandei a mensagem**, que registra "confirmado". Só confirmado (ou aceito pela API) conta como cliente avisado. A API aparece como "aceito pela API (entrega não confirmada)".
- **20 (envio automático repetido)**: o envio pela API é reservado no banco antes de chamar a Meta (índice único por OS e ciclo). Duas chamadas juntas mandam uma mensagem só. Se a Meta não responder a tempo, fica "sem confirmação" e não reenvia sozinho; o dono confere e usa **Liberar novo envio**. O resultado é gravado por `concluir_aviso_api` (só quem reservou). Saiu a trava de 10 minutos.
- **21 (aviso antigo)**: `ordens_servico.pronta_em` marca quando a OS ficou pronta (gatilho). Cada aviso guarda o ciclo (`avisos_whatsapp.ciclo`, preenchido pelo banco). Quadro e OS usam o mesmo critério (`src/lib/regras.ts`); voltar para execução e ficar pronta de novo pede aviso novo.
- **17 (agenda)**: marcar horário que choca com outro do mesmo mecânico mostra o choque e pede para ligar "Agendar mesmo com choque". É aviso, não bloqueio (decisão da oficina). Terminar às 10h e começar às 10h não é choque.
- **18 (nota repetida)**: índices únicos em `notas_fiscais` pela chave de acesso e por tipo + série + número (canceladas não contam). Registrar de novo mostra a nota que já existe.

**Testes** (reproduzíveis): `npm test` (regras puras: aviso por ciclo, choque de agenda, compra) e `npm run test:banco` (Postgres local com todas as migrações: última peça em duas sessões com dblink, contagem com venda simultânea, reajuste repetido e com falha no meio, avisos/reserva/ciclo, notas). O teste da última peça falha com o gatilho antigo.

- SQL aplicado no Supabase de produção em 21/12/2026 (pelo conector, a pedido do dono) e conferido: funções, coluna `pronta_em`, índices, RLS e gatilhos de `reajustes_preco`. OS antigas e importadas ficam sem `pronta_em` (o ciclo delas é a abertura), para não mexer em `atualizado_em`.

**Pendente**
- Item 18: definir com o contador quais identificadores valem para NFS-e sem chave.

**Por quê**: relatório de auditoria do código enviado pelo dono em 21/12/2026 (itens 04, 14 a 21).

### 21/12/2026 — Auditoria, frente A: exportação, importação e Desfazer (itens 22 a 27)

**O que mudou**
- **Exportação de dados** (antes "Baixar backup", em Configurações): o banco lê tudo numa função só, `exportar_dados()` (stable: um retrato único do banco, sem paginação nem limite de linhas). Sai um CSV por tabela de `public` (todas, menos `usuarios`; tabela nova entra sozinha), com cabeçalho mesmo vazia, e `manifesto.json` com versão do formato (2), versão do banco, horário, total por tabela e somas de controle (total das OS, entradas, saídas, estoque). A rota confere cada CSV com a contagem do banco e IDs distintos; se não bater, responde erro em vez de entregar ZIP incompleto. Fora: usuários, `token_publico` e a cópia interna do Desfazer. Montagem em `src/lib/exportacao.ts`. Renomeada para "Exportação de dados": a tela Importar não lê este arquivo.
- **Prévia** da importação não mexe mais na numeração (o `setval` só roda ao gravar; ele não volta atrás no rollback e fazia o próximo número de OS saltar).
- **Sobrescrever** recusado (na tela e no banco) se houver linha rejeitada no arquivo ou se o arquivo não trouxer clientes. A prévia mostra, por tabela, quantos registros vão sumir (inclusive agenda, notas, compras, vendas e avisos, que o arquivo não traz).
- **Desfazer** não apaga mais trabalho feito depois:
  - Importação "Adicionar": a importação guarda os IDs que gravou (`importacoes_dados.inseridos`); Desfazer apaga só eles. Recusado se algum foi alterado depois ou se algo feito depois aponta para eles (ex.: recebimento numa OS importada).
  - "Sobrescrever" (ou importação antiga sem a lista): volta a cópia inteira, recusado se houve qualquer alteração depois nas tabelas de dados (histórico, `atualizado_em`/`criado_em`).
- `tabelas_de_dados()` agora é dinâmica: todas as tabelas de `public` menos `usuarios`, `configuracoes`, `historico_alteracoes`, `contas`, `caixas` e `importacoes_dados`, em ordem de chave estrangeira. Tabelas novas das frentes B e C entram sozinhas no Sobrescrever e no Desfazer.
- Importador: recebimento ligado a uma OS não repete o desconto da OS no lançamento (o desconto do OficinaSystem já está no total da OS; com a regra nova de saldo da frente B, a OS apareceria com crédito). Fica anotado na observação. A comparação do Adicionar usa a referência até o primeiro ")", então lançamento importado antes não duplica.
- Migração `20261221000100_exportacao_importacao_segura.sql`. Testes: `npm test` (Node, exportação com 100.001 clientes, cabeçalho, contagem) e `npm run test:banco` (Postgres local: `t_10_importacao_desfazer`, `t_11_exportacao`, 36 conferências, incluindo exportação com escrita no meio). O teste de retrato único falha se a função for volátil. Com o ZIP real: 133 clientes, 186 OS, 1.422 itens, 34 lançamentos; Adicionar de novo = 0 novos; Desfazer apagou exatamente o lote.

**Banco**: `20261221000100_exportacao_importacao_segura.sql` aplicada no Supabase em 21/12/2026 e conferida (funções novas no lugar, a antiga `importar_dados` de 4 parâmetros saiu, peças internas sem acesso pela API, nenhum gatilho desligado). A exportação de produção leu 29 tabelas (1 MB) em menos de 1 s. A importação real feita antes desta mudança não tem a lista do lote; o Desfazer dela agora é recusado porque uma OS foi criada depois (antes, desfazer apagaria essa OS).

**Pendente (não é código desta frente)**
- Cópias automáticas fora do banco (diária e antes de cada migração), registro de quem baixou a exportação e ensaio mensal de restauração: precisa decidir onde guardar (Drive, R2) e o plano do Supabase.
- Restaurar a partir da própria exportação do Bunker ainda não existe.
- A exportação lê tudo numa consulta; com muitos anos de histórico pode passar do tempo limite do Supabase (8 s para usuário logado). Se acontecer, separar o histórico.

**Por quê**: relatório de auditoria enviado pelo dono (itens 22 a 27, P1, e o plano de recuperação).
### 21/12/2026 — URGENTE: alterar OS e peças dava erro (trava do mecânico)

**O que mudou**
- `travar_campos_do_mecanico()` comparava o perfil (tipo enum) com texto vazio: `coalesce(perfil_atual(), '')`. O Postgres tenta converter `''` para o enum e dá erro ("invalid input value for enum perfil") em **toda** alteração de `produtos` e `ordens_servico`, para qualquer usuário: mudar a situação da OS, salvar a OS, movimento de estoque, venda no balcão, receber compra. Conferido no banco de produção (Postgres 17) com uma consulta só de leitura. Correção: comparar como texto (`perfil_atual()::text`); a regra do mecânico continua igual.
- Migração `20261221000300_corrige_trava_mecanico.sql`.
- Testes do banco: `bash tests/sql/rodar.sh` sobe um Postgres 16 descartável, imita o mínimo do Supabase (`auth.users`, `auth.uid()`, papéis), aplica todas as migrações e roda `tests/sql/t_*.sql`. `t_00_trava_mecanico.sql` falha sem a correção e passa com ela.

**Por quê**: achado ao montar os testes da auditoria (frente C). Não estava no relatório; o problema bloqueia o uso do sistema.

### 21/12/2026 — Importação: SQL aplicado e PR 17 mesclado

- O dono rodou `20261221000002_importar_dados.sql` no SQL Editor (pelo PC; no celular o editor estraga o texto colado). Conferido no banco: tabela `importacoes_dados` com RLS e 2 gatilhos, as 9 funções, histórico sem a coluna `backup`, peças internas sem acesso pela API e nenhum gatilho desligado.
- PR 17 mesclado na `main`; o build da Cloudflare passou e publicou. Falta só o dono importar o ZIP pela tela.

### 21/12/2026 — Importar dados do OficinaSystem (Adicionar, Sobrescrever e Desfazer)

**O que mudou**
- Tela nova **Configurações > Importar dados** (`/configuracoes/importar`, só o dono; item no menu Administração). Lê o ZIP de backup do OficinaSystem (um CSV por tipo, separado por `;`) e importa clientes, motos, fornecedores, peças, serviços, máquinas de cartão, OS com itens e o financeiro (contas a receber/pagar e pagamentos viram lançamentos). Formato fixo: o do arquivo `backup_completo_2026-12-21.zip`; o sistema confere arquivos e colunas antes de tudo.
- Conferido: o ZIP enviado em 21/12 **não** é o "Baixar backup" do Bunker (aquele usa os nomes das tabelas do Bunker: `motos`, `ordens_servico`, `itens_os`...). É o backup do OficinaSystem (`id_interno`, `veiculos`, `os_itens`...). A importação segue esse formato.
- Modos: **Adicionar** (compara e só traz o que é novo; chaves: CPF/CNPJ ou nome do cliente, placa, código ou nome+marca da peça, nome do serviço, CNPJ ou nome do fornecedor, nome da máquina, número+placa da OS, referência do lançamento) e **Sobrescrever** (apaga os dados da oficina e põe os do arquivo; ficam usuários, configurações, contas, categorias, lançamentos fixos e caixas; exige digitar SOBRESCREVER).
- Prévia antes de gravar: por tipo, quantos estão no arquivo, novos, já existentes e com erro (com a lista das linhas com erro e os ajustes feitos). A prévia roda a importação de verdade no banco e desfaz na hora.
- **Desfazer**: antes de cada importação o banco guarda uma cópia de todas as tabelas de dados em `importacoes_dados.backup`; Desfazer volta tudo para essa cópia (inclusive o que foi feito depois). Só a importação mais recente pode ser desfeita; para voltar mais, uma de cada vez.
- Migração `20261221000002_importar_dados.sql`: tabela `importacoes_dados` (RLS: só o dono lê; ninguém grava direto) com gatilho de histórico; funções `importar_dados` e `desfazer_importacao` (security definer, conferem `eh_dono()`, uma transação só) e funções internas sem acesso pela API. Durante a importação os gatilhos das tabelas de dados ficam desligados (não mexe no estoque, não recalcula OS uma a uma, não enche o histórico com milhares de linhas); as chaves estrangeiras continuam valendo, e os totais das OS são recalculados no fim. `registrar_alteracao()` passou a não copiar a coluna `backup` para o histórico.
- O navegador manda os dados direto para o Supabase (`rpc`), sem passar pelo Worker da Cloudflare (sem limite de tamanho/tempo do Worker). Leitor de ZIP com deflate em `src/lib/zip.ts` (`lerZip`, sem biblioteca); conversão em `src/lib/importar-oficinasystem.ts`.
- Regras da conversão: OS mantêm o número do OficinaSystem (a numeração continua do maior); "Finalizada" e "Paga" viram Entregue; item com `aprovado = 2` vira recusado e `status = 0` (apagado) fica de fora; desconto por item vira desconto da OS; peça ou serviço pelo nome no cadastro (sem cadastro, `terceirizado = 1` = peça); moto sem placa entra como `SEMPLACA<n>`; OS cuja moto é de outro cliente fica no dono atual da moto, com nota interna; pagamento vira lançamento pago (taxa do cartão em R$, máquina, parcelas), saldo em aberto vira lançamento pendente; recebimento de "Venda de OS" é ligado à OS do mesmo cliente com o mesmo valor. Bandeiras e PDV não entram (o Bunker não tem bandeiras; o PDV do arquivo veio vazio).
- Teste com o ZIP real num Postgres local com todas as migrações: 133 clientes, 158 motos (17 sem placa), 6 fornecedores, 212 peças, 85 serviços, 3 máquinas, 186 OS, 1.422 itens e 34 lançamentos (todos ligados à OS), 0 linhas com erro; soma das OS igual à do OficinaSystem (diferença de R$ 0,03 de arredondamento). Adicionar de novo: tudo "já existe". Desfazer, sobrescrever e desfazer em cadeia voltaram o banco certinho; perfil que não é dono é recusado.

**Pendente**
- Dono: rodar `banco/20261221000002_importar_dados.sql` no SQL Editor, publicar (mesclar o PR) e importar o ZIP pela tela. **Os dados de produção não foram importados por aqui.**
- A tela não importa o ZIP do próprio "Baixar backup" do Bunker (formato diferente). Se quiserem restaurar por ele, é outro passo.

**Por quê**: pedido do dono de importar os dados do sistema atual e ter uma opção de importação com sobrescrever, adicionar e desfazer.

### 21/12/2026 — Aviso de moto pronta no WhatsApp

**O que mudou**
- OS pronta ou entregue mostra a seção "Aviso de moto pronta no WhatsApp": botão **Avisar no WhatsApp** abre o wa.me com a mensagem pronta (nome, moto, placa, nº da OS, total, horário de retirada, link do cliente) e grava no histórico da OS quem avisou e quando. Com a OS em Pronta e sem aviso, a seção fica em destaque. No quadro, OS pronta mostra "Avisar no WhatsApp" ou "Cliente avisado".
- Telefone normalizado para +55 e validado (`normalizarTelefone` em `src/lib/whatsapp/index.ts`): exige DDD válido e o 9 no celular; fixo é aceito com aviso. Vale também para os outros botões de WhatsApp do sistema.
- Configurações: modelo da mensagem editável (campos `{nome}` `{moto}` `{placa}` `{os}` `{total}` `{horario}` `{oficina}` `{link}`), horário de retirada, e o bloco do envio automático.
- Envio 100% automático pela API oficial do WhatsApp (Meta), **desligado por padrão**: `src/lib/whatsapp/cloud.ts`, secrets `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_ID` na Cloudflare, chaves `whatsapp_api_ativo` (botão "Enviar sozinho") e `whatsapp_api_auto_pronta` (manda ao marcar a OS como pronta). Usa o modelo aprovado `moto_pronta` (5 campos). Trava de 10 minutos por OS contra envio duplicado (trocada em 21/12 pela reserva por OS e ciclo). Passo a passo e custo para o dono em `docs/whatsapp-automatico.md`.
- LGPD: cliente ganha a caixinha "Aceita avisos da OS pelo WhatsApp" (padrão marcada); desmarcada, o sistema não monta o aviso.
- Migração `20261221000001_avisos_whatsapp.sql`: tabela `avisos_whatsapp` (RLS: equipe vê e registra o próprio aviso, ninguém altera, só o dono apaga; gatilho de histórico), coluna `clientes.aceita_avisos_whatsapp` e as chaves novas em `configuracoes`. **Rodar no SQL Editor antes de mesclar** (arquivo em `banco/` na pasta do projeto).

**Por quê**: pedido do dono de avisar o cliente no WhatsApp quando a moto fica pronta, "o máximo que der" sem custo. O WhatsApp não deixa site mandar mensagem sem a pessoa apertar enviar; o 100% automático só pela API oficial, que é paga por mensagem e precisa de cadastro na Meta.

### 21/12/2026 — Catálogo do OficinaSystem: SQL aplicado e PRs 12 e 13 mesclados

- O dono rodou `catalogo-oficinasystem-tudo.sql` (migrações `20261218000005`, `...06` e `...07`) no SQL Editor; conferido no banco: colunas novas de clientes, OS, peças, serviços e lançamentos, tabela `maquinas_cartao` com RLS e gatilho de histórico, e a chave `bloquear_estoque_negativo`.
- Os PRs 12 (grupo 1) e 13 (grupos 2 a 4) foram mesclados na `main` antes do SQL; o site ficou sem a base nova por pouco tempo, até o SQL rodar.

### 21/12/2026 — PRs 12 e 13 mesclados; SQLs pendentes publicados

**O que mudou**
- PR 13 (grupos 2 a 4 do catálogo) mesclado no PR 12, e o PR 12 (grupo 1) mesclado na `main`. Antes de mesclar: `npm run lint` e `npm run build` sem erro. A falha do "Workers Builds" nos branches é a mesma de todos os PRs anteriores (só o build da `main` publica).
- Conferido no Supabase (21/12/2026): aplicadas até `20261218000004` (a `0003` e a `0004` foram pelo SQL Editor e não aparecem na lista de migrações do Supabase, mas os gatilhos existem). **Faltam** `20261218000005`, `0006` e `0007` (colunas novas de clientes, OS, peças, serviços, lançamentos e a tabela `maquinas_cartao`). Sem elas, as telas novas do catálogo dão erro no site publicado.
- Pasta de arquivos do projeto: `banco/PENDENTES-rodar-no-SQL-Editor.sql` (as três numa transação só, com consulta de conferência no fim) e `banco/todas-migracoes/` (cópia de todas as 17 migrações do repositório).

**Pendente**
- Dono: rodar `banco/PENDENTES-rodar-no-SQL-Editor.sql` no SQL Editor; tornar o repositório privado (ainda público); ligar a proteção de senha vazada no Supabase Auth; criar os secrets `CPF_API_KEY` e `PLACA_API_KEY` e a variável `NEXT_PUBLIC_SITE_URL` na Cloudflare.
- Código: sangria do atendente por função própria; teto de parcelas em `receber_compra` (hoje só garante mínimo 1); validade do link do cliente; itens "não feitos" do catálogo (ver registro de 18/12).

**Por quê**: pedido do dono de mesclar tudo, publicar os SQLs e listar o que falta.

### 18/12/2026 — Catálogo do OficinaSystem, grupos 2 a 4 (peças/estoque, caixa/financeiro, relacionamento/auditoria/backup)

**Grupo 2: peças, serviços e estoque** (migração `20261218000006_produtos_servicos_estoque.sql`, só colunas e regras)
- Peças: preço no balcão separado do preço na OS (o balcão usa o dele, ou o da OS se vazio), localização na prateleira, códigos similares, "serve nas motos"; busca acha por esses campos. Mecânico continua sem mexer em preço.
- Serviços: serviço de terceiro, vida útil em km e em meses, modelo de moto.
- Botão "Adicionar peças e serviços comuns de moto" (catálogo inicial em `src/lib/catalogo-base.ts`, preço zerado, não duplica). Reajuste de todos os preços em % (só o dono).
- Estoque: devolução do cliente e ao fornecedor como tipo de movimento; chave em Configurações "Bloquear saída maior que o estoque" (desligada por padrão); tela "Lista de compras sugerida" (`/compras/sugestoes`: abaixo do mínimo e peças pedidas pelas OS aprovadas/em execução sem saldo).

**Grupo 3: caixa e financeiro** (migração `20261218000007_caixa_maquinas.sql`)
- Tabela nova `maquinas_cartao` (taxas de débito, crédito à vista e parcelado, dias para cair) com RLS (dono e atendente leem, só dono altera) e histórico. Cadastro em Dashboard financeiro > Contas e categorias.
- Recebimento da OS: escolhe a máquina e grava a taxa descontada; campos de juros cobrados e desconto dado (informativos, o valor recebido continua sendo o que entrou). Parcelas limitadas a 24.
- Recibo avulso em PDF (`/recibo`, só dono e atendente; nada é gravado). "Pagar várias contas de uma vez" em contas a pagar (até a data, por fornecedor). Na OS, o dono vê aviso quando um item sai por menos do que custou.

**Grupo 4: relacionamento, auditoria e backup** (sem migração)
- Tela Relacionamento: clientes novos/ativos (até 6 meses)/quase inativos (6 a 12)/inativos, aniversariantes do mês, devedores (OS entregues com saldo) e taxa de orçamento que virou serviço em 90 dias; botão de WhatsApp com mensagem pronta (lista e wa.me, sem envio automático).
- Relatórios: aba "Itens removidos e retrabalho" (quem tirou item de OS, pelo histórico; retornos em garantia).
- Backup completo em ZIP (um CSV por tipo) em Configurações; sem usuários e sem o link secreto do cliente; só o dono baixa. ZIP gerado em `src/lib/zip.ts`, sem biblioteca nova.
- Impressão "Termo de consentimento" do teste de rodagem (texto padrão; a chave `termo_consentimento` em Configurações ainda não tem tela).

**Fica pendente**
- Terceiros/decisão do dono: emissão de nota fiscal (contador e emissor pago), WhatsApp automático e campanhas em massa, conciliação bancária, importar histórico do OficinaSystem (precisa do ZIP de backup deles), controle de acesso por IP/data.
- Não feito por ora: permissões por ação no estilo grupos (hoje são 3 perfis fixos), tempo por mecânico, transferência entre contas, multa e juros automáticos nas contas, assinatura do cliente na tela, checklist de saída, entrada de estoque por XML da nota.

**Por quê**: pedido do dono de aplicar tudo que faltava do catálogo e conferir o que já existia.

### 18/12/2026 — Catálogo do OficinaSystem, grupo 1: OS, quadro, clientes e motos

**O que mudou**
- Comparação do catálogo do OficinaSystem com o código: `comparacao/oficinasystem-vs-bunker.md` na pasta de arquivos do projeto. Dividida em 4 grupos de PRs (OS/clientes, produtos/estoque, caixa/financeiro, relacionamento/relatórios/segurança).
- Migração `20261218000005_os_clientes_dia_a_dia.sql` (sem tabela nova, só colunas; RLS e histórico já valem): `clientes.ativo`, `como_conheceu`, `indicado_por`; `ordens_servico.km_saida` e `observacao_interna`; o km da moto passa a considerar também o km de saída. **A aplicar pelo dono no SQL Editor antes de publicar este PR.**
- Clientes: inativar/reativar (some da lista, da busca de nova OS, do cache offline, da agenda e do balcão; histórico fica) e lista com botão "Ver inativos"; campos "Como nos conheceu" e "Quem indicou".
- Motos: "Trocar dono" pelo CPF/CNPJ do novo dono; as OS antigas continuam ligadas à moto.
- OS: km na saída; observação interna (não sai na impressão); impressões novas além do PDF completo: folha da bancada (sem valores, com caixas de diagnóstico e serviços executados), só o total e cupom de 80 mm (térmica).
- Quadro: alerta quando há OS em orçamento/aguardando aprovação há 15 dias ou mais, e o dono pode arquivar (cancelar) em lote as com mais de N dias.

**Por quê**: pedido do dono de aplicar as funções do catálogo do OficinaSystem. O aviso "moto pronta" por WhatsApp já existia.

### 18/12/2026 — Trava de caixa fechado

**O que mudou**
- Migração `20261218000004_trava_caixa_fechado.sql`: caixa já fechado só o dono altera, e o saldo inicial/abertura só o dono muda. Fechar o caixa aberto continua igual para dono e atendente. Fecha o achado "atendente adultera o caixa" do teste de invasão.

- Consulta paga de CPF (PR 8) estava sem limite de tentativas: agora usa `dentroDoLimite("consulta", usuario.id)`, o mesmo da placa.
- Migração `20261218000004` **aplicada no Supabase em 18/12/2026** pelo dono no SQL Editor; conferido: gatilho `travar_caixa_fechado` ativo (e os de mecânico do PR 10 também).

**Pendente**: atendente ainda pode inserir lançamento de saída ligado ao caixa pela API (sangria); precisa de função própria.

**Por quê**: pedido do dono, seguindo o teste de invasão.

### 18/12/2026 — Teste de invasão (revisão de código + teste no site publicado)

**Teste no site publicado (só leitura, sem login)**: todas as rotas internas (`/clientes`, `/os`, `/financeiro`, `/lancamentos/exportar`, `/usuarios`, `/imprimir/...`, `/diagnostico`, `/.env`, `/.git/config`) redirecionam para `/login`; `/o/<token falso>` dá 404; cabeçalhos de segurança e CSP presentes; sem CORS aberto; nenhuma chave secreta nos arquivos JS da tela de login. No Supabase, com a chave pública: as 11 tabelas testadas negam leitura para visitante (erro 42501), a definição da API exige chave secreta, funções internas negam, `os_publica` com token falso devolve nulo, e o **cadastro aberto já está desligado** (`disable_signup: true`). Limite de tentativas de login **não** foi disparado de propósito (testado só pelo código).

**Corrigido no código**
- `public/sw.js`: telas com dado pessoal/financeiro (`/imprimir`, `/financeiro`, `/lancamentos` incl. CSV, `/usuarios`, `/historico`, `/relatorios`, `/comissoes`, `/configuracoes`, `/caixa`, `/fiscal`, `/compras`, `/balcao`) não vão mais para o cache do aparelho.
- Login: novo limite por e-mail alvo (`*|email`), contra ataque vindo de vários IPs.
- CSV de lançamentos: neutraliza fórmula também com espaço/TAB no começo e trata `\r`.
- `voltar_para` (cadastro de cliente): só aceita caminho interno (fim do redirecionamento aberto).
- Busca em estoque e lançamentos usa `termoBusca` (mesma limpeza das outras telas).
- Migração `20261218000003_seguranca_perfis.sql` (**aplicada no Supabase em 18/12/2026** pelo dono no SQL Editor; conferido: gatilhos `travar_mecanico_produtos` e `travar_mecanico_os` ativos): mecânico não altera custo, preço, estoque, desconto, totais nem o token do link pela API.

**Pendente (decisão/trabalho maior)**: atendente pode editar caixas já fechados e lançar saída paga via API (restringir RLS de `caixas`/`lancamentos` e criar função para sangria); `receber_compra` sem teto de parcelas na RPC (usar `least(..., 60)`); link do cliente sem expiração; custo e comissão visíveis à equipe pela API; definir `NEXT_PUBLIC_SITE_URL`; conferir que os bindings de rate limit estão ativos no deploy.

**Por quê**: pedido do dono de testar a segurança do sistema contra invasão.

### 18/12/2026 — Consulta de CPF com aviso ao cliente (CPFHub)

**O que mudou**
- Migração `20261218000001_cliente_cpf.sql` (testada em PGlite e já aplicada): `clientes.data_nascimento`, `cpf_aviso_em`, `cpf_aviso_por`, `cpf_consultado_em`, `cpf_situacao`.
- No cadastro do cliente: data de nascimento e, para CPF, uma caixa "avisei o cliente que vamos consultar o CPF dele e ele concordou". O botão "Consultar CPF" só liga com a caixa marcada e a data de nascimento informada. Confere CPF + data na Receita, preenche o nome, mostra a situação do CPF e avisa se o titular consta como falecido ou se o cliente é menor de 18 (cadastrar o responsável).
- Ao salvar com a caixa marcada, o sistema grava quando e quem avisou (`cpf_aviso_em`, `cpf_aviso_por`) e a data/situação da consulta.
- `src/lib/cpf/consulta.ts`: ligação com o CPFHub (`POST https://api.cpfhub.io/cpf/realtime`, cabeçalho `x-api-key`, corpo `cpf` + `birthDate`). Chave no secret `CPF_API_KEY` (só no servidor). Sem a chave o botão só avisa e o cadastro manual segue. `CPF_API_URL` é opcional, para trocar o endereço.

**Por quê**
- O CPF.CNPJ exige verificação da empresa com certificado e-CNPJ, que a oficina não tem; o dono decidiu testar o CPFHub (plano grátis de 50 créditos/mês; consulta em tempo real = 1,5 crédito). O CPFHub exige CPF + data de nascimento, então o cliente informa a data e o sistema confere; o aviso ao cliente e o registro de quando foi avisado seguem como proteção de LGPD.

### 18/12/2026 — CEP automático e conferência de CPF/CNPJ no cadastro do cliente

**O que mudou**
- CEP: no cadastro do cliente, o botão "Buscar" preenche rua, bairro, cidade e UF pelo CEP (ViaCEP, com BrasilAPI de reserva; grátis e sem chave). Quem não sabe o CEP procura por UF + cidade + nome da rua e escolhe na lista (até 50). Número e complemento ficam manuais, e o texto final do endereço continua editável. O endereço segue gravado num campo só (`clientes.endereco`), então não houve mudança no banco.
- CPF/CNPJ: máscara enquanto digita, conferência dos dígitos verificadores, gravação no formato padrão e bloqueio de CPF/CNPJ repetido (mostra de quem é). O bloqueio é feito no servidor ao salvar; não há índice único no banco.
- Arquivos: `src/lib/cep.ts`, `src/lib/documento.ts`, `src/app/(app)/clientes/cep-actions.ts`, `src/components/campo-endereco.tsx`, `src/components/campo-documento.tsx`.

**Por quê**
- Pedido do dono. O CEP vem de serviço público, sem custo.
- Nome e data de nascimento pelo CPF vêm de um serviço pago, descrito na entrada acima.

### 18/12/2026 — Auditoria de segurança interna

**O que mudou**
- Rota temporária `/diagnostico` (PR 6) removida do `src/middleware.ts`, e o middleware não devolve mais a mensagem interna do erro para quem acessa.
- Cabeçalhos de segurança em todas as respostas (`next.config.ts` e `public/_headers`): HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener/Resource-Policy`, `X-Robots-Tag: noindex`. Sem o cabeçalho `X-Powered-By`.
- CSP com nonce novo a cada página (`src/lib/seguranca/cabecalhos.ts`, montada no middleware): só roda script do próprio sistema, o navegador só conversa com o próprio site e com o Supabase, nada de iframe, `object` ou formulário enviado para fora. O link do cliente (`/o/<token>`) sai com `Referrer-Policy: no-referrer`.
- Limite de tentativas (`src/lib/seguranca/limite.ts`): login (5 por minuto e 20 a cada 15 min por IP + e-mail, e por IP), consulta paga de placa (10 por minuto e 60 por hora por usuário) e link do cliente (ver, aprovar, avaliar: 30 por minuto e 200 por hora por IP). Usa o Rate Limiting da Cloudflare (bindings em `wrangler.jsonc`) e uma contagem em memória como segunda trava. IP e e-mail viram resumo SHA-256, não ficam em texto.
- Erros do banco não aparecem mais crus na tela (`erroDoBanco` só mostra as mensagens escritas por nós nas funções; o resto vira mensagem genérica). Valem para usuários, configurações, balcão e compras.
- Entradas no servidor: todo campo de texto perde caracteres de controle e fica limitado a 5.000 caracteres; busca tira também aspas, dois-pontos e chaves (filtro do PostgREST); usuários conferem formato de id, e-mail e tamanho de senha.
- Ao abrir a tela de login (inclusive depois de sair), a cópia de clientes e motos do modo offline é apagada do aparelho, além das telas guardadas. A fila de OS não enviadas continua.
- Criação de usuário passa o perfil em `app_metadata` (só o servidor grava ali).
- Migração `20261218000002_seguranca.sql` (testada em PGlite e **aplicada no Supabase em 18/12/2026** com o ok do dono, registro `seguranca`; conferido depois: `anon` sem nenhuma permissão nas tabelas, gatilho novo ativo, todas as tabelas com RLS): conta criada fora da tela Usuários entra **desativada** e sem perfil escolhido por ela (antes o perfil vinha de `user_metadata`, que a própria pessoa edita: se o cadastro aberto do Supabase estiver ligado, alguém de fora podia criar uma conta e entrar como atendente, ou até como dono); visitante sem login perde toda permissão nas tabelas (o link do cliente continua pelas funções públicas); venda do balcão recusa pagamento negativo, forma desconhecida e listas gigantes.
- Dependência: `terser` forçado para 5.51.4 (`overrides`), que fecha o alerta moderado do `npm audit`. Agora: 0 vulnerabilidades.

**O que foi conferido e está certo**
- Todas as 25 tabelas têm RLS e políticas por perfil (financeiro só dono; caixa, compras, vendas e notas só dono e atendente); as visões usam `security_invoker`. Funções `security definer` conferem o perfil por dentro; as públicas (`os_publica`, `responder_os_publica`, `avaliar_os_publica`) só agem com o token da OS (UUID aleatório) e mostram só o primeiro nome do cliente. São os alertas esperados do advisor do Supabase.
- A chave secreta (`SUPABASE_SECRET_KEY`), a da placa e a do CPF só existem no servidor; o navegador só recebe a chave pública. Nenhuma chave no histórico do Git.
- Nenhum dado de cartão ou banco é guardado: só a forma de pagamento (pix, débito, crédito...). Se um dia houver cobrança online, guardar só o token do gateway.
- Ações de formulário (Server Actions) já são protegidas contra CSRF pelo Next (confere a origem); React escapa todo texto (sem `dangerouslySetInnerHTML`); exportação para Excel já neutraliza fórmulas; nenhum `console.log` com dados pessoais.
- Só uma conta existe no banco (o dono); nenhuma conta estranha foi criada.

**Por quê**
- Pedido do dono: segurança interna forte no código, sem colocar mais senhas ou verificações para quem usa, e proteger ao máximo os dados dos clientes.

### 17/12/2026 — Buscar moto pela placa

**O que mudou**
- Botão "Buscar pela placa" no cadastro da moto: preenche marca, modelo, ano e cor, e os campos continuam editáveis. Primeiro procura nas motos já cadastradas (grátis); só depois chama o serviço pago.
- `src/lib/placa/consulta.ts`: ligação com o SimplesAPI (R$ 0,10 por consulta, sem mensalidade). Para trocar de serviço, mexe só nesse arquivo.
- A chave é o secret `PLACA_API_KEY` (só no servidor). Sem a chave, o botão avisa e o cadastro manual segue como antes.
- Só chegam marca, modelo, ano e cor. Não pedimos nem guardamos dados de dono.

**Por quê**
- Pedido do dono: identificar o veículo automaticamente pela placa. Nada foi contratado; falta o dono decidir o serviço e criar a conta.

### 17/12/2026 — Login/sessão como middleware (edge) por causa do erro 500 na Cloudflare

**O que mudou**
- `src/proxy.ts` virou `src/middleware.ts` (função `middleware`). O conteúdo é o mesmo.

**Por quê**
- Na Cloudflare o site respondeu "Internal Server Error" em todas as páginas. O `proxy.ts` do Next 16 roda em Node, e o OpenNext avisa que o middleware em Node é experimental na Cloudflare. O `middleware.ts` roda no modo edge, que o OpenNext suporta oficialmente. O Next avisa que o nome `middleware` está obsoleto, mas funciona. No computador (wrangler dev) as duas versões funcionam, então a causa na Cloudflare ainda precisa ser confirmada nos logs do Worker.

### 17/12/2026 — Endereço na Cloudflare

**O que mudou**
- O Worker criado na Cloudflare se chama `bunker-the-system` (endereço `https://bunker-the-system.bunkeraoficina.workers.dev`). O `wrangler.jsonc` passou a usar esse nome, para o deploy cair no mesmo Worker e não criar outro.
- App para PC aponta para esse endereço, e o workflow "App para PC" já vem com ele preenchido.

**Por quê**
- O dono ligou a Cloudflare e mandou o endereço.

### 17/12/2026 — Banco das fases 3, 4 e 5 aplicado no Supabase

**O que mudou**
- As migrações `0007`, `0008` e `0009` foram aplicadas juntas no projeto de São Paulo (registro único `fases_3_4_5` no Supabase). Conferido: as 11 tabelas novas têm RLS e gatilho de histórico. O alerta do Supabase sobre funções `security definer` é esperado: cada uma confere o perfil por dentro, e as públicas só agem com o token da OS.

**Por quê**
- Pedido do dono ("pode aplicar"). Juntar as três evitou três confirmações seguidas.

### 17/12/2026 — Fase 5 (estrutura): notas fiscais

**O que mudou**
- Migração `20261217000009_fiscal.sql` (testada em PGlite; aplicar depois da fase 4): tabela `notas_fiscais` (NFS-e, NF-e, NFC-e; ligada à OS, venda ou cliente; número, série, chave, valor, links do PDF/XML só https, situação) e configuração `fiscal` (provedor "manual", ambiente homologação).
- Tela `/fiscal` (dono e atendente): registrar nota emitida fora do sistema, cancelar, filtros, e configuração do emissor (só dono).
- `src/lib/fiscal/emissor.ts`: interface única para o emissor (Focus NFe, NFE.io, PlugNotas ou outro), para trocar o modo manual pela emissão automática sem mexer nas telas.
- Menu: "Notas fiscais".

**Por quê**
- A emissão automática depende do regime tributário e do emissor que o contador escolher. Até lá, a oficina já registra as notas no sistema e o resto fica pronto para ligar o emissor.

### 17/12/2026 — Fase 4: cliente e relatórios

**O que mudou**
- Migração `20261217000008_cliente_relatorios.sql` (testada em PGlite; aplicar depois da fase 3): garantia na OS (`garantia_dias`, `garantia_de` para retorno), `lembretes`, `avaliacoes`, configurações `garantia_dias_padrao` (90) e `revisao_meses` (6). Ao entregar a OS, grava a garantia e cria o lembrete da próxima revisão. `os_publica` passa a mandar garantia e se já avaliou; nova função pública `avaliar_os_publica`.
- Link do cliente (`/o/<token>`) virou acompanhamento: barra de etapas (orçamento → aprovado → na oficina → pronta → entregue), aviso de moto pronta, garantia e pesquisa de 0 a 10 com comentário depois da entrega.
- Histórico da moto (`/motos/<id>`): todas as OS, peças e serviços, km, total gasto, garantias ativas e próxima revisão.
- Lembretes (`/lembretes`): revisões vencendo com mensagem pronta no WhatsApp, marcar enviado ou descartar, lembrete manual.
- Na OS: garantia até quando, "Avisar que está pronta" no WhatsApp (com o link de acompanhamento) e "Retorno em garantia".
- Relatórios (`/relatorios`, só dono): DRE mês a mês do ano (regime de caixa, custo das peças vendidas no lugar das compras), e ranking do período: serviços e peças que mais faturam, melhores clientes, modelos mais atendidos, tempo médio na oficina, NPS e comentários.
- Tela inicial virou o resumo do dia: motos dentro, esperando aprovação/peça, prontas, agenda de hoje e pendências (lembretes, estoque baixo, contas vencendo).
- Configurações: dias de garantia e meses para o lembrete de revisão.

**Por quê**
- Fase 4 do plano: fidelizar o cliente e dar ao dono os números do negócio.

### 17/12/2026 — Fase 3: estoque, compras, kits, agenda, balcão e comissões

**O que mudou**
- Migração `20261217000007_estoque_equipe.sql` (testada em PGlite; aplicar no Supabase depende de confirmação no painel): `movimentos_estoque` (todo movimento atualiza o saldo da peça), `compras` e `itens_compra`, `kits` e `itens_kit`, `agendamentos`, `vendas` e `itens_venda`, e `lancamentos.venda_id`. Funções: baixa das peças quando a OS é entregue (e devolução se sair de "entregue"), `receber_compra` (entra no estoque, atualiza o custo, cria conta a pagar parcelada), `finalizar_venda` e `cancelar_venda` (balcão). Tudo com RLS e histórico.
- Estoque (`/estoque`): saldo, abaixo do mínimo, valor em estoque (dono), ajuste por contagem/entrada/perda e últimos movimentos. O cadastro da peça agora ajusta o estoque por movimento (fica no histórico) em vez de sobrescrever o número.
- Fornecedores (`/fornecedores`) e Compras (`/compras`): pedido com itens e frete; "Receber compra" com vencimento, parcelas e forma.
- Kits de revisão (`/kits`): peças e serviços por modelo; na OS, "Aplicar kit" (os kits do modelo da moto aparecem primeiro).
- Agenda (`/agenda`): semana, marcar horário, confirmou/chegou/faltou, confirmação pronta no WhatsApp e atalho para abrir a OS.
- Balcão (`/balcao`): busca de peça, carrinho, desconto, pagamento misto, baixa no estoque e entrada no caixa; dono cancela venda (devolve estoque e estorna).
- Comissões (`/comissoes`): mão de obra das OS entregues por mecânico × percentual do usuário, com botão para lançar como conta a pagar.

**Por quê**
- Fase 3 do plano: controlar peças e equipe dentro do sistema.

### 17/12/2026 — Fase 2: financeiro completo

**O que mudou**
- Migrações `20261217000005_visoes_financeiro.sql` (visões `saldo_contas` e `resumo_mensal`, com RLS de quem consulta) e `20261217000006_importacao.sql` (coluna `importacao_id` em lançamentos), já aplicadas.
- Contas a pagar e receber (`/lancamentos`): filtros por vencimento, tipo, situação (aberto, atrasado, pago), categoria e busca; resumo recebido/a receber/pago/a pagar; dar baixa ou reabrir com um clique; editar e apagar; novo lançamento com parcelamento mensal (centavos divididos sem sobra); exportação para Excel (CSV com `;`, vírgula decimal e acentos certos).
- Fixos do mês: cadastro de contas que se repetem (dia do vencimento, categoria, conta) e botão "Gerar contas do mês" que não duplica.
- Dashboard financeiro (`/financeiro`, só o dono): período com atalhos (este mês, mês passado, este ano); entrou, saiu, resultado e margem; ticket médio por OS; a receber, a pagar e atrasados; gráfico de 12 meses entradas x saídas (com dica no mouse e tabela); para onde foi o dinheiro (por categoria), de onde veio, como os clientes pagaram, saldo por conta e o que vence nos próximos 7 dias.
- Importar planilha (`/financeiro/importar`): lê .xlsx (todas as abas) e .csv; acha o cabeçalho e sugere as colunas; aceita datas BR, do Excel e ISO, valores "R$ 1.234,56", negativos e entre parênteses; entrada/saída por coluna, pelo sinal ou fixo; cria as categorias que faltam; mostra prévia e linhas puladas antes de gravar; cada importação pode ser desfeita.
- Contas e categorias (`/financeiro/cadastros`): criar e editar contas (saldo inicial e formas que caem nela) e categorias.

**Por quê**
- Fase 2 do plano: trocar a planilha do Excel por um painel dentro do sistema. A importação ficou genérica porque a planilha ainda não chegou; quando chegar, é só escolher as colunas.

### 17/12/2026 — Fase 1 (parte 4): modo offline e app para PC

**O que mudou**
- Service worker (`public/sw.js`): guarda os arquivos do app e a última versão de cada tela visitada; sem internet, as telas abrem com o que foi visto por último. Não guarda dados do Supabase nem envia formulários. Na tela de login as telas guardadas são apagadas.
- OS sem internet: aviso fixo no canto ("Sem internet", "N OS esperando envio") e botão "Nova OS", que abre um formulário que funciona offline. Dá para escolher cliente e moto de uma cópia guardada no aparelho (atualizada a cada 5 min com internet) ou cadastrar novos. A OS fica no banco local do navegador (IndexedDB) com número provisório P-1, P-2...
- Envio automático quando a internet volta (e ao abrir o sistema): acha o cliente pelo telefone ou cria, acha a moto pela placa ou cria, e cria a OS com a data/hora em que foi aberta. Guarda o progresso de cada passo, então não duplica se cair no meio. Erros (ex.: placa de outro cliente) ficam na lista para corrigir ou descartar.
- Formulários comuns, sem internet, mostram o aviso para usar "Nova OS" em vez de quebrar.
- App para Windows em `app-pc/` (Tauri 2): janela própria que abre o sistema publicado, com o mesmo modo offline. Instalador gerado pelo GitHub Actions ("App para PC", informando o endereço do site). Instruções em `app-pc/LEIAME.md`.

**Por quê**
- Pedidos de 17/12/2026: cadastrar OS sem internet e mandar sozinho quando a conexão voltar; e ter app nativo para PC com os mesmos dados e funções do site. Peças/serviços e recebimento continuam precisando de internet (dependem de preço, estoque e caixa atualizados).

### 17/12/2026 — Fase 1 (parte 3): impressão da OS, link de aprovação e checklist de entrada

**O que mudou**
- Migrações `20261217000003_aprovacao_checklist.sql` e `20261217000004_config_impressao.sql` (já aplicadas): a OS ganhou `token_publico`, `checklist`, `resposta_cliente`, `respondido_em` e `respondido_por`. Funções públicas `os_publica(token)` e `responder_os_publica(token, recusados, nome)` (SECURITY DEFINER, mostram só o primeiro nome do cliente). Novas configurações: `checklist_itens`, `dados_oficina`, `termos_os`.
- Página pública `/o/<token>` (sem login): o cliente vê o orçamento no celular, desmarca o que não quer, escreve o nome e aprova. A OS vai sozinha para "aprovada" e os itens desmarcados viram "recusado". Só dá para responder uma vez.
- Na OS: botões "Imprimir / PDF" (folha em `/imprimir/os/<id>` com dados da oficina, itens, checklist e assinaturas) e "Copiar link de aprovação"; a mensagem do WhatsApp já leva o link; aviso quando o cliente respondeu.
- Checklist de entrada: só aparece se ligado em Configurações (desligado por padrão) ou se a OS já tiver um. OK / Avaria / N/A por item, combustível e observação. Itens editáveis em Configurações.
- Configurações: dados da oficina e texto de garantia que saem na impressão, e itens do checklist.

**Por quê**
- Parte da fase 1 do plano: orçamento por PDF, WhatsApp e link, e checklist opcional (a oficina não usa hoje, então fica desligado). Fotos na OS ficaram para depois (precisam de armazenamento de arquivos).

### 17/12/2026 — Fase 1 (parte 2): caixa do dia e recebimento das OS

**O que mudou**
- Migração `20261217000002_financeiro.sql` (já aplicada no Supabase): `contas` (Caixa físico, Conta bancária, Maquininha), `categorias` de entrada e saída, `fornecedores`, `caixas` (só um aberto por vez), `lancamentos_fixos`, `lancamentos` e a visão `os_recebido`. Função `gerar_lancamentos_fixos(mês)` para a fase 2. RLS: financeiro só o dono; atendente vê e lança só o que é de OS ou do caixa.
- Tela Caixa: abrir com o troco, entradas e saídas de dinheiro (sangria, suprimento, despesa da gaveta), resumo por forma, e fechar contando a gaveta contra o valor esperado.
- Na OS: seção Recebimento (só dono e atendente), com pagamento em partes e em várias formas, conta escolhida sozinha pela forma, parcelas no crédito e estorno pelo dono. Dinheiro só entra com o caixa aberto.

**Por quê**
- Fechar o ciclo da OS (orçamento → serviço → entrega → pagamento) e já deixar as tabelas do financeiro prontas para o dashboard da fase 2.

### 17/12/2026 — Fase 1 (parte 1): cadastros, OS e quadro da oficina

**O que mudou**
- Migração `20261217000001_cadastros_os.sql` (já aplicada no Supabase): `clientes`, `motos` (placa única, gravada sem traço e em maiúsculas), `produtos`, `servicos`, `ordens_servico` (número sequencial, 8 situações) e `itens_os` (peça/serviço, aprovado/recusado). Todas com RLS (equipe ativa vê, cria e altera; só o dono apaga) e histórico de alterações.
- O banco calcula sozinho os totais da OS (só itens aprovados, menos desconto), a data de entrega e o km atual da moto, e impede OS com moto de outro cliente.
- Telas: Clientes (busca por nome, telefone, CPF ou placa; motos e histórico de OS do cliente), Motos, Peças e serviços (custo só aparece para o dono), Nova OS em dois passos (cliente → moto e entrada), OS (situação, itens do catálogo ou avulsos, aprovou/recusou por item, desconto, orçamento pronto no WhatsApp), Lista de OS com filtros e Quadro da oficina (colunas por situação, contadores dentro/prontas/fora, botão para avançar a etapa, filtro por mecânico).
- Situações da OS: orçamento, aguardando aprovação, aprovada, em execução, aguardando peça, pronta, entregue, cancelada.

**Por quê**
- Prioridade da oficina: ver as OS organizadas e saber o que está dentro e fora. Ainda faltam na fase 1: checklist de entrada opcional, PDF e link de aprovação, caixa do dia, modo offline e o app para PC.

### 17/12/2026 — Hospedagem na Cloudflare em vez da Vercel

**O que mudou**
- Adaptador `@opennextjs/cloudflare` e `wrangler` instalados; `wrangler.jsonc`, `open-next.config.ts`, `public/_headers` e scripts `preview`/`deploy`. README com o passo a passo da Cloudflare.

**Por quê**
- O plano grátis da Vercel não permite uso comercial e o Pro custa cerca de US$ 20 por mês. O GitHub Pages não roda sistema com login. A Cloudflare tem plano grátis com 100 mil acessos por dia e permite uso comercial.

### 17/12/2026 — Banco refeito em São Paulo

**O que mudou**
- Projeto Supabase novo `rsmkdpfjxtubxmiwugka` em São Paulo (sa-east-1) na conta da oficina, com a migração da fase 0 aplicada. O projeto antigo nos EUA foi apagado.

**Por quê**
- Pedido da oficina: banco no Brasil, mais rápido para quem usa daqui.

### 17/12/2026 — Três formas de acesso

**O que mudou**
- Planejamento ganhou a seção "Formas de acesso": site no celular, site no PC e app para PC (Windows), todos com os mesmos dados e funções. O app usa Tauri e entra no fim da fase 1.

**Por quê**
- Pedido da oficina: usar o sistema também como programa instalado no PC, sem manter duas versões.

### 17/12/2026 — Modo offline entra no plano

**O que mudou**
- Planejamento ganhou a seção "Modo offline" e a fase 1 passou a incluir cadastros e OS funcionando sem internet, com envio automático quando a conexão volta.

**Por quê**
- Pedido da oficina: o sistema não pode parar de cadastrar OS quando a internet cai.

### 16/12/2026 — Banco da fase 0 criado no Supabase

**O que mudou**
- Migração `20261216000001_fundacao.sql` aplicada no projeto Supabase da oficina. As 3 tabelas estão com RLS ligado e as configurações iniciais gravadas (checklist e fotos desligados).
- Código enviado para github.com/bunkeraoficina-collab/bunker-system.

**Por quê**
- Fechar a fase 0: falta só publicar na Vercel e criar a conta do dono.

### 16/12/2026 — Fase 0: base do sistema

**O que mudou**
- Projeto Next.js 16 + Tailwind 4 + Supabase criado.
- Migração `20261216000001_fundacao.sql`: tabelas `usuarios` (perfil dono/atendente/mecânico, comissão, ativo), `configuracoes` (nome da oficina, checklist de entrada e fotos desligados) e `historico_alteracoes`, com regras de acesso (RLS) por perfil. A primeira conta vira dono; o banco impede ficar sem nenhum dono ativo.
- Gatilho genérico `registrar_alteracao` grava quem mudou, quando e o antes/depois de cada campo.
- Telas: login; início; menu lateral (notebook) e menu deslizante (celular) com as telas das próximas fases marcadas F1/F2; Usuários (criar, mudar perfil e comissão, desativar, trocar senha); Histórico; Configurações.
- Marca e cores do site da Bunker; ícone para salvar na tela inicial do iPhone.

**Por quê**
- Fase 0 do planejamento: tudo que as próximas fases precisam (login, perfis, auditoria e layout) antes de começar a OS e o quadro da oficina.
