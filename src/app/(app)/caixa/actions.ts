"use server";

import { revalidatePath } from "next/cache";
import { caixaAberto, categoriaPorNome } from "@/lib/caixa";
import { erroDoBanco, inteiro, numero, texto } from "@/lib/campos";
import { hojeISO, LISTA_FORMAS } from "@/lib/dinheiro";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { FormaPagamento, Resultado } from "@/lib/tipos";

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
  const { error } = await supabase
    .from("caixas")
    .update({ fechado_em: new Date().toISOString(), fechado_por: u.id, saldo_contado: contado, observacoes: texto(form, "observacoes") })
    .eq("id", id)
    .is("fechado_em", null);
  if (error) return { erro: erroDoBanco(error) };
  revalidarDinheiro();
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

/** Recebimento de uma OS. Entra no caixa do dia se houver um aberto. */
export async function receberOS(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const osId = texto(form, "os_id")!;
  const forma = texto(form, "forma") as FormaPagamento;
  const valor = numero(form, "valor");
  const parcelas = inteiro(form, "parcelas") ?? 1;
  if (!LISTA_FORMAS.includes(forma)) return { erro: "Escolha a forma de pagamento." };
  if (!valor || Number.isNaN(valor) || valor <= 0) return { erro: "Informe o valor recebido." };

  const juros = numero(form, "juros") ?? 0;
  const desconto = numero(form, "desconto") ?? 0;
  if ([juros, desconto].some((n) => Number.isNaN(n) || n < 0)) return { erro: "Juros e desconto precisam ser valores positivos." };

  const supabase = await criarClienteServidor();
  // Taxa da máquina de cartão (se escolheram uma): fica registrada para saber o líquido que cai.
  let maquinaId: string | null = null;
  let taxa = 0;
  const maquina = texto(form, "maquina_id");
  if (maquina && (forma === "debito" || forma === "credito")) {
    const { data: m } = await supabase.from("maquinas_cartao").select("id, taxa_debito, taxa_credito, taxa_parcelado").eq("id", maquina).eq("ativo", true).maybeSingle();
    if (m) {
      maquinaId = m.id;
      const pct = forma === "debito" ? m.taxa_debito : parcelas > 1 ? m.taxa_parcelado : m.taxa_credito;
      taxa = Math.round(valor * Number(pct)) / 100;
    }
  }
  const { data: os } = await supabase.from("ordens_servico").select("numero, cliente_id").eq("id", osId).single();
  const caixa = await caixaAberto();
  if (forma === "dinheiro" && !caixa) return { erro: "Para receber em dinheiro, abra o caixa do dia primeiro." };

  const { error } = await supabase.from("lancamentos").insert({
    tipo: "entrada",
    descricao: `OS #${os?.numero}`,
    valor,
    forma,
    parcelas: forma === "credito" ? Math.min(Math.max(1, parcelas), 24) : null,
    maquina_id: maquinaId,
    taxa_cartao: taxa,
    juros,
    desconto,
    conta_id: texto(form, "conta_id"),
    categoria_id: await categoriaPorNome("entrada", "Serviços (OS)"),
    os_id: osId,
    cliente_id: os?.cliente_id ?? null,
    caixa_id: caixa?.id ?? null,
    pago_em: hojeISO(),
    vencimento: hojeISO(),
    origem: "os",
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidarDinheiro(osId);
  return { ok: "Recebimento lançado." };
}

export async function estornarRecebimento(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return { erro: "Só o dono pode estornar um recebimento." };
  const id = texto(form, "id")!;
  const osId = texto(form, "os_id");
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lancamentos").delete().eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidarDinheiro(osId);
  return {};
}
