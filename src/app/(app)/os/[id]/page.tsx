import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, MessageCircle, Printer, ShieldCheck, Trash2, Undo2, X } from "lucide-react";
import { BotaoCopiar } from "@/components/botao-copiar";
import { BotaoAcao } from "@/components/botao-acao";
import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { FormRecebimento } from "@/components/form-recebimento";
import { CamposItemNovo } from "@/components/item-novo";
import { ESTADOS_CHECKLIST, itensDoChecklist, NIVEIS_COMBUSTIVEL } from "@/lib/checklist";
import { FORMAS } from "@/lib/dinheiro";
import { enderecoSite } from "@/lib/endereco";
import { SeloSituacao } from "@/components/selo-situacao";
import { listarMecanicos } from "@/lib/equipe";
import { data, dataHora, diasDesde, moeda, numeroCampo, ORDEM_SITUACOES, placa, SITUACOES } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Cliente, Conta, ItemOS, Lancamento, MaquinaCartao, Moto, OrdemServico } from "@/lib/tipos";
import { AvisoWhatsApp } from "@/components/aviso-whatsapp";
import { linkWhatsApp } from "@/lib/whatsapp";
import { configWhatsApp, montarAvisoPronta } from "@/lib/whatsapp/aviso";
import { cicloDaOS, clienteAvisado, estadoAviso } from "@/lib/regras";
import { estornarRecebimento, receberOS } from "../../caixa/actions";
import { aplicarKit } from "../../kits/actions";
import { adicionarItem, alternarItem, mudarSituacao, removerItem, retornoGarantia, salvarChecklist, salvarOS } from "../actions";

export async function generateMetadata({ params }: PageProps<"/os/[id]">): Promise<Metadata> {
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: os } = await supabase.from("ordens_servico").select("numero").eq("id", id).maybeSingle();
  return { title: os ? `OS #${os.numero}` : "OS" };
}

