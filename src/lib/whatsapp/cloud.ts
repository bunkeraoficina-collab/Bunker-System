/**
 * Envio 100% automático pela API oficial do WhatsApp (WhatsApp Cloud API, da Meta).
 *
 * Desligado por padrão. Só funciona quando:
 *  1. os secrets WHATSAPP_TOKEN e WHATSAPP_PHONE_ID existem na Cloudflare
 *     (Workers → bunker-the-system → Settings → Variables and Secrets → Secret); e
 *  2. o dono liga "Enviar sozinho pela API oficial" em Configurações; e
 *  3. o modelo de mensagem (template) foi aprovado pela Meta com o nome configurado.
 *
 * A Meta só deixa a empresa puxar conversa com mensagem de modelo aprovado. O modelo
 * "moto pronta" tem 5 campos, nesta ordem: {{1}} nome, {{2}} moto e placa, {{3}} nº da OS,
 * {{4}} total, {{5}} horário. Texto sugerido para cadastrar na Meta (categoria Utilidade):
 *
 *   Olá, {{1}}! Sua {{2}} está pronta para retirada (OS #{{3}}). Total: {{4}}.
 *   Pode passar aqui {{5}}. Qualquer dúvida, responda esta mensagem.
 *
 * LGPD: só avisos da própria OS do cliente. Nada de propaganda por aqui.
 */
import "server-only";

const VERSAO_API = process.env.WHATSAPP_API_VERSION || "v23.0";

export const apiWhatsAppConfigurada = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);

export type ParametrosModeloPronta = {
  nome: string;
  motoPlaca: string;
  os: string;
  total: string;
  horario: string;
};

/** incerto: não deu para saber se a Meta recebeu (rede caiu ou demorou); não reenviar sozinho. */
export type ResultadoEnvio = { ok: true; idMensagem: string } | { ok: false; erro: string; incerto?: boolean };

/** Manda o modelo aprovado "moto pronta" para o número (só dígitos, com 55). */
export async function enviarModeloPronta(
  digitos: string,
  p: ParametrosModeloPronta,
  modelo: { nome: string; idioma: string },
): Promise<ResultadoEnvio> {
  const token = process.env.WHATSAPP_TOKEN;
  const telefoneId = process.env.WHATSAPP_PHONE_ID;
  if (!token || !telefoneId) return { ok: false, erro: "A API do WhatsApp não está configurada (faltam as chaves na Cloudflare)." };

  // A Meta recusa campo vazio, quebra de linha e mais de 4 espaços seguidos dentro de um campo.
  const limpar = (s: string) => (s || "-").replace(/\s+/g, " ").trim().slice(0, 200);
  const corpo = {
    messaging_product: "whatsapp",
    to: digitos,
    type: "template",
    template: {
      name: modelo.nome,
      language: { code: modelo.idioma },
      components: [
        {
          type: "body",
          parameters: [p.nome, p.motoPlaca, p.os, p.total, p.horario].map((t) => ({ type: "text", text: limpar(t) })),
        },
      ],
    },
  };

  try {
    const r = await fetch(`https://graph.facebook.com/${VERSAO_API}/${encodeURIComponent(telefoneId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await r.json().catch(() => null)) as
      | { messages?: { id: string }[]; error?: { message?: string; code?: number } }
      | null;
    if (r.ok && json?.messages?.[0]?.id) return { ok: true, idMensagem: json.messages[0].id };
    if (r.ok) return { ok: false, incerto: true, erro: "O WhatsApp aceitou o pedido, mas não devolveu o número da mensagem. Confira antes de mandar de novo." };
    return { ok: false, erro: traduzirErro(json?.error?.code, r.status) };
  } catch {
    return {
      ok: false,
      incerto: true,
      erro: "O WhatsApp não respondeu a tempo: a mensagem pode ter saído ou não. Confira no WhatsApp Business antes de mandar de novo.",
    };
  }
}

function traduzirErro(codigo: number | undefined, status: number): string {
  switch (codigo) {
    case 190:
      return "A chave (token) do WhatsApp venceu ou está errada. Gere outra na Meta e troque o secret WHATSAPP_TOKEN.";
    case 131030:
      return "Esse número ainda não está liberado na conta de teste da Meta.";
    case 131026:
      return "O número do cliente não tem WhatsApp ou não pôde receber a mensagem.";
    case 132000:
    case 132001:
      return "O modelo de mensagem não existe ou ainda não foi aprovado pela Meta. Confira o nome em Configurações.";
    case 131042:
      return "Problema de pagamento na conta da Meta. Confira o cartão no Gerenciador de Negócios.";
    case 131056:
    case 130429:
      return "Muitas mensagens seguidas. Espere um pouco e tente de novo.";
    default:
      return `O WhatsApp recusou o envio (código ${codigo ?? status}). Use o botão que abre o WhatsApp.`;
  }
}
