"use client";

import { useState } from "react";
import { moeda } from "@/lib/formato";

type Opcao = { id: string; descricao: string; valor: number };

/** Campos para adicionar item à OS: escolher do catálogo preenche descrição e valor. */
export function CamposItemNovo({
  pecas,
  servicos,
  mecanicos,
}: {
  pecas: Opcao[];
  servicos: Opcao[];
  mecanicos: { id: string; nome: string }[];
}) {
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [tipo, setTipo] = useState<"peca" | "servico">("servico");

  function escolher(v: string) {
    const lista = v.startsWith("p:") ? pecas : servicos;
    const item = lista.find((o) => o.id === v.slice(2));
    if (item) {
      setDescricao(item.descricao);
      setValor(String(item.valor).replace(".", ","));
      setTipo(v.startsWith("p:") ? "peca" : "servico");
    }
  }

  return (
    <>
      <div className="sm:col-span-2 lg:col-span-6">
        <label className="rotulo" htmlFor="catalogo">Do catálogo (opcional)</label>
        <select id="catalogo" name="catalogo" className="campo" defaultValue="" onChange={(e) => escolher(e.target.value)}>
          <option value="">Item avulso, escrever abaixo</option>
          {servicos.length > 0 && (
            <optgroup label="Serviços">
              {servicos.map((s) => (
                <option key={s.id} value={`s:${s.id}`}>{s.descricao} · {moeda(s.valor)}</option>
              ))}
            </optgroup>
          )}
          {pecas.length > 0 && (
            <optgroup label="Peças">
              {pecas.map((p) => (
                <option key={p.id} value={`p:${p.id}`}>{p.descricao} · {moeda(p.valor)}</option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="tipo">Tipo</label>
        <select id="tipo" name="tipo" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as "peca" | "servico")}>
          <option value="servico">Serviço</option>
          <option value="peca">Peça</option>
        </select>
      </div>
      <div className="sm:col-span-2 lg:col-span-2">
        <label className="rotulo" htmlFor="descricao">Descrição *</label>
        <input id="descricao" name="descricao" required className="campo" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </div>
      <div>
        <label className="rotulo" htmlFor="quantidade">Qtd.</label>
        <input id="quantidade" name="quantidade" inputMode="decimal" defaultValue="1" className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="valor_unitario">Valor un. (R$)</label>
        <input id="valor_unitario" name="valor_unitario" inputMode="decimal" className="campo" value={valor} onChange={(e) => setValor(e.target.value)} />
      </div>
      <div>
        <label className="rotulo" htmlFor="mecanico_item">Mecânico</label>
        <select id="mecanico_item" name="mecanico_id" className="campo" defaultValue="">
          <option value="">—</option>
          {mecanicos.map((m) => (
            <option key={m.id} value={m.id}>{m.nome}</option>
          ))}
        </select>
      </div>
    </>
  );
}
