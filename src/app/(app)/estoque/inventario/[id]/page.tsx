import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BotaoAcao } from "@/components/botao-acao";
import { Campo, FormAcao } from "@/components/form-acao";
import { dataHora, moeda, numeroCampo } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cancelarInventario, concluirInventario, contarItem, recontarItem } from "../actions";

export const metadata: Metadata = { title: "Inventário" };

type ParaContar = { id: string; ordem: number; descricao: string; codigo: string | null; marca: string | null; localizacao: string | null; etapa: "contar" | "conferir" | "aguardando" | "feito"; minha_contagem: number | null };
type Item = {
  id: string; ordem: number; giro: number; custo: number;
  contagem1: number | null; saldo1: number | null; contado1_por: string | null; contado1_em: string | null;
  contagem2: number | null; saldo2: number | null; contado2_por: string | null; contado2_em: string | null;
  ajuste: number | null; ajustado_por: string | null; ajustado_em: string | null;
  produtos: { descricao: string; codigo: string | null; localizacao: string | null } | null;
};

const n = (v: number | null) => (v === null ? null : Number(v));
/** Diferença final: vale a segunda contagem; sem ela, a primeira. */
const divergencia = (i: Item) => (i.contagem2 !== null ? n(i.contagem2)! - n(i.saldo2)! : i.contagem1 !== null ? n(i.contagem1)! - n(i.saldo1)! : null);

