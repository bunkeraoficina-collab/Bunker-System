import Link from "next/link";
import { AlertTriangle, Bell, CalendarDays, KanbanSquare, Plus, ShoppingCart, Wallet } from "lucide-react";
import { hojeISO } from "@/lib/dinheiro";
import { moeda, SITUACOES } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { SituacaoOS } from "@/lib/tipos";

const horaSP = (ts: string) => new Date(ts).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** Tela inicial: o resumo do dia da oficina. */
export default async function Inicio({ searchParams }: PageProps<"/">) {
  const usuario = await usuarioAtual();
  const { aviso } = await searchParams;
  const primeiroNome = usuario.nome.split(" ")[0];
  const dono = usuario.perfil === "dono";
  const balcao = usuario.perfil !== "mecanico";
  const hoje = hojeISO();
  const supabase = await criarClienteServidor();

  const [{ data: abertas }, { data: agenda }, { count: lembretes }, { data: produtos }, contas, caixa] = await Promise.all([
    supabase.from("ordens_servico").select("situacao").not("situacao", "in", "(entregue,cancelada)"),
    supabase.from("agendamentos").select("id, inicio, nome, servico, situacao").gte("inicio", `${hoje}T00:00:00-03:00`).lte("inicio", `${hoje}T23:59:59-03:00`).neq("situacao", "cancelado").order("inicio"),
    supabase.from("lembretes").select("id", { count: "exact", head: true }).eq("situacao", "pendente").lte("data", hoje),
    supabase.from("produtos").select("estoque_atual, estoque_minimo").eq("ativo", true).gt("estoque_minimo", 0).limit(5000),
    dono ? supabase.from("lancamentos").select("tipo, valor, vencimento").is("pago_em", null).lte("vencimento", hoje) : Promise.resolve({ data: [] }),
    balcao ? supabase.from("caixas").select("id").is("fechado_em", null).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const contagem = (s: SituacaoOS) => (abertas ?? []).filter((o) => o.situacao === s).length;
  const dentro = (abertas ?? []).filter((o) => SITUACOES[o.situacao as SituacaoOS]?.dentro).length;
  const baixos = (produtos ?? []).filter((p) => Number(p.estoque_atual) <= Number(p.estoque_minimo)).length;
  const vencendo = (contas.data ?? []) as { tipo: string; valor: number; vencimento: string }[];
  const aPagarHoje = vencendo.filter((l) => l.tipo === "saida").reduce((s, l) => s + Number(l.valor), 0);

  const cartoes: { rotulo: string; valor: string | number; href: string; alerta?: boolean }[] = [
    { rotulo: "Motos dentro da oficina", valor: dentro, href: "/quadro" },
    { rotulo: "Esperando aprovação", valor: contagem("orcamento") + contagem("aguardando_aprovacao"), href: "/quadro" },
    { rotulo: "Esperando peça", valor: contagem("aguardando_peca"), href: "/quadro" },
    { rotulo: "Prontas para entregar", valor: contagem("pronta"), href: "/quadro" },
  ];

  return (
    <div className="mx-auto max-w-5xl">
      {aviso === "sem-permissao" && (
        <p className="mb-6 rounded-md border border-ferrugem/60 bg-ferrugem/15 px-4 py-3 text-sm text-papel">Essa tela é só para o perfil dono.</p>
      )}

      <p className="font-mono text-xs uppercase tracking-[0.3em] text-amarelo">Hoje</p>
      <h1 className="titulo-pagina mt-1">Fala, {primeiroNome}</h1>

      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/os/nova" className="botao"><Plus size={16} aria-hidden /> Nova OS</Link>
        <Link href="/quadro" className="botao-secundario"><KanbanSquare size={16} aria-hidden /> Quadro</Link>
        {balcao && <Link href="/balcao" className="botao-secundario"><ShoppingCart size={16} aria-hidden /> Balcão</Link>}
        {balcao && <Link href="/caixa" className="botao-secundario"><Wallet size={16} aria-hidden /> Caixa {caixa.data ? "(aberto)" : "(fechado)"}</Link>}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cartoes.map((c) => (
          <Link key={c.rotulo} href={c.href} className="cartao p-4 hover:border-aco">
            <p className="rotulo">{c.rotulo}</p>
            <p className="font-mono text-3xl text-papel">{c.valor}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="cartao p-5">
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold uppercase text-papel"><CalendarDays size={18} aria-hidden /> Agenda de hoje</h2>
          {(agenda ?? []).length === 0 ? (
            <p className="text-sm text-apagado">Nenhum horário marcado. <Link href="/agenda" className="text-amarelo">Abrir agenda</Link></p>
          ) : (
            <ul className="divide-y divide-borda text-sm">
              {(agenda ?? []).map((a) => (
                <li key={a.id} className="flex gap-3 py-2">
                  <span className="font-mono text-amarelo">{horaSP(a.inicio)}</span>
                  <span className="text-papel">{a.nome}</span>
                  <span className="text-apagado">{a.servico}</span>
                  <span className="ml-auto text-xs text-apagado">{a.situacao}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="cartao space-y-3 p-5">
          <h2 className="font-display text-lg font-bold uppercase text-papel">Pendências</h2>
          <Link href="/lembretes" className="flex items-center gap-2 text-sm hover:text-amarelo">
            <Bell size={16} aria-hidden /> {lembretes ?? 0} lembrete(s) de revisão para mandar
          </Link>
          <Link href="/estoque?filtro=baixo" className={`flex items-center gap-2 text-sm hover:text-amarelo ${baixos ? "text-ferrugem" : ""}`}>
            <AlertTriangle size={16} aria-hidden /> {baixos} peça(s) abaixo do estoque mínimo
          </Link>
          {dono && (
            <Link href="/lancamentos?situacao=atrasado" className={`flex items-center gap-2 text-sm hover:text-amarelo ${aPagarHoje ? "text-ferrugem" : ""}`}>
              <Wallet size={16} aria-hidden /> {moeda(aPagarHoje)} em contas vencidas ou vencendo hoje
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}
