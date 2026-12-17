import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BotaoImprimir } from "@/components/botao-imprimir";
import { checklistVazio, ESTADOS_CHECKLIST } from "@/lib/checklist";
import { data, dataHora, moeda, numeroCampo, placa, SITUACOES } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Cliente, ItemOS, Moto, OrdemServico } from "@/lib/tipos";

export const metadata: Metadata = { title: "Imprimir OS" };

/** Folha da OS para imprimir ou salvar em PDF (orçamento, entrada ou entrega). */
export default async function ImprimirOS({ params }: PageProps<"/imprimir/os/[id]">) {
  await usuarioAtual();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: os } = await supabase.from("ordens_servico").select("*").eq("id", id).maybeSingle<OrdemServico>();
  if (!os) notFound();
  const [{ data: cliente }, { data: moto }, { data: itens }, { data: cfg }, { data: mec }] = await Promise.all([
    supabase.from("clientes").select("*").eq("id", os.cliente_id).single<Cliente>(),
    supabase.from("motos").select("*").eq("id", os.moto_id).single<Moto>(),
    supabase.from("itens_os").select("*").eq("os_id", id).order("criado_em"),
    supabase.from("configuracoes").select("chave, valor").in("chave", ["nome_oficina", "dados_oficina", "termos_os"]),
    os.mecanico_id ? supabase.from("usuarios").select("nome").eq("id", os.mecanico_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const conf = Object.fromEntries((cfg ?? []).map((c) => [c.chave, c.valor]));
  const lista = (itens ?? []) as ItemOS[];
  const aprovados = lista.filter((i) => i.situacao === "aprovado");
  const recusados = lista.filter((i) => i.situacao === "recusado");
  const checklist = os.checklist;

  return (
    <div className="min-h-screen bg-white text-neutral-900">
      <div className="mx-auto max-w-3xl p-6 text-sm print:max-w-none print:p-0">
        <div className="mb-4 flex justify-end gap-2 print:hidden">
          <BotaoImprimir className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 font-semibold" />
        </div>

        <header className="flex items-start justify-between border-b-2 border-neutral-900 pb-3">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="" width={56} height={56} />
            <div>
              <p className="font-display text-3xl font-extrabold uppercase leading-none">{String(conf.nome_oficina ?? "Bunker")}</p>
              {typeof conf.dados_oficina === "string" && <p className="mt-1 whitespace-pre-line text-xs text-neutral-600">{conf.dados_oficina}</p>}
            </div>
          </div>
          <div className="text-right">
            <p className="font-display text-2xl font-extrabold">OS #{os.numero}</p>
            <p className="text-xs uppercase">{SITUACOES[os.situacao].rotulo}</p>
            <p className="text-xs text-neutral-600">Entrada {dataHora(os.aberta_em)}</p>
            {os.previsao && <p className="text-xs text-neutral-600">Previsão {data(os.previsao)}</p>}
          </div>
        </header>

        <section className="grid grid-cols-2 gap-4 border-b border-neutral-300 py-3">
          <div>
            <p className="text-xs font-bold uppercase text-neutral-500">Cliente</p>
            <p className="font-semibold">{cliente?.nome}</p>
            {cliente?.telefone && <p>{cliente.telefone}</p>}
            {cliente?.cpf_cnpj && <p>CPF/CNPJ {cliente.cpf_cnpj}</p>}
            {cliente?.endereco && <p>{cliente.endereco}</p>}
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-neutral-500">Moto</p>
            <p className="font-semibold">{placa(moto?.placa)} · {[moto?.marca, moto?.modelo, moto?.ano].filter(Boolean).join(" ")}</p>
            {moto?.cor && <p>Cor {moto.cor}</p>}
            {os.km_entrada !== null && <p>Km na entrada {os.km_entrada.toLocaleString("pt-BR")}</p>}
            {mec && <p>Mecânico {mec.nome}</p>}
          </div>
        </section>

        {(os.defeito_relatado || os.diagnostico) && (
          <section className="border-b border-neutral-300 py-3">
            {os.defeito_relatado && <p><b>Defeito relatado:</b> {os.defeito_relatado}</p>}
            {os.diagnostico && <p className="mt-1"><b>Diagnóstico:</b> {os.diagnostico}</p>}
          </section>
        )}

        <table className="mt-3 w-full">
          <thead>
            <tr className="border-b border-neutral-900 text-left text-xs uppercase">
              <th className="py-1">Item</th>
              <th className="py-1 text-right">Qtd.</th>
              <th className="py-1 text-right">Valor un.</th>
              <th className="py-1 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {aprovados.map((i) => (
              <tr key={i.id} className="border-b border-neutral-200">
                <td className="py-1">{i.descricao} <span className="text-xs text-neutral-500">({i.tipo === "peca" ? "peça" : "serviço"})</span></td>
                <td className="py-1 text-right font-mono">{numeroCampo(i.quantidade)}</td>
                <td className="py-1 text-right font-mono">{moeda(i.valor_unitario)}</td>
                <td className="py-1 text-right font-mono">{moeda(i.quantidade * i.valor_unitario)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="font-mono">
            <tr><td colSpan={3} className="pt-2 text-right">Subtotal</td><td className="pt-2 text-right">{moeda(os.total_bruto)}</td></tr>
            {Number(os.desconto) > 0 && <tr><td colSpan={3} className="text-right">Desconto</td><td className="text-right">-{moeda(os.desconto)}</td></tr>}
            <tr className="text-base font-bold"><td colSpan={3} className="text-right font-sans">Total</td><td className="text-right">{moeda(os.total_liquido)}</td></tr>
          </tfoot>
        </table>

        {recusados.length > 0 && (
          <p className="mt-3 text-xs text-neutral-600">
            <b>Não aprovados pelo cliente:</b> {recusados.map((i) => `${i.descricao} (${moeda(i.quantidade * i.valor_unitario)})`).join("; ")}
          </p>
        )}

        {!checklistVazio(checklist) && checklist && (
          <section className="mt-4 border-t border-neutral-300 pt-3">
            <p className="text-xs font-bold uppercase text-neutral-500">Checklist de entrada</p>
            <div className="mt-1 grid grid-cols-2 gap-x-6 text-xs">
              {Object.entries(checklist.itens ?? {}).map(([k, v]) => (
                <p key={k} className="flex justify-between border-b border-neutral-100 py-0.5">
                  <span>{k}</span>
                  <span className={v === "avaria" ? "font-bold text-red-700" : ""}>{ESTADOS_CHECKLIST[v]}</span>
                </p>
              ))}
            </div>
            {checklist.combustivel && <p className="mt-1 text-xs">Combustível: {checklist.combustivel}</p>}
            {checklist.observacao && <p className="mt-1 text-xs">Obs.: {checklist.observacao}</p>}
          </section>
        )}

        {os.observacoes && <p className="mt-4 text-xs"><b>Observações:</b> {os.observacoes}</p>}
        {os.resposta_cliente && (
          <p className="mt-2 text-xs text-neutral-600">
            Orçamento {os.resposta_cliente === "aprovou" ? "aprovado" : "recusado"} pelo cliente pelo link em {dataHora(os.respondido_em)}
            {os.respondido_por && ` (${os.respondido_por})`}.
          </p>
        )}

        <p className="mt-6 text-[11px] text-neutral-500">
          {typeof conf.termos_os === "string" ? conf.termos_os : "Serviços com garantia conforme o Código de Defesa do Consumidor."}
        </p>

        <div className="mt-12 grid grid-cols-2 gap-10 text-center text-xs">
          <div className="border-t border-neutral-900 pt-1">Cliente</div>
          <div className="border-t border-neutral-900 pt-1">{String(conf.nome_oficina ?? "Bunker")}</div>
        </div>
      </div>
    </div>
  );
}
