/** CPF e CNPJ: máscara e conferência dos dígitos verificadores (sem consultar nenhum serviço). */

export const soDigitos = (v: string) => v.replace(/\D/g, "");

/** Formata enquanto digita: até 11 dígitos vira CPF, acima disso CNPJ. */
export function mascararDocumento(v: string): string {
  const d = soDigitos(v).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3/$4")
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})\/(\d{4})(\d)/, "$1.$2.$3/$4-$5");
}

function digito(base: number[], pesos: number[]): number {
  const soma = base.reduce((acc, n, i) => acc + n * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function cpfValido(valor: string): boolean {
  const d = soDigitos(valor);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const n = d.split("").map(Number);
  const d1 = digito(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digito(n.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === n[9] && d2 === n[10];
}

export function cnpjValido(valor: string): boolean {
  const d = soDigitos(valor);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const n = d.split("").map(Number);
  const d1 = digito(n.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digito(n.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === n[12] && d2 === n[13];
}

export type Documento = { ok: true; formatado: string; digitos: string } | { ok: false; erro: string };

/** Confere um CPF ou CNPJ digitado e devolve no formato padrão. */
export function conferirDocumento(valor: string): Documento {
  const digitos = soDigitos(valor);
  if (digitos.length === 11) {
    return cpfValido(digitos) ? { ok: true, formatado: mascararDocumento(digitos), digitos } : { ok: false, erro: "CPF inválido. Confira os números." };
  }
  if (digitos.length === 14) {
    return cnpjValido(digitos) ? { ok: true, formatado: mascararDocumento(digitos), digitos } : { ok: false, erro: "CNPJ inválido. Confira os números." };
  }
  return { ok: false, erro: "CPF tem 11 números e CNPJ tem 14." };
}
