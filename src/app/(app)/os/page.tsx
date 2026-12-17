import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { SeloSituacao } from "@/components/selo-situacao";
import { filtroBuscaOS, SELECT_RESUMO } from "@/lib/consultas-os";
import { data, moeda, ORDEM_SITUACOES, placa, SITUACOES } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { OSResumo, SituacaoOS } from "@/lib/tipos";

export const metadata: Metadata = { title: "Ordens de serviço" };

export default async function ListaOS({ searchParams }: PageProps<"/os">) {
  await usuarioAtual();
  const sp = await searchParams;
  const situacao = ORDEM_SITUACOES.includes(sp.situacao as SituacaoOS) ? (sp.situacao as SituacaoOS) : undefined;
  const de = typeof sp.de === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.de) ? sp.de : undefined;
  const ate = typeof sp.ate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.ate) ? sp.ate : undefined;
  const q = typeof sp.q === "string" ? sp.q : undefined;

  const supabase = await criarClienteServidor();
  let consulta = supabase.from("ordens_servico").select(SELECT_RESUMO).order("numero", { ascending: false }).limit(300);
  if (situacao) consulta = consulta.eq("situacao", situacao);
  if (de) consulta = consulta.gte("aberta_em", `${de}T00:00:00-03:00`);
  if (ate) consulta = consulta.lte("aberta_em", `${ate}T23:59:59-03:00`);
  const busca = await filtroBuscaOS(q);
  if (busca) consulta = consulta.or(busca);
  const { data: linhas } = await consulta;
  const ordens = (linhas ?? []) as unknown as OSResumo[];
  const soma = ordens.filter((o) => o.situacao !== "cancelada").reduce((t, o) => t + Number(o.total_liquido), 0);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="titulo-pagina">Ordens de serviço</h1>
        <div className="flex gap-2">
          <Link href="/quadro" className="botao-secundario">Ver quadro</Link>
          <Link href="/os/nova" className="botao"><Plus size={18} aria-hidden /> Nova OS</Link>
        </div>
      </div>

      <form className="cartao mt-6 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end">
        <div>
          <label className="rotulo" htmlFor="q">Busca</label>
          <input id="q" name="q" defaultValue={q} placeholder="Nº da OS, placa ou cliente" className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="situacao">Situação</label>
          <select id="situacao" name="situacao" defaultValue={situacao ?? ""} className="campo">
            <option value="">Todas</option>
            {ORDEM_SITUACOES.map((s) => <option key={s} value={s}>{SITUACOES[s].rotulo}</option>)}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="de">Aberta de</label>
          <input id="de" name="de" type="date" defaultValue={de} className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="ate">até</label>
          <input id="ate" name="ate" type="date" defaultValue={ate} className="campo" />
        </div>
        <div className="flex gap-2">
          <button className="botao" type="submit">Filtrar</button>
          <Link href="/os" className="botao-secundario">Limpar</Link>
        </div>
      </form>

      <p className="mt-4 text-sm text-apagado">
        {ordens.length} OS · total {moeda(soma)} {ordens.length === 300 && "(mostrando as 300 mais recentes)"}
      </p>

      <div className="mt-2 overflow-x-auto rounded-lg border border-borda bg-painel">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
            <tr>
              <th className="px-3 py-2">OS</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2">Cliente</th>
              <th className="px-3 py-2">Moto</th>
              <th className="px-3 py-2">Mecânico</th>
              <th className="px-3 py-2">Abertura</th>
              <th className="px-3 py-2">Entrega</th>
              <th className="px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {ordens.length === 0 && (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-apagado">Nenhuma OS encontrada.</td></tr>
            )}
            {ordens.map((o) => (
              <tr key={o.id} className="hover:bg-parede">
                <td className="px-3 py-2"><Link href={`/os/${o.id}`} className="font-mono font-bold text-amarelo hover:underline">#{o.numero}</Link></td>
                <td className="px-3 py-2"><SeloSituacao situacao={o.situacao} /></td>
                <td className="px-3 py-2 text-papel">{o.clientes?.nome}</td>
                <td className="px-3 py-2"><span className="font-mono">{placa(o.motos?.placa)}</span> <span className="text-apagado">{o.motos?.modelo}</span></td>
                <td className="px-3 py-2 text-apagado">{o.mecanico?.nome}</td>
                <td className="px-3 py-2 font-mono text-apagado">{data(o.aberta_em)}</td>
                <td className="px-3 py-2 font-mono text-apagado">{data(o.finalizada_em)}</td>
                <td className="px-3 py-2 text-right font-mono text-papel">{moeda(o.total_liquido)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
