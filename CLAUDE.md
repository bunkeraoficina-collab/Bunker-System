@AGENTS.md

# Regras do projeto

- Responder e escrever textos da interface em pt-BR.
- Toda alteração no código ou no plano entra em `CONTEXTO.md` (data, o que mudou, por quê), a mais recente primeiro.
- Toda tabela nova ganha RLS e o gatilho `registrar_alteracao`.
- Telas novas: adicionar/atualizar o item em `src/lib/menu.ts` (fase 0 = pronta).
- Antes de enviar: `npm run lint && npm run build`.
