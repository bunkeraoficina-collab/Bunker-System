# Bunker System

Sistema de gestão da **Bunker**, oficina de motos. Roda no navegador (notebook, iPhone e Android), sem app para baixar.

- Planejamento: [Bunker System — Planejamento](https://claude.ai/artifact/XRCfAnB5coUsJB1VBfW63u)
- Registro de alterações: [`CONTEXTO.md`](CONTEXTO.md)

## Tecnologia

| Parte | Escolha |
|---|---|
| Telas | Next.js 16 (App Router) + React 19 + Tailwind CSS 4 |
| Banco e login | Supabase (PostgreSQL, Auth, regras de acesso por perfil) |
| Hospedagem | Cloudflare Workers (plano grátis, permite uso comercial), via adaptador OpenNext |

## Estrutura

```
src/
  app/
    login/              tela de entrar
    (app)/              telas com login (menu lateral)
      page.tsx          início
      usuarios/         cadastro de usuários e perfis (só dono)
      historico/        quem alterou o quê (só dono)
      configuracoes/    liga/desliga funções, ex.: checklist de entrada (só dono)
      [modulo]/         telas das próximas fases ("chega na fase X")
  components/casca.tsx  menu lateral e menu do celular
  lib/
    menu.ts             itens do menu, fase de cada um e quem vê
    sessao.ts           usuário logado e checagem de dono
    supabase/           clientes do Supabase (navegador, servidor, proxy)
  proxy.ts              renova a sessão e manda para /login quem não entrou
supabase/migrations/    criação das tabelas, em ordem
```

## Perfis

| Perfil | Vê |
|---|---|
| Dono | Tudo, inclusive financeiro, usuários, histórico e configurações |
| Atendente | OS, quadro, clientes, motos, peças e serviços, caixa |
| Mecânico | OS, quadro, clientes, motos, peças e serviços |

A primeira conta criada no Supabase vira **dono** automaticamente. As outras são criadas pelo dono na tela Usuários.

## Histórico de alterações (auditoria)

Toda tabela com o gatilho `registrar_alteracao` grava em `historico_alteracoes` quem mudou, quando e o antes/depois de cada campo. Para auditar uma tabela nova, na migração dela:

```sql
create trigger <tabela>_historico
  after insert or update or delete on public.<tabela>
  for each row execute function public.registrar_alteracao();
```

## Como colocar no ar

1. **Supabase**: no projeto da oficina, rode `supabase/migrations/*.sql` em ordem (SQL Editor ou `supabase db push`).
2. **Primeiro acesso**: em Authentication → Users → *Add user*, crie o usuário do dono com e-mail e senha e marque *Auto Confirm*. Ele vira dono.
3. **Desligar cadastro público**: Authentication → Sign In / Providers → desmarque *Allow new users to sign up*. Só o dono cria usuários.
4. **Cloudflare** (Workers & Pages → Create → Import a repository): escolha este repositório. Em *Build configuration*, comando de build `npx opennextjs-cloudflare build` e comando de deploy `npx opennextjs-cloudflare deploy`.
   - Em *Build variables* **e** em *Variables and Secrets* do Worker, coloque `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (as `NEXT_PUBLIC_` entram no código na hora do build).
   - Em *Variables and Secrets*, tipo **Secret**: `SUPABASE_SECRET_KEY`.
   - A cada envio para a `main`, a Cloudflare publica sozinha.

## Rodar no computador

```bash
cp .env.example .env.local   # preencher com as chaves do Supabase
npm install
npm run dev                  # http://localhost:3000
npm run preview              # mesma versão que roda na Cloudflare (usa .dev.vars)
```

Antes de enviar mudanças: `npm run lint && npm run build`.
