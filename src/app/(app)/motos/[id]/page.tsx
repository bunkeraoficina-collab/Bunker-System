import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { SeloSituacao } from "@/components/selo-situacao";
import { data, moeda, numeroCampo, placa } from "@/lib/formato";
import { hojeISO } from "@/lib/dinheiro";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Moto, OrdemServico, SituacaoOS } from "@/lib/tipos";

export const metadata: Metadata = { title: "Histórico da moto" };

type OSComItens = OrdemServico & { garantia_dias: number | null; itens_os: { descricao: string; tipo: string; quantidade: number; situacao: string }[] };

const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Tudo que já foi feito na moto: OS, peças trocadas, km e garantias. */
export default async function HistoricoMoto({ params }: PageProps<"/motos/[id]">) {
  await usuarioAtual();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: moto } = await supabase.from("motos").select("*, clientes(id, nome, telefone)").eq("id", id).maybeSingle<Moto & { clientes: { id: string; nome: string; telefone: string | null } }>();
  if (!moto) notFound();
  const [{ data: oss }, { data: lembretes }] = await Promise.all([
    supabase.from("ordens_servico").select("*, itens_os(descricao, tipo, quantidade, situacao)").eq("moto_id", id).order("aberta_em", { ascending: false }),
    supabase.from("lembretes").select("*").eq("moto_id", id).eq("situacao", "pendente").order("data"),
  ]);
  const lista = (oss ?? []) as OSComItens[];
  const hoje = hojeISO();
  const gasto = lista.filter((o) => o.situacao === "entregue").reduce((s, o) => s + Number(o.total_liquido), 0);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href={`/clientes/${moto.clientes.id}`} className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
        <ArrowLeft size={16} aria-hidden /> {moto.clientes.nome}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="titulo-pagina">{[moto.marca, moto.modelo].filter(Boolean).join(" ")}</h1>
        <span className="rounded bg-amarelo px-2 font-mono text-lg font-bold text-fundo">{placa(moto.placa)}</span>
      </div>
      <p className="mt-2 text-sm text-apagado">
        {[moto.ano && `Ano ${moto.ano}`, moto.cor, moto.km_atual !== null && `${Number(moto.km_atual).toLocaleString("pt-BR")} km`, moto.chassi && `Chassi ${moto.chassi}`].filter(Boolean).join(" · ")}
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="cartao p-4"><p className="rotulo">Passagens</p><p className="font-mono text-xl text-papel">{lista.length}</p></div>
        <div className="cartao p-4"><p className="rotulo">Total gasto</p><p className="font-mono text-xl text-papel">{moeda(gasto)}</p></div>
        <div className="cartao p-4">
          <p className="rotulo">Próxima revisão</p>
          <p className="font-mono text-xl text-papel">{lembretes?.find((l) => l.tipo === "revisao") ? data(lembretes.find((l) => l.tipo === "revisao")!.data) : "—"}</p>
        </div>
      </div>

      <Link href={`/os/nova?cliente=${moto.cliente_id}&moto=${moto.id}`} className="botao mt-4">Nova OS para esta moto</Link>

      <ol className="mt-8 space-y-4 border-l-2 border-borda pl-5">
        {lista.length === 0 && <li className="text-apagado">Nenhuma OS ainda.</li>}
        {lista.map((o) => {
          const garantiaAte = o.finalizada_em && o.garantia_dias !== null ? somarDias(o.finalizada_em.slice(0, 10), o.garantia_dias) : null;
          const naGarantia = garantiaAte !== null && garantiaAte >= hoje;
          return (
            <li key={o.id} className="relative">
              <span className="absolute -left-[27px] top-2 size-3 rounded-full bg-amarelo" aria-hidden />
              <Link href={`/os/${o.id}`} className="cartao block p-4 hover:border-aco">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-amarelo">OS #{o.numero}</span>
                  <SeloSituacao situacao={o.situacao as SituacaoOS} />
                  <span className="text-sm text-apagado">{data(o.aberta_em)}</span>
                  {o.km_entrada !== null && <span className="text-sm text-apagado">{Number(o.km_entrada).toLocaleString("pt-BR")} km</span>}
                  {naGarantia && <span className="flex items-center gap-1 text-xs text-verde"><ShieldCheck size={14} aria-hidden /> garantia até {data(garantiaAte)}</span>}
                  <span className="ml-auto font-mono">{moeda(o.total_liquido)}</span>
                </div>
                {o.defeito_relatado && <p className="mt-2 text-sm text-texto">{o.defeito_relatado}</p>}
                <p className="mt-2 text-sm text-apagado">
                  {o.itens_os.filter((i) => i.situacao === "aprovado").map((i) => `${i.descricao}${Number(i.quantidade) !== 1 ? ` (${numeroCampo(i.quantidade)})` : ""}`).join(" · ")}
                </p>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
