import type { Metadata } from "next";
import Link from "next/link";
import { FormAcao } from "@/components/form-acao";
import { hojeISO, limitesDoMes, somarMeses } from "@/lib/dinheiro";
import { data, moeda } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { lancarComissao } from "./actions";

export const metadata: Metadata = { title: "Comissões" };

const so = (v: string | string[] | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

type Item = { tipo: string; quantidade: number; valor_unitario: number; mecanico_id: string | null; descricao: string };
type OS = { id: string; numero: number; mecanico_id: string | null; finalizada_em: string; itens_os: (Item & { situacao: string })[] };

export default async function PaginaComissoes({ searchParams }: PageProps<"/comissoes">) {
  await exigirDono();
  const sp = await searchParams;
  const hoje = hojeISO();
  const mes = limitesDoMes(hoje);
  const passado = limitesDoMes(somarMeses(mes.de, -1));
  const de = so(sp.de) ?? mes.de;
  const ate = so(sp.ate) ?? mes.ate;

  const supabase = await criarClienteServidor();
  const [{ data: oss }, { data: equipe }] = await Promise.all([
    supabase
      .from("ordens_servico")
      .select("id, numero, mecanico_id, finalizada_em, itens_os(tipo, quantidade, valor_unitario, mecanico_id, descricao, situacao)")
      .eq("situacao", "entregue")
      .gte("finalizada_em", `${de}T00:00:00-03:00`)
      .lte("finalizada_em", `${ate}T23:59:59-03:00`)
      .limit(5000),
    supabase.from("usuarios").select("id, nome, comissao_percentual, perfil").eq("ativo", true),
  ]);

  const porMecanico = new Map<string, { servicos: number; pecas: number; os: Set<number> }>();
  ((oss ?? []) as OS[]).forEach((o) =>
    o.itens_os
      .filter((i) => i.situacao === "aprovado")
      .forEach((i) => {
        const quem = i.mecanico_id ?? o.mecanico_id ?? "sem";
        const m = porMecanico.get(quem) ?? { servicos: 0, pecas: 0, os: new Set<number>() };
        const v = Number(i.quantidade) * Number(i.valor_unitario);
        if (i.tipo === "servico") m.servicos += v;
        else m.pecas += v;
        m.os.add(o.numero);
        porMecanico.set(quem, m);
      }),
  );
  const pessoas = Object.fromEntries((equipe ?? []).map((u) => [u.id, u]));
  const linhas = [...porMecanico.entries()].map(([id, m]) => {
    const p = pessoas[id];
    const pct = Number(p?.comissao_percentual ?? 0);
    return { id, nome: p?.nome ?? (id === "sem" ? "Sem mecânico na OS" : "Ex-funcionário"), pct, ...m, comissao: (m.servicos * pct) / 100 };
  }).sort((a, b) => b.servicos - a.servicos);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Comissões</h1>
      <p className="mt-1 text-apagado">
        Comissão = mão de obra (serviços aprovados) das OS entregues no período × percentual do mecânico. Vale o mecânico de cada item; se o item não tiver, o da OS. O percentual fica em <Link href="/usuarios" className="text-amarelo">Usuários</Link>.
      </p>

      <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <div><label className="rotulo" htmlFor="de">De</label><input id="de" name="de" type="date" defaultValue={de} className="campo" /></div>
        <div><label className="rotulo" htmlFor="ate">Até</label><input id="ate" name="ate" type="date" defaultValue={ate} className="campo" /></div>
        <button className="botao" type="submit">Ver</button>
        <Link href="/comissoes" className="botao-secundario">Este mês</Link>
        <Link href={`/comissoes?de=${passado.de}&ate=${passado.ate}`} className="botao-secundario">Mês passado</Link>
      </form>

      <div className="mt-4 overflow-x-auto rounded-lg border border-borda bg-painel">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-borda text-left text-xs uppercase text-apagado">
            <tr><th className="px-3 py-2">Mecânico</th><th className="px-3 py-2 text-right">OS</th><th className="px-3 py-2 text-right">Mão de obra</th><th className="px-3 py-2 text-right">Peças</th><th className="px-3 py-2 text-right">%</th><th className="px-3 py-2 text-right">Comissão</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {linhas.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-apagado">Nenhuma OS entregue no período.</td></tr>}
            {linhas.map((l) => (
              <tr key={l.id}>
                <td className="px-3 py-2 text-papel">{l.nome}</td>
                <td className="px-3 py-2 text-right font-mono">{l.os.size}</td>
                <td className="px-3 py-2 text-right font-mono">{moeda(l.servicos)}</td>
                <td className="px-3 py-2 text-right font-mono text-apagado">{moeda(l.pecas)}</td>
                <td className="px-3 py-2 text-right font-mono">{String(l.pct).replace(".", ",")}%</td>
                <td className="px-3 py-2 text-right font-mono text-amarelo">{moeda(l.comissao)}</td>
                <td className="px-3 py-2 text-right">
                  {l.comissao > 0 && (
                    <FormAcao acao={lancarComissao} botao="Lançar a pagar" enviando="..." botaoClasse="botao-secundario">
                      <input type="hidden" name="valor" value={l.comissao.toFixed(2)} />
                      <input type="hidden" name="descricao" value={`Comissão ${l.nome} (${data(de)} a ${data(ate)})`} />
                    </FormAcao>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
