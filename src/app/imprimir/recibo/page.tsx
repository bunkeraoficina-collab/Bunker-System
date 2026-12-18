import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { BotaoImprimir } from "@/components/botao-imprimir";
import { moeda } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Recibo" };

const so = (v: string | string[] | undefined, max = 300) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").slice(0, max).trim() : "");

/** Recibo avulso para imprimir. Só mostra o que veio na própria URL. */
export default async function ImprimirRecibo({ searchParams }: PageProps<"/imprimir/recibo">) {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  const sp = await searchParams;
  const valor = Number(so(sp.valor, 20).replace(/\./g, "").replace(",", "."));
  if (!so(sp.pagador, 120) || !Number.isFinite(valor) || valor <= 0) redirect("/recibo");
  const supabase = await criarClienteServidor();
  const { data: cfg } = await supabase.from("configuracoes").select("chave, valor").in("chave", ["nome_oficina", "dados_oficina"]);
  const conf = Object.fromEntries((cfg ?? []).map((c) => [c.chave, c.valor]));
  const [a, m, d] = so(sp.data, 10).split("-");
  const dataBr = a && m && d ? `${d}/${m}/${a}` : "";

  return (
    <div className="min-h-screen bg-white text-neutral-900">
      <div className="mx-auto max-w-2xl p-6 text-sm print:max-w-none print:p-0">
        <div className="mb-4 flex justify-end print:hidden"><BotaoImprimir className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 font-semibold" /></div>
        <header className="flex items-center gap-3 border-b-2 border-neutral-900 pb-3">
          <Image src="/logo.png" alt="" width={56} height={56} />
          <div>
            <p className="font-display text-3xl font-extrabold uppercase leading-none">{String(conf.nome_oficina ?? "Bunker")}</p>
            {typeof conf.dados_oficina === "string" && <p className="mt-1 whitespace-pre-line text-xs text-neutral-600">{conf.dados_oficina}</p>}
          </div>
        </header>
        <h1 className="mt-6 text-center font-display text-3xl font-extrabold uppercase">Recibo</h1>
        <p className="mt-2 text-center font-mono text-2xl">{moeda(valor)}</p>
        <p className="mt-6 text-base leading-relaxed">
          Recebemos de <b>{so(sp.pagador, 120)}</b> a quantia de <b>{moeda(valor)}</b>
          {so(sp.forma, 60) && <> em <b>{so(sp.forma, 60)}</b></>}
          {so(sp.referente, 300) && <>, referente a {so(sp.referente, 300)}</>}.
        </p>
        <p className="mt-8">{so(sp.cidade, 80)}{so(sp.cidade, 80) && dataBr ? ", " : ""}{dataBr}</p>
        <div className="mt-16 w-72 border-t border-neutral-900 pt-1 text-center text-xs">{String(conf.nome_oficina ?? "Bunker")}</div>
      </div>
    </div>
  );
}
