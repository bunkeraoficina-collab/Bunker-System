import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BotaoImprimir } from "@/components/botao-imprimir";
import { data, dataHora, placa } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { dentroDoLimite, ipDoPedido } from "@/lib/seguranca/limite";
import { Avaliacao } from "./avaliacao";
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
  finalizada_em?: string | null;
  garantia_ate?: string | null;
  avaliou?: boolean;
  cliente: string;
  placa: string;
  moto: string;
  oficina: string | null;
  itens: ItemPublico[];
};

const ETAPAS = ["Orçamento", "Aprovado", "Na oficina", "Pronta", "Entregue"];
const ETAPA_DA_SITUACAO: Record<string, number> = {
  orcamento: 0, aguardando_aprovacao: 0, aprovada: 1, em_execucao: 2, aguardando_peca: 2, pronta: 3, entregue: 4,
};

/** Página que o cliente abre pelo link do WhatsApp para ver e aprovar o orçamento. Não precisa de login. */
export default async function PaginaOrcamento({ params }: PageProps<"/o/[token]">) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  // Quem tenta adivinhar links em sequência é barrado.
  if (!(await dentroDoLimite("publico", await ipDoPedido()))) notFound();
  const supabase = await criarClienteServidor();
  const { data: os } = await supabase.rpc("os_publica", { p_token: token });
  if (!os) notFound();
  const o = os as OSPublica;
  const etapaAtual = ETAPA_DA_SITUACAO[o.situacao] ?? 0;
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

        <ol className="mt-6 flex items-center gap-1" aria-label="Andamento">
          {ETAPAS.map((e, i) => {
            const feito = i <= etapaAtual;
            return (
              <li key={e} className="flex flex-1 flex-col items-center gap-1 text-center">
                <span className={`h-2 w-full rounded-full ${feito ? "bg-amber-500" : "bg-neutral-300"}`} />
                <span className={`text-[11px] leading-tight ${i === etapaAtual ? "font-bold text-neutral-900" : "text-neutral-500"}`}>{e}</span>
              </li>
            );
          })}
        </ol>
        {o.situacao === "aguardando_peca" && <p className="mt-2 text-sm text-neutral-600">Estamos esperando uma peça chegar.</p>}
        {o.situacao === "pronta" && <p className="mt-3 rounded-md bg-green-100 p-3 text-green-900">Sua moto está pronta! Pode vir buscar.</p>}
        {o.garantia_ate && <p className="mt-3 text-sm text-neutral-700">Garantia do serviço até <b>{data(o.garantia_ate)}</b>. Guarde este link.</p>}

        {o.situacao === "entregue" && (
          <section className="mt-6 rounded-lg bg-white p-4 shadow-sm print:hidden">
            {o.avaliou ? <p className="text-neutral-700">Obrigado pela avaliação!</p> : <Avaliacao token={token} />}
          </section>
        )}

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
