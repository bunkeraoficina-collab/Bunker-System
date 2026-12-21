/**
 * Ponto de entrada do Worker na Cloudflare: o site (gerado pelo OpenNext) e, além dele, o
 * horário agendado (Cron Trigger em wrangler.jsonc) que faz a cópia de segurança diária.
 *
 * O agendamento só chama a rota /api/copia-automatica do próprio site, por dentro (sem
 * passar pela internet), com a chave secreta do Supabase que o Worker já tem.
 */
// @ts-expect-error gerado no build (opennextjs-cloudflare build)
import { default as site } from "./.open-next/worker.js";

type Env = { SUPABASE_SECRET_KEY?: string };
type Contexto = { waitUntil(p: Promise<unknown>): void };

const worker = {
  fetch: site.fetch,

  async scheduled(_evento: unknown, env: Env, ctx: Contexto) {
    const pedido = new Request("https://bunker-the-system.bunkeraoficina.workers.dev/api/copia-automatica", {
      method: "POST",
      headers: { "x-copia-automatica": env.SUPABASE_SECRET_KEY ?? "", "cf-connecting-ip": "cron" },
    });
    ctx.waitUntil(
      site.fetch(pedido, env, ctx).then(async (r: Response) => {
        if (!r.ok) console.error("Cópia automática falhou", r.status, await r.text());
      }),
    );
  },
};

export default worker;
