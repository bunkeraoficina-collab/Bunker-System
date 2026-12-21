import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, MessageCircle, Plus } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { FormAcao } from "@/components/form-acao";
import { filtroBuscaOS, SELECT_RESUMO } from "@/lib/consultas-os";
import { listarMecanicos } from "@/lib/equipe";
import { cicloDaOS, clienteAvisado, estadoAviso, ROTULO_AVISO, type EstadoAviso } from "@/lib/regras";
import { diasDesde, hoje, inicioDoPeriodo, moeda, placa, PROXIMA, SITUACOES } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { OSResumo, SituacaoOS } from "@/lib/tipos";
import { arquivarParadas, mudarSituacao } from "../os/actions";

export const metadata: Metadata = { title: "Quadro da oficina" };

const COLUNAS: SituacaoOS[] = [
  "orcamento",
  "aguardando_aprovacao",
  "aprovada",
  "em_execucao",
  "aguardando_peca",
  "pronta",
  "entregue",
];

/** Orçamento sem andar há este tempo vira alerta no quadro. */
const DIAS_PARADA = 15;

const PERIODOS = [
  { valor: "1", rotulo: "Hoje" },
  { valor: "7", rotulo: "7 dias" },
  { valor: "30", rotulo: "30 dias" },
];

function Cartao({ o, aviso = "pendente" }: { o: OSResumo; aviso?: EstadoAviso }) {
  const proxima = PROXIMA[o.situacao];
  const dias = diasDesde(o.aberta_em);
  const atrasada = o.previsao && o.situacao !== "entregue" && o.previsao < hoje();
  return (
    <li className="cartao p-3 transition hover:border-amarelo">
      <Link href={`/os/${o.id}`} className="block">
        <div className="flex items-center gap-2">
          <span className="rounded bg-amarelo px-1.5 font-mono text-sm font-bold text-fundo">{placa(o.motos?.placa)}</span>
          <span className="font-mono text-xs text-apagado">#{o.numero}</span>
          {o.situacao !== "entregue" && (
            <span className={`ml-auto font-mono text-xs ${dias >= 7 || atrasada ? "text-ferrugem" : "text-apagado"}`}>
              {dias}d{atrasada ? " · atrasada" : ""}
            </span>
          )}
        </div>
        <p className="mt-1.5 truncate text-sm text-papel">{[o.motos?.marca, o.motos?.modelo].filter(Boolean).join(" ")}</p>
        <p className="truncate text-sm text-apagado">{o.clientes?.nome}</p>
        <div className="mt-2 flex items-center justify-between text-xs">
          <span className="truncate text-apagado">{o.mecanico?.nome ?? "sem mecânico"}</span>
          <span className="font-mono text-papel">{moeda(o.total_liquido)}</span>
        </div>
      </Link>
      {o.situacao === "pronta" &&
        (clienteAvisado(aviso) ? (
          <p className="mt-2 flex items-center justify-center gap-1 text-xs text-verde">
            <Check size={12} aria-hidden /> {ROTULO_AVISO[aviso]}
          </p>
        ) : (
          <Link
            href={`/os/${o.id}#avisar`}
            className="mt-2 flex w-full items-center justify-center gap-1 rounded bg-verde/20 py-1 text-xs text-verde hover:bg-verde/30"
          >
            <MessageCircle size={12} aria-hidden /> {ROTULO_AVISO[aviso]}
          </Link>
        ))}
      {proxima && (
        <BotaoAcao
          acao={mudarSituacao}
          campos={{ id: o.id, situacao: proxima }}
          className="mt-2 flex w-full items-center justify-center gap-1 rounded bg-parede py-1 text-xs text-texto hover:bg-aco hover:text-papel"
        >
          {SITUACOES[proxima].rotulo} <ArrowRight size={12} aria-hidden />
        </BotaoAcao>
      )}
    </li>
  );
}

