"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { erroDoBanco, inteiro, numero, texto } from "@/lib/campos";
import { ORDEM_SITUACOES } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado, SituacaoOS } from "@/lib/tipos";
import { configWhatsApp, confirmarAvisoLink, enviarAvisoPelaApi, montarAvisoPronta, registrarAvisoLink } from "@/lib/whatsapp/aviso";

function revalidarOS(id: string) {
  revalidatePath(`/os/${id}`);
  revalidatePath("/os");
  revalidatePath("/quadro");
}

export async function criarOS(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const dados = {
    cliente_id: texto(form, "cliente_id"),
    moto_id: texto(form, "moto_id"),
    mecanico_id: texto(form, "mecanico_id"),
    km_entrada: inteiro(form, "km_entrada"),
    defeito_relatado: texto(form, "defeito_relatado"),
    previsao: texto(form, "previsao"),
  };
  if (!dados.cliente_id || !dados.moto_id) return { erro: "Escolha o cliente e a moto." };
  if (Number.isNaN(dados.km_entrada)) return { erro: "O km precisa ser um número." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("ordens_servico").insert(dados).select("id").single();
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/quadro");
  revalidatePath("/os");
  redirect(`/os/${data.id}`);
}

export async function salvarOS(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id")!;
  const dados = {
    mecanico_id: texto(form, "mecanico_id"),
    km_entrada: inteiro(form, "km_entrada"),
    km_saida: inteiro(form, "km_saida"),
    defeito_relatado: texto(form, "defeito_relatado"),
    diagnostico: texto(form, "diagnostico"),
    observacoes: texto(form, "observacoes"),
    observacao_interna: texto(form, "observacao_interna"),
    previsao: texto(form, "previsao"),
    desconto: numero(form, "desconto") ?? 0,
  };
  if (Number.isNaN(dados.km_entrada) || Number.isNaN(dados.km_saida) || Number.isNaN(dados.desconto)) {
    return { erro: "Confira o km e o desconto." };
  }
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("ordens_servico").update(dados).eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidarOS(id);
  return { ok: "OS salva." };
}

export async function mudarSituacao(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  const id = texto(form, "id")!;
  const situacao = texto(form, "situacao") as SituacaoOS;
  if (!ORDEM_SITUACOES.includes(situacao)) return { erro: "Situação inválida." };
  const supabase = await criarClienteServidor();
  const { data: antes } = await supabase.from("ordens_servico").select("situacao").eq("id", id).maybeSingle();
  const { error } = await supabase.from("ordens_servico").update({ situacao }).eq("id", id);
  if (error) return { erro: erroDoBanco(error) };

  // Ficou pronta agora: com a API oficial ligada e o "mandar sozinho" ativo, avisa o cliente na hora.
  let r: Resultado = {};
  if (situacao === "pronta" && antes?.situacao !== "pronta") {
    const cfg = await configWhatsApp(supabase);
    if (cfg.apiLigada && cfg.apiConfigurada && cfg.autoPronta) {
      const aviso = await montarAvisoPronta(supabase, id, cfg);
      const envio = aviso.ok ? await enviarAvisoPelaApi(supabase, aviso, cfg, u.id) : { erro: aviso.erro };
      r = envio.erro ? { erro: `OS pronta, mas o aviso no WhatsApp não foi: ${envio.erro}` } : { ok: envio.ok };
    }
  }
  revalidarOS(id);
  return r;
}

/** Botão que abre o WhatsApp: monta a mensagem de novo no servidor e guarda no histórico da OS. */
export async function registrarAvisoWhatsApp(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  const id = texto(form, "id")!;
  const supabase = await criarClienteServidor();
  const aviso = await montarAvisoPronta(supabase, id);
  if (!aviso.ok) return { erro: aviso.erro };
  const r = await registrarAvisoLink(supabase, aviso, u.id);
  revalidarOS(id);
  return r;
}

/** "Já mandei": quem abriu o WhatsApp confirma que enviou. Só aí a OS conta como avisada. */
export async function confirmarAvisoWhatsApp(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  const id = texto(form, "id")!;
  const supabase = await criarClienteServidor();
  const aviso = await montarAvisoPronta(supabase, id);
  if (!aviso.ok) return { erro: aviso.erro };
  const r = await confirmarAvisoLink(supabase, aviso, u.id);
  revalidatePath(`/os/${id}`);
  revalidatePath("/quadro");
  return r.erro ? r : { ok: "Aviso confirmado." };
}

/**
 * Envio pela API ficou sem confirmação: o dono confere no WhatsApp Business e libera um novo envio
 * (apaga só os registros "reservado"/"incerto" da OS; o histórico de alterações guarda tudo).
 */
export async function liberarAvisoApi(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return { erro: "Só o dono libera um novo envio." };
  const id = texto(form, "id")!;
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("avisos_whatsapp").delete().eq("os_id", id).eq("meio", "api").in("situacao", ["reservado", "incerto"]);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath(`/os/${id}`);
  revalidatePath("/quadro");
  return { ok: "Liberado. Pode mandar de novo." };
}

/** Envio 100% automático pela API oficial do WhatsApp (só com a API ligada e configurada). */
export async function enviarAvisoWhatsApp(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  const id = texto(form, "id")!;
  const supabase = await criarClienteServidor();
  const cfg = await configWhatsApp(supabase);
  const aviso = await montarAvisoPronta(supabase, id, cfg);
  if (!aviso.ok) return { erro: aviso.erro };
  const r = await enviarAvisoPelaApi(supabase, aviso, cfg, u.id);
  revalidarOS(id);
  return r;
}

export async function adicionarItem(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const osId = texto(form, "os_id")!;
  const catalogo = texto(form, "catalogo"); // "p:<id>" ou "s:<id>"
  const tipo = (texto(form, "tipo") ?? (catalogo?.startsWith("s:") ? "servico" : "peca")) as "peca" | "servico";
  const dados = {
    os_id: osId,
    tipo,
    produto_id: catalogo?.startsWith("p:") ? catalogo.slice(2) : null,
    servico_id: catalogo?.startsWith("s:") ? catalogo.slice(2) : null,
    descricao: texto(form, "descricao"),
    quantidade: numero(form, "quantidade") ?? 1,
    valor_unitario: numero(form, "valor_unitario") ?? 0,
    mecanico_id: texto(form, "mecanico_id"),
  };
  if (!dados.descricao) return { erro: "Escreva a descrição do item." };
  if (Number.isNaN(dados.quantidade) || Number.isNaN(dados.valor_unitario) || dados.quantidade <= 0) {
    return { erro: "Confira quantidade e valor." };
  }
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("itens_os").insert(dados);
  if (error) return { erro: erroDoBanco(error) };
  revalidarOS(osId);
  return { ok: "Item adicionado." };
}

export async function alternarItem(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id")!;
  const osId = texto(form, "os_id")!;
  const nova = texto(form, "situacao") === "recusado" ? "recusado" : "aprovado";
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("itens_os").update({ situacao: nova }).eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidarOS(osId);
  return {};
}

export async function removerItem(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id")!;
  const osId = texto(form, "os_id")!;
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("itens_os").delete().eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidarOS(osId);
  return {};
}

export async function salvarChecklist(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id")!;
  const itens: Record<string, string> = {};
  for (const [k, v] of form.entries()) {
    if (k.startsWith("item:") && (v === "ok" || v === "avaria" || v === "na")) itens[k.slice(5)] = v;
  }
  const checklist = { itens, combustivel: texto(form, "combustivel") ?? undefined, observacao: texto(form, "observacao_checklist") ?? undefined };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("ordens_servico").update({ checklist }).eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidarOS(id);
  return { ok: "Checklist salvo." };
}

/** Abre uma OS de retorno em garantia, ligada à OS original. */
export async function retornoGarantia(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id")!;
  const supabase = await criarClienteServidor();
  const { data: os } = await supabase.from("ordens_servico").select("numero, cliente_id, moto_id, mecanico_id").eq("id", id).single();
  if (!os) return { erro: "OS não encontrada." };
  const { data, error } = await supabase
    .from("ordens_servico")
    .insert({
      cliente_id: os.cliente_id,
      moto_id: os.moto_id,
      mecanico_id: os.mecanico_id,
      garantia_de: id,
      situacao: "aprovada",
      observacoes: `Retorno em garantia da OS #${os.numero}.`,
    })
    .select("id")
    .single();
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/quadro");
  redirect(`/os/${data.id}`);
}

/** Cancela de uma vez as OS de orçamento paradas há muitos dias (só o dono). */
export async function arquivarParadas(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return { erro: "Só o dono arquiva OS em lote." };
  const dias = inteiro(form, "dias");
  if (!dias || Number.isNaN(dias) || dias < 7 || dias > 3650) return { erro: "Informe de 7 a 3650 dias." };
  const limite = new Date(Date.now() - dias * 86_400_000).toISOString();
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("ordens_servico")
    .update({ situacao: "cancelada" })
    .in("situacao", ["orcamento", "aguardando_aprovacao"])
    .lt("aberta_em", limite)
    .select("id");
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/quadro");
  revalidatePath("/os");
  return { ok: `${data?.length ?? 0} OS arquivadas (canceladas). Ficam no histórico.` };
}
