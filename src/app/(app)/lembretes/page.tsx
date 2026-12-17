import type { Metadata } from "next";
import Link from "next/link";
import { Check, MessageCircle, X } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { Campo, FormAcao } from "@/components/form-acao";
import { hojeISO } from "@/lib/dinheiro";
import { data, placa } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { linkWhatsApp } from "@/lib/whatsapp";
import { criarLembrete, marcarLembrete } from "./actions";

export const metadata: Metadata = { title: "Lembretes" };

type Lembrete = {
  id: string;
  tipo: string;
  data: string;
  mensagem: string | null;
  situacao: string;
  clientes: { nome: string; telefone: string | null } | null;
  motos: { id: string; placa: string; modelo: string; km_atual: number | null } | null;
};

const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export default async function PaginaLembretes({ searchParams }: PageProps<"/lembretes">) {
  await usuarioAtual();
  const sp = await searchParams;
  const todos = sp.ver === "todos";
  const hoje = hojeISO();
  const supabase = await criarClienteServidor();
  let consulta = supabase
    .from("lembretes")
    .select("id, tipo, data, mensagem, situacao, clientes(nome, telefone), motos(id, placa, modelo, km_atual)")
    .eq("situacao", "pendente")
    .order("data")
    .limit(500);
  if (!todos) consulta = consulta.lte("data", somarDias(hoje, 7));
  const [{ data: lista }, { data: motos }, { data: cfg }] = await Promise.all([
    consulta,
    supabase.from("motos").select("id, placa, modelo, clientes(nome)").order("placa").limit(5000),
    supabase.from("configuracoes").select("valor").eq("chave", "nome_oficina").maybeSingle(),
  ]);
  const oficina = typeof cfg?.valor === "string" ? cfg.valor : "Bunker";

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="titulo-pagina">Lembretes</h1>
      <p className="mt-1 text-apagado">
        Ao entregar uma OS, o sistema já agenda o lembrete da próxima revisão (o prazo fica em Configurações). Clique no WhatsApp, mande a mensagem pronta e marque como enviado.
      </p>
      <div className="mt-4 flex gap-2">
        <Link href="/lembretes" className={todos ? "botao-secundario" : "botao"}>Para enviar agora</Link>
        <Link href="/lembretes?ver=todos" className={todos ? "botao" : "botao-secundario"}>Todos os pendentes</Link>
      </div>

      <ul className="mt-4 space-y-2">
        {(lista ?? []).length === 0 && <li className="cartao p-4 text-apagado">Nada para enviar.</li>}
        {((lista ?? []) as unknown as Lembrete[]).map((l) => {
          const nome = l.clientes?.nome.split(" ")[0] ?? "";
          const msg =
            l.mensagem ??
            (l.tipo === "revisao"
              ? `Olá, ${nome}! Aqui é da ${oficina}. Já está na hora da revisão da sua ${l.motos?.modelo ?? "moto"} (${placa(l.motos?.placa)}). Quer agendar um horário?`
              : `Olá, ${nome}! Aqui é da ${oficina}.`);
          const zap = linkWhatsApp(l.clientes?.telefone, msg);
          return (
            <li key={l.id} className={`cartao flex flex-wrap items-center gap-3 p-4 ${l.data < hoje ? "border-ferrugem/60" : ""}`}>
              <span className="font-mono text-sm text-apagado">{data(l.data)}</span>
              <span className="rounded bg-parede px-1.5 text-xs">{l.tipo === "revisao" ? "revisão" : l.tipo}</span>
              <span className="text-papel">{l.clientes?.nome}</span>
              {l.motos && <Link href={`/motos/${l.motos.id}`} className="font-mono text-sm text-apagado hover:text-amarelo">{placa(l.motos.placa)} {l.motos.modelo}</Link>}
              <span className="ml-auto flex gap-1">
                {zap ? (
                  <a href={zap} target="_blank" rel="noreferrer" className="botao-secundario"><MessageCircle size={16} aria-hidden /> WhatsApp</a>
                ) : (
                  <span className="text-xs text-apagado">sem telefone</span>
                )}
                <BotaoAcao acao={marcarLembrete} campos={{ id: l.id, situacao: "enviado" }} titulo="Marcar como enviado" className="botao-secundario"><Check size={16} aria-hidden /></BotaoAcao>
                <BotaoAcao acao={marcarLembrete} campos={{ id: l.id, situacao: "descartado" }} titulo="Descartar" className="botao-secundario"><X size={16} aria-hidden /></BotaoAcao>
              </span>
            </li>
          );
        })}
      </ul>

      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Novo lembrete</h2>
      <FormAcao acao={criarLembrete} className="cartao grid gap-3 p-4 sm:grid-cols-3" botao="Criar" limpar>
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="moto_id">Moto</label>
          <select id="moto_id" name="moto_id" className="campo" defaultValue="">
            <option value="">Escolha...</option>
            {((motos ?? []) as unknown as { id: string; placa: string; modelo: string; clientes: { nome: string } | null }[]).map((m) => (
              <option key={m.id} value={m.id}>{placa(m.placa)} · {m.modelo} · {m.clientes?.nome}</option>
            ))}
          </select>
        </div>
        <Campo rotulo="Data" name="data" type="date" defaultValue={somarDias(hoje, 30)} />
        <div>
          <label className="rotulo" htmlFor="tipo">Tipo</label>
          <select id="tipo" name="tipo" className="campo" defaultValue="revisao"><option value="revisao">Revisão</option><option value="outro">Outro</option></select>
        </div>
        <Campo rotulo="Mensagem (opcional, senão vai a padrão)" name="mensagem" className="sm:col-span-2" />
      </FormAcao>
    </div>
  );
}
