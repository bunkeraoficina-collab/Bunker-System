import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BotaoImprimir } from "@/components/botao-imprimir";
import { data, dataHora, placa } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { RespostaOrcamento, type ItemPublico } from "./resposta";

export const metadata: Metadata = { title: "Orçamento" };

type OSPublica = {
  numero: number;
  situacao: string;
  aberta_em: string;
  previsao: string | null;
  defeito_relatado: string | null;
  diagnostico: string | null;
  desconto: number;
  total_liquido: number;
  resposta_cliente: "aprovou" | "recusou" | null;
  respondido_em: string | null;
  cliente: string;
  placa: string;
  moto: string;
  oficina: string | null;
  itens: ItemPublico[];
};

/** Página que o cliente abre pelo link do WhatsApp para ver e aprovar o orçamento. Não precisa de login. */
export default async function PaginaOrcamento({ params }: PageProps<"/o/[token]">) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  const supabase = await criarClienteServidor();
  const { data: os } = await supabase.rpc("os_publica", { p_token: token });
  if (!os) notFound();
  const o = os as OSPublica;
  const podeResponder = !o.resposta_cliente && (o.situacao === "orcamento" || o.situacao === "aguardando_aprovacao");

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 print:bg-white">
      <div className="mx-auto max-w-xl px-4 py-8">
        <header className="flex items-center gap-3">
          <Image src="/logo.png" alt="" width={48} height={48} className="rounded" />
          <div>
            <p className="font-display text-2xl font-extrabold uppercase">{o.oficina ?? "Bunker"}</p>
            <p className="text-sm text-neutral-600">Orçamento da OS #{o.numero}</p>
          </div>
        </header>

        <section className="mt-6 rounded-lg bg-white p-4 shadow-sm">
          <p className="text-lg">Olá, {o.cliente}!</p>
          <p className="mt-1 text-neutral-700">
            <span className="rounded bg-amber-400 px-1.5 font-mono font-bold">{placa(o.placa)}</span> {o.moto}
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            Entrada {dataHora(o.aberta_em)}
            {o.previsao && ` · previsão ${data(o.previsao)}`}
          </p>
          {o.defeito_relatado && <p className="mt-3 text-sm"><b>Você relatou:</b> {o.defeito_relatado}</p>}
          {o.diagnostico && <p className="mt-1 text-sm"><b>O que encontramos:</b> {o.diagnostico}</p>}
        </section>

        {o.resposta_cliente && (
          <p className={`mt-4 rounded-md p-3 ${o.resposta_cliente === "aprovou" ? "bg-green-100 text-green-900" : "bg-red-100 text-red-900"}`}>
            {o.resposta_cliente === "aprovou" ? "Orçamento aprovado" : "Orçamento recusado"} em {dataHora(o.respondido_em)}.
          </p>
        )}

        <div className="mt-6">
          <RespostaOrcamento token={token} itens={o.itens} desconto={Number(o.desconto)} podeResponder={podeResponder} />
        </div>

        <div className="mt-8 text-center">
          <BotaoImprimir className="inline-flex items-center gap-2 text-sm text-neutral-600 underline" />
        </div>
      </div>
    </div>
  );
}
