import { timingSafeEqual } from "node:crypto";
import { fazerCopia } from "@/lib/copias/gerar";
import { dentroDoLimite, ipDoPedido } from "@/lib/seguranca/limite";
import { criarClienteAdmin } from "@/lib/supabase/server";

/**
 * Cópia automática diária. Quem chama é o próprio Worker, no horário do Cron Trigger
 * (worker-bunker.ts), mandando a chave secreta do Supabase que ele já tem. De fora, sem
 * essa chave, a rota só responde 404.
 */
export async function POST(request: Request) {
  if (!(await dentroDoLimite("publico", `copia:${await ipDoPedido()}`))) return new Response(null, { status: 429 });

  const segredo = process.env.SUPABASE_SECRET_KEY ?? "";
  const enviado = request.headers.get("x-copia-automatica") ?? "";
  const a = Buffer.from(segredo);
  const b = Buffer.from(enviado);
  if (!segredo || a.length !== b.length || !timingSafeEqual(a, b)) return new Response(null, { status: 404 });

  const r = await fazerCopia(criarClienteAdmin(), "diaria", true);
  return Response.json(r, { status: r.ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
}
