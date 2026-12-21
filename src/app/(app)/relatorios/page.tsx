import type { Metadata } from "next";
import Link from "next/link";
import { BarrasHorizontais } from "@/components/graficos/barras-horizontais";
import { hojeISO, limitesDoMes, NOMES_MES } from "@/lib/dinheiro";
import { data, moeda } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Relatórios e DRE" };

const mesSP = (ts: string) => new Date(ts).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(5, 7);
const so = (v: string | string[] | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

type Linha = { rotulo: string; valores: number[]; destaque?: boolean; negativo?: boolean; nivel?: number };

export default async function PaginaRelatorios({ searchParams }: PageProps<"/relatorios">) {
  await exigirDono();
  const sp = await searchParams;
  const aba = sp.aba === "ranking" ? "ranking" : sp.aba === "auditoria" ? "auditoria" : "dre";
  const hoje = hojeISO();
  const supabase = await criarClienteServidor();

  const abas = (
    <div className="mt-4 flex gap-2">
      <Link href="/relatorios" className={aba === "dre" ? "botao" : "botao-secundario"}>DRE mês a mês</Link>
      <Link href="/relatorios?aba=ranking" className={aba === "ranking" ? "botao" : "botao-secundario"}>O que mais sai</Link>
      <Link href="/relatorios?aba=auditoria" className={aba === "auditoria" ? "botao" : "botao-secundario"}>Itens removidos e retrabalho</Link>
    </div>
  );

  if (aba === "auditoria") {
    const [{ data: removidos }, { data: retornos }] = await Promise.all([
      supabase
        .from("historico_alteracoes")
        .select("id, registro_id, dados_antes, usuario_nome, criado_em")
        .eq("tabela", "itens_os")
        .eq("acao", "apagou")
        .order("criado_em", { ascending: false })
        .limit(100),
      supabase
        .from("ordens_servico")
        .select("id, numero, aberta_em, total_liquido, garantia_de, clientes(nome), motos(placa)")
        .not("garantia_de", "is", null)
        .order("aberta_em", { ascending: false })
        .limit(100),
    ]);
    const osIds = [...new Set((removidos ?? []).map((r) => String((r.dados_antes as Record<string, unknown> | null)?.os_id ?? "")).filter(Boolean))];
    const { data: osDosRemovidos } = osIds.length ? await supabase.from("ordens_servico").select("id, numero").in("id", osIds) : { data: [] };
    const numeroOS = new Map((osDosRemovidos ?? []).map((o) => [o.id, o.numero]));
    const lista = (retornos ?? []) as unknown as { id: string; numero: number; aberta_em: string; total_liquido: number; clientes: { nome: string } | null; motos: { placa: string } | null }[];
    return (
      <div className="mx-auto max-w-5xl">
        <h1 className="titulo-pagina">Relatórios e DRE</h1>
        {abas}
        <h2 className="mt-6 mb-2 font-display text-xl font-bold uppercase tracking-wide text-papel">Itens removidos de OS</h2>
        <p className="mb-3 text-sm text-apagado">Quem tirou cada item de uma OS e quando (últimos 100). Item recusado pelo cliente não entra aqui: ele continua na OS.</p>
        <ul className="cartao divide-y divide-borda text-sm">
          {(removidos ?? []).length === 0 && <li className="p-4 text-apagado">Nenhum item removido.</li>}
          {(removidos ?? []).map((r) => {
            const d = (r.dados_antes ?? {}) as Record<string, unknown>;
            const osId = String(d.os_id ?? "");
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                <span className="font-mono text-xs text-apagado">{data(r.criado_em)}</span>
                {numeroOS.get(osId) ? <Link href={`/os/${osId}`} className="font-mono text-amarelo">OS #{numeroOS.get(osId)}</Link> : <span className="font-mono text-apagado">OS apagada</span>}
                <span className="text-papel">{String(d.descricao ?? "")}</span>
                <span className="font-mono text-apagado">{String(d.quantidade ?? "")} x {moeda(Number(d.valor_unitario ?? 0))}</span>
                <span className="ml-auto text-apagado">por {r.usuario_nome ?? "—"}</span>
              </li>
            );
          })}
        </ul>
        <h2 className="mt-8 mb-2 font-display text-xl font-bold uppercase tracking-wide text-papel">Retornos em garantia (retrabalho)</h2>
        <p className="mb-3 text-sm text-apagado">OS abertas como retorno de uma OS anterior. Aqui aparece quanto o retrabalho está custando em tempo e peças.</p>
        <ul className="cartao divide-y divide-borda text-sm">
          {lista.length === 0 && <li className="p-4 text-apagado">Nenhum retorno em garantia.</li>}
          {lista.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <Link href={`/os/${o.id}`} className="font-mono text-amarelo">#{o.numero}</Link>
              <span className="text-papel">{o.clientes?.nome}</span>
              <span className="font-mono text-apagado">{o.motos?.placa}</span>
              <span className="text-apagado">{data(o.aberta_em)}</span>
              <span className="ml-auto font-mono">{moeda(o.total_liquido)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (aba === "dre") {
    const ano = typeof sp.ano === "string" && /^\d{4}$/.test(sp.ano) ? sp.ano : hoje.slice(0, 4);
    const [{ data: lancs }, { data: movs }, { data: cats }] = await Promise.all([
      supabase.from("lancamentos").select("tipo, valor, pago_em, categoria_id").gte("pago_em", `${ano}-01-01`).lte("pago_em", `${ano}-12-31`).limit(50000),
      supabase.from("movimentos_estoque").select("quantidade, custo_unitario, criado_em, origem").in("origem", ["os", "balcao"]).gte("criado_em", `${ano}-01-01T00:00:00-03:00`).lte("criado_em", `${ano}-12-31T23:59:59-03:00`).limit(50000),
      supabase.from("categorias").select("id, nome"),
    ]);
    const nomeCat = Object.fromEntries((cats ?? []).map((c) => [c.id, c.nome]));
    const vazio = () => Array<number>(12).fill(0);
    const receitas = new Map<string, number[]>();
    const despesas = new Map<string, number[]>();
    const retiradas = vazio();
    (lancs ?? []).forEach((l) => {
      const m = Number(l.pago_em.slice(5, 7)) - 1;
      const cat = l.categoria_id ? nomeCat[l.categoria_id] : "Sem categoria";
      if (l.tipo === "entrada") {
        const v = receitas.get(cat) ?? vazio();
        v[m] += Number(l.valor);
        receitas.set(cat, v);
      } else if (cat === "Retirada dos sócios") retiradas[m] += Number(l.valor);
      else if (cat !== "Compra de peças") {
        const v = despesas.get(cat) ?? vazio();
        v[m] += Number(l.valor);
        despesas.set(cat, v);
      }
    });
    const cmv = vazio();
    (movs ?? []).forEach((mv) => (cmv[Number(mesSP(mv.criado_em)) - 1] += -Number(mv.quantidade) * Number(mv.custo_unitario ?? 0)));
    const soma = (ls: number[][]) => vazio().map((_, i) => ls.reduce((s, l) => s + l[i], 0));
    const receitaTotal = soma([...receitas.values()]);
    const despesaTotal = soma([...despesas.values()]);
    const lucroBruto = receitaTotal.map((v, i) => v - cmv[i]);
    const operacional = lucroBruto.map((v, i) => v - despesaTotal[i]);
    const sobra = operacional.map((v, i) => v - retiradas[i]);

    const linhas: Linha[] = [
      { rotulo: "Receita (entradas recebidas)", valores: receitaTotal, destaque: true },
      ...[...receitas.entries()].map(([r, v]) => ({ rotulo: r, valores: v, nivel: 1 })),
      { rotulo: "(−) Custo das peças vendidas", valores: cmv, negativo: true },
      { rotulo: "= Lucro bruto", valores: lucroBruto, destaque: true },
      { rotulo: "(−) Despesas", valores: despesaTotal, negativo: true },
      ...[...despesas.entries()].sort((a, b) => b[1].reduce((s, x) => s + x, 0) - a[1].reduce((s, x) => s + x, 0)).map(([r, v]) => ({ rotulo: r, valores: v, nivel: 1, negativo: true })),
      { rotulo: "= Resultado da operação", valores: operacional, destaque: true },
      { rotulo: "(−) Retirada dos sócios", valores: retiradas, negativo: true },
      { rotulo: "= Sobra no caixa", valores: sobra, destaque: true },
    ];
    const total = (v: number[]) => v.reduce((s, x) => s + x, 0);
    const curto = (n: number) => (n === 0 ? "—" : Math.round(n).toLocaleString("pt-BR"));

    return (
      <div className="mx-auto max-w-7xl">
        <h1 className="titulo-pagina">Relatórios e DRE</h1>
        {abas}
        <form method="get" className="mt-4 flex items-end gap-2">
          <div><label className="rotulo" htmlFor="ano">Ano</label><input id="ano" name="ano" defaultValue={ano} inputMode="numeric" className="campo w-28" /></div>
          <button className="botao" type="submit">Ver</button>
        </form>
        <p className="mt-2 text-xs text-apagado">
          Pelo regime de caixa (data do pagamento). Compra de peças não entra como despesa: entra o custo das peças que saíram em OS e no balcão. Valores em reais, arredondados.
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-borda bg-painel">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="border-b border-borda text-xs uppercase text-apagado">
              <tr>
                <th className="sticky left-0 bg-painel px-3 py-2 text-left">{ano}</th>
                {NOMES_MES.map((m) => <th key={m} className="px-2 py-2 text-right">{m}</th>)}
                <th className="px-3 py-2 text-right">Ano</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda font-mono">
              {linhas.map((l) => (
                <tr key={l.rotulo + (l.nivel ?? 0)} className={l.destaque ? "bg-parede font-semibold text-papel" : "text-texto"}>
                  <td className={`sticky left-0 px-3 py-1.5 font-sans ${l.destaque ? "bg-parede" : "bg-painel"} ${l.nivel ? "pl-7 text-apagado" : ""}`}>{l.rotulo}</td>
                  {l.valores.map((v, i) => (
                    <td key={i} className={`px-2 py-1.5 text-right ${l.destaque && v < 0 ? "text-ferrugem" : ""}`}>{curto(v)}</td>
                  ))}
                  <td className={`px-3 py-1.5 text-right ${l.destaque && total(l.valores) < 0 ? "text-ferrugem" : l.destaque ? "text-amarelo" : ""}`}>{curto(total(l.valores))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Ranking do período
  const mes = limitesDoMes(hoje);
  const de = so(sp.de) ?? `${hoje.slice(0, 4)}-01-01`;
  const ate = so(sp.ate) ?? mes.ate;
  const [{ data: oss }, { data: avals }] = await Promise.all([
    supabase
      .from("ordens_servico")
      .select("id, total_liquido, aberta_em, finalizada_em, clientes(id, nome), motos(modelo, marca), itens_os(tipo, descricao, quantidade, valor_unitario, situacao)")
      .eq("situacao", "entregue")
      .gte("finalizada_em", `${de}T00:00:00-03:00`)
      .lte("finalizada_em", `${ate}T23:59:59-03:00`)
      .limit(10000),
    supabase.from("avaliacoes").select("nota, comentario, criado_em, ordens_servico(numero, clientes(nome))").gte("criado_em", `${de}T00:00:00-03:00`).lte("criado_em", `${ate}T23:59:59-03:00`).order("criado_em", { ascending: false }).limit(2000),
  ]);
  type OSR = { id: string; total_liquido: number; aberta_em: string; finalizada_em: string; clientes: { id: string; nome: string } | null; motos: { modelo: string; marca: string | null } | null; itens_os: { tipo: string; descricao: string; quantidade: number; valor_unitario: number; situacao: string }[] };
  const lista = (oss ?? []) as unknown as OSR[];
  const somar = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const servicos = new Map<string, number>(), pecas = new Map<string, number>(), clientes = new Map<string, number>(), modelos = new Map<string, number>();
  let dias = 0;
  lista.forEach((o) => {
    o.itens_os.filter((i) => i.situacao === "aprovado").forEach((i) => somar(i.tipo === "servico" ? servicos : pecas, i.descricao, Number(i.quantidade) * Number(i.valor_unitario)));
    if (o.clientes) somar(clientes, o.clientes.nome, Number(o.total_liquido));
    if (o.motos) somar(modelos, [o.motos.marca, o.motos.modelo].filter(Boolean).join(" "), 1);
    dias += (new Date(o.finalizada_em).getTime() - new Date(o.aberta_em).getTime()) / 86_400_000;
  });
  const top = (m: Map<string, number>, n = 10) => [...m.entries()].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor).slice(0, n);
  const notas = (avals ?? []).map((a) => Number(a.nota));
  const nps = notas.length ? Math.round(((notas.filter((n) => n >= 9).length - notas.filter((n) => n <= 6).length) / notas.length) * 100) : null;

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="titulo-pagina">Relatórios e DRE</h1>
      {abas}
      <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="aba" value="ranking" />
        <div><label className="rotulo" htmlFor="de">De</label><input id="de" name="de" type="date" defaultValue={de} className="campo" /></div>
        <div><label className="rotulo" htmlFor="ate">Até</label><input id="ate" name="ate" type="date" defaultValue={ate} className="campo" /></div>
        <button className="botao" type="submit">Ver</button>
      </form>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <div className="cartao p-4"><p className="rotulo">OS entregues</p><p className="font-mono text-xl text-papel">{lista.length}</p></div>
        <div className="cartao p-4"><p className="rotulo">Faturado nas OS</p><p className="font-mono text-xl text-papel">{moeda(lista.reduce((s, o) => s + Number(o.total_liquido), 0))}</p></div>
        <div className="cartao p-4"><p className="rotulo">Tempo médio na oficina</p><p className="font-mono text-xl text-papel">{lista.length ? `${(dias / lista.length).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias` : "—"}</p></div>
        <div className="cartao p-4"><p className="rotulo">Satisfação (NPS)</p><p className="font-mono text-xl text-papel">{nps === null ? "—" : nps}</p><p className="text-xs text-apagado">{notas.length} avaliações</p></div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="cartao p-5"><h2 className="mb-4 font-display text-lg font-bold uppercase text-papel">Serviços que mais faturam</h2><BarrasHorizontais cor="bg-amarelo" itens={top(servicos)} /></section>
        <section className="cartao p-5"><h2 className="mb-4 font-display text-lg font-bold uppercase text-papel">Peças que mais faturam</h2><BarrasHorizontais cor="bg-amarelo" itens={top(pecas)} /></section>
        <section className="cartao p-5"><h2 className="mb-4 font-display text-lg font-bold uppercase text-papel">Melhores clientes</h2><BarrasHorizontais cor="bg-verde" itens={top(clientes)} /></section>
        <section className="cartao p-5">
          <h2 className="mb-4 font-display text-lg font-bold uppercase text-papel">Modelos mais atendidos</h2>
          <ul className="space-y-1 text-sm">
            {top(modelos).map((m) => <li key={m.nome} className="flex justify-between"><span>{m.nome}</span><span className="font-mono text-papel">{m.valor} OS</span></li>)}
            {modelos.size === 0 && <li className="text-apagado">Nada no período.</li>}
          </ul>
        </section>
      </div>

      <section className="cartao mt-6 p-5">
        <h2 className="mb-3 font-display text-lg font-bold uppercase text-papel">O que os clientes disseram</h2>
        <ul className="divide-y divide-borda text-sm">
          {(avals ?? []).filter((a) => a.comentario).slice(0, 30).map((a, i) => {
            const os = a.ordens_servico as unknown as { numero: number; clientes: { nome: string } | null } | null;
            return (
              <li key={i} className="py-2">
                <span className={`mr-2 rounded px-1.5 font-mono ${Number(a.nota) >= 9 ? "bg-verde/20 text-verde" : Number(a.nota) <= 6 ? "bg-ferrugem/20 text-ferrugem" : "bg-parede"}`}>{a.nota}</span>
                <span className="text-papel">{a.comentario}</span>
                <span className="ml-2 text-xs text-apagado">{os?.clientes?.nome} · OS #{os?.numero} · {data(a.criado_em)}</span>
              </li>
            );
          })}
          {!(avals ?? []).some((a) => a.comentario) && <li className="text-apagado">Nenhum comentário no período.</li>}
        </ul>
      </section>
    </div>
  );
}
