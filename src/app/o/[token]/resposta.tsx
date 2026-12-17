"use client";

import { useState, useTransition } from "react";
import { moeda } from "@/lib/formato";
import type { Resultado } from "@/lib/tipos";
import { responderOrcamento } from "./actions";

export type ItemPublico = { id: string; tipo: "peca" | "servico"; descricao: string; quantidade: number; valor_unitario: number; situacao: string };

/** Lista do orçamento com caixinhas: o cliente desmarca o que não quer e confirma. */
export function RespostaOrcamento({ token, itens, desconto, podeResponder }: { token: string; itens: ItemPublico[]; desconto: number; podeResponder: boolean }) {
  const [marcados, setMarcados] = useState(() => new Set(itens.filter((i) => i.situacao === "aprovado").map((i) => i.id)));
  const [nome, setNome] = useState("");
  const [r, setR] = useState<Resultado>({});
  const [pendente, iniciar] = useTransition();
  const ativo = podeResponder && !r.ok;

  const bruto = itens.filter((i) => marcados.has(i.id)).reduce((s, i) => s + Number(i.quantidade) * Number(i.valor_unitario), 0);
  const total = Math.max(bruto - (marcados.size > 0 ? desconto : 0), 0);

  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const dados = new FormData();
    dados.set("token", token);
    dados.set("nome", nome);
    itens.filter((i) => !marcados.has(i.id)).forEach((i) => dados.append("recusado", i.id));
    iniciar(async () => setR(await responderOrcamento({}, dados)));
  }

  return (
    <form onSubmit={enviar}>
      <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
        {itens.map((i) => {
          const sim = marcados.has(i.id);
          return (
            <li key={i.id}>
              <label className={`flex items-start gap-3 px-4 py-3 ${ativo ? "cursor-pointer" : ""}`}>
                {ativo && (
                  <input type="checkbox" checked={sim} onChange={() => alternar(i.id)} className="mt-1 size-5 accent-amber-500 print:hidden" />
                )}
                <span className={`flex-1 ${sim ? "" : "text-neutral-400 line-through"}`}>
                  <span className="block font-medium">{i.descricao}</span>
                  <span className="text-xs uppercase text-neutral-500">
                    {i.tipo === "peca" ? "Peça" : "Serviço"}
                    {Number(i.quantidade) !== 1 && ` · ${String(Number(i.quantidade)).replace(".", ",")} x ${moeda(i.valor_unitario)}`}
                  </span>
                </span>
                <span className={`font-mono ${sim ? "" : "text-neutral-400 line-through"}`}>{moeda(Number(i.quantidade) * Number(i.valor_unitario))}</span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 space-y-1 text-right font-mono">
        {desconto > 0 && marcados.size > 0 && <p className="text-neutral-600">Desconto: -{moeda(desconto)}</p>}
        <p className="text-xl font-bold">Total: {moeda(total)}</p>
      </div>

      {ativo && (
        <div className="mt-6 space-y-3 print:hidden">
          <p className="text-sm text-neutral-600">Desmarque o que você não quer fazer agora. Depois escreva seu nome e confirme.</p>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Seu nome"
            className="w-full rounded-md border border-neutral-300 px-3 py-3 text-base outline-none focus:border-amber-500"
            maxLength={120}
          />
          <button type="submit" disabled={pendente} className="w-full rounded-md bg-amber-500 px-4 py-3 text-lg font-bold text-neutral-950 disabled:opacity-60">
            {pendente ? "Enviando..." : marcados.size > 0 ? `Aprovar ${moeda(total)}` : "Recusar orçamento"}
          </button>
        </div>
      )}
      {r.erro && <p className="mt-3 text-red-700" role="alert">{r.erro}</p>}
      {r.ok && <p className="mt-6 rounded-md bg-green-100 p-4 text-green-900" role="status">{r.ok}</p>}
    </form>
  );
}
