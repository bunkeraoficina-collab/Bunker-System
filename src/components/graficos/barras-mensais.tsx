"use client";

import { useState } from "react";
import { moeda } from "@/lib/formato";

export type PontoMensal = { rotulo: string; entradas: number; saidas: number };

/** Entradas x saídas por mês: barras lado a lado, um eixo, dica ao passar o mouse e tabela para leitura. */
export function BarrasMensais({ pontos }: { pontos: PontoMensal[] }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const maximo = Math.max(1, ...pontos.flatMap((p) => [p.entradas, p.saidas]));
  const ponto = ativo === null ? null : pontos[ativo];

  return (
    <figure>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-texto">
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-verde" aria-hidden /> Entradas</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-ferrugem" aria-hidden /> Saídas</span>
        <span className="ml-auto min-h-4 font-mono text-papel" aria-live="polite">
          {ponto && `${ponto.rotulo}: entradas ${moeda(ponto.entradas)} · saídas ${moeda(ponto.saidas)} · resultado ${moeda(ponto.entradas - ponto.saidas)}`}
        </span>
      </div>
      <div className="relative flex h-48 items-end gap-1 border-b border-aco" onMouseLeave={() => setAtivo(null)}>
        {[0.25, 0.5, 0.75].map((f) => (
          <div key={f} className="pointer-events-none absolute inset-x-0 border-t border-borda" style={{ bottom: `${f * 100}%` }} aria-hidden />
        ))}
        {pontos.map((p, i) => (
          <button
            key={p.rotulo}
            type="button"
            onMouseEnter={() => setAtivo(i)}
            onFocus={() => setAtivo(i)}
            onBlur={() => setAtivo(null)}
            aria-label={`${p.rotulo}: entradas ${moeda(p.entradas)}, saídas ${moeda(p.saidas)}`}
            className={`relative flex h-full flex-1 items-end justify-center gap-0.5 rounded-t ${ativo === i ? "bg-parede" : ""}`}
          >
            <span className="w-[40%] max-w-5 rounded-t bg-verde" style={{ height: `${(p.entradas / maximo) * 100}%` }} />
            <span className="w-[40%] max-w-5 rounded-t bg-ferrugem" style={{ height: `${(p.saidas / maximo) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-1">
        {pontos.map((p) => (
          <span key={p.rotulo} className="flex-1 text-center font-mono text-[10px] text-apagado">{p.rotulo}</span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-apagado">Ver em tabela</summary>
        <table className="mt-2 w-full font-mono text-xs">
          <thead className="text-left text-apagado"><tr><th>Mês</th><th className="text-right">Entradas</th><th className="text-right">Saídas</th><th className="text-right">Resultado</th></tr></thead>
          <tbody>
            {pontos.map((p) => (
              <tr key={p.rotulo}><td>{p.rotulo}</td><td className="text-right">{moeda(p.entradas)}</td><td className="text-right">{moeda(p.saidas)}</td><td className="text-right">{moeda(p.entradas - p.saidas)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
