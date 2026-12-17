/** Leitura de campos de formulário para Server Actions. */

export function texto(form: FormData, chave: string): string | null {
  const v = String(form.get(chave) ?? "").trim();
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
    return "Esse registro já existe.";
  }
  if (e.code === "23503") return "Não dá para apagar: esse registro está ligado a uma OS ou moto.";
  if (e.code === "23514") return "Algum valor está fora do permitido (negativo ou vazio).";
  if (e.code === "42501") return "Seu perfil não tem permissão para isso.";
  return e.message;
}
