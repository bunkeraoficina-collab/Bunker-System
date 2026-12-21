"use server";

import { revalidatePath } from "next/cache";
import { caixaAberto } from "@/lib/caixa";
import { erroDoBanco, inteiro, numero, texto } from "@/lib/campos";
import { hojeISO, LISTA_FORMAS } from "@/lib/dinheiro";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { FormaPagamento, Resultado } from "@/lib/tipos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reais = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;

async function exigirBalcao() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") throw new Error("Só dono e atendente mexem no caixa.");
  return u;
}

function revalidarDinheiro(osId?: string | null) {
  revalidatePath("/caixa");
  revalidatePath("/financeiro");
  revalidatePath("/lancamentos");
  if (osId) {
    revalidatePath(`/os/${osId}`);
    revalidatePath("/os");
    revalidatePath("/quadro");
  }
}

export async function abrirCaixa(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const saldo = numero(form, "saldo_inicial") ?? 0;
  if (Number.isNaN(saldo) || saldo < 0) return { erro: "Informe o dinheiro que tem na gaveta." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("caixas").insert({ saldo_inicial: saldo });
  if (error) return { erro: error.code === "23505" ? "Já tem um caixa aberto." : erroDoBanco(error) };
  revalidarDinheiro();
  return { ok: "Caixa aberto." };
}

export async function fecharCaixa(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await exigirBalcao();
  const id = texto(form, "id")!;
  const contado = numero(form, "saldo_contado");
  if (contado === null || Number.isNaN(contado)) return { erro: "Conte o dinheiro da gaveta e informe o valor." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("caixas")
    .update({ fechado_em: new Date().toISOString(), fechado_por: u.id, saldo_contado: contado, observacoes: texto(form, "observacoes") })
    .eq("id", id)
    .is("fechado_em", null)
    .select("id");
  if (error) return { erro: erroDoBanco(error) };
  revalidarDinheiro();
  // Nenhuma linha mudou: outra pessoa já fechou este caixa (a contagem digitada aqui NÃO foi salva).
  if (!data?.length) {
    const { data: c } = await supabase.from("caixas").select("fechado_em, saldo_contado, usuarios!caixas_fechado_por_fkey(nome)").eq("id", id).maybeSingle();
    if (!c?.fechado_em) return { erro: "Não deu para fechar o caixa. Recarregue a página e tente de novo." };
    const quem = (Array.isArray(c.usuarios) ? c.usuarios[0] : c.usuarios)?.nome ?? "outra pessoa";
    const hora = new Date(c.fechado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
    return { erro: `Este caixa já foi fechado por ${quem} em ${hora}, com ${reais(Number(c.saldo_contado ?? 0))} contados. Sua contagem não foi salva; a página foi atualizada.` };
  }
  return { ok: "Caixa fechado." };
}

/** Suprimento (entrada de troco), sangria (retirada) ou despesa paga com o dinheiro da gaveta. */
export async function movimentarCaixa(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const caixa = await caixaAberto();
  if (!caixa) return { erro: "Abra o caixa primeiro." };
  const tipo = texto(form, "tipo") === "entrada" ? "entrada" : "saida";
  const valor = numero(form, "valor");
  const descricao = texto(form, "descricao");
  if (!valor || Number.isNaN(valor) || valor <= 0) return { erro: "Informe o valor." };
  if (!descricao) return { erro: "Descreva o movimento." };

  const supabase = await criarClienteServidor();
  const { data: conta } = await supabase.from("contas").select("id").eq("tipo", "caixa").eq("ativo", true).limit(1).maybeSingle();
  const { error } = await supabase.from("lancamentos").insert({
    tipo,
    descricao,
    valor,
    forma: "dinheiro",
    conta_id: conta?.id ?? null,
    categoria_id: texto(form, "categoria_id"),
    caixa_id: caixa.id,
    pago_em: hojeISO(),
    vencimento: hojeISO(),
    origem: "caixa",
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidarDinheiro();
  return { ok: "Movimento lançado." };
}

/** Recebimento de uma OS. Tudo é conferido no banco (receber_os): trava a OS, recalcula o saldo e
 *  não grava duas vezes o mesmo envio (chave única gerada no formulário). */
export async function receberOS(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const osId = texto(form, "os_id");
  const chave = texto(form, "chave");
  const forma = texto(form, "forma") as FormaPagamento;
  const valor = numero(form, "valor");
  const juros = numero(form, "juros") ?? 0;
  const desconto = numero(form, "desconto") ?? 0;
  if (!osId || !UUID.test(osId)) return { erro: "OS inválida." };
  if (!chave || !UUID.test(chave)) return { erro: "Recarregue a página e tente de novo." };
  if (!LISTA_FORMAS.includes(forma)) return { erro: "Escolha a forma de pagamento." };
  if (!valor || Number.isNaN(valor) || valor <= 0) return { erro: "Informe o valor recebido." };
  if ([juros, desconto].some((n) => Number.isNaN(n) || n < 0)) return { erro: "Juros e desconto precisam ser valores positivos." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("receber_os", {
    p_os: osId,
    p_chave: chave,
    p_forma: forma,
    p_valor: valor,
    p_juros: juros,
    p_desconto: desconto,
    p_conta: texto(form, "conta_id"),
    p_maquina: forma === "debito" || forma === "credito" ? texto(form, "maquina_id") : null,
    p_parcelas: inteiro(form, "parcelas") ?? 1,
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidarDinheiro(osId);
  const r = data as { id: string; repetido: boolean; troco: number; saldo: number };
  if (r.repetido) return { ok: "Esse recebimento já estava lançado." };
  const bandeira = texto(form, "bandeira");
  if (bandeira && (forma === "debito" || forma === "credito")) {
    // Bandeira só agrupa a previsão de recebíveis: se falhar, o recebimento continua lançado.
    await supabase.rpc("definir_bandeira", { p_lancamento: r.id, p_bandeira: bandeira.slice(0, 30) });
  }
  const partes = ["Recebimento lançado."];
  if (Number(r.troco) > 0) partes.push(`Troco: ${reais(Number(r.troco))}.`);
  partes.push(Number(r.saldo) > 0 ? `Falta ${reais(Number(r.saldo))}.` : "OS paga.");
  return { ok: partes.join(" ") };
}

/** Estorno: não apaga o recebimento; cria uma saída ligada a ele, com motivo, na data de hoje. */
export async function estornarRecebimento(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return { erro: "Só o dono pode estornar um recebimento." };
  const id = texto(form, "id");
  const motivo = texto(form, "motivo");
  if (!id || !UUID.test(id)) return { erro: "Recebimento inválido." };
  if (!motivo || motivo.length < 3) return { erro: "Informe o motivo do estorno." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("estornar_recebimento", { p_lancamento: id, p_motivo: motivo });
  if (error) return { erro: erroDoBanco(error) };
  revalidarDinheiro(texto(form, "os_id"));
  return { ok: "Estornado." };
}
