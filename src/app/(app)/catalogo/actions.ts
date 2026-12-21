"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, inteiro, marcado, numero, texto } from "@/lib/campos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { PECAS_BASE, SERVICOS_BASE } from "@/lib/catalogo-base";
import type { Resultado } from "@/lib/tipos";

export async function salvarProduto(_: Resultado, form: FormData): Promise<Resultado> {
  const usuario = await usuarioAtual();
  const id = texto(form, "id");
  const dados: Record<string, unknown> = {
    codigo: texto(form, "codigo"),
    descricao: texto(form, "descricao"),
    marca: texto(form, "marca"),
    localizacao: texto(form, "localizacao"),
    codigos_similares: texto(form, "codigos_similares"),
    aplicacao_motos: texto(form, "aplicacao_motos"),
    preco_venda: numero(form, "preco_venda") ?? 0,
    preco_balcao: numero(form, "preco_balcao"),
    estoque_minimo: numero(form, "estoque_minimo") ?? 0,
    ativo: id ? marcado(form, "ativo") : true,
  };
  // Custo só é mostrado e alterado pelo dono.
  if (usuario.perfil === "dono") dados.custo = numero(form, "custo") ?? 0;

  if (!dados.descricao) return { erro: "A descrição é obrigatória." };
  if (Object.values(dados).some((v) => typeof v === "number" && Number.isNaN(v))) {
    return { erro: "Confira os valores numéricos." };
  }

  const estoque = numero(form, "estoque_atual");
  if (Number.isNaN(estoque) || (estoque !== null && estoque < 0)) return { erro: "Confira o estoque." };
  // Saldo que estava na tela quando o formulário abriu: só mexe no estoque se a pessoa mudou o número.
  const estoqueNaTela = numero(form, "estoque_anterior") ?? 0;

  const supabase = await criarClienteServidor();
  let produtoId = id;
  if (id) {
    const { error } = await supabase.from("produtos").update(dados).eq("id", id);
    if (error) return { erro: erroDoBanco(error) };
  } else {
    const { data, error } = await supabase.from("produtos").insert(dados).select("id").single();
    if (error) return { erro: erroDoBanco(error) };
    produtoId = data.id;
  }

  // O saldo muda só por movimento de estoque, para ficar tudo no histórico. A diferença é
  // calculada no banco com a peça travada (uma leitura que falha não vira "saldo zero").
  if (estoque !== null && (id ? estoque !== estoqueNaTela : estoque !== 0) && usuario.perfil !== "mecanico") {
    const { error } = await supabase.rpc("ajustar_estoque_para", {
      p_produto: produtoId,
      p_saldo: estoque,
      p_observacao: id ? "Ajuste pelo cadastro da peça" : "Estoque inicial",
    });
    if (error) return { erro: `Peça salva, mas o estoque não foi ajustado: ${erroDoBanco(error)}` };
  }
  revalidatePath("/catalogo");
  revalidatePath("/estoque");
  return { ok: id ? "Peça salva." : "Peça cadastrada." };
}

export async function salvarServico(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id");
  const dados = {
    descricao: texto(form, "descricao"),
    preco: numero(form, "preco") ?? 0,
    tempo_estimado_min: inteiro(form, "tempo_estimado_min"),
    terceiro: marcado(form, "terceiro"),
    vida_util_km: inteiro(form, "vida_util_km"),
    vida_util_meses: inteiro(form, "vida_util_meses"),
    modelo_moto: texto(form, "modelo_moto"),
    ativo: id ? marcado(form, "ativo") : true,
  };
  if (!dados.descricao) return { erro: "A descrição é obrigatória." };
  if ([dados.preco, dados.tempo_estimado_min, dados.vida_util_km, dados.vida_util_meses].some((n) => Number.isNaN(n))) {
    return { erro: "Confira o preço e o tempo." };
  }

  const supabase = await criarClienteServidor();
  const { error } = id
    ? await supabase.from("servicos").update(dados).eq("id", id)
    : await supabase.from("servicos").insert(dados);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/catalogo");
  return { ok: id ? "Serviço salvo." : "Serviço cadastrado." };
}

/** Reajusta em % o preço de venda e o de balcão de todas as peças ativas (só o dono). */
export async function reajustarPrecos(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return { erro: "Só o dono reajusta preços." };
  const pct = numero(form, "percentual");
  if (pct === null || Number.isNaN(pct) || pct === 0 || pct < -50 || pct > 200) return { erro: "Informe um percentual entre -50 e 200." };
  const operacao = texto(form, "operacao");
  if (!operacao || !/^[0-9a-f-]{36}$/i.test(operacao)) return { erro: "Recarregue a página e tente de novo." };
  const supabase = await criarClienteServidor();
  // Tudo numa transação no banco: ou todas as peças mudam, ou nenhuma. O mesmo clique não aplica duas vezes.
  const { data, error } = await supabase.rpc("reajustar_precos", { p_operacao: operacao, p_percentual: pct });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/catalogo");
  revalidatePath("/estoque");
  return { ok: `${Number(data)} peças reajustadas em ${String(pct).replace(".", ",")}%.` };
}

/** Cadastra as peças e serviços comuns de moto que ainda não existem (preço zerado). */
export async function importarCatalogoBase(): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") return { erro: "Só dono e atendente importam o catálogo." };
  const supabase = await criarClienteServidor();
  const [{ data: pecas }, { data: servicos }] = await Promise.all([
    supabase.from("produtos").select("descricao").limit(5000),
    supabase.from("servicos").select("descricao").limit(5000),
  ]);
  const tem = (lista: { descricao: string }[] | null) => new Set((lista ?? []).map((x) => x.descricao.toLowerCase()));
  const pecasTem = tem(pecas);
  const servicosTem = tem(servicos);
  const novasPecas = PECAS_BASE.filter((p) => !pecasTem.has(p.descricao.toLowerCase())).map((p) => ({ descricao: p.descricao }));
  const novosServ = SERVICOS_BASE.filter((s) => !servicosTem.has(s.descricao.toLowerCase())).map((s) => ({
    descricao: s.descricao,
    tempo_estimado_min: s.tempo,
    vida_util_km: s.km ?? null,
    vida_util_meses: s.meses ?? null,
  }));
  if (novasPecas.length) {
    const { error } = await supabase.from("produtos").insert(novasPecas);
    if (error) return { erro: erroDoBanco(error) };
  }
  if (novosServ.length) {
    const { error } = await supabase.from("servicos").insert(novosServ);
    if (error) return { erro: erroDoBanco(error) };
  }
  revalidatePath("/catalogo");
  return { ok: `${novasPecas.length} peças e ${novosServ.length} serviços adicionados. Agora é só ajustar os preços.` };
}
