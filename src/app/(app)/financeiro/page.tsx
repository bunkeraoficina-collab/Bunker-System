import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Upload } from "lucide-react";
import { BarrasHorizontais } from "@/components/graficos/barras-horizontais";
import { BarrasMensais, type PontoMensal } from "@/components/graficos/barras-mensais";
import { FORMAS, hojeISO, limitesDoMes, NOMES_MES, somarMeses } from "@/lib/dinheiro";
import { data, moeda } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Lancamento } from "@/lib/tipos";

export const metadata: Metadata = { title: "Dashboard financeiro" };

const so = (v: string | string[] | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

type Resumo = {
  entradas: number; estornos: number; saidas: number; taxas_cartao: number; os_recebidas: number; total_os: number;
  por_categoria_entrada: { nome: string; valor: number }[]; por_categoria_saida: { nome: string; valor: number }[];
  por_forma: { nome: string; valor: number }[]; a_receber: number; a_pagar: number; atrasados_qtd: number; atrasados_valor: number;
};

/** Dashboard financeiro: substitui a planilha do Excel. Só o dono vê. */
export default async function PaginaFinanceiro({ searchParams }: PageProps<"/financeiro">) {
  await exigirDono();
  const sp = await searchParams;
  const hoje = hojeISO();
  const mes = limitesDoMes(hoje);
  const de = so(sp.de) ?? mes.de;
  const ate = so(sp.ate) ?? mes.ate;
  const passado = limitesDoMes(somarMeses(mes.de, -1));
  const inicio12 = somarMeses(mes.de, -11);

  const supabase = await criarClienteServidor();
  // Totais calculados no banco (resumo_financeiro): não dependem de quantas linhas chegam na tela.
  const [{ data: resumo, error: erroResumo }, { data: semanaLinhas }, { data: mensal, error: erroMensal }, { data: saldos }, { count: entregues }, { count: pendentesBanco }] = await Promise.all([
    supabase.rpc("resumo_financeiro", { p_de: de, p_ate: ate }),
    supabase.from("lancamentos").select("*").is("pago_em", null).gte("vencimento", hoje).lte("vencimento", somarDias(hoje, 7)).order("vencimento").limit(200),
    supabase.from("resumo_mensal").select("*").gte("mes", inicio12),
    supabase.from("saldo_contas").select("*").eq("ativo", true).order("nome"),
    supabase.from("ordens_servico").select("id", { count: "exact", head: true }).gte("finalizada_em", `${de}T00:00:00-03:00`).lte("finalizada_em", `${ate}T23:59:59-03:00`),
    supabase.from("extrato_linhas").select("id", { count: "exact", head: true }).eq("situacao", "pendente"),
  ]);
  const r = (resumo ?? {}) as Resumo;
  const n = (v: unknown) => Number(v ?? 0);
  const totalEntradas = n(r.entradas) - n(r.estornos);
  const totalSaidas = n(r.saidas) + n(r.taxas_cartao);
  const resultado = totalEntradas - totalSaidas;
  const osPagas = n(r.os_recebidas);
  const ticket = osPagas ? n(r.total_os) / osPagas : 0;
  const semana = (semanaLinhas ?? []) as Lancamento[];
  const itens = (l?: { nome: string; valor: number }[]) => (l ?? []).map((x) => ({ nome: x.nome, valor: Number(x.valor) }));
  const nomeForma = (f: string) => FORMAS[f as keyof typeof FORMAS] ?? "Não informado";

  const pontos: PontoMensal[] = Array.from({ length: 12 }, (_, i) => {
    const m = somarMeses(inicio12, i);
    const linha = (t: string) => Number((mensal ?? []).find((x) => x.mes === m && x.tipo === t)?.total ?? 0);
    return { rotulo: `${NOMES_MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`, entradas: linha("entrada"), saidas: linha("saida") };
  });

  const cartoes: [string, string, string, string?][] = [
    ["Entrou", moeda(totalEntradas), "text-verde", n(r.estornos) ? `${moeda(n(r.entradas))} recebidos − ${moeda(n(r.estornos))} estornados` : undefined],
    ["Saiu", moeda(totalSaidas), "text-ferrugem", n(r.taxas_cartao) ? `inclui ${moeda(n(r.taxas_cartao))} de taxa de cartão` : undefined],
    ["Resultado", moeda(resultado), resultado >= 0 ? "text-amarelo" : "text-ferrugem", totalEntradas ? `margem ${Math.round((resultado / totalEntradas) * 100)}%` : undefined],
    ["Ticket médio por OS", moeda(ticket), "text-papel", `${osPagas} OS recebidas · ${entregues ?? 0} entregues`],
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="titulo-pagina">Dashboard financeiro</h1>
        <Link href="/financeiro/cadastros" className="botao-secundario ml-auto">Contas e categorias</Link>
        <Link href="/financeiro/conciliacao" className="botao-secundario">Conciliação</Link>
        <Link href="/financeiro/recebiveis" className="botao-secundario">Recebíveis do cartão</Link>
        <Link href="/financeiro/importar" className="botao-secundario"><Upload size={16} aria-hidden /> Importar planilha</Link>
      </div>
      {(pendentesBanco ?? 0) > 0 && (
        <Link href="/financeiro/conciliacao" className="mt-3 flex items-center gap-2 rounded border border-ferrugem/60 p-3 text-sm text-papel hover:border-ferrugem">
          <AlertTriangle size={16} className="text-ferrugem" aria-hidden /> {pendentesBanco} linha(s) do extrato do banco sem par no sistema. Resolva antes de fechar o mês.
        </Link>
      )}

      <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <div><label className="rotulo" htmlFor="de">De</label><input id="de" name="de" type="date" defaultValue={de} className="campo" /></div>
        <div><label className="rotulo" htmlFor="ate">Até</label><input id="ate" name="ate" type="date" defaultValue={ate} className="campo" /></div>
        <button type="submit" className="botao">Ver</button>
        <Link href="/financeiro" className="botao-secundario">Este mês</Link>
        <Link href={`/financeiro?de=${passado.de}&ate=${passado.ate}`} className="botao-secundario">Mês passado</Link>
        <Link href={`/financeiro?de=${hoje.slice(0, 4)}-01-01&ate=${hoje.slice(0, 4)}-12-31`} className="botao-secundario">Este ano</Link>
      </form>
      <p className="mt-2 text-xs text-apagado">Entradas e saídas contam pela data em que foram pagas ({data(de)} a {data(ate)}).</p>

      {(erroResumo || erroMensal) && (
        <p className="cartao mt-4 border-ferrugem/60 p-4 text-sm text-ferrugem" role="alert">
          Não deu para calcular os totais agora. Os números abaixo podem estar incompletos: recarregue a página antes de usar.
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cartoes.map(([r, v, c, sub]) => (
          <div key={r} className="cartao p-4">
            <p className="rotulo">{r}</p>
            <p className={`font-mono text-2xl ${c}`}>{v}</p>
            {sub && <p className="mt-1 text-xs text-apagado">{sub}</p>}
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Link href="/lancamentos?situacao=aberto&tipo=entrada" className="cartao p-4 hover:border-aco">
          <p className="rotulo">A receber (em aberto)</p>
          <p className="font-mono text-xl text-papel">{moeda(n(r.a_receber))}</p>
        </Link>
        <Link href="/lancamentos?situacao=aberto&tipo=saida" className="cartao p-4 hover:border-aco">
          <p className="rotulo">A pagar (em aberto)</p>
          <p className="font-mono text-xl text-papel">{moeda(n(r.a_pagar))}</p>
        </Link>
        <Link href="/lancamentos?situacao=atrasado" className={`cartao p-4 hover:border-aco ${n(r.atrasados_qtd) ? "border-ferrugem/60" : ""}`}>
          <p className="rotulo flex items-center gap-1">{n(r.atrasados_qtd) > 0 && <AlertTriangle size={14} className="text-ferrugem" aria-hidden />} Atrasados</p>
          <p className="font-mono text-xl text-papel">{n(r.atrasados_qtd)} · {moeda(n(r.atrasados_valor))}</p>
        </Link>
      </div>

      <section className="cartao mt-6 p-5">
        <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">Últimos 12 meses</h2>
        <BarrasMensais pontos={pontos} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="cartao p-5">
          <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">Para onde foi o dinheiro</h2>
          <BarrasHorizontais cor="bg-ferrugem" itens={itens(r.por_categoria_saida)} />
        </section>
        <section className="cartao p-5">
          <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">De onde veio</h2>
          <BarrasHorizontais cor="bg-verde" itens={itens(r.por_categoria_entrada)} />
        </section>
        <section className="cartao p-5">
          <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">Como os clientes pagaram</h2>
          <BarrasHorizontais cor="bg-verde" itens={itens(r.por_forma).map((x) => ({ ...x, nome: nomeForma(x.nome) }))} />
        </section>
        <section className="cartao p-5">
          <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">Saldo por conta</h2>
          <ul className="divide-y divide-borda text-sm">
            {(saldos ?? []).map((c) => (
              <li key={c.id} className="flex justify-between py-2">
                <span className="text-texto">{c.nome}</span>
                <span className={`font-mono ${Number(c.saldo) < 0 ? "text-ferrugem" : "text-papel"}`}>{moeda(c.saldo)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-apagado">Saldo inicial da conta + tudo que foi pago e recebido nela (cartão entra já sem a taxa da máquina).</p>
        </section>
      </div>

      <section className="cartao mt-6 p-5">
        <h2 className="mb-3 font-display text-lg font-bold uppercase tracking-wide text-papel">Vence nos próximos 7 dias</h2>
        {semana.length === 0 ? (
          <p className="text-sm text-apagado">Nada vencendo.</p>
        ) : (
          <ul className="divide-y divide-borda text-sm">
            {semana.map((l) => (
              <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-mono text-apagado">{data(l.vencimento)}</span>
                <Link href={`/lancamentos/${l.id}`} className="flex-1 text-papel hover:text-amarelo">{l.descricao}</Link>
                <span className={`font-mono ${l.tipo === "entrada" ? "text-verde" : "text-ferrugem"}`}>{l.tipo === "saida" ? "-" : ""}{moeda(l.valor)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function somarDias(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
