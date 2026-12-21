import type { Metadata } from "next";
import Link from "next/link";
import { FormAcao } from "@/components/form-acao";
import { hojeISO, limitesDoMes, somarMeses } from "@/lib/dinheiro";
import { moeda } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { lancarComissao } from "./actions";

export const metadata: Metadata = { title: "Comissões" };

const so = (v: string | string[] | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

type Linha = {
  mecanico_id: string | null; nome: string; percentual_atual: number; os_qtd: number; pecas: number;
  base_aberta: number; valor_aberto: number; base_lancada: number; valor_lancado: number;
};

export default async function PaginaComissoes({ searchParams }: PageProps<"/comissoes">) {
  await exigirDono();
  const sp = await searchParams;
  const hoje = hojeISO();
  const mes = limitesDoMes(hoje);
  const passado = limitesDoMes(somarMeses(mes.de, -1));
  const de = so(sp.de) ?? mes.de;
  const ate = so(sp.ate) ?? mes.ate;

  const supabase = await criarClienteServidor();
  // Calculado no banco: o que já foi lançado fica com o percentual e o nome da época; o resto usa o de hoje.
  const { data, error } = await supabase.rpc("apurar_comissoes", { p_de: de, p_ate: ate });
  const linhas = (data ?? []) as Linha[];

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Comissões</h1>
      <p className="mt-1 text-apagado">
        Comissão = mão de obra (serviços aprovados) das OS entregues no período × percentual do mecânico. Vale o mecânico de cada item; se o item não tiver, o da OS. O percentual fica em <Link href="/usuarios" className="text-amarelo">Usuários</Link>.
        Ao lançar, o percentual e o valor de cada serviço ficam guardados: mudar o cadastro depois não altera o que já foi lançado, e um serviço não entra em duas comissões. Para refazer, apague a conta a pagar da comissão.
      </p>

      <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <div><label className="rotulo" htmlFor="de">De</label><input id="de" name="de" type="date" defaultValue={de} className="campo" /></div>
        <div><label className="rotulo" htmlFor="ate">Até</label><input id="ate" name="ate" type="date" defaultValue={ate} className="campo" /></div>
        <button className="botao" type="submit">Ver</button>
        <Link href="/comissoes" className="botao-secundario">Este mês</Link>
        <Link href={`/comissoes?de=${passado.de}&ate=${passado.ate}`} className="botao-secundario">Mês passado</Link>
      </form>

      <div className="mt-4 overflow-x-auto rounded-lg border border-borda bg-painel">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="border-b border-borda text-left text-xs uppercase text-apagado">
            <tr><th className="px-3 py-2">Mecânico</th><th className="px-3 py-2 text-right">OS</th><th className="px-3 py-2 text-right">Peças</th><th className="px-3 py-2 text-right">Já lançado</th><th className="px-3 py-2 text-right">Mão de obra a lançar</th><th className="px-3 py-2 text-right">% hoje</th><th className="px-3 py-2 text-right">A lançar</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {error && <tr><td colSpan={8} className="px-3 py-4 text-ferrugem" role="alert">Não deu para calcular as comissões agora. Recarregue a página.</td></tr>}
            {!error && linhas.length === 0 && <tr><td colSpan={8} className="px-3 py-4 text-apagado">Nenhuma OS entregue no período.</td></tr>}
            {linhas.map((l) => (
              <tr key={l.mecanico_id ?? "sem"}>
                <td className="px-3 py-2 text-papel">{l.nome}</td>
                <td className="px-3 py-2 text-right font-mono">{l.os_qtd}</td>
                <td className="px-3 py-2 text-right font-mono text-apagado">{moeda(l.pecas)}</td>
                <td className="px-3 py-2 text-right font-mono text-verde" title={`Base ${moeda(l.base_lancada)}`}>{Number(l.valor_lancado) > 0 ? moeda(l.valor_lancado) : "—"}</td>
                <td className="px-3 py-2 text-right font-mono">{moeda(l.base_aberta)}</td>
                <td className="px-3 py-2 text-right font-mono">{l.mecanico_id ? `${String(l.percentual_atual).replace(".", ",")}%` : "—"}</td>
                <td className="px-3 py-2 text-right font-mono text-amarelo">{moeda(l.valor_aberto)}</td>
                <td className="px-3 py-2 text-right">
                  {l.mecanico_id && Number(l.valor_aberto) > 0 && (
                    <FormAcao acao={lancarComissao} botao="Lançar a pagar" enviando="..." botaoClasse="botao-secundario">
                      <input type="hidden" name="mecanico_id" value={l.mecanico_id} />
                      <input type="hidden" name="de" value={de} />
                      <input type="hidden" name="ate" value={ate} />
                    </FormAcao>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
