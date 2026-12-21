import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executarCopia, type Armazenamento, type ResultadoCopia } from "./nucleo";
import type { TipoCopia } from "./regras";

export { listarCopias, type Armazenamento, type ResultadoCopia } from "./nucleo";

/** Bucket R2 ligado ao Worker (binding COPIAS), ou null (antes de configurar, ou fora da Cloudflare). */
export function armazenamento(): Armazenamento | null {
  try {
    const env = getCloudflareContext().env as unknown as Record<string, unknown>;
    return (env.COPIAS as Armazenamento | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Cópia completa para o R2. `sistema`: o Worker de madrugada (chave secreta); senão, o dono logado. */
export function fazerCopia(supabase: SupabaseClient, tipo: TipoCopia, sistema: boolean, agora = new Date()): Promise<ResultadoCopia> {
  return executarCopia(supabase, armazenamento(), tipo, sistema, agora);
}
