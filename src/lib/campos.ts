/** Leitura de campos de formulário para Server Actions. */

/** Maior texto aceito num campo (observações longas cabem; lixo gigante não). */
const MAXIMO_TEXTO = 5000;

export function texto(form: FormData, chave: string): string | null {
  const bruto = form.get(chave);
  if (typeof bruto !== "string") return null; // arquivo ou ausente
  // Tira caracteres de controle (menos quebra de linha e tab) e corta o tamanho.
  const v = bruto.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, MAXIMO_TEXTO);
  return v === "" ? null : v;
}

export function numero(form: FormData, chave: string): number | null {
  const bruto = String(form.get(chave) ?? "").trim();
  if (bruto === "") return null;
  // Aceita "1.234,56", "1234,56" e "1234.56".
  const limpo = bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto;
  const n = Number(limpo.replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

export function inteiro(form: FormData, chave: string): number | null {
  const n = numero(form, chave);
  return n === null || Number.isNaN(n) ? n : Math.round(n);
}

export function marcado(form: FormData, chave: string): boolean {
  return form.get(chave) === "on";
}

/** Mensagem amigável para erros do banco. */
export function erroDoBanco(e: { message: string; code?: string } | null): string | undefined {
  if (!e) return undefined;
  if (e.code === "23505") {
    if (e.message.includes("motos_placa")) return "Já existe uma moto com essa placa.";
    if (e.message.includes("produtos_codigo")) return "Já existe uma peça com esse código.";
    if (e.message.includes("notas_fiscais_chave_unica")) return "Já existe uma nota registrada com essa chave de acesso.";
    if (e.message.includes("notas_fiscais_numero_unico")) return "Já existe uma nota desse tipo com essa série e esse número.";
    return "Esse registro já existe.";
  }
  if (e.code === "23503") return "Não dá para apagar: esse registro está ligado a uma OS ou moto.";
  if (e.code === "23514") return "Algum valor está fora do permitido (negativo ou vazio).";
  if (e.code === "42501") return "Seu perfil não tem permissão para isso.";
  if (e.code === "22P02" || e.code === "22007" || e.code === "22008") return "Algum campo está em formato inválido.";
  // Mensagens escritas por nós nas funções do banco (raise exception) podem aparecer.
  if (e.code === "P0001") return e.message;
  // Qualquer outro erro: não mostrar detalhes internos do banco na tela.
  return "Não deu para salvar. Confira os dados e tente de novo.";
}
