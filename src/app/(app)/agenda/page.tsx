import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, MessageCircle, Trash2, Wrench } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { hojeISO } from "@/lib/dinheiro";
import { listarMecanicos } from "@/lib/equipe";
import { AGENDAMENTO } from "@/lib/rotulos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Agendamento } from "@/lib/tipos";
import { linkWhatsApp } from "@/lib/whatsapp";
import { apagarAgendamento, mudarAgendamento, salvarAgendamento } from "./actions";

export const metadata: Metadata = { title: "Agenda" };

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diaDaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const diaSP = (ts: string) => new Date(ts).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const horaSP = (ts: string) => new Date(ts).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

export default async function PaginaAgenda({ searchParams }: PageProps<"/agenda">) {
  await usuarioAtual();
  const sp = await searchParams;
  const hoje = hojeISO();
  const base = typeof sp.semana === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.semana) ? sp.semana : hoje;
  const segunda = somarDias(base, -((diaDaSemana(base) + 6) % 7));
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(segunda, i));

  const supabase = await criarClienteServidor();
  const [{ data }, { data: clientes }, mecanicos] = await Promise.all([
    supabase.from("agendamentos").select("*").gte("inicio", `${segunda}T00:00:00-03:00`).lt("inicio", `${somarDias(segunda, 7)}T00:00:00-03:00`).order("inicio"),
    supabase.from("clientes").select("id, nome").eq("ativo", true).order("nome").limit(3000),
    listarMecanicos(),
  ]);
  const ags = (data ?? []) as Agendamento[];
  const nomeMec = Object.fromEntries(mecanicos.map((m) => [m.id, m.nome]));

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="titulo-pagina">Agenda</h1>
        <div className="ml-auto flex items-center gap-2">
          <Link href={`/agenda?semana=${somarDias(segunda, -7)}`} className="botao-secundario" aria-label="Semana anterior"><ChevronLeft size={16} /></Link>
          <Link href="/agenda" className="botao-secundario">Hoje</Link>
          <Link href={`/agenda?semana=${somarDias(segunda, 7)}`} className="botao-secundario" aria-label="Próxima semana"><ChevronRight size={16} /></Link>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-7">
        {dias.map((d) => {
          const doDia = ags.filter((a) => diaSP(a.inicio) === d);
          return (
            <section key={d} className={`cartao min-h-32 p-2 ${d === hoje ? "border-amarelo" : ""}`}>
              <p className={`mb-2 font-mono text-xs uppercase ${d === hoje ? "text-amarelo" : "text-apagado"}`}>
                {DIAS[diaDaSemana(d)]} {d.slice(8, 10)}/{d.slice(5, 7)}
              </p>
              <ul className="space-y-2">
                {doDia.map((a) => {
                  const msg = `Olá, ${a.nome.split(" ")[0]}! Aqui é da Bunker. Confirmando sua moto${a.moto_texto ? ` (${a.moto_texto})` : ""} para ${DIAS[diaDaSemana(d)]} ${d.slice(8, 10)}/${d.slice(5, 7)} às ${horaSP(a.inicio)}${a.servico ? `, ${a.servico}` : ""}. Podemos confirmar?`;
                  const zap = linkWhatsApp(a.telefone, msg);
                  const novaOS = a.cliente_id ? `/os/nova?cliente=${a.cliente_id}${a.moto_id ? `&moto=${a.moto_id}` : ""}` : `/os/nova?q=${encodeURIComponent(a.nome)}`;
                  return (
                    <li key={a.id} className="rounded-md border border-borda bg-parede p-2 text-xs">
                      <p className="flex items-center gap-1">
                        <span className="font-mono text-amarelo">{horaSP(a.inicio)}</span>
                        <span className={`ml-auto rounded px-1 ${AGENDAMENTO[a.situacao].cor}`}>{AGENDAMENTO[a.situacao].rotulo}</span>
                      </p>
                      <p className="mt-1 text-sm text-papel">{a.nome}</p>
                      {a.moto_texto && <p className="text-apagado">{a.moto_texto}</p>}
                      {a.servico && <p className="text-texto">{a.servico}</p>}
                      {a.mecanico_id && <p className="text-apagado">{nomeMec[a.mecanico_id]}</p>}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {a.situacao === "marcado" && <BotaoAcao acao={mudarAgendamento} campos={{ id: a.id, situacao: "confirmado" }} className="rounded bg-aco px-1.5 py-0.5">Confirmou</BotaoAcao>}
                        {(a.situacao === "marcado" || a.situacao === "confirmado") && (
                          <>
                            <BotaoAcao acao={mudarAgendamento} campos={{ id: a.id, situacao: "chegou" }} className="rounded bg-aco px-1.5 py-0.5">Chegou</BotaoAcao>
                            <BotaoAcao acao={mudarAgendamento} campos={{ id: a.id, situacao: "faltou" }} className="rounded bg-aco px-1.5 py-0.5">Faltou</BotaoAcao>
                          </>
                        )}
                        {zap && <a href={zap} target="_blank" rel="noreferrer" className="rounded bg-aco px-1.5 py-0.5" aria-label="Confirmar no WhatsApp"><MessageCircle size={12} /></a>}
                        {a.situacao === "chegou" && !a.os_id && <Link href={novaOS} className="rounded bg-amarelo px-1.5 py-0.5 text-fundo" aria-label="Abrir OS"><Wrench size={12} /></Link>}
                        <BotaoAcao acao={apagarAgendamento} campos={{ id: a.id }} titulo="Apagar" className="ml-auto rounded px-1 text-apagado hover:text-ferrugem"><Trash2 size={12} aria-hidden /></BotaoAcao>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Marcar horário</h2>
      <FormAcao acao={salvarAgendamento} className="cartao grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" botao="Agendar" limpar>
        <Campo rotulo="Dia" name="dia" type="date" defaultValue={hoje} required />
        <Campo rotulo="Hora" name="hora" type="time" defaultValue="08:00" required />
        <Campo rotulo="Duração (min)" name="duracao_min" inputMode="numeric" defaultValue="60" />
        <div>
          <label className="rotulo" htmlFor="mecanico_id">Mecânico</label>
          <select id="mecanico_id" name="mecanico_id" className="campo" defaultValue="">
            <option value="">—</option>
            {mecanicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </div>
        <div className="lg:col-span-2">
          <label className="rotulo" htmlFor="cliente_id">Cliente já cadastrado</label>
          <select id="cliente_id" name="cliente_id" className="campo" defaultValue="">
            <option value="">— cliente novo (escreva ao lado) —</option>
            {(clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <Campo rotulo="Nome (se for novo)" name="nome" />
        <Campo rotulo="Telefone" name="telefone" inputMode="tel" />
        <Campo rotulo="Moto" name="moto_texto" placeholder="CG 160 ABC1D23" />
        <Campo rotulo="Serviço" name="servico" placeholder="Revisão, troca de óleo..." className="lg:col-span-2" />
        <AreaTexto rotulo="Observações" name="observacoes" />
        <label className="flex items-center gap-2 self-end pb-3 text-sm">
          <input type="checkbox" name="permitir_choque" className="size-4 accent-amarelo" /> Agendar mesmo com choque de horário do mecânico
        </label>
      </FormAcao>
    </div>
  );
}
