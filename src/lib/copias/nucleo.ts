import type { SupabaseClient } from "@supabase/supabase-js";
import { montarExportacao, type RetratoBanco } from "@/lib/exportacao";
import { criarZip } from "@/lib/zip";
import { contagemPorTabela, nomeCopia, paraApagar, type TipoCopia } from "./regras";

/** O pedaço do R2 que o sistema usa (binding COPIAS no wrangler.jsonc). */
export type Armazenamento = {
  put(chave: string, valor: Uint8Array, opcoes?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> }): Promise<unknown>;
  get(chave: string): Promise<{ body: ReadableStream; size: number } | null>;
  head(chave: string): Promise<unknown | null>;
  list(opcoes?: { prefix?: string; cursor?: string }): Promise<{ objects: { key: string; size: number; uploaded: Date }[]; truncated: boolean; cursor?: string }>;
  delete(chaves: string | string[]): Promise<void>;
};

export const SEM_ARMAZENAMENTO = "O armazenamento da Cloudflare (R2) ainda não foi ligado ao sistema.";

/** Todos os arquivos guardados, do mais novo para o mais antigo. */
export async function listarCopias(r2: Armazenamento) {
  const todos: { key: string; size: number; uploaded: Date }[] = [];
  let cursor: string | undefined;
  do {
    const pagina = await r2.list({ cursor });
    todos.push(...pagina.objects);
    cursor = pagina.truncated ? pagina.cursor : undefined;
  } while (cursor);
  return todos.sort((a, b) => b.key.localeCompare(a.key));
}

export type ResultadoCopia = { ok: boolean; arquivo?: string; erro?: string; semArmazenamento?: boolean };

/**
 * Gera a exportação completa (mesmo formato do botão "Baixar"), guarda no R2, aplica a
 * retenção e registra no banco. Nunca lança: o resultado (e a falha) fica registrado e
 * aparece como alerta para o dono.
 * - `sistema`: o Worker de madrugada (cliente com a chave secreta); senão, o dono logado.
 */
export async function executarCopia(
  supabase: Pick<SupabaseClient, "rpc">,
  r2: Armazenamento | null,
  tipo: TipoCopia,
  sistema: boolean,
  agora = new Date(),
): Promise<ResultadoCopia> {
  const registrar = (dados: Record<string, unknown>) =>
    supabase.rpc(sistema ? "registrar_copia_sistema" : "registrar_copia", { p_tipo: tipo, ...dados });

  if (!r2) {
    await registrar({ p_ok: false, p_erro: SEM_ARMAZENAMENTO });
    return { ok: false, erro: SEM_ARMAZENAMENTO, semArmazenamento: true };
  }

  try {
    const { data, error } = await supabase.rpc(sistema ? "exportar_dados_interno" : "exportar_dados");
    if (error) throw new Error(`Não deu para ler os dados: ${error.message}`);
    const { arquivos, manifesto } = montarExportacao(data as RetratoBanco);
    const zip = criarZip(arquivos);
    const contagem = contagemPorTabela(manifesto.tabelas);
    const meta = {
      httpMetadata: { contentType: "application/zip" },
      customMetadata: {
        versao_formato: String(manifesto.versao_formato),
        versao_banco: manifesto.versao_banco,
        gerado_em: manifesto.gerado_em,
        linhas: String(Object.values(contagem).reduce((s, n) => s + n, 0)),
      },
    };
    const arquivo = nomeCopia(tipo, agora);
    await r2.put(arquivo, zip, meta);
    await registrar({ p_ok: true, p_arquivo: arquivo, p_bytes: zip.byteLength, p_versao_formato: manifesto.versao_formato, p_tabelas: contagem });

    // A primeira diária de cada mês fica também como mensal (guardada por 12 meses).
    if (tipo === "diaria") {
      const mensal = nomeCopia("mensal", agora);
      if (!(await r2.head(mensal))) {
        await r2.put(mensal, zip, meta);
        await supabase.rpc(sistema ? "registrar_copia_sistema" : "registrar_copia", {
          p_tipo: "mensal", p_ok: true, p_arquivo: mensal, p_bytes: zip.byteLength, p_versao_formato: manifesto.versao_formato, p_tabelas: contagem,
        });
      }
    }

    const apagar = paraApagar((await listarCopias(r2)).map((o) => o.key));
    if (apagar.length) await r2.delete(apagar);
    return { ok: true, arquivo };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    await registrar({ p_ok: false, p_erro: erro });
    return { ok: false, erro };
  }
}
