import type { Metadata } from "next";
import Link from "next/link";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Alteracao } from "@/lib/tipos";

export const metadata: Metadata = { title: "Histórico" };

const NOMES_TABELA: Record<string, string> = {
  usuarios: "Usuário",
  configuracoes: "Configuração",
};

const POR_PAGINA = 50;

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

function formatar(v: unknown): string {
  if (v === null || v === undefined || v === "") return "vazio";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function descricaoRegistro(a: Alteracao): string {
  const d = a.dados_depois ?? a.dados_antes ?? {};
  return String(d.nome ?? d.chave ?? d.numero ?? a.registro_id ?? "");
}

export default async function PaginaHistorico({ searchParams }: PageProps<"/historico">) {
  await exigirDono();
  const { tabela, pagina } = await searchParams;
  const filtro = typeof tabela === "string" && tabela in NOMES_TABELA ? tabela : undefined;
  const p = Math.max(1, Number(pagina) || 1);

  const supabase = await criarClienteServidor();
  let consulta = supabase
    .from("historico_alteracoes")
    .select("id, tabela, registro_id, acao, campos_alterados, dados_antes, dados_depois, usuario_nome, criado_em")
    .order("criado_em", { ascending: false })
    .range((p - 1) * POR_PAGINA, p * POR_PAGINA);
  if (filtro) consulta = consulta.eq("tabela", filtro);
  const { data } = await consulta;
  const linhas = (data ?? []) as Alteracao[];
  const temMais = linhas.length > POR_PAGINA;
  const visiveis = linhas.slice(0, POR_PAGINA);

  const link = (t?: string, pg?: number) => {
    const q = new URLSearchParams();
    if (t) q.set("tabela", t);
    if (pg && pg > 1) q.set("pagina", String(pg));
    const s = q.toString();
    return s ? `/historico?${s}` : "/historico";
  };

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Histórico</h1>
      <p className="mt-1 text-apagado">
        Quem mudou o quê e quando. Cada tela nova do sistema entra aqui automaticamente.
      </p>

      <div className="mt-6 flex flex-wrap gap-2">
        <Link href={link()} className={`botao-secundario ${!filtro ? "border-amarelo" : ""}`}>Tudo</Link>
        {Object.entries(NOMES_TABELA).map(([t, nome]) => (
          <Link key={t} href={link(t)} className={`botao-secundario ${filtro === t ? "border-amarelo" : ""}`}>
            {nome}
          </Link>
        ))}
      </div>

      {visiveis.length === 0 ? (
        <p className="cartao mt-6 p-6 text-apagado">Nenhuma alteração registrada ainda.</p>
      ) : (
        <ol className="mt-6 space-y-2">
          {visiveis.map((a) => (
            <li key={a.id} className="cartao p-4">
              <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-semibold text-papel">{a.usuario_nome ?? "sistema"}</span>
                <span className="text-apagado">{a.acao}</span>
                <span className="text-papel">
                  {(NOMES_TABELA[a.tabela] ?? a.tabela).toLowerCase()} {descricaoRegistro(a)}
                </span>
                <time className="ml-auto font-mono text-xs text-apagado" dateTime={a.criado_em}>
                  {dataHora.format(new Date(a.criado_em))}
                </time>
              </div>
              {a.acao === "alterou" && a.campos_alterados && (
                <ul className="mt-2 space-y-0.5 font-mono text-xs">
                  {a.campos_alterados.map((c) => (
                    <li key={c}>
                      <span className="text-apagado">{c}:</span>{" "}
                      <span className="text-ferrugem line-through">{formatar(a.dados_antes?.[c])}</span>{" "}
                      → <span className="text-verde">{formatar(a.dados_depois?.[c])}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}

      <div className="mt-6 flex justify-between">
        {p > 1 ? <Link href={link(filtro, p - 1)} className="botao-secundario">← Mais recentes</Link> : <span />}
        {temMais && <Link href={link(filtro, p + 1)} className="botao-secundario">Mais antigas →</Link>}
      </div>
    </div>
  );
}
