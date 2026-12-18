import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { hojeISO } from "@/lib/dinheiro";
import { data, inicioDoPeriodo, moeda } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { linkWhatsApp } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Relacionamento" };

type Status = "novo" | "ativo" | "quase" | "inativo";
const ROTULO: Record<Status, string> = { novo: "Novos (sem OS entregue)", ativo: "Ativos (até 6 meses)", quase: "Quase inativos (6 a 12 meses)", inativo: "Inativos (mais de 12 meses)" };
const diasEntre = (a: string, b: string) => Math.floor((new Date(`${a}T12:00:00Z`).getTime() - new Date(`${b}T12:00:00Z`).getTime()) / 86_400_000);

/** Clientes por situação, aniversariantes, devedores e conversão de orçamentos, com mensagem pronta no WhatsApp. */
export default async function PaginaRelacionamento({ searchParams }: PageProps<"/relacionamento">) {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  const sp = await searchParams;
  const filtro = (["novo", "ativo", "quase", "inativo"] as Status[]).find((s) => s === sp.status) ?? "quase";
  const hoje = hojeISO();
  const mes = hoje.slice(5, 7);
  const desde = `${inicioDoPeriodo(90)}T00:00:00-03:00`;
  const supabase = await criarClienteServidor();

  const [{ data: clientes }, { data: entregues }, { data: recentes }, { data: pagos }] = await Promise.all([
    supabase.from("clientes").select("id, nome, telefone, data_nascimento").eq("ativo", true).limit(10000),
    supabase.from("ordens_servico").select("id, numero, cliente_id, finalizada_em, total_liquido").eq("situacao", "entregue").limit(20000),
    supabase.from("ordens_servico").select("situacao").gte("aberta_em", desde).limit(20000),
    supabase.from("lancamentos").select("os_id, valor").eq("tipo", "entrada").not("os_id", "is", null).limit(50000),
  ]);

  const ultima = new Map<string, string>();
  for (const o of entregues ?? []) {
    const d = (o.finalizada_em ?? "").slice(0, 10);
    if (d && d > (ultima.get(o.cliente_id) ?? "")) ultima.set(o.cliente_id, d);
  }
  const statusDe = (id: string): Status => {
    const d = ultima.get(id);
    if (!d) return "novo";
    const dias = diasEntre(hoje, d);
    return dias <= 180 ? "ativo" : dias <= 365 ? "quase" : "inativo";
  };
  const lista = clientes ?? [];
  const contagem: Record<Status, number> = { novo: 0, ativo: 0, quase: 0, inativo: 0 };
  lista.forEach((c) => (contagem[statusDe(c.id)] += 1));
  const doFiltro = lista.filter((c) => statusDe(c.id) === filtro).sort((a, b) => (ultima.get(a.id) ?? "").localeCompare(ultima.get(b.id) ?? ""));
  const aniversariantes = lista
    .filter((c) => c.data_nascimento && c.data_nascimento.slice(5, 7) === mes)
    .sort((a, b) => (a.data_nascimento ?? "").slice(8).localeCompare((b.data_nascimento ?? "").slice(8)));

  const recebidoPorOS = new Map<string, number>();
  for (const l of pagos ?? []) recebidoPorOS.set(l.os_id!, (recebidoPorOS.get(l.os_id!) ?? 0) + Number(l.valor));
  const nomeCliente = new Map(lista.map((c) => [c.id, c]));
  const devedores = (entregues ?? [])
    .map((o) => ({ ...o, falta: Number(o.total_liquido) - (recebidoPorOS.get(o.id) ?? 0) }))
    .filter((o) => o.falta > 0.009)
    .sort((a, b) => b.falta - a.falta);

  const orcadas = (recentes ?? []).length;
  const fechadas = (recentes ?? []).filter((o) => ["aprovada", "em_execucao", "aguardando_peca", "pronta", "entregue"].includes(o.situacao)).length;
  const conversao = orcadas ? Math.round((fechadas / orcadas) * 100) : 0;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Relacionamento</h1>
      <p className="mt-1 text-apagado">Quem voltar a chamar, quem faz aniversário e quem ficou devendo. Cada botão abre o WhatsApp com a mensagem pronta; o envio é você quem faz.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="cartao p-4"><p className="rotulo">Orçamentos que viraram serviço (90 dias)</p><p className="font-display text-3xl font-black text-amarelo">{conversao}%</p><p className="text-sm text-apagado">{fechadas} de {orcadas} OS abertas</p></div>
        <div className="cartao p-4"><p className="rotulo">Aniversariantes do mês</p><p className="font-display text-3xl font-black text-papel">{aniversariantes.length}</p></div>
        <div className="cartao p-4"><p className="rotulo">Entregas com pagamento pendente</p><p className="font-display text-3xl font-black text-ferrugem">{devedores.length}</p><p className="text-sm text-apagado">{moeda(devedores.reduce((s, o) => s + o.falta, 0))} a receber</p></div>
      </div>

      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Clientes por situação</h2>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(ROTULO) as Status[]).map((s) => (
          <Link key={s} href={`/relacionamento?status=${s}`} className={filtro === s ? "botao" : "botao-secundario"}>{ROTULO[s]} ({contagem[s]})</Link>
        ))}
      </div>
      <ul className="cartao mt-3 divide-y divide-borda text-sm">
        {doFiltro.length === 0 && <li className="p-4 text-apagado">Ninguém nesta situação.</li>}
        {doFiltro.slice(0, 100).map((c) => {
          const ult = ultima.get(c.id);
          const wa = linkWhatsApp(c.telefone, `Olá, ${c.nome.split(" ")[0]}! Aqui é da Bunker. Faz um tempo que não vemos sua moto por aqui. Quer agendar uma revisão?`);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <Link href={`/clientes/${c.id}`} className="text-papel hover:text-amarelo">{c.nome}</Link>
              <span className="text-apagado">{ult ? `última entrega ${data(ult)}` : "sem OS entregue"}</span>
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="botao-secundario ml-auto"><MessageCircle size={14} aria-hidden /> WhatsApp</a>}
            </li>
          );
        })}
      </ul>
      {doFiltro.length > 100 && <p className="mt-2 text-xs text-apagado">Mostrando os 100 mais antigos de {doFiltro.length}.</p>}

      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Aniversariantes do mês</h2>
      <ul className="cartao divide-y divide-borda text-sm">
        {aniversariantes.length === 0 && <li className="p-4 text-apagado">Ninguém faz aniversário neste mês (ou falta a data de nascimento no cadastro).</li>}
        {aniversariantes.map((c) => {
          const wa = linkWhatsApp(c.telefone, `Parabéns, ${c.nome.split(" ")[0]}! A equipe da Bunker deseja um ótimo aniversário e muitas estradas boas!`);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <span className="font-mono text-apagado">{c.data_nascimento!.slice(8)}/{mes}</span>
              <Link href={`/clientes/${c.id}`} className="text-papel hover:text-amarelo">{c.nome}</Link>
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="botao-secundario ml-auto"><MessageCircle size={14} aria-hidden /> Parabéns</a>}
            </li>
          );
        })}
      </ul>

      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Devedores</h2>
      <ul className="cartao divide-y divide-borda text-sm">
        {devedores.length === 0 && <li className="p-4 text-apagado">Nenhuma OS entregue com saldo a receber.</li>}
        {devedores.slice(0, 100).map((o) => {
          const c = nomeCliente.get(o.cliente_id);
          const wa = linkWhatsApp(c?.telefone, `Olá, ${c?.nome?.split(" ")[0] ?? ""}! Aqui é da Bunker. Consta um saldo de ${moeda(o.falta)} da OS #${o.numero}. Podemos combinar o pagamento?`);
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <Link href={`/os/${o.id}`} className="font-mono text-amarelo">#{o.numero}</Link>
              <span className="text-papel">{c?.nome ?? "Cliente inativo"}</span>
              <span className="ml-auto font-mono text-ferrugem">{moeda(o.falta)}</span>
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="botao-secundario"><MessageCircle size={14} aria-hidden /> Cobrar</a>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
