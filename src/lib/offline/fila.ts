/**
 * Regras puras do modo offline (sem IndexedDB nem Supabase), para testar no Node.
 */
import type { OSPendente } from "./banco-local";

/**
 * Separa a fila entre o que o usuário logado pode enviar e o que é de outra pessoa.
 * A OS vai para o sistema em nome de quem a abriu: se outra pessoa entrar no mesmo
 * aparelho, as OS do colega ficam guardadas até ele entrar de novo.
 * OS antigas sem dono registrado ficam com quem estiver logado (eram do único usuário do aparelho).
 */
export function separarPorUsuario(fila: OSPendente[], usuarioId: string | undefined) {
  const minhas: OSPendente[] = [];
  const deOutros: OSPendente[] = [];
  for (const p of fila) {
    if (!p.usuario_id || (usuarioId && p.usuario_id === usuarioId)) minhas.push(p);
    else deOutros.push(p);
  }
  return { minhas, deOutros };
}

/** "hoje 14:32", "ontem 18:05" ou "19/12 09:10", no fuso de São Paulo. */
export function quando(iso: string | undefined, agora = new Date()): string {
  if (!iso) return "nunca";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "nunca";
  const fuso = "America/Sao_Paulo";
  const dia = (x: Date) => x.toLocaleDateString("pt-BR", { timeZone: fuso });
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" });
  if (dia(d) === dia(agora)) return `hoje ${hora}`;
  if (dia(d) === dia(new Date(agora.getTime() - 86_400_000))) return `ontem ${hora}`;
  return `${dia(d).slice(0, 5)} ${hora}`;
}

/** Texto curto do erro do Supabase/rede, sem detalhe técnico demais. */
export function mensagemDeErro(e: unknown): string {
  const m = (e as { message?: string })?.message ?? "";
  if (/fetch|network|Failed to fetch|Load failed/i.test(m)) return "Sem conexão com o servidor. Tenta de novo sozinho.";
  if (/JWT|session|auth/i.test(m)) return "Sessão expirada: entre de novo para enviar.";
  return m || "Erro ao enviar.";
}
