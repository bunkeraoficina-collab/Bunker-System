import "server-only";
import { headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Limite de tentativas nas rotas sensíveis (login, consultas pagas, link do cliente).
 * Na Cloudflare usa o Rate Limiting do próprio Worker (bindings em wrangler.jsonc),
 * que vale para todas as instâncias. Fora dela (e como segunda trava) conta na memória.
 */

type Escopo = "login" | "consulta" | "publico";

const REGRAS: Record<Escopo, { binding: string; maximo: number; janelaMs: number }> = {
  // 5 tentativas de login por minuto (Cloudflare) e 20 a cada 15 minutos (memória), por IP + e-mail.
  login: { binding: "LIMITE_LOGIN", maximo: 20, janelaMs: 15 * 60_000 },
  // Consultas pagas (placa, CPF): 10 por minuto e 60 por hora, por usuário.
  consulta: { binding: "LIMITE_CONSULTA", maximo: 60, janelaMs: 60 * 60_000 },
  // Link do cliente (ver, aprovar, avaliar): 30 por minuto e 200 por hora, por IP.
  publico: { binding: "LIMITE_PUBLICO", maximo: 200, janelaMs: 60 * 60_000 },
};

type Limitador = { limit(opcoes: { key: string }): Promise<{ success: boolean }> };

const contagens = new Map<string, { inicio: number; total: number }>();

function contarNaMemoria(chave: string, maximo: number, janelaMs: number): boolean {
  const agora = Date.now();
  if (contagens.size > 5000) {
    for (const [k, v] of contagens) if (agora - v.inicio > janelaMs) contagens.delete(k);
  }
  const atual = contagens.get(chave);
  if (!atual || agora - atual.inicio > janelaMs) {
    contagens.set(chave, { inicio: agora, total: 1 });
    return true;
  }
  atual.total += 1;
  return atual.total <= maximo;
}

/** Resumo (SHA-256) para não guardar IP nem e-mail em texto. */
async function resumo(texto: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(bytes).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** IP de quem fez o pedido (a Cloudflare preenche cf-connecting-ip). */
export async function ipDoPedido(): Promise<string> {
  const h = await headers();
  return h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "sem-ip";
}

/**
 * Devolve true se ainda pode tentar. `identificador` é o que separa as contagens
 * (ex.: IP + e-mail no login, id do usuário nas consultas).
 */
export async function dentroDoLimite(escopo: Escopo, identificador: string): Promise<boolean> {
  const regra = REGRAS[escopo];
  const chave = `${escopo}:${await resumo(identificador)}`;

  if (!contarNaMemoria(chave, regra.maximo, regra.janelaMs)) return false;

  try {
    const env = getCloudflareContext().env as unknown as Record<string, Limitador | undefined>;
    const limitador = env[regra.binding];
    if (limitador) {
      const { success } = await limitador.limit({ key: chave });
      return success;
    }
  } catch {
    // Fora da Cloudflare (build, testes): fica só a contagem em memória.
  }
  return true;
}
