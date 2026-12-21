/**
 * WhatsApp: número do cliente, link wa.me com mensagem pronta e modelo do aviso "moto pronta".
 * Funciona sem servidor (pode ser usado no navegador). O envio automático pela API oficial
 * da Meta fica em ./cloud.ts (só no servidor).
 */

export type TelefoneWhatsApp =
  | { ok: true; e164: string; digitos: string; formatado: string; celular: boolean }
  | { ok: false; erro: string };

/**
 * Normaliza um telefone brasileiro para +55 e confere se é válido.
 * Aceita "(41) 99999-1234", "041999991234", "+55 41 99999-1234", "5541999991234".
 * Rejeita número sem DDD, DDD inválido e celular sem o 9 na frente.
 */
export function normalizarTelefone(telefone: string | null | undefined): TelefoneWhatsApp {
  let n = String(telefone ?? "").replace(/\D/g, "");
  if (!n) return { ok: false, erro: "O cliente não tem telefone cadastrado." };
  if (String(telefone).trim().startsWith("+") && !n.startsWith("55")) {
    return { ok: false, erro: "Número de fora do Brasil: avise pelo WhatsApp manualmente." };
  }
  n = n.replace(/^0+/, ""); // 0 de ligação interurbana (041...)
  if ((n.length === 12 || n.length === 13) && n.startsWith("55")) n = n.slice(2);
  if (n.length === 8 || n.length === 9) return { ok: false, erro: "O telefone está sem DDD. Corrija no cadastro do cliente." };
  if (n.length !== 10 && n.length !== 11) return { ok: false, erro: "O telefone do cliente está incompleto ou com dígitos a mais." };

  const ddd = n.slice(0, 2);
  if (!/^[1-9][1-9]$/.test(ddd)) return { ok: false, erro: `DDD ${ddd} não existe. Corrija no cadastro do cliente.` };
  const numero = n.slice(2);
  let celular: boolean;
  if (numero.length === 9) {
    if (numero[0] !== "9") return { ok: false, erro: "Celular com 9 dígitos precisa começar com 9." };
    celular = true;
  } else if (/^[2-5]/.test(numero)) {
    celular = false; // fixo: só funciona se tiver WhatsApp Business
  } else {
    return { ok: false, erro: "Celular sem o 9 na frente. Corrija no cadastro do cliente." };
  }
  const formatado = `+55 (${ddd}) ${numero.slice(0, numero.length - 4)}-${numero.slice(-4)}`;
  return { ok: true, e164: `+55${n}`, digitos: `55${n}`, formatado, celular };
}

/** Link wa.me com mensagem pronta. Devolve null se o telefone não servir. */
export function linkWhatsApp(telefone: string | null | undefined, mensagem: string): string | null {
  const t = normalizarTelefone(telefone);
  if (!t.ok) return null;
  return `https://wa.me/${t.digitos}?text=${encodeURIComponent(mensagem)}`;
}

/** Campos que podem entrar no modelo da mensagem, entre chaves: {nome}, {moto}... */
export const CAMPOS_MODELO = {
  nome: "primeiro nome do cliente",
  moto: "marca e modelo da moto",
  placa: "placa",
  os: "número da OS",
  total: "total da OS",
  horario: "horário para retirar",
  oficina: "nome da oficina",
  link: "link de acompanhamento do cliente",
} as const;

export type DadosModelo = Record<keyof typeof CAMPOS_MODELO, string>;

export const MODELO_PRONTA_PADRAO =
  "Olá, {nome}! Aqui é da {oficina}. 🏍️\n\nSua {moto} ({placa}) está *pronta* para retirada! OS #{os}, total {total}.\n\nPode passar aqui {horario}.\n\nAcompanhe e, depois da entrega, avalie o serviço: {link}";

export const HORARIO_PADRAO = "de segunda a sexta, das 8h às 18h, e sábado até o meio-dia";

/** Troca {campo} pelos dados da OS. Campo desconhecido fica como está. */
export function montarMensagem(modelo: string, dados: DadosModelo): string {
  return modelo.replace(/\{(\w+)\}/g, (inteiro, campo: string) =>
    campo in dados ? dados[campo as keyof DadosModelo] : inteiro,
  );
}
