/** Regras puras da verificação em duas etapas (testáveis no Node). */

/** Deixa só os 6 dígitos (aceita "123 456", "123-456"). */
export function limparCodigo(texto: string): string {
  return texto.replace(/\D/g, "").slice(0, 6);
}

export const codigoCompleto = (texto: string) => /^\d{6}$/.test(limparCodigo(texto));

/** Mensagem em português para os erros do Supabase Auth na verificação. */
export function traduzirErroMFA(e: { code?: string; message?: string } | null | undefined): string {
  const codigo = e?.code ?? "";
  const msg = e?.message ?? "";
  if (codigo === "mfa_verification_failed" || /invalid totp|invalid code/i.test(msg)) return "Código errado ou vencido. Confira a hora do celular e digite o código que está aparecendo agora.";
  if (codigo === "mfa_challenge_expired" || /expired/i.test(msg)) return "O código demorou demais. Digite o código novo do aplicativo.";
  if (codigo === "too_many_enrolled_mfa_factors") return "Limite de aparelhos atingido. Remova um aparelho antigo antes.";
  if (codigo === "mfa_totp_enroll_not_enabled" || /not enabled/i.test(msg)) return "A verificação em duas etapas está desligada no Supabase (Authentication > Multi-Factor).";
  if (codigo === "over_request_rate_limit" || /rate limit/i.test(msg)) return "Muitas tentativas. Espere um minuto.";
  if (/aal2/i.test(msg)) return "Para remover um aparelho, entre de novo com o código.";
  return msg || "Não deu certo. Tente de novo.";
}

/** Nome do aparelho (o Supabase exige nomes diferentes). */
export function nomeAparelho(existentes: string[], agora = new Date()): string {
  const base = `Celular ${agora.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;
  let nome = base;
  for (let i = 2; existentes.includes(nome); i++) nome = `${base} (${i})`;
  return nome;
}