export default async function Quadro({ searchParams }: PageProps<"/quadro">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const dias = PERIODOS.some((p) => p.valor === sp.dias) ? Number(sp.dias) : 7;
  const mecanico = typeof sp.mecanico === "string" ? sp.mecanico : "";
  const q = typeof sp.q === "string" ? sp.q : "";

  const supabase = await criarClienteServidor();
  const inicioEntregues = inicioDoPeriodo(dias);

  let abertas = supabase.from("ordens_servico").select(SELECT_RESUMO).not("situacao", "in", "(entregue,cancelada)").order("aberta_em");
  let entregues = supabase
    .from("ordens_servico")
    .select(SELECT_RESUMO)
    .eq("situacao", "entregue")
    .gte("finalizada_em", `${inicioEntregues}T00:00:00-03:00`)
    .order("finalizada_em", { ascending: false })
    .limit(200);
  if (mecanico) {
    abertas = abertas.eq("mecanico_id", mecanico);
    entregues = entregues.eq("mecanico_id", mecanico);
  }
  const busca = await filtroBuscaOS(q);
  if (busca) {
    abertas = abertas.or(busca);
    entregues = entregues.or(busca);
  }

  const [{ data: a }, { data: e }, mecanicos] = await Promise.all([abertas, entregues, listarMecanicos()]);
  const todas = [...((a ?? []) as unknown as OSResumo[]), ...((e ?? []) as unknown as OSResumo[])];
  const porColuna = Object.fromEntries(COLUNAS.map((c) => [c, todas.filter((o) => o.situacao === c)])) as Record<SituacaoOS, OSResumo[]>;
  // Prontas: estado do aviso no WhatsApp no ciclo atual (mesmo critério da página da OS).
  const idsProntas = porColuna.pronta.map((o) => o.id);
  const { data: avisos } = idsProntas.length
    ? await supabase.from("avisos_whatsapp").select("os_id, situacao, ciclo").in("os_id", idsProntas)
    : { data: [] };
  const avisoDe = (o: OSResumo) => estadoAviso((avisos ?? []).filter((x) => x.os_id === o.id), cicloDaOS(o));
  const dentro = todas.filter((o) => SITUACOES[o.situacao].dentro);
  const fora = porColuna.entregue;
  // Orçamento esquecido: sem resposta há muito tempo (o dono pode arquivar tudo de uma vez).
  const paradas = todas.filter(
    (o) => (o.situacao === "orcamento" || o.situacao === "aguardando_aprovacao") && diasDesde(o.aberta_em) >= DIAS_PARADA,
  );
  const valorDentro = dentro.reduce((t, o) => t + Number(o.total_liquido), 0);

  return (
    <div className="mx-auto max-w-[1600px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="titulo-pagina">Quadro da oficina</h1>
        <div className="flex gap-2">
          <Link href="/os" className="botao-secundario">Lista de OS</Link>
          <Link href="/os/nova" className="botao"><Plus size={18} aria-hidden /> Nova OS</Link>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="cartao p-4">
          <p className="rotulo">Dentro da oficina</p>
          <p className="font-display text-4xl font-black text-amarelo">{dentro.length}</p>
          <p className="text-sm text-apagado">motos · {moeda(valorDentro)} em OS abertas</p>
        </div>
        <div className="cartao p-4">
          <p className="rotulo">Prontas para retirar</p>
          <p className="font-display text-4xl font-black text-verde">{porColuna.pronta.length}</p>
          <p className="text-sm text-apagado">avisar o cliente</p>
        </div>
        <div className="cartao p-4">
          <p className="rotulo">Fora (entregues)</p>
          <p className="font-display text-4xl font-black text-papel">{fora.length}</p>
          <p className="text-sm text-apagado">{PERIODOS.find((p) => Number(p.valor) === dias)?.rotulo.toLowerCase()}</p>
        </div>
      </div>

      {paradas.length > 0 && (
        <div className="mt-4 rounded-lg border border-ferrugem/60 bg-ferrugem/10 p-4">
          <p className="text-papel">
            <b>{paradas.length}</b> {paradas.length === 1 ? "OS está" : "OS estão"} em orçamento ou aguardando aprovação há {DIAS_PARADA} dias ou mais
            (a mais antiga tem {Math.max(...paradas.map((o) => diasDesde(o.aberta_em)))} dias). Ligue para o cliente ou arquive.
          </p>
          {usuario.perfil === "dono" && (
            <FormAcao acao={arquivarParadas} botao="Arquivar paradas" enviando="Arquivando..." botaoClasse="botao-secundario" className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label className="rotulo" htmlFor="dias-arquivar">Arquivar as com mais de (dias)</label>
                <input id="dias-arquivar" name="dias" inputMode="numeric" defaultValue="60" className="campo w-32" />
              </div>
            </FormAcao>
          )}
        </div>
      )}

      <form className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <label className="rotulo" htmlFor="q">Busca</label>
          <input id="q" name="q" defaultValue={q} placeholder="Placa, cliente ou nº da OS" className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="mecanico">Mecânico</label>
          <select id="mecanico" name="mecanico" defaultValue={mecanico} className="campo">
            <option value="">Todos</option>
            {mecanicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="dias">Entregues em</label>
          <select id="dias" name="dias" defaultValue={String(dias)} className="campo">
            {PERIODOS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
          </select>
        </div>
        <button className="botao" type="submit">Filtrar</button>
      </form>

      {/* No celular as colunas deslizam para o lado; no PC ficam lado a lado. */}
      <div className="-mx-4 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8">
        {COLUNAS.map((c) => (
          <section key={c} className="w-[78vw] max-w-72 shrink-0 snap-start sm:w-64">
            <header className={`mb-2 flex items-center justify-between rounded-md px-3 py-2 ${SITUACOES[c].cor}`}>
              <h2 className="text-sm font-semibold">{SITUACOES[c].rotulo}</h2>
              <span className="font-mono text-sm">{porColuna[c].length}</span>
            </header>
            <ul className="space-y-2">
              {porColuna[c].map((o) => <Cartao key={o.id} o={o} aviso={o.situacao === "pronta" ? avisoDe(o) : undefined} />)}
              {porColuna[c].length === 0 && <li className="rounded-md border border-dashed border-borda p-3 text-center text-xs text-apagado">vazio</li>}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
