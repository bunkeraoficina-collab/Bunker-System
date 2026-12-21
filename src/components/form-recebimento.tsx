"use client";

import { useState } from "react";
import { FormAcao } from "@/components/form-acao";
import { contaPadrao, FORMAS, LISTA_FORMAS } from "@/lib/dinheiro";
import { BANDEIRAS } from "@/lib/recebiveis";
import type { Conta, FormaPagamento, MaquinaCartao, Resultado } from "@/lib/tipos";

/** Identificador único deste envio: muda quando o formulário é recriado depois de salvar.
 *  Clique duplo ou reenvio da rede mandam a mesma chave, e o banco não grava duas vezes. */
function ChaveDoEnvio() {
  const [chave] = useState(() => crypto.randomUUID());
  return <input type="hidden" name="chave" value={chave} />;
}

/** Recebimento de OS: a conta muda sozinha conforme a forma, e crédito pede parcelas. */
export function FormRecebimento({
  acao,
  osId,
  falta,
  contas,
  maquinas = [],
}: {
  acao: (anterior: Resultado, form: FormData) => Promise<Resultado>;
  osId: string;
  falta: number;
  contas: Conta[];
  maquinas?: MaquinaCartao[];
}) {
  const [forma, setForma] = useState<FormaPagamento>("pix");
  const valor = falta > 0 ? falta.toFixed(2).replace(".", ",") : "";

  return (
    <FormAcao acao={acao} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" botao="Receber" enviando="Lançando..." limpar>
      <input type="hidden" name="os_id" value={osId} />
      <ChaveDoEnvio />
      <div>
        <label className="rotulo" htmlFor="forma">Forma</label>
        <select id="forma" name="forma" className="campo" value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
          {LISTA_FORMAS.map((f) => (
            <option key={f} value={f}>{FORMAS[f]}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="valor">Valor (R$)</label>
        <input id="valor" name="valor" className="campo" inputMode="decimal" defaultValue={valor} required />
      </div>
      <div>
        <label className="rotulo" htmlFor="conta_id">Cai na conta</label>
        <select key={forma} id="conta_id" name="conta_id" className="campo" defaultValue={contaPadrao(contas, forma)}>
          {contas.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>
      </div>
      {(forma === "debito" || forma === "credito") && maquinas.length > 0 && (
        <div>
          <label className="rotulo" htmlFor="maquina_id">Máquina</label>
          <select id="maquina_id" name="maquina_id" className="campo" defaultValue="">
            <option value="">—</option>
            {maquinas.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </div>
      )}
      {(forma === "debito" || forma === "credito") && (
        <div>
          <label className="rotulo" htmlFor="bandeira">Bandeira</label>
          <select id="bandeira" name="bandeira" className="campo" defaultValue="">
            <option value="">—</option>
            {BANDEIRAS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="rotulo" htmlFor="juros">Juros dentro do valor (R$)</label>
        <input id="juros" name="juros" className="campo" inputMode="decimal" placeholder="0,00" />
      </div>
      <div>
        <label className="rotulo" htmlFor="desconto">Desconto na hora (R$)</label>
        <input id="desconto" name="desconto" className="campo" inputMode="decimal" placeholder="0,00" />
      </div>
      {forma === "credito" && (
        <div>
          <label className="rotulo" htmlFor="parcelas">Parcelas</label>
          <input id="parcelas" name="parcelas" className="campo" inputMode="numeric" defaultValue="1" />
        </div>
      )}
    </FormAcao>
  );
}
