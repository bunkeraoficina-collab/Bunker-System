import { hojeISO } from "@/lib/dinheiro";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarZip } from "@/lib/zip";

/** Tabelas do backup. Fora ficam usuários e o link secreto do cliente (token_publico). */
const TABELAS: { nome: string; colunas: string }[] = [
  { nome: "clientes", colunas: "*" },
  { nome: "motos", colunas: "*" },
  { nome: "fornecedores", colunas: "*" },
  { nome: "produtos", colunas: "*" },
  { nome: "servicos", colunas: "*" },
  { nome: "ordens_servico", colunas: "id,numero,situacao,cliente_id,moto_id,mecanico_id,km_entrada,km_saida,defeito_relatado,diagnostico,observacoes,observacao_interna,previsao,aberta_em,finalizada_em,desconto,total_bruto,total_liquido,garantia_dias,garantia_de" },
  { nome: "itens_os", colunas: "*" },
  { nome: "categorias", colunas: "*" },
  { nome: "contas", colunas: "*" },
  { nome: "lancamentos", colunas: "*" },
  { nome: "compras", colunas: "*" },
  { nome: "itens_compra", colunas: "*" },
  { nome: "vendas", colunas: "*" },
  { nome: "itens_venda", colunas: "*" },
  { nome: "movimentos_estoque", colunas: "*" },
];

const celula = (v: unknown) => {
  if (v === null || v === undefined) return "";
  let s = typeof v === "object" ? JSON.stringify(v) : String(v);
  // Evita que o Excel trate texto como fórmula.
  if (/^[\s=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Backup completo: um ZIP com um CSV por tipo de dado. Só o dono baixa. */
export async function GET() {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return new Response("Só o dono baixa o backup.", { status: 403 });
  const supabase = await criarClienteServidor();

  const arquivos: { nome: string; conteudo: string }[] = [];
  for (const t of TABELAS) {
    const linhas: Record<string, unknown>[] = [];
    for (let de = 0; de < 100_000; de += 1000) {
      const { data, error } = await supabase.from(t.nome).select(t.colunas).range(de, de + 999);
      if (error) return new Response(`Não deu para ler ${t.nome}.`, { status: 500 });
      linhas.push(...((data ?? []) as unknown as Record<string, unknown>[]));
      if (!data || data.length < 1000) break;
    }
    const cols = linhas.length ? Object.keys(linhas[0]) : [];
    arquivos.push({
      nome: `${t.nome}.csv`,
      conteudo: "\uFEFF" + [cols.join(";"), ...linhas.map((l) => cols.map((c) => celula(l[c])).join(";"))].join("\r\n"),
    });
  }

  const zip = criarZip(arquivos);
  return new Response(zip as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="bunker-backup-${hojeISO()}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
