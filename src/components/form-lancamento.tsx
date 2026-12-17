import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { FORMAS, LISTA_FORMAS } from "@/lib/dinheiro";
import { numeroCampo } from "@/lib/formato";
import type { Categoria, Conta, Fornecedor, Lancamento, Resultado } from "@/lib/tipos";

type Props = {
  acao: (anterior: Resultado, form: FormData) => Promise<Resultado>;
  categorias: Categoria[];
  contas: Conta[];
  fornecedores: Pick<Fornecedor, "id" | "nome">[];
  hoje: string;
  lancamento?: Lancamento;
};

/** Formulário de lançamento (novo ou edição). No novo dá para parcelar. */
export function FormLancamento({ acao, categorias, contas, fornecedores, hoje, lancamento: l }: Props) {
  return (
    <FormAcao acao={acao} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" botao={l ? "Salvar" : "Lançar"} limpar={!l}>
      {l && <input type="hidden" name="id" value={l.id} />}
      <div>
        <label className="rotulo" htmlFor="tipo">Tipo</label>
        <select id="tipo" name="tipo" className="campo" defaultValue={l?.tipo ?? "saida"}>
          <option value="saida">Saída (pagar)</option>
          <option value="entrada">Entrada (receber)</option>
        </select>
      </div>
      <Campo rotulo="Descrição" name="descricao" required defaultValue={l?.descricao} className="lg:col-span-2" />
      <Campo rotulo={l ? "Valor (R$)" : "Valor total (R$)"} name="valor" inputMode="decimal" required defaultValue={l ? numeroCampo(l.valor) : ""} />
      <Campo rotulo="Vencimento" name="vencimento" type="date" defaultValue={l?.vencimento ?? hoje} />
      {!l && <Campo rotulo="Parcelas (mensais)" name="parcelas" inputMode="numeric" defaultValue="1" />}
      <div>
        <label className="rotulo" htmlFor="categoria_id">Categoria</label>
        <select id="categoria_id" name="categoria_id" className="campo" defaultValue={l?.categoria_id ?? ""}>
          <option value="">—</option>
          <optgroup label="Saídas">
            {categorias.filter((c) => c.tipo === "saida").map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </optgroup>
          <optgroup label="Entradas">
            {categorias.filter((c) => c.tipo === "entrada").map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </optgroup>
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="conta_id">Conta</label>
        <select id="conta_id" name="conta_id" className="campo" defaultValue={l?.conta_id ?? ""}>
          <option value="">—</option>
          {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="forma">Forma</label>
        <select id="forma" name="forma" className="campo" defaultValue={l?.forma ?? ""}>
          <option value="">—</option>
          {LISTA_FORMAS.map((f) => <option key={f} value={f}>{FORMAS[f]}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="fornecedor_id">Fornecedor</label>
        <select id="fornecedor_id" name="fornecedor_id" className="campo" defaultValue={l?.fornecedor_id ?? ""}>
          <option value="">—</option>
          {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 self-end pb-3 text-sm text-papel">
        <input type="checkbox" name="pago" defaultChecked={Boolean(l?.pago_em)} className="size-4 accent-amarelo" />
        Já foi pago
      </label>
      <Campo rotulo="Pago em" name="pago_em" type="date" defaultValue={l?.pago_em ?? ""} />
      <AreaTexto rotulo="Observações" name="observacoes" defaultValue={l?.observacoes ?? ""} className="sm:col-span-2" />
    </FormAcao>
  );
}
