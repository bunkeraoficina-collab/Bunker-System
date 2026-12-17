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

function agrupar(lista: Lancamento[], chave: (l: Lancamento) => string) {
  const m = new Map<string, number>();
  lista.forEach((l) => m.set(chave(l), (m.get(chave(l)) ?? 0) + Number(l.valor)));
  return [...m.entries()].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
}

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
  const [{ data: pagos }, { data: abertos }, { data: mensal }, { data: saldos }, { data: cats }, { count: entregues }] = await Promise.all([
    supabase.from("lancamentos").select("*").gte("pago_em", de).lte("pago_em", ate).limit(20000),
    supabase.from("lancamentos").select("*").is("pago_em", null).order("vencimento").limit(5000),
    supabase.from("resumo_mensal").select("*").gte("mes", inicio12),
    supabase.from("saldo_contas").select("*").eq("ativo", true).order("nome"),
    supabase.from("categorias").select("id, nome"),
    supabase.from("ordens_servico").select("id", { count: "exact", head: true }).gte("finalizada_em", `${de}T00:00:00-03:00`).lte("finalizada_em", `${ate}T23:59:59-03:00`),
  ]);
  const realizados = (pagos ?? []) as Lancamento[];
  const emAberto = (abertos ?? []) as Lancamento[];
  const nomeCat = Object.fromEntries((cats ?? []).map((c) => [c.id, c.nome]));

  const entradas = realizados.filter((l) => l.tipo === "entrada");
  const saidas = realizados.filter((l) => l.tipo === "saida");
  const soma = (l: Lancamento[]) => l.reduce((s, x) => s + Number(x.valor), 0);
  const totalEntradas = soma(entradas);
  const totalSaidas = soma(saidas);
  const resultado = totalEntradas - totalSaidas;
  const deOS = entradas.filter((l) => l.os_id);
  const osPagas = new Set(deOS.map((l) => l.os_id)).size;
  const ticket = osPagas ? soma(deOS) / osPagas : 0;

  const aReceber = emAberto.filter((l) => l.tipo === "entrada");
  const aPagar = emAberto.filter((l) => l.tipo === "saida");
  const atrasados = emAberto.filter((l) => l.vencimento < hoje);
  const semana = emAberto.filter((l) => l.vencimento >= hoje && l.vencimento <= somarDias(hoje, 7));

  const pontos: PontoMensal[] = Array.from({ length: 12 }, (_, i) => {
    const m = somarMeses(inicio12, i);
    const linha = (t: string) => Number((mensal ?? []).find((r) => r.mes === m && r.tipo === t)?.total ?? 0);
    return { rotulo: `${NOMES_MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`, entradas: linha("entrada"), saidas: linha("saida") };
  });

  const cartoes: [string, string, string, string?][] = [
    ["Entrou", moeda(totalEntradas), "text-verde"],
    ["Saiu", moeda(totalSaidas), "text-ferrugem"],
    ["Resultado", moeda(resultado), resultado >= 0 ? "text-amarelo" : "text-ferrugem", totalEntradas ? `margem ${Math.round((resultado / totalEntradas) * 100)}%` : undefined],
    ["Ticket médio por OS", moeda(ticket), "text-papel", `${osPagas} OS recebidas · ${entregues ?? 0} entregues`],
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="titulo-pagina">Dashboard financeiro</h1>
        <Link href="/financeiro/cadastros" className="botao-secundario ml-auto">Contas e categorias</Link>
        <Link href="/financeiro/importar" className="botao-secundario"><Upload size={16} aria-hidden /> Importar planilha</Link>
      </div>

      <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <div><label className="rotulo" htmlFor="de">De</label><input id="de" name="de" type="date" defaultValue={de} className="campo" /></div>
        <div><label className="rotulo" htmlFor="ate">Até</label><input id="ate" name="ate" type="date" defaultValue={ate} className="campo" /></div>
        <button type="submit" className="botao">Ver</button>
        <Link href="/financeiro" className="botao-secundario">Este mês</Link>
        <Link href={`/financeiro?de=${passado.de}&ate=${passado.ate}`} className="botao-secundario">Mês passado</Link>
        <Link href={`/financeiro?de=${hoje.slice(0, 4)}-01-01&ate=${hoje.slice(0, 4)}-12-31`} className="botao-secundario">Este ano</Link>
      </form>
      <p className="mt-2 text-xs text-apagado">Entradas e saídas contam pela data em que foram pagas ({data(de)} a {data(ate)}).</p>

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
          <p className="font-mono text-xl text-papel">{moeda(soma(aReceber))}</p>
        </Link>
        <Link href="/lancamentos?situacao=aberto&tipo=saida" className="cartao p-4 hover:border-aco">
          <p className="rotulo">A pagar (em aberto)</p>
          <p className="font-mono text-xl text-papel">{moeda(soma(aPagar))}</p>
        </Link>
        <Link href="/lancamentos?situacao=atrasado" className={`cartao p-4 hover:border-aco ${atrasados.length ? "border-ferrugem/60" : ""}`}>
          <p className="rotulo flex items-center gap-1">{atrasados.length > 0 && <AlertTriangle size={14} className="text-ferrugem" aria-hidden />} Atrasados</p>
          <p className="font-mono text-xl text-papel">{atrasados.length} · {moeda(soma(atrasados))}</p>
        </Link>
      </div>

      <section className="cartao mt-6 p-5">
        <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">Últimos 12 meses</h2>
        <BarrasMensais pontos={pontos} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="cartao p-5">
          <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">Para onde foi o dinheiro</h2>
          <BarrasHorizontais cor="bg-ferrugem" itens={agrupar(saidas, (l) => (l.categoria_id ? nomeCat[l.categoria_id] : "Sem categoria"))} />
        </section>
        <section className="cartao p-5">
          <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">De onde veio</h2>
          <BarrasHorizontais cor="bg-verde" itens={agrupar(entradas, (l) => (l.categoria_id ? nomeCat[l.categoria_id] : "Sem categoria"))} />
        </section>
        <section className="cartao p-5">
          <h2 className="mb-4 font-display text-lg font-bold uppercase tracking-wide text-papel">Como os clientes pagaram</h2>
          <BarrasHorizontais cor="bg-verde" itens={agrupar(entradas, (l) => (l.forma ? FORMAS[l.forma] : "Não informado"))} />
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
          <p className="mt-2 text-xs text-apagado">Saldo inicial da conta + tudo que foi pago e recebido nela.</p>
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
