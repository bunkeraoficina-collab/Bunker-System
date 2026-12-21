import type { Metadata } from "next";
import Link from "next/link";
import { Campo, FormAcao } from "@/components/form-acao";
import { dataHora } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { abrirInventario } from "./actions";

export const metadata: Metadata = { title: "Inventário" };

const SITUACAO = { aberto: "Aberto", concluido: "Concluído", cancelado: "Cancelado" } as const;
const ESCOPO = { alto_giro: "Alto giro", todas: "Todas as peças", abaixo_minimo: "Abaixo do mínimo", local: "Prateleira" } as const;

/** Inventários: abrir uma contagem física e ver os anteriores. Dono e atendente. */
export default async function PaginaInventarios() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") return <p className="text-apagado">Só dono e atendente fazem inventário.</p>;
  const supabase = await criarClienteServidor();
  const { data: lista } = await supabase.from("inventarios").select("*").order("criado_em", { ascending: false }).limit(50);
  const inventarios = (lista ?? []) as { id: string; numero: number; titulo: string; escopo: keyof typeof ESCOPO; situacao: keyof typeof SITUACAO; criado_em: string; concluido_em: string | null; motivo: string | null }[];
  const aberto = inventarios.find((i) => i.situacao === "aberto");

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="titulo-pagina">Inventário</h1>
      <p className="mt-1 text-apagado">
        Contagem física das peças. Quem conta não vê o saldo do sistema. Toda peça que der diferença precisa ser conferida por outra pessoa;
        no fim, o dono revê as divergências e ajusta o estoque (fica registrado quem ajustou e por quê). Comece pelas peças que mais saem.
      </p>

      {aberto ? (
        <Link href={`/estoque/inventario/${aberto.id}`} className="mt-4 block cartao border-amarelo p-4 hover:border-aco">
          <p className="rotulo">Em andamento</p>
          <p className="text-papel">#{aberto.numero} · {aberto.titulo} · {ESCOPO[aberto.escopo]}</p>
          <p className="text-sm text-amarelo">Continuar contando →</p>
        </Link>
      ) : (
        <section className="mt-4">
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Abrir inventário</h2>
          <FormAcao acao={abrirInventario} className="cartao grid gap-3 p-4 sm:grid-cols-2" botao="Abrir">
            <Campo rotulo="Nome" name="titulo" placeholder="Ex.: Inventário de dezembro" />
            <div>
              <label className="rotulo" htmlFor="escopo">Quais peças</label>
              <select id="escopo" name="escopo" className="campo" defaultValue="alto_giro">
                <option value="alto_giro">As que mais saem (últimos 90 dias)</option>
                <option value="todas">Todas as peças ativas (maior giro primeiro)</option>
                <option value="abaixo_minimo">Só as abaixo do mínimo</option>
                <option value="local">Uma prateleira ou gaveta</option>
              </select>
            </div>
            <Campo rotulo="Quantas (no alto giro)" name="limite" inputMode="numeric" defaultValue="50" />
            <Campo rotulo="Prateleira (se escolheu uma)" name="local" placeholder="Ex.: P1" />
          </FormAcao>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Anteriores</h2>
        <ul className="cartao divide-y divide-borda text-sm">
          {inventarios.length === 0 && <li className="p-3 text-apagado">Nenhum ainda.</li>}
          {inventarios.map((i) => (
            <li key={i.id}>
              <Link href={`/estoque/inventario/${i.id}`} className="flex flex-wrap items-center gap-2 px-3 py-2 hover:bg-parede">
                <span className="font-mono text-apagado">#{i.numero}</span>
                <span className="text-papel">{i.titulo}</span>
                <span className="rounded bg-parede px-1.5 text-xs">{ESCOPO[i.escopo]}</span>
                {i.motivo && <span className="text-xs text-apagado">{i.motivo}</span>}
                <span className="ml-auto text-xs text-apagado">{SITUACAO[i.situacao]} · {dataHora(i.concluido_em ?? i.criado_em)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
