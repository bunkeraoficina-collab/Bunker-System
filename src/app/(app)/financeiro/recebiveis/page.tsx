import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { hojeISO } from "@/lib/dinheiro";
import { data, moeda } from "@/lib/formato";
import { agrupar, situacaoNaTela, totaisPrevistos, type Recebivel } from "@/lib/recebiveis";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { MaquinaCartao } from "@/lib/tipos";
import { liquidarRecebiveis, reabrirRecebivel } from "./actions";

export const metadata: Metadata = { title: "Recebíveis do cartão" };

const LIMITE = 5000;
const so = (v: string | string[] | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const SELO = {
  previsto: "bg-aco text-papel",
  atrasado: "bg-ferrugem text-papel",
  liquidado: "bg-verde/30 text-verde",
  cancelado: "bg-parede text-apagado line-through",
};
const ROTULO = { previsto: "Previsto", atrasado: "Atrasado", liquidado: "Recebido", cancelado: "Cancelado" };

/** Previsão do que a operadora vai repassar: por data, operadora e bandeira. Só o dono. */
export default async function PaginaRecebiveis({ searchParams }: PageProps<"/financeiro/recebiveis">) {
  await exigirDono();
  const sp = await searchParams;
  const hoje = hojeISO();
  const ver = sp.ver === "recebidos" || sp.ver === "todos" ? sp.ver : "abertos";
  const de = so(sp.de) ?? somarDias(hoje, ver === "abertos" ? -365 : -30);
  const ate = so(sp.ate) ?? somarDias(hoje, 400);
  const maquina = typeof sp.maquina === "string" && /^[0-9a-f-]{36}$/i.test(sp.maquina) ? sp.maquina : "";

  const supabase = await criarClienteServidor();
  let q = supabase.from("recebiveis_cartao").select("*").gte("previsto_para", de).lte("previsto_para", ate)
    .order("previsto_para").order("parcela").limit(LIMITE);
  if (ver === "abertos") q = q.eq("situacao", "previsto");
  if (ver === "recebidos") q = q.eq("situacao", "liquidado");
  if (maquina) q = q.eq("maquina_id", maquina);
  const [{ data: linhas, error }, { data: maquinas }] = await Promise.all([
    q,
    supabase.from("maquinas_cartao").select("*").order("nome"),
  ]);
  const lista = (linhas ?? []) as Recebivel[];
  const maqs = (maquinas ?? []) as (MaquinaCartao & { operadora: string | null })[];
  const nomeMaq = (id: string | null) => {
    const m = maqs.find((x) => x.id === id);
    return m ? (m.operadora ? `${m.operadora} · ${m.nome}` : m.nome) : "Sem máquina";
  };
  const t = totaisPrevistos(lista, hoje, somarDias(hoje, 7));
  const previstos = lista.filter((r) => r.situacao === "previsto");
  const porOperadora = agrupar(previstos, (r) => nomeMaq(r.maquina_id));
  const porBandeira = agrupar(previstos, (r) => r.bandeira ?? "Sem bandeira");
  const porDia = agrupar(previstos.filter((r) => r.previsto_para >= hoje), (r) => r.previsto_para, true).slice(0, 15);
  const atrasados = previstos.filter((r) => r.previsto_para < hoje);

  const filtro = (v: string) => `/financeiro/recebiveis?ver=${v}${maquina ? `&maquina=${maquina}` : ""}`;

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="titulo-pagina">Recebíveis do cartão</h1>
      <p className="mt-1 text-apagado">
        O que cada operadora ainda vai repassar, com a taxa já descontada. Prazos e taxas vêm do cadastro de cada máquina
        (<Link href="/financeiro/cadastros" className="underline">Cadastros do financeiro</Link>). Sábado e domingo passam para segunda.
      </p>
      {error && <p className="mt-3 rounded border border-ferrugem p-3 text-ferrugem" role="alert">Não deu para ler os recebíveis. Recarregue a página.</p>}
      {lista.length >= LIMITE && <p className="mt-3 rounded border border-ferrugem p-3 text-ferrugem">Mostrando só os {LIMITE} primeiros. Diminua o período.</p>}

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <div className="cartao p-4"><p className="rotulo">A receber (líquido)</p><p className="font-mono text-xl text-amarelo">{moeda(t.total)}</p></div>
        <div className="cartao p-4"><p className="rotulo">Próximos 7 dias</p><p className="font-mono text-xl text-papel">{moeda(t.semana)}</p></div>
        <div className={`cartao p-4 ${t.nAtrasado ? "border-ferrugem/60" : ""}`}>
          <p className="rotulo flex items-center gap-1">{t.nAtrasado > 0 && <AlertTriangle size={14} className="text-ferrugem" aria-hidden />} Atrasados</p>
          <p className="font-mono text-xl text-papel">{moeda(t.atrasado)} <span className="text-sm text-apagado">({t.nAtrasado})</span></p>
        </div>
        <div className="cartao p-4"><p className="rotulo">Taxas dos previstos</p><p className="font-mono text-xl text-ferrugem">{moeda(previstos.reduce((s, r) => s + Math.round(Number(r.taxa) * 100), 0) / 100)}</p></div>
      </div>

      <form method="get" className="mt-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="ver" value={ver} />
        <div><label className="rotulo" htmlFor="maquina">Máquina</label>
          <select id="maquina" name="maquina" defaultValue={maquina} className="campo">
            <option value="">Todas</option>
            {maqs.map((m) => <option key={m.id} value={m.id}>{nomeMaq(m.id)}</option>)}
          </select>
        </div>
        <div><label className="rotulo" htmlFor="de">Cai de</label><input id="de" name="de" type="date" defaultValue={de} className="campo" /></div>
        <div><label className="rotulo" htmlFor="ate">até</label><input id="ate" name="ate" type="date" defaultValue={ate} className="campo" /></div>
        <button className="botao" type="submit">Filtrar</button>
        {(["abertos", "recebidos", "todos"] as const).map((v) => (
          <Link key={v} href={filtro(v)} className={ver === v ? "botao-secundario border-amarelo" : "botao-secundario"}>
            {v === "abertos" ? "A receber" : v === "recebidos" ? "Recebidos" : "Todos"}
          </Link>
        ))}
      </form>

      {previstos.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Resumo titulo="Por operadora / máquina" grupos={porOperadora} />
          <Resumo titulo="Por bandeira" grupos={porBandeira} />
          <Resumo titulo="Próximos repasses" grupos={porDia} rotulo={(k) => data(k)} />
        </div>
      )}

      {atrasados.length > 0 && (
        <div className="mt-6 cartao border-ferrugem/60 p-4">
          <p className="text-papel">{atrasados.length} repasse(s) com data passada somando {moeda(t.atrasado)}. Confira no extrato: se caiu, marque como recebido (ou use a conciliação bancária).</p>
          <div className="mt-2"><BotaoAcao acao={liquidarRecebiveis} campos={{ ids: atrasados.map((r) => r.id).join(","), data: "" }}>Marcar todos os atrasados como recebidos hoje</BotaoAcao></div>
        </div>
      )}

      <div className="mt-6 overflow-x-auto rounded-lg border border-borda bg-painel">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
            <tr>
              <th className="px-3 py-2">Cai em</th>
              <th className="px-3 py-2">Venda</th>
              <th className="px-3 py-2">Máquina</th>
              <th className="px-3 py-2">Bandeira</th>
              <th className="px-3 py-2">Tipo</th>
              <th className="px-3 py-2 text-right">Bruto</th>
              <th className="px-3 py-2 text-right">Taxa</th>
              <th className="px-3 py-2 text-right">Líquido</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {lista.length === 0 && <tr><td colSpan={10} className="px-3 py-4 text-apagado">Nada neste filtro.</td></tr>}
            {lista.map((r) => {
              const s = situacaoNaTela(r, hoje);
              return (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono">{data(r.previsto_para)}</td>
                  <td className="px-3 py-2 font-mono text-apagado">{data(r.venda_em)}</td>
                  <td className="px-3 py-2 text-papel">{nomeMaq(r.maquina_id)}</td>
                  <td className="px-3 py-2">{r.bandeira ?? "—"}</td>
                  <td className="px-3 py-2">{r.forma === "debito" ? "Débito" : r.parcelas > 1 ? `Crédito ${r.parcela}/${r.parcelas}` : "Crédito"}</td>
                  <td className="px-3 py-2 text-right font-mono">{moeda(r.valor_bruto)}</td>
                  <td className="px-3 py-2 text-right font-mono text-ferrugem">{moeda(r.taxa)}</td>
                  <td className="px-3 py-2 text-right font-mono text-papel">{moeda(r.valor_liquido)}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-1.5 text-xs ${SELO[s]}`}>{ROTULO[s]}</span>
                    {r.liquidado_em && <span className="ml-1 font-mono text-xs text-apagado">{data(r.liquidado_em)}</span>}
                    {r.observacao && <span className="block text-xs text-apagado">{r.observacao}</span>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {r.situacao === "previsto" && <BotaoAcao acao={liquidarRecebiveis} campos={{ ids: r.id, data: "" }} titulo="Marcar como recebido hoje">Caiu</BotaoAcao>}
                    {r.situacao === "liquidado" && <BotaoAcao acao={reabrirRecebivel} campos={{ id: r.id }} titulo="Voltar para previsto">Desfazer</BotaoAcao>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Resumo({ titulo, grupos, rotulo }: { titulo: string; grupos: ReturnType<typeof agrupar>; rotulo?: (k: string) => string }) {
  return (
    <section>
      <h2 className="mb-2 font-display text-lg font-bold uppercase tracking-wide text-papel">{titulo}</h2>
      <ul className="cartao divide-y divide-borda text-sm">
        {grupos.map((g) => (
          <li key={g.chave} className="flex items-center gap-2 px-3 py-2">
            <span className="text-papel">{rotulo ? rotulo(g.chave) : g.chave}</span>
            <span className="text-xs text-apagado">{g.quantidade}×</span>
            <span className="ml-auto font-mono">{moeda(g.liquido)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
