import "server-only";
import { enderecoSite } from "@/lib/endereco";
import { moeda, placa } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { apiWhatsAppConfigurada, enviarModeloPronta } from "./cloud";
import { HORARIO_PADRAO, linkWhatsApp, montarMensagem, MODELO_PRONTA_PADRAO, normalizarTelefone } from "./index";

type Supabase = Awaited<ReturnType<typeof criarClienteServidor>>;

export type ConfigWhatsApp = {
  modelo: string;
  horario: string;
  nomeOficina: string;
  apiLigada: boolean; // dono ligou em Configurações
  apiConfigurada: boolean; // secrets existem na Cloudflare
  autoPronta: boolean;
  modeloMeta: string;
  idiomaMeta: string;
};

const textoOu = (v: unknown, padrao: string) => (typeof v === "string" && v.trim() ? v : padrao);

export async function configWhatsApp(supabase: Supabase): Promise<ConfigWhatsApp> {
  const { data } = await supabase
    .from("configuracoes")
    .select("chave, valor")
    .in("chave", ["nome_oficina", "whatsapp_modelo_pronta", "whatsapp_horario", "whatsapp_api_ativo", "whatsapp_api_auto_pronta", "whatsapp_api_modelo", "whatsapp_api_idioma"]);
  const c = Object.fromEntries((data ?? []).map((x) => [x.chave, x.valor]));
  return {
    modelo: textoOu(c.whatsapp_modelo_pronta, MODELO_PRONTA_PADRAO),
    horario: textoOu(c.whatsapp_horario, HORARIO_PADRAO),
    nomeOficina: textoOu(c.nome_oficina, "Bunker"),
    apiLigada: c.whatsapp_api_ativo === true,
    apiConfigurada: apiWhatsAppConfigurada(),
    autoPronta: c.whatsapp_api_auto_pronta === true,
    modeloMeta: textoOu(c.whatsapp_api_modelo, "moto_pronta"),
    idiomaMeta: textoOu(c.whatsapp_api_idioma, "pt_BR"),
  };
}

export type AvisoPronta =
  | {
      ok: true;
      osId: string;
      clienteId: string;
      telefone: string; // +55...
      digitos: string; // 55...
      telefoneFormatado: string;
      celular: boolean;
      mensagem: string;
      link: string;
      parametrosApi: { nome: string; motoPlaca: string; os: string; total: string; horario: string };
    }
  | { ok: false; erro: string };

/** Monta o aviso "moto pronta" da OS sempre no servidor, com os dados do banco. */
export async function montarAvisoPronta(supabase: Supabase, osId: string, cfg?: ConfigWhatsApp): Promise<AvisoPronta> {
  const { data: os } = await supabase
    .from("ordens_servico")
    .select("id, numero, total_liquido, token_publico, cliente_id, clientes(nome, telefone, aceita_avisos_whatsapp), motos(marca, modelo, placa)")
    .eq("id", osId)
    .maybeSingle();
  if (!os) return { ok: false, erro: "OS não encontrada." };
  const cliente = (Array.isArray(os.clientes) ? os.clientes[0] : os.clientes) as
    | { nome: string; telefone: string | null; aceita_avisos_whatsapp?: boolean }
    | null;
  const moto = (Array.isArray(os.motos) ? os.motos[0] : os.motos) as { marca: string | null; modelo: string; placa: string } | null;
  if (!cliente) return { ok: false, erro: "Cliente da OS não encontrado." };
  if (cliente.aceita_avisos_whatsapp === false) return { ok: false, erro: "O cliente pediu para não receber avisos pelo WhatsApp." };

  const tel = normalizarTelefone(cliente.telefone);
  if (!tel.ok) return tel;

  const c = cfg ?? (await configWhatsApp(supabase));
  const site = await enderecoSite();
  const nomeMoto = [moto?.marca, moto?.modelo].filter(Boolean).join(" ") || "moto";
  const dados = {
    nome: cliente.nome.trim().split(/\s+/)[0] ?? "",
    moto: nomeMoto,
    placa: placa(moto?.placa),
    os: String(os.numero),
    total: moeda(os.total_liquido),
    horario: c.horario,
    oficina: c.nomeOficina,
    link: `${site}/o/${os.token_publico}`,
  };
  const mensagem = montarMensagem(c.modelo, dados).slice(0, 2000);
  return {
    ok: true,
    osId: os.id,
    clienteId: os.cliente_id,
    telefone: tel.e164,
    digitos: tel.digitos,
    telefoneFormatado: tel.formatado,
    celular: tel.celular,
    mensagem,
    link: linkWhatsApp(tel.digitos, mensagem)!,
    parametrosApi: {
      nome: dados.nome,
      motoPlaca: dados.placa ? `${nomeMoto} (${dados.placa})` : nomeMoto,
      os: dados.os,
      total: dados.total,
      horario: dados.horario,
    },
  };
}

