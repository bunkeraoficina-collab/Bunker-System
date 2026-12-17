import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { FormLancamento } from "@/components/form-lancamento";
import { hojeISO } from "@/lib/dinheiro";
import { listasFinanceiro } from "@/lib/financeiro";
import { dataHora } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Lancamento } from "@/lib/tipos";
import { apagarLancamento, salvarLancamento } from "../actions";

export const metadata: Metadata = { title: "Lançamento" };

export default async function PaginaLancamento({ params }: PageProps<"/lancamentos/[id]">) {
  await exigirDono();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: l } = await supabase.from("lancamentos").select("*").eq("id", id).maybeSingle<Lancamento>();
  if (!l) notFound();
  const listas = await listasFinanceiro();

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/lancamentos" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
        <ArrowLeft size={16} aria-hidden /> Contas a pagar e receber
      </Link>
      <h1 className="titulo-pagina mt-2">Lançamento</h1>
      <p className="mt-1 text-sm text-apagado">
        Criado em {dataHora(l.criado_em)} · origem: {l.origem}
        {l.os_id && <> · <Link href={`/os/${l.os_id}`} className="text-amarelo">ver OS</Link></>}
      </p>
      <div className="cartao mt-6 p-4">
        <FormLancamento acao={salvarLancamento} {...listas} hoje={hojeISO()} lancamento={l} />
      </div>
      <div className="mt-4">
        <BotaoAcao acao={apagarLancamento} campos={{ id: l.id, voltar: "1" }} className="botao-secundario text-ferrugem">
          <Trash2 size={14} aria-hidden /> Apagar lançamento
        </BotaoAcao>
      </div>
    </div>
  );
}