export default async function PaginaInventario({ params }: PageProps<"/estoque/inventario/[id]">) {
  const { id } = await params;
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") return <p className="text-apagado">Só dono e atendente fazem inventário.</p>;
  const ehDono = u.perfil === "dono";
  const supabase = await criarClienteServidor();
  const { data: inv } = await supabase.from("inventarios").select("*").eq("id", id).maybeSingle();
  if (!inv) notFound();
  const aberto = inv.situacao === "aberto";

  const [{ data: contar }, { data: itensDados }, { data: pessoas }] = await Promise.all([
    supabase.rpc("itens_para_contar", { p_inventario: id }),
    ehDono ? supabase.from("inventario_itens").select("*, produtos(descricao, codigo, localizacao)").eq("inventario_id", id).order("ordem").limit(5000) : Promise.resolve({ data: [] }),
    ehDono ? supabase.from("usuarios").select("id, nome") : Promise.resolve({ data: [] }),
  ]);
  const paraContar = (contar ?? []) as ParaContar[];
  const pendentes = paraContar.filter((i) => i.etapa === "contar" || i.etapa === "conferir");
  const aguardando = paraContar.filter((i) => i.etapa === "aguardando");
  const feitos = paraContar.filter((i) => i.etapa === "feito").length;
  const itens = (itensDados ?? []) as Item[];
  const nome = (pid: string | null) => (pessoas ?? []).find((p) => p.id === pid)?.nome ?? "—";
  const comDiferenca = itens.filter((i) => (divergencia(i) ?? 0) !== 0);
  const valorDiferenca = comDiferenca.reduce((s, i) => s + Math.round(divergencia(i)! * Number(i.custo) * 100), 0) / 100;
  const semConferencia = itens.filter((i) => i.contagem1 !== null && n(i.contagem1) !== n(i.saldo1) && i.contagem2 === null).length;
  const naoContadas = itens.filter((i) => i.contagem1 === null).length;

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/estoque/inventario" className="text-sm text-apagado underline">← Inventários</Link>
      <h1 className="titulo-pagina mt-1">Inventário #{inv.numero} · {inv.titulo}</h1>
      <p className="mt-1 text-apagado">
        {inv.situacao === "aberto" ? "Aberto" : inv.situacao === "concluido" ? `Concluído em ${dataHora(inv.concluido_em)}` : `Cancelado em ${dataHora(inv.concluido_em)}`}
        {inv.motivo && ` · ${inv.motivo}`} · {feitos} de {paraContar.length} peça(s) resolvidas
      </p>

      {aberto && (
        <section className="mt-6">
          <h2 className="mb-1 font-display text-xl font-bold uppercase tracking-wide text-papel">Contar ({pendentes.length})</h2>
          <p className="mb-3 text-sm text-apagado">Conte o que tem na prateleira e digite. O saldo do sistema não aparece de propósito. &quot;Conferir&quot; é uma peça que outra pessoa contou e deu diferença.</p>
          {pendentes.length === 0 && <p className="text-apagado">Nada para você contar agora.</p>}
          <ul className="grid gap-2">
            {pendentes.map((i) => (
              <li key={i.id} className="cartao p-3">
                <FormAcao acao={contarItem} className="flex flex-wrap items-end gap-3" botao={i.etapa === "conferir" ? "Conferir" : "Salvar"} limpar>
                  <input type="hidden" name="item" value={i.id} />
                  <input type="hidden" name="inventario" value={id} />
                  <div className="min-w-[200px] flex-1">
                    <p className="text-papel">
                      <span className="font-mono text-xs text-apagado">{i.ordem}.</span> {i.descricao}
                      {i.etapa === "conferir" && <span className="ml-2 rounded bg-ferrugem px-1.5 text-xs text-papel">Conferir</span>}
                    </p>
                    <p className="text-xs text-apagado">{[i.codigo, i.marca, i.localizacao && `Local ${i.localizacao}`].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="w-32"><Campo rotulo="Tem" name="quantidade" inputMode="decimal" required id={`q-${i.id}`} /></div>
                </FormAcao>
              </li>
            ))}
          </ul>
          {aguardando.length > 0 && (
            <p className="mt-3 text-sm text-apagado">Aguardando outra pessoa conferir: {aguardando.map((i) => i.descricao).join(", ")}.</p>
          )}
        </section>
      )}

      {ehDono && (
        <section className="mt-8">
          <h2 className="mb-1 font-display text-xl font-bold uppercase tracking-wide text-papel">Relatório de divergências</h2>
          <p className="mb-3 text-sm text-apagado">
            {comDiferenca.length} peça(s) com diferença, {moeda(valorDiferenca)} em custo
            {semConferencia > 0 && ` · ${semConferencia} esperando a segunda conferência`}
            {naoContadas > 0 && ` · ${naoContadas} não contada(s) (ficam como estão)`}.
            A diferença é a contagem menos o saldo do sistema na hora da contagem; vendas feitas depois continuam valendo.
          </p>
          <div className="overflow-x-auto rounded-lg border border-borda bg-painel">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
                <tr>
                  <th className="px-3 py-2">Peça</th>
                  <th className="px-3 py-2 text-right">Giro 90d</th>
                  <th className="px-3 py-2 text-right">Sistema</th>
                  <th className="px-3 py-2">1ª contagem</th>
                  <th className="px-3 py-2">2ª conferência</th>
                  <th className="px-3 py-2 text-right">Diferença</th>
                  <th className="px-3 py-2 text-right">Valor</th>
                  <th className="px-3 py-2">Ajuste</th>
                  {aberto && <th className="px-3 py-2"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {[...comDiferenca, ...itens.filter((i) => !comDiferenca.includes(i))].map((i) => {
                  const d = divergencia(i);
                  const sistema = i.contagem2 !== null ? i.saldo2 : i.saldo1;
                  return (
                    <tr key={i.id} className={d ? "bg-ferrugem/10" : ""}>
                      <td className="px-3 py-2 text-papel">{i.produtos?.descricao} {i.produtos?.localizacao && <span className="rounded bg-parede px-1.5 text-xs text-apagado">{i.produtos.localizacao}</span>}</td>
                      <td className="px-3 py-2 text-right font-mono text-apagado">{numeroCampo(i.giro) || 0}</td>
                      <td className="px-3 py-2 text-right font-mono">{sistema === null ? "—" : numeroCampo(sistema) || 0}</td>
                      <td className="px-3 py-2">{i.contagem1 === null ? <span className="text-apagado">não contada</span> : <><span className="font-mono">{numeroCampo(i.contagem1) || 0}</span> <span className="text-xs text-apagado">{nome(i.contado1_por)}</span></>}</td>
                      <td className="px-3 py-2">{i.contagem2 === null ? (i.contagem1 !== null && n(i.contagem1) !== n(i.saldo1) ? <span className="text-ferrugem">falta</span> : <span className="text-apagado">—</span>) : <><span className="font-mono">{numeroCampo(i.contagem2) || 0}</span> <span className="text-xs text-apagado">{nome(i.contado2_por)}</span></>}</td>
                      <td className={`px-3 py-2 text-right font-mono ${d ? (d > 0 ? "text-verde" : "text-ferrugem") : "text-apagado"}`}>{d === null ? "—" : `${d > 0 ? "+" : ""}${numeroCampo(d) || 0}`}</td>
                      <td className="px-3 py-2 text-right font-mono">{d ? moeda(d * Number(i.custo)) : "—"}</td>
                      <td className="px-3 py-2 text-xs text-apagado">{i.ajustado_em ? `${Number(i.ajuste) ? "ajustado" : "sem ajuste"} por ${nome(i.ajustado_por)}, ${dataHora(i.ajustado_em)}` : "—"}</td>
                      {aberto && <td className="px-3 py-2">{i.contagem1 !== null && <BotaoAcao acao={recontarItem} campos={{ item: i.id, inventario: id }} titulo="Apagar as contagens desta peça">Recontar</BotaoAcao>}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {aberto && (
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <FormAcao acao={concluirInventario} className="cartao grid gap-3 p-4" botao="Concluir e ajustar o estoque" enviando="Ajustando...">
                <input type="hidden" name="inventario" value={id} />
                <p className="text-sm text-papel">Lança um ajuste para cada peça com diferença ({comDiferenca.length}), em seu nome. Peças não contadas não mudam.</p>
                <Campo rotulo="Motivo do ajuste" name="motivo" placeholder="Ex.: inventário de dezembro" required />
              </FormAcao>
              <FormAcao acao={cancelarInventario} className="cartao grid gap-3 p-4" botao="Cancelar inventário" botaoClasse="botao-secundario">
                <input type="hidden" name="inventario" value={id} />
                <p className="text-sm text-apagado">Fecha sem mudar nenhum saldo.</p>
                <Campo rotulo="Motivo" name="motivo" required id="motivo-cancelar" />
              </FormAcao>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