/** Guarda no histórico da OS que o WhatsApp foi aberto com a mensagem. Abrir não é enviar. */
export async function registrarAvisoLink(supabase: Supabase, aviso: Extract<AvisoPronta, { ok: true }>, usuarioId: string) {
  return gravarAvisoLink(supabase, aviso, usuarioId, "aberto");
}

/** Quem abriu o WhatsApp confirma que apertou "enviar". Só então a OS conta como avisada. */
export async function confirmarAvisoLink(supabase: Supabase, aviso: Extract<AvisoPronta, { ok: true }>, usuarioId: string) {
  return gravarAvisoLink(supabase, aviso, usuarioId, "confirmado");
}

async function gravarAvisoLink(supabase: Supabase, aviso: Extract<AvisoPronta, { ok: true }>, usuarioId: string, situacao: "aberto" | "confirmado") {
  // O ciclo (quando a OS ficou pronta) é preenchido pelo banco.
  const { error } = await supabase.from("avisos_whatsapp").insert({
    os_id: aviso.osId,
    cliente_id: aviso.clienteId,
    meio: "link",
    situacao,
    telefone: aviso.telefone,
    mensagem: aviso.mensagem,
    enviado_por: usuarioId,
  });
  return error ? { erro: "Não deu para registrar o aviso no histórico da OS." } : {};
}

/**
 * Manda sozinho pela API oficial. Antes de chamar a Meta, reserva o envio no banco
 * (um por OS e por ciclo de "pronta"): duas chamadas ao mesmo tempo não mandam duas mensagens.
 * Se não der para saber se a mensagem saiu, o registro fica "sem confirmação" e não reenvia sozinho.
 */
export async function enviarAvisoPelaApi(
  supabase: Supabase,
  aviso: Extract<AvisoPronta, { ok: true }>,
  cfg: ConfigWhatsApp,
  usuarioId: string,
): Promise<{ ok?: string; erro?: string }> {
  if (!cfg.apiConfigurada) return { erro: "A API do WhatsApp não está configurada (faltam as chaves na Cloudflare)." };
  if (!cfg.apiLigada) return { erro: "O envio automático está desligado em Configurações." };

  const { data: reserva, error: erroReserva } = await supabase
    .from("avisos_whatsapp")
    .insert({
      os_id: aviso.osId,
      cliente_id: aviso.clienteId,
      meio: "api",
      situacao: "reservado",
      telefone: aviso.telefone,
      // Pela API vai o modelo aprovado na Meta, não o texto editável: guarda o que foi preenchido.
      mensagem: `Modelo "${cfg.modeloMeta}": ${Object.values(aviso.parametrosApi).join(" | ")}`.slice(0, 2000),
      enviado_por: usuarioId,
    })
    .select("id")
    .single();
  if (erroReserva?.code === "23505") {
    return { erro: "O aviso desta retirada já foi mandado pela API (ou está sem confirmação). Veja o histórico abaixo." };
  }
  if (erroReserva || !reserva) return { erro: "Não deu para reservar o envio no histórico da OS. Nada foi mandado." };

  const r = await enviarModeloPronta(aviso.digitos, aviso.parametrosApi, { nome: cfg.modeloMeta, idioma: cfg.idiomaMeta });
  const situacao = r.ok ? "enviado" : r.incerto ? "incerto" : "erro";
  const { data: fechou, error: erroFechar } = await supabase.rpc("concluir_aviso_api", {
    p_id: reserva.id,
    p_situacao: situacao,
    p_erro: r.ok ? null : r.erro.slice(0, 500),
    p_id_mensagem: r.ok ? r.idMensagem : null,
  });
  if (erroFechar || fechou !== true) {
    // A reserva continua no histórico como "sem confirmação": ninguém reenvia sem conferir.
    return r.ok
      ? { erro: "A mensagem saiu, mas não deu para gravar o resultado. Ficou como \"sem confirmação\" no histórico." }
      : { erro: r.erro };
  }
  return r.ok ? { ok: `A API do WhatsApp aceitou o aviso para ${aviso.telefoneFormatado}.` } : { erro: r.erro };
}
