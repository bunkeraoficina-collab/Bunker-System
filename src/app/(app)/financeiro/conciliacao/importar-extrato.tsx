"use client";

import { useState, useTransition } from "react";
import { decodificar, lerExtrato, type Extrato } from "@/lib/extrato";
import { data, moeda } from "@/lib/formato";
import { importarExtrato } from "./actions";

/** Lê o OFX/CSV no navegador, mostra a prévia e manda as linhas para o banco. */
export function ImportarExtrato({ conta }: { conta: string }) {
  const [arquivo, setArquivo] = useState("");
  const [extrato, setExtrato] = useState<Extrato | null>(null);
  const [estado, setEstado] = useState<{ erro?: string; ok?: string }>({});
  const [pendente, iniciar] = useTransition();

  async function abrir(f: File) {
    setEstado({});
    setExtrato(null);
    setArquivo(f.name);
    try {
      const texto = decodificar(new Uint8Array(await f.arrayBuffer()));
      const e = lerExtrato(f.name, texto);
      if (e.linhas.length === 0) throw new Error("Não achei lançamentos nesse arquivo.");
      setExtrato(e);
    } catch (err) {
      setEstado({ erro: err instanceof Error ? err.message : "Não deu para ler o arquivo." });
    }
  }

  function enviar() {
    if (!extrato) return;
    iniciar(async () => {
      try {
        const r = await importarExtrato({ conta, arquivo, formato: extrato.formato, inicio: extrato.inicio, fim: extrato.fim, saldoFinal: extrato.saldoFinal, linhas: extrato.linhas });
        setEstado(r);
        if (r.ok) setExtrato(null);
      } catch {
        setEstado({ erro: "Não deu para enviar. Confira a internet e tente de novo." });
      }
    });
  }

  const entradas = extrato?.linhas.filter((l) => l.valor > 0).reduce((s, l) => s + Math.round(l.valor * 100), 0) ?? 0;
  const saidas = extrato?.linhas.filter((l) => l.valor < 0).reduce((s, l) => s - Math.round(l.valor * 100), 0) ?? 0;

  return (
    <div className="cartao grid gap-3 p-4">
      <div>
        <label className="rotulo" htmlFor="extrato">Extrato do banco (OFX ou CSV)</label>
        <input id="extrato" type="file" accept=".ofx,.csv,.txt" className="campo" onChange={(e) => e.target.files?.[0] && abrir(e.target.files[0])} />
        <p className="mt-1 text-xs text-apagado">No app ou site do banco, procure &quot;exportar extrato&quot; em OFX (melhor) ou CSV. O mesmo período pode ser importado de novo: linhas repetidas não entram duas vezes.</p>
      </div>
      {extrato && (
        <div className="text-sm text-papel">
          <p>{extrato.linhas.length} lançamento(s) de {data(extrato.inicio)} a {data(extrato.fim)} · entradas {moeda(entradas / 100)} · saídas {moeda(saidas / 100)}
            {extrato.saldoFinal !== null && <> · saldo final no banco {moeda(extrato.saldoFinal)}</>}
            {extrato.ignoradas > 0 && <span className="text-apagado"> · {extrato.ignoradas} linha(s) de saldo ou sem valor ignoradas</span>}</p>
          <button type="button" className="botao mt-2" disabled={pendente} onClick={enviar}>{pendente ? "Importando..." : "Importar e casar"}</button>
        </div>
      )}
      {estado.erro && <p className="text-sm text-ferrugem" role="alert">{estado.erro}</p>}
      {estado.ok && <p className="text-sm text-verde" role="status">{estado.ok}</p>}
    </div>
  );
}
