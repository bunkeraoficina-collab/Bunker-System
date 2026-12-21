import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { armazenamento, listarCopias } from "@/lib/copias/gerar";
import { alertaCopias, PASTAS, type RegistroCopia, type TipoCopia } from "@/lib/copias/regras";
import { dataHora } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { BotaoCopiaAgora } from "./botoes";

export const metadata: Metadata = { title: "Cópias de segurança" };

type Registro = RegistroCopia & { id: string; arquivo: string | null; bytes: number | null; versao_formato: number | null; tabelas: Record<string, number> | null };

const tamanho = (b: number | null) => (b == null ? "" : b < 1_048_576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1_048_576).toFixed(1)} MB`);

export default async function PaginaCopias() {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const [{ data: registros }, { data: baixadas }, { data: equipe }] = await Promise.all([
    supabase.from("copias_seguranca").select("id, criada_em, tipo, ok, arquivo, bytes, versao_formato, tabelas, erro").order("criada_em", { ascending: false }).limit(40),
    supabase.from("copias_baixadas").select("id, baixada_em, arquivo, origem, baixada_por").order("baixada_em", { ascending: false }).limit(30),
    supabase.from("usuarios").select("id, nome"),
  ]);
  const nome = new Map((equipe ?? []).map((u) => [u.id, u.nome]));
  const lista = (registros ?? []) as Registro[];
  const alerta = alertaCopias(lista, new Date());
  const r2 = armazenamento();
  let guardadas: { key: string; size: number; uploaded: Date }[] = [];
  let erroLista: string | undefined;
  if (r2) {
    try {
      guardadas = await listarCopias(r2);
    } catch (e) {
      erroLista = e instanceof Error ? e.message : String(e);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/configuracoes" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
        <ArrowLeft size={16} aria-hidden /> Configurações
      </Link>
      <h1 className="titulo-pagina mt-2">Cópias de segurança</h1>
      <p className="mt-1 mb-6 text-apagado">
        Todo dia às 3h da manhã o sistema faz uma exportação completa (a mesma do botão Exportar dados: uma planilha por tabela e o
        manifesto com a versão e o total de cada uma) e guarda fora do banco, no armazenamento R2 da Cloudflare. Ficam as últimas 30
        diárias, 12 mensais (a primeira de cada mês), 20 feitas antes de importações e 10 manuais.
      </p>

      {alerta ? (
        <p className="mb-6 rounded-md border border-ferrugem/60 bg-ferrugem/15 px-3 py-2 text-sm text-papel" role="alert">{alerta}</p>
      ) : (
        <p className="mb-6 rounded-md border border-verde/50 bg-verde/10 px-3 py-2 text-sm text-papel">Cópia automática em dia.</p>
      )}

      {!r2 && (
        <div className="cartao mb-6 p-4 text-sm text-apagado">
          <p className="font-medium text-papel">Falta ligar o armazenamento na Cloudflare</p>
          <p className="mt-1">
            O sistema já está pronto e o horário agendado já roda. Falta criar o bucket R2 chamado <code className="text-amarelo">bunker-copias</code> na
            conta da Cloudflare (R2 Object Storage, plano gratuito) e avisar para ligar no sistema. Até lá, cada tentativa aparece aqui como falha.
          </p>
        </div>
      )}

      <div className="cartao mb-8 p-4"><BotaoCopiaAgora /></div>

      {r2 && (
        <section className="mb-8">
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Guardadas na Cloudflare</h2>
          {erroLista && <p className="text-sm text-ferrugem">Não deu para listar: {erroLista}</p>}
          {guardadas.length === 0 && !erroLista && <p className="text-sm text-apagado">Nenhuma cópia ainda.</p>}
          <ul className="divide-y divide-borda rounded-md border border-borda text-sm">
            {guardadas.map((o) => (
              <li key={o.key} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="font-mono text-papel">{o.key}</span>
                <span className="text-apagado">{dataHora(o.uploaded.toISOString())} · {tamanho(o.size)}</span>
                <a href={`/configuracoes/copias/baixar?arquivo=${encodeURIComponent(o.key)}`} className="botao-secundario ml-auto">
                  <Download size={14} aria-hidden /> Baixar
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mb-8">
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Últimas tentativas</h2>
        {lista.length === 0 && <p className="text-sm text-apagado">Nenhuma ainda.</p>}
        <ul className="divide-y divide-borda rounded-md border border-borda text-sm">
          {lista.map((r) => {
            const linhas = r.tabelas ? Object.values(r.tabelas).reduce((s, n) => s + n, 0) : 0;
            return (
              <li key={r.id} className="px-3 py-2">
                <span className={r.ok ? "text-verde" : "text-ferrugem"}>{r.ok ? "Feita" : "Falhou"}</span>
                <span className="text-papel"> · {PASTAS[r.tipo as TipoCopia]?.rotulo ?? r.tipo} · {dataHora(r.criada_em)}</span>
                {r.ok ? (
                  <span className="text-apagado"> · {r.arquivo} · {tamanho(r.bytes)} · {r.tabelas ? Object.keys(r.tabelas).length : 0} tabelas, {linhas} linhas · formato v{r.versao_formato}</span>
                ) : (
                  <span className="block text-xs text-ferrugem">{r.erro}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Quem baixou</h2>
        {(baixadas ?? []).length === 0 && <p className="text-sm text-apagado">Ninguém baixou ainda.</p>}
        <ul className="divide-y divide-borda rounded-md border border-borda text-sm">
          {(baixadas ?? []).map((b) => (
            <li key={b.id} className="px-3 py-2 text-apagado">
              <span className="text-papel">{b.baixada_por ? nome.get(b.baixada_por) ?? "?" : "?"}</span> · {dataHora(b.baixada_em)} ·{" "}
              {b.origem === "exportacao" ? "Exportar dados" : "cópia"} <span className="font-mono">{b.arquivo}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
