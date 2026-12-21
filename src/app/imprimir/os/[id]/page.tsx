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
export default async function ImprimirOS({ params, searchParams }: PageProps<"/imprimir/os/[id]">) {
  await usuarioAtual();
  const { id } = await params;
  const sp = await searchParams;
  // completa (padrão), sem_valor (bancada), total (só o total) ou cupom (térmica 80 mm).
  const modo = sp.modo === "sem_valor" || sp.modo === "total" || sp.modo === "cupom" || sp.modo === "termo" ? sp.modo : "completa";
  const mostraPrecos = modo === "completa" || modo === "cupom";
  const supabase = await criarClienteServidor();
  const { data: os } = await supabase.from("ordens_servico").select("*").eq("id", id).maybeSingle<OrdemServico>();
  if (!os) notFound();
  const [{ data: cliente }, { data: moto }, { data: itens }, { data: cfg }, { data: mec }] = await Promise.all([
    supabase.from("clientes").select("*").eq("id", os.cliente_id).single<Cliente>(),
    supabase.from("motos").select("*").eq("id", os.moto_id).single<Moto>(),
    supabase.from("itens_os").select("*").eq("os_id", id).order("criado_em"),
    supabase.from("configuracoes").select("chave, valor").in("chave", ["nome_oficina", "dados_oficina", "termos_os", "termo_consentimento"]),
    os.mecanico_id ? supabase.from("usuarios").select("nome").eq("id", os.mecanico_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const conf = Object.fromEntries((cfg ?? []).map((c) => [c.chave, c.valor]));
  const lista = (itens ?? []) as ItemOS[];
  const aprovados = lista.filter((i) => i.situacao === "aprovado");
  const recusados = lista.filter((i) => i.situacao === "recusado");
  const checklist = os.checklist;

  if (modo === "termo") {
    const texto =
      typeof conf.termo_consentimento === "string" && conf.termo_consentimento.trim()
        ? conf.termo_consentimento
        : "Autorizo a oficina a realizar teste de rodagem (test ride) com a minha moto, em vias públicas, pelo tempo e percurso necessários para conferir o serviço. Estou ciente de que o teste é feito por profissional habilitado, com cuidado, e de que a oficina responde pelos danos que causar por culpa sua durante o teste.";
    return (
      <div className="min-h-screen bg-white text-neutral-900">
        <div className="mx-auto max-w-2xl p-6 text-sm print:max-w-none print:p-0">
          <div className="mb-4 flex justify-end print:hidden"><BotaoImprimir className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 font-semibold" /></div>
          <p className="font-display text-3xl font-extrabold uppercase">{String(conf.nome_oficina ?? "Bunker")}</p>
          <h1 className="mt-4 text-center font-display text-2xl font-extrabold uppercase">Termo de consentimento</h1>
          <p className="mt-4">OS #{os.numero} · {placa(moto?.placa)} {[moto?.marca, moto?.modelo].filter(Boolean).join(" ")} · Cliente: {cliente?.nome}</p>
          <p className="mt-4 whitespace-pre-line text-base leading-relaxed">{texto}</p>
          <p className="mt-8">Data: ____/____/________</p>
          <div className="mt-16 grid grid-cols-2 gap-10 text-center text-xs">
            <div className="border-t border-neutral-900 pt-1">{cliente?.nome}</div>
            <div className="border-t border-neutral-900 pt-1">{String(conf.nome_oficina ?? "Bunker")}</div>
          </div>
        </div>
      </div>
    );
  }

  if (modo === "cupom") {
    return (
      <div className="min-h-screen bg-white font-mono text-neutral-900">
        <style>{`@page { size: 80mm auto; margin: 3mm; }`}</style>
        <div className="mx-auto w-[302px] p-2 text-[11px] leading-tight print:w-full print:p-0">
          <div className="mb-2 flex justify-end print:hidden">
            <BotaoImprimir className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 font-sans font-semibold" />
          </div>
          <p className="text-center text-sm font-bold uppercase">{String(conf.nome_oficina ?? "Bunker")}</p>
          {typeof conf.dados_oficina === "string" && <p className="whitespace-pre-line text-center">{conf.dados_oficina}</p>}
          <p className="my-2 border-y border-dashed border-neutral-900 py-1 text-center font-bold">COMPROVANTE DE ENTREGA</p>
          <p>OS #{os.numero} · {SITUACOES[os.situacao].rotulo}</p>
          <p>Entrada {dataHora(os.aberta_em)}</p>
          {os.finalizada_em && <p>Saída {dataHora(os.finalizada_em)}</p>}
          <p className="mt-1">Cliente: {cliente?.nome}</p>
          {cliente?.telefone && <p>Tel.: {cliente.telefone}</p>}
          <p>Moto: {placa(moto?.placa)} {[moto?.marca, moto?.modelo, moto?.ano].filter(Boolean).join(" ")}</p>
          {os.km_entrada !== null && <p>Km entrada {os.km_entrada.toLocaleString("pt-BR")}{os.km_saida != null ? ` · saída ${os.km_saida.toLocaleString("pt-BR")}` : ""}</p>}
          <div className="mt-2 border-t border-dashed border-neutral-900 pt-1">
            {aprovados.map((i) => (
              <div key={i.id} className="mb-1">
                <p>{i.descricao}</p>
                <p className="flex justify-between"><span>{numeroCampo(i.quantidade)} x {moeda(i.valor_unitario)}</span><span>{moeda(i.quantidade * i.valor_unitario)}</span></p>
              </div>
            ))}
          </div>
          <div className="border-t border-dashed border-neutral-900 pt-1">
            <p className="flex justify-between"><span>Subtotal</span><span>{moeda(os.total_bruto)}</span></p>
            {Number(os.desconto) > 0 && <p className="flex justify-between"><span>Desconto</span><span>-{moeda(os.desconto)}</span></p>}
            <p className="flex justify-between text-sm font-bold"><span>TOTAL</span><span>{moeda(os.total_liquido)}</span></p>
          </div>
          {os.observacoes && <p className="mt-2">Obs.: {os.observacoes}</p>}
          <div className="mt-8 border-t border-neutral-900 pt-1 text-center">Cliente</div>
          <div className="mt-6 border-t border-neutral-900 pt-1 text-center">{String(conf.nome_oficina ?? "Bunker")}</div>
          <p className="mt-3 text-center text-[10px]">{typeof conf.termos_os === "string" ? conf.termos_os : ""}</p>
        </div>
      </div>
    );
  }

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
            {modo === "sem_valor" && <p className="text-xs font-bold uppercase">Folha da bancada</p>}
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
            {os.km_saida != null && <p>Km na saída {os.km_saida.toLocaleString("pt-BR")}</p>}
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
              {mostraPrecos && <th className="py-1 text-right">Valor un.</th>}
              {mostraPrecos && <th className="py-1 text-right">Total</th>}
            </tr>
          </thead>
          <tbody>
            {aprovados.map((i) => (
              <tr key={i.id} className="border-b border-neutral-200">
                <td className="py-1">{i.descricao} <span className="text-xs text-neutral-500">({i.tipo === "peca" ? "peça" : "serviço"})</span></td>
                <td className="py-1 text-right font-mono">{numeroCampo(i.quantidade)}</td>
                {mostraPrecos && <td className="py-1 text-right font-mono">{moeda(i.valor_unitario)}</td>}
                {mostraPrecos && <td className="py-1 text-right font-mono">{moeda(i.quantidade * i.valor_unitario)}</td>}
              </tr>
            ))}
          </tbody>
          {modo !== "sem_valor" && (
          <tfoot className="font-mono">
            <tr><td colSpan={mostraPrecos ? 3 : 1} className="pt-2 text-right">Subtotal</td><td className="pt-2 text-right">{moeda(os.total_bruto)}</td></tr>
            {Number(os.desconto) > 0 && <tr><td colSpan={mostraPrecos ? 3 : 1} className="text-right">Desconto</td><td className="text-right">-{moeda(os.desconto)}</td></tr>}
            <tr className="text-base font-bold"><td colSpan={mostraPrecos ? 3 : 1} className="text-right font-sans">Total</td><td className="text-right">{moeda(os.total_liquido)}</td></tr>
          </tfoot>
          )}
        </table>

        {modo === "sem_valor" && (
          <section className="mt-4 space-y-3">
            {os.observacao_interna && <p className="text-xs"><b>Observação interna:</b> {os.observacao_interna}</p>}
            <div className="h-24 rounded border border-neutral-400 p-2 text-xs text-neutral-500">Diagnóstico técnico</div>
            <div className="h-24 rounded border border-neutral-400 p-2 text-xs text-neutral-500">Serviços executados</div>
          </section>
        )}

        {modo !== "sem_valor" && recusados.length > 0 && (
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
