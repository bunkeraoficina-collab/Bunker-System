import { FORMAS, hojeISO, limitesDoMes } from "@/lib/dinheiro";
import { situacaoLancamento } from "@/lib/financeiro";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Lancamento } from "@/lib/tipos";

/** Planilha (CSV que o Excel abre direto) dos lançamentos do período filtrado. */
export async function GET(request: Request) {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return new Response("Só o dono exporta o financeiro.", { status: 403 });

  const sp = new URL(request.url).searchParams;
  const hoje = hojeISO();
  const mes = limitesDoMes(hoje);
  const valida = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const de = valida(sp.get("de")) ?? mes.de;
  const ate = valida(sp.get("ate")) ?? mes.ate;
  const tipo = sp.get("tipo");
  const situacao = sp.get("situacao");

  const supabase = await criarClienteServidor();
  const [{ data: cats }, { data: contas }] = await Promise.all([
    supabase.from("categorias").select("id, nome"),
    supabase.from("contas").select("id, nome"),
  ]);
  let q = supabase.from("lancamentos").select("*").order("vencimento").limit(20000);
  if (situacao !== "atrasado") q = q.gte("vencimento", de).lte("vencimento", ate);
  if (tipo === "entrada" || tipo === "saida") q = q.eq("tipo", tipo);
  if (situacao === "pago") q = q.not("pago_em", "is", null);
  if (situacao === "aberto") q = q.is("pago_em", null);
  if (situacao === "atrasado") q = q.is("pago_em", null).lt("vencimento", hoje);
  const { data } = await q;

  const nomeCat = Object.fromEntries((cats ?? []).map((c) => [c.id, c.nome]));
  const nomeConta = Object.fromEntries((contas ?? []).map((c) => [c.id, c.nome]));
  const br = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
  const celula = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  // Evita que o Excel trate texto como fórmula.
  const seguro = (v: string) => celula(/^[\s=+\-@]/.test(v) ? `'${v}` : v);

  const linhas = [
    ["Vencimento", "Pago em", "Tipo", "Descrição", "Categoria", "Conta", "Forma", "Valor", "Situação", "Origem"].join(";"),
    ...((data ?? []) as Lancamento[]).map((l) =>
      [
        br(l.vencimento),
        br(l.pago_em),
        l.tipo === "entrada" ? "Entrada" : "Saída",
        seguro(l.descricao),
        seguro(l.categoria_id ? nomeCat[l.categoria_id] ?? "" : ""),
        seguro(l.conta_id ? nomeConta[l.conta_id] ?? "" : ""),
        l.forma ? FORMAS[l.forma] : "",
        (l.tipo === "saida" ? -Number(l.valor) : Number(l.valor)).toFixed(2).replace(".", ","),
        situacaoLancamento(l, hoje),
        l.origem,
      ].join(";"),
    ),
  ];

  return new Response("\uFEFF" + linhas.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bunker-lancamentos-${de}-a-${ate}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