export default async function PaginaOS({ params }: PageProps<"/os/[id]">) {
  const u = await usuarioAtual();
  const balcao = u.perfil !== "mecanico";
  const { id } = await params;
  const supabase = await criarClienteServidor();

  const { data: os } = await supabase.from("ordens_servico").select("*").eq("id", id).maybeSingle<OrdemServico>();
  if (!os) notFound();

  const [{ data: cliente }, { data: moto }, { data: itens }, { data: pecas }, { data: servicos }, mecanicos, { data: pagos }, { data: contas }, { data: maquinas }, { data: cfg }, site] =
    await Promise.all([
      supabase.from("clientes").select("*").eq("id", os.cliente_id).single<Cliente>(),
      supabase.from("motos").select("*").eq("id", os.moto_id).single<Moto>(),
      supabase.from("itens_os").select("*").eq("os_id", id).order("criado_em"),
      supabase.from("produtos").select("id, descricao, preco_venda").eq("ativo", true).order("descricao").limit(500),
      supabase.from("servicos").select("id, descricao, preco").eq("ativo", true).order("descricao").limit(500),
      listarMecanicos(),
      balcao
        ? supabase.from("lancamentos").select("*").eq("os_id", id).order("criado_em")
        : Promise.resolve({ data: [] }),
      balcao ? supabase.from("contas").select("*").eq("ativo", true).order("nome") : Promise.resolve({ data: [] }),
      balcao ? supabase.from("maquinas_cartao").select("*").eq("ativo", true).order("nome") : Promise.resolve({ data: [] }),
      supabase.from("configuracoes").select("chave, valor").in("chave", ["checklist_entrada_ativo", "checklist_itens"]),
      enderecoSite(),
    ]);
  const { data: kits } = await supabase.from("kits").select("id, nome, modelos").eq("ativo", true).order("nome");
  const modelo = (moto?.modelo ?? "").toLowerCase();
  const kitsOrdenados = (kits ?? []).sort((a, b) => Number(Boolean(b.modelos?.toLowerCase().includes(modelo) && modelo)) - Number(Boolean(a.modelos?.toLowerCase().includes(modelo) && modelo)));
  const conf = Object.fromEntries((cfg ?? []).map((c) => [c.chave, c.valor]));
  const mostrarChecklist = conf.checklist_entrada_ativo === true || Boolean(os.checklist);
  const itensChecklist = itensDoChecklist(conf.checklist_itens);
  const linkAprovacao = `${site}/o/${os.token_publico}`;
  const garantiaAte =
    os.finalizada_em && os.garantia_dias != null
      ? new Date(new Date(os.finalizada_em).getTime() + os.garantia_dias * 86_400_000).toISOString().slice(0, 10)
      : null;
  const { data: origem } = os.garantia_de
    ? await supabase.from("ordens_servico").select("id, numero").eq("id", os.garantia_de).maybeSingle()
    : { data: null };
  // Aviso "moto pronta" no WhatsApp: mensagem do modelo em Configurações e histórico de avisos.
  const podeAvisar = os.situacao === "pronta" || os.situacao === "entregue";
  const cfgZap = await configWhatsApp(supabase);
  const [aviso, { data: avisosBrutos }] = await Promise.all([
    podeAvisar ? montarAvisoPronta(supabase, os.id, cfgZap) : Promise.resolve(null),
    supabase
      .from("avisos_whatsapp")
      .select("id, meio, situacao, telefone, erro, ciclo, criado_em, usuarios(nome)")
      .eq("os_id", os.id)
      .order("criado_em", { ascending: false })
      .limit(20),
  ]);
  const avisos = (avisosBrutos ?? []).map((a) => ({
    ...a,
    quem: (Array.isArray(a.usuarios) ? a.usuarios[0] : a.usuarios)?.nome as string | undefined,
  }));
  // Só vale o aviso do ciclo atual (desde que a moto ficou pronta desta vez). Mesmo critério do quadro.
  const ciclo = cicloDaOS(os);
  const estadoZap = estadoAviso(avisos, ciclo);
  const jaAvisado = clienteAvisado(estadoZap);
  const doCicloAtual = (c: string | null) => Boolean(c) && Date.parse(c!) === Date.parse(ciclo);
  const apiZap = cfgZap.apiLigada && cfgZap.apiConfigurada;
  const botaoAviso = aviso && (
    <AvisoWhatsApp
      osId={os.id}
      link={aviso.ok ? aviso.link : null}
      erroTelefone={aviso.ok ? undefined : aviso.erro}
      telefone={aviso.ok ? aviso.telefoneFormatado : undefined}
      celular={aviso.ok ? aviso.celular : undefined}
      mensagem={aviso.ok ? aviso.mensagem : undefined}
      api={apiZap}
      destaque={os.situacao === "pronta" && !jaAvisado}
      estado={estadoZap}
      dono={u.perfil === "dono"}
    />
  );
  // Saldo calculado no banco (saldo_os): só recebimentos pagos e não estornados, em centavos exatos.
  const movimentos = (pagos ?? []) as Lancamento[];
  const recebimentos = movimentos.filter((l) => l.tipo === "entrada");
  const estornoDe = new Map(movimentos.filter((l) => l.estorno_de).map((l) => [l.estorno_de!, l]));
  const { data: saldoOS, error: erroSaldo } = balcao
    ? await supabase.rpc("saldo_os", { p_os: id }).single<{ abatido: number; saldo: number; credito: number; saldo_centavos: number }>()
    : { data: null, error: null };
  const recebido = Number(saldoOS?.abatido ?? 0);
  const falta = Number(saldoOS?.saldo_centavos ?? 0) / 100;
  const credito = Number(saldoOS?.credito ?? 0);
  const lista = (itens ?? []) as ItemOS[];
  // Só o dono enxerga custo: avisa se algum item sai por menos do que a peça custou.
  const { data: custos } =
    u.perfil === "dono" ? await supabase.from("produtos").select("id, custo, descricao").in("id", lista.map((i) => i.produto_id).filter((x): x is string => Boolean(x))) : { data: [] };
  const custoDe = new Map((custos ?? []).map((c) => [c.id, Number(c.custo)]));
  const abaixoDoCusto = lista.filter((i) => i.situacao === "aprovado" && i.produto_id && Number(i.valor_unitario) < (custoDe.get(i.produto_id) ?? 0));
  const nomeMecanico = Object.fromEntries(mecanicos.map((m) => [m.id, m.nome]));
  const fechada = os.situacao === "entregue" || os.situacao === "cancelada";

  const aprovados = lista.filter((i) => i.situacao === "aprovado");
  const mensagem = [
    `Olá, ${cliente?.nome?.split(" ")[0]}! Aqui é da Bunker.`,
    `Orçamento da OS #${os.numero} — ${placa(moto?.placa)} ${moto?.modelo ?? ""}`,
    "",
    ...aprovados.map((i) => `• ${i.descricao}${Number(i.quantidade) !== 1 ? ` (${numeroCampo(i.quantidade)}x)` : ""}: ${moeda(i.quantidade * i.valor_unitario)}`),
    ...(Number(os.desconto) > 0 ? [`Desconto: -${moeda(os.desconto)}`] : []),
    `*Total: ${moeda(os.total_liquido)}*`,
    "",
    `Para aprovar (pode desmarcar o que não quiser): ${linkAprovacao}`,
  ].join("\n");
  const whatsapp = linkWhatsApp(cliente?.telefone, mensagem);

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/quadro" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
        <ArrowLeft size={16} aria-hidden /> Quadro da oficina
      </Link>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="titulo-pagina">OS #{os.numero}</h1>
        <SeloSituacao situacao={os.situacao} />
        {!fechada && <span className="font-mono text-sm text-apagado">{diasDesde(os.aberta_em)} dia(s) na oficina</span>}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <Link href={`/clientes/${os.cliente_id}`} className="text-papel hover:text-amarelo">
          {cliente?.nome} {cliente?.telefone && <span className="font-mono text-apagado">· {cliente.telefone}</span>}
        </Link>
        <span>
          <span className="rounded bg-amarelo px-1.5 font-mono font-bold text-fundo">{placa(moto?.placa)}</span>{" "}
          {[moto?.marca, moto?.modelo, moto?.ano].filter(Boolean).join(" ")}
        </span>
        <span className="text-apagado">Aberta em {dataHora(os.aberta_em)}</span>
        {os.previsao && <span className="text-apagado">Previsão {data(os.previsao)}</span>}
        {os.finalizada_em && <span className="text-apagado">Entregue em {dataHora(os.finalizada_em)}</span>}
      </div>

      {abaixoDoCusto.length > 0 && (
        <p className="mt-4 rounded-md border border-ferrugem/60 bg-ferrugem/10 p-3 text-sm text-papel" role="alert">
          Atenção: {abaixoDoCusto.map((i) => i.descricao).join(", ")} {abaixoDoCusto.length === 1 ? "está" : "estão"} saindo por menos do que custou.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <a href={`/imprimir/os/${os.id}`} target="_blank" rel="noreferrer" className="botao-secundario">
          <Printer size={16} aria-hidden /> Imprimir / PDF
        </a>
        <a href={`/imprimir/os/${os.id}?modo=sem_valor`} target="_blank" rel="noreferrer" className="botao-secundario">
          Folha da bancada
        </a>
        <a href={`/imprimir/os/${os.id}?modo=total`} target="_blank" rel="noreferrer" className="botao-secundario">
          Só o total
        </a>
        <a href={`/imprimir/os/${os.id}?modo=cupom`} target="_blank" rel="noreferrer" className="botao-secundario">
          Cupom 80 mm
        </a>
        <a href={`/imprimir/os/${os.id}?modo=termo`} target="_blank" rel="noreferrer" className="botao-secundario">
          Termo de consentimento
        </a>
        <BotaoCopiar valor={linkAprovacao} texto="Copiar link do cliente" />
        {os.situacao === "entregue" && (
          <FormAcao acao={retornoGarantia} botao="Retorno em garantia" enviando="Abrindo..." botaoClasse="botao-secundario">
            <input type="hidden" name="id" value={os.id} />
          </FormAcao>
        )}
      </div>

      {podeAvisar && (
        <section
          id="avisar"
          className={`mt-4 rounded-lg border p-4 ${os.situacao === "pronta" && !jaAvisado ? "border-verde/60 bg-verde/10" : "border-borda"}`}
        >
          <p className="mb-2 font-medium text-papel">
            {os.situacao === "pronta" && !jaAvisado
              ? "A moto está pronta. Avise o cliente no WhatsApp:"
              : "Aviso de moto pronta no WhatsApp"}
          </p>
          {botaoAviso}
          {avisos.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {avisos.map((a) => (
                <li key={a.id} className={a.situacao === "erro" || a.situacao === "incerto" ? "text-ferrugem" : "text-apagado"}>
                  {dataHora(a.criado_em)} ·{" "}
                  {a.situacao === "enviado"
                    ? "aceito pela API do WhatsApp (entrega não confirmada)"
                    : a.situacao === "confirmado"
                      ? "envio confirmado por quem abriu o WhatsApp"
                      : a.situacao === "aberto"
                        ? "WhatsApp aberto (sem confirmação de envio)"
                        : a.situacao === "reservado" || a.situacao === "incerto"
                          ? `API sem confirmação${a.erro ? `: ${a.erro}` : ""}`
                          : `falhou: ${a.erro ?? "erro desconhecido"}`}
                  {a.quem && ` · ${a.quem}`}
                  {!doCicloAtual(a.ciclo) && " · retirada anterior"}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {(garantiaAte || origem) && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-verde">
          <ShieldCheck size={16} aria-hidden />
          {garantiaAte && <>Garantia até {data(garantiaAte)}{garantiaAte < new Date().toISOString().slice(0, 10) ? " (vencida)" : ""}.</>}
          {origem && <>Retorno em garantia da <Link href={`/os/${origem.id}`} className="underline">OS #{origem.numero}</Link>.</>}
        </p>
      )}

      {os.resposta_cliente && (
        <p className={`mt-4 rounded-md px-4 py-3 text-sm ${os.resposta_cliente === "aprovou" ? "bg-verde/15 text-verde" : "bg-ferrugem/15 text-ferrugem"}`}>
          Cliente {os.resposta_cliente === "aprovou" ? "aprovou" : "recusou"} o orçamento pelo link em {dataHora(os.respondido_em)}
          {os.respondido_por && ` (assinou como ${os.respondido_por})`}.
        </p>
      )}

      {/* Situação */}
      <section className="cartao mt-6 p-4">
        <p className="rotulo">Mudar situação</p>
        <div className="flex flex-wrap gap-2">
          {ORDEM_SITUACOES.map((s) => (
            <BotaoAcao
              key={s}
              acao={mudarSituacao}
              campos={{ id: os.id, situacao: s }}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                s === os.situacao ? `${SITUACOES[s].cor} ring-2 ring-papel/50` : "bg-parede text-texto hover:text-papel"
              }`}
            >
              {SITUACOES[s].rotulo}
            </BotaoAcao>
          ))}
        </div>
      </section>

      {/* Itens */}
      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="font-display text-xl font-bold uppercase tracking-wide text-papel">Peças e serviços</h2>
          {whatsapp && aprovados.length > 0 && (
            <a href={whatsapp} target="_blank" rel="noreferrer" className="botao-secundario ml-auto">
              <MessageCircle size={16} aria-hidden /> Mandar orçamento no WhatsApp
            </a>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border border-borda bg-painel">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Mecânico</th>
                <th className="px-3 py-2 text-right">Qtd.</th>
                <th className="px-3 py-2 text-right">Valor un.</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Cliente</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {lista.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-4 text-apagado">Nenhum item ainda. Adicione abaixo.</td></tr>
              )}
              {lista.map((i) => {
                const recusado = i.situacao === "recusado";
                return (
                  <tr key={i.id} className={recusado ? "text-apagado" : "text-papel"}>
                    <td className="px-3 py-2">
                      <span className="mr-2 rounded bg-aco px-1.5 py-0.5 font-mono text-[10px] uppercase text-apagado">
                        {i.tipo === "peca" ? "peça" : "serviço"}
                      </span>
                      <span className={recusado ? "line-through" : ""}>{i.descricao}</span>
                    </td>
                    <td className="px-3 py-2 text-apagado">{i.mecanico_id ? nomeMecanico[i.mecanico_id] : ""}</td>
                    <td className="px-3 py-2 text-right font-mono">{numeroCampo(i.quantidade)}</td>
                    <td className="px-3 py-2 text-right font-mono">{moeda(i.valor_unitario)}</td>
                    <td className="px-3 py-2 text-right font-mono">{moeda(i.quantidade * i.valor_unitario)}</td>
                    <td className="px-3 py-2 text-right">
                      <BotaoAcao
                        acao={alternarItem}
                        campos={{ id: i.id, os_id: os.id, situacao: recusado ? "aprovado" : "recusado" }}
                        titulo={recusado ? "Marcar como aprovado" : "Marcar como recusado"}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs ${recusado ? "bg-ferrugem/20 text-ferrugem" : "bg-verde/20 text-verde"}`}
                      >
                        {recusado ? <X size={14} aria-hidden /> : <Check size={14} aria-hidden />}
                        {recusado ? "Recusou" : "Aprovou"}
                      </BotaoAcao>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <BotaoAcao acao={removerItem} campos={{ id: i.id, os_id: os.id }} titulo="Remover item" className="rounded p-1 text-apagado hover:text-ferrugem">
                        <Trash2 size={16} aria-hidden />
                      </BotaoAcao>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t border-borda font-mono">
              <tr>
                <td colSpan={4} className="px-3 py-1.5 text-right text-apagado">Subtotal aprovado</td>
                <td className="px-3 py-1.5 text-right">{moeda(os.total_bruto)}</td>
                <td colSpan={2} />
              </tr>
              {Number(os.desconto) > 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-1.5 text-right text-apagado">Desconto</td>
                  <td className="px-3 py-1.5 text-right text-ferrugem">-{moeda(os.desconto)}</td>
                  <td colSpan={2} />
                </tr>
              )}
              <tr className="text-base">
                <td colSpan={4} className="px-3 py-2 text-right font-sans font-semibold text-papel">Total</td>
                <td className="px-3 py-2 text-right font-bold text-amarelo">{moeda(os.total_liquido)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>

        {kitsOrdenados.length > 0 && !fechada && (
          <FormAcao acao={aplicarKit} className="cartao mt-3 flex flex-wrap items-end gap-3 p-4" botao="Aplicar kit" botaoClasse="botao-secundario">
            <input type="hidden" name="os_id" value={os.id} />
            <div className="min-w-56 flex-1">
              <label className="rotulo" htmlFor="kit_id">Kit de revisão</label>
              <select id="kit_id" name="kit_id" className="campo" defaultValue="">
                <option value="">Escolha...</option>
                {kitsOrdenados.map((k) => <option key={k.id} value={k.id}>{k.nome}{k.modelos ? ` (${k.modelos})` : ""}</option>)}
              </select>
            </div>
          </FormAcao>
        )}

        <details className="cartao mt-3" open={lista.length === 0}>
          <summary className="cursor-pointer p-4 font-medium text-amarelo">+ Adicionar peça ou serviço</summary>
          <div className="border-t border-borda p-4">
            <FormAcao acao={adicionarItem} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6" botao="Adicionar" enviando="Adicionando..." limpar>
              <input type="hidden" name="os_id" value={os.id} />
              <CamposItemNovo
                pecas={(pecas ?? []).map((p) => ({ id: p.id, descricao: p.descricao, valor: Number(p.preco_venda) }))}
                servicos={(servicos ?? []).map((s) => ({ id: s.id, descricao: s.descricao, valor: Number(s.preco) }))}
                mecanicos={mecanicos}
              />
            </FormAcao>
          </div>
        </details>
      </section>

      {/* Checklist de entrada (opcional, ligado em Configurações) */}
      {mostrarChecklist && (
        <details className="cartao mt-8" open={!os.checklist}>
          <summary className="cursor-pointer p-4 font-display text-xl font-bold uppercase tracking-wide text-papel">Checklist de entrada</summary>
          <FormAcao acao={salvarChecklist} className="grid gap-3 border-t border-borda p-4 sm:grid-cols-2" botao="Salvar checklist">
            <input type="hidden" name="id" value={os.id} />
            {itensChecklist.map((nome) => (
              <fieldset key={nome} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-borda px-3 py-2">
                <legend className="sr-only">{nome}</legend>
                <span className="text-sm text-papel">{nome}</span>
                <span className="flex gap-1">
                  {(Object.keys(ESTADOS_CHECKLIST) as (keyof typeof ESTADOS_CHECKLIST)[]).map((e) => (
                    <label key={e} className="cursor-pointer">
                      <input type="radio" name={`item:${nome}`} value={e} defaultChecked={os.checklist?.itens?.[nome] === e} className="peer sr-only" />
                      <span className={`block rounded px-2 py-1 text-xs bg-parede text-apagado ${e === "avaria" ? "peer-checked:bg-ferrugem peer-checked:text-papel" : "peer-checked:bg-verde peer-checked:text-fundo"}`}>
                        {ESTADOS_CHECKLIST[e]}
                      </span>
                    </label>
                  ))}
                </span>
              </fieldset>
            ))}
            <div>
              <label className="rotulo" htmlFor="combustivel">Combustível</label>
              <select id="combustivel" name="combustivel" className="campo" defaultValue={os.checklist?.combustivel ?? ""}>
                <option value="">—</option>
                {NIVEIS_COMBUSTIVEL.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <Campo rotulo="Observação do checklist" name="observacao_checklist" defaultValue={os.checklist?.observacao ?? ""} />
          </FormAcao>
        </details>
      )}

      {/* Recebimento */}
      {balcao && os.situacao !== "cancelada" && (
        <section className="mt-8">
          <div className="mb-3 flex flex-wrap items-baseline gap-3">
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-papel">Recebimento</h2>
            {erroSaldo ? (
              <span className="text-sm text-ferrugem" role="alert">Não deu para calcular o saldo agora. Recarregue a página antes de receber ou liberar a moto.</span>
            ) : (
              <span className="font-mono text-sm">
                Abatido <span className="text-verde">{moeda(recebido)}</span> de {moeda(os.total_liquido)}
                {falta > 0 ? <span className="text-ferrugem"> · falta {moeda(falta)}</span> : recebido > 0 && <span className="text-verde"> · pago</span>}
                {credito > 0 && <span className="text-amarelo"> · crédito do cliente {moeda(credito)}</span>}
              </span>
            )}
          </div>
          {recebimentos.length > 0 && (
            <ul className="cartao mb-3 divide-y divide-borda text-sm">
              {recebimentos.map((l) => {
                const estorno = estornoDe.get(l.id);
                const pendente = !l.pago_em;
                return (
                  <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                    <span className="text-apagado">{dataHora(l.criado_em)}</span>
                    <span className={estorno || pendente ? "text-apagado line-through" : "text-papel"}>
                      {l.forma ? FORMAS[l.forma] : ""}{l.parcelas && l.parcelas > 1 ? ` ${l.parcelas}x` : ""}
                    </span>
                    {Number(l.juros) > 0 && <span className="text-xs text-apagado">juros {moeda(l.juros)}</span>}
                    {Number(l.desconto) > 0 && <span className="text-xs text-apagado">desconto {moeda(l.desconto)}</span>}
                    {estorno && <span className="text-xs text-ferrugem">estornado em {data(estorno.pago_em)}: {estorno.motivo_estorno}</span>}
                    {pendente && !estorno && <span className="text-xs text-ferrugem">reaberto no financeiro (não conta como pago)</span>}
                    <span className={`ml-auto font-mono ${estorno || pendente ? "text-apagado line-through" : "text-verde"}`}>{moeda(l.valor)}</span>
                    {u.perfil === "dono" && !estorno && !pendente && (
                      <details className="w-full sm:w-auto">
                        <summary className="cursor-pointer list-none rounded p-1 text-apagado hover:text-ferrugem" title="Estornar recebimento" aria-label="Estornar recebimento">
                          <Undo2 size={16} aria-hidden />
                        </summary>
                        <FormAcao acao={estornarRecebimento} botao="Estornar" enviando="Estornando..." botaoClasse="botao-secundario" className="mt-2 flex flex-wrap items-end gap-2">
                          <input type="hidden" name="id" value={l.id} />
                          <input type="hidden" name="os_id" value={os.id} />
                          <Campo rotulo="Motivo do estorno" name="motivo" required minLength={3} />
                        </FormAcao>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {falta > 0 && !erroSaldo && (
            <div className="cartao p-4">
              <FormRecebimento acao={receberOS} osId={os.id} falta={falta} contas={(contas ?? []) as Conta[]} maquinas={(maquinas ?? []) as MaquinaCartao[]} />
              <p className="mt-2 text-xs text-apagado">Pode receber em partes (ex.: metade no Pix e metade no cartão). Dinheiro só entra com o caixa aberto.</p>
            </div>
          )}
        </section>
      )}

      {/* Dados da OS */}
      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Dados da OS</h2>
        <FormAcao acao={salvarOS} className="cartao grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="id" value={os.id} />
          <div className="sm:col-span-2">
            <label className="rotulo" htmlFor="mecanico_id">Mecânico responsável</label>
            <select id="mecanico_id" name="mecanico_id" className="campo" defaultValue={os.mecanico_id ?? ""}>
              <option value="">—</option>
              {mecanicos.map((m) => (
                <option key={m.id} value={m.id}>{m.nome}</option>
              ))}
            </select>
          </div>
          <Campo rotulo="Km na entrada" name="km_entrada" inputMode="numeric" defaultValue={os.km_entrada ?? ""} />
          <Campo rotulo="Km na saída" name="km_saida" inputMode="numeric" defaultValue={os.km_saida ?? ""} />
          <Campo rotulo="Previsão" name="previsao" type="date" defaultValue={os.previsao ?? ""} />
          <AreaTexto rotulo="Defeito relatado" name="defeito_relatado" defaultValue={os.defeito_relatado ?? ""} className="sm:col-span-2" />
          <AreaTexto rotulo="Diagnóstico" name="diagnostico" defaultValue={os.diagnostico ?? ""} className="sm:col-span-2" />
          <AreaTexto rotulo="Observações (saem na impressão)" name="observacoes" defaultValue={os.observacoes ?? ""} className="sm:col-span-2" />
          <AreaTexto rotulo="Observação interna (não sai na impressão)" name="observacao_interna" defaultValue={os.observacao_interna ?? ""} className="sm:col-span-2" />
          <Campo rotulo="Desconto (R$)" name="desconto" inputMode="decimal" defaultValue={numeroCampo(os.desconto)} />
        </FormAcao>
      </section>
    </div>
  );
}
