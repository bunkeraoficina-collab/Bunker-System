import { hojeISO } from "@/lib/dinheiro";
import { montarExportacao, type RetratoBanco } from "@/lib/exportacao";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarZip } from "@/lib/zip";

/**
 * Exportação de dados: um ZIP com um CSV por tabela e um manifesto (versão do formato,
 * horário, total por tabela e somas de controle). O banco lê tudo num retrato só
 * (exportar_dados), sem limite de linhas; se alguma contagem não bater, responde erro.
 * Só o dono baixa.
 */
export async function GET() {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return new Response("Só o dono exporta os dados.", { status: 403 });
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase.rpc("exportar_dados");
  if (error) return new Response(`Não deu para ler os dados: ${error.message}`, { status: 500 });

  let arquivos;
  try {
    ({ arquivos } = montarExportacao(data as RetratoBanco));
  } catch (e) {
    return new Response(`Exportação cancelada, os números não bateram: ${e instanceof Error ? e.message : String(e)}`, { status: 500 });
  }

  const zip = criarZip(arquivos);
  const nome = `bunker-exportacao-${hojeISO()}.zip`;
  // Quem baixou fica registrado (tela Cópias de segurança). Sem registro, sem download.
  const { error: erroRegistro } = await supabase.from("copias_baixadas").insert({ arquivo: nome, origem: "exportacao" });
  if (erroRegistro) return new Response("Não deu para registrar o download. Tente de novo.", { status: 500 });
  return new Response(zip as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${nome}"`,
      "Cache-Control": "no-store",
    },
  });
}
