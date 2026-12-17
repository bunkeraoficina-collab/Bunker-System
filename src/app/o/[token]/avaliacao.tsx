"use client";

import { useState, useTransition } from "react";
import { avaliarServico } from "./actions";

/** Pesquisa rápida depois da entrega: nota de 0 a 10 e um comentário opcional. */
export function Avaliacao({ token }: { token: string }) {
  const [nota, setNota] = useState<number | null>(null);
  const [comentario, setComentario] = useState("");
  const [r, setR] = useState<{ ok?: string; erro?: string }>({});
  const [pendente, iniciar] = useTransition();
  if (r.ok) return <p className="text-green-900">{r.ok}</p>;
  return (
    <div>
      <p className="font-medium">De 0 a 10, quanto você indicaria a oficina para um amigo?</p>
      <div className="mt-3 grid grid-cols-11 gap-1">
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            type="button"
            onClick={() => setNota(n)}
            aria-pressed={nota === n}
            className={`rounded py-2 font-mono text-sm ${nota === n ? "bg-amber-500 font-bold text-neutral-950" : "bg-neutral-100 text-neutral-700"}`}
          >
            {n}
          </button>
        ))}
      </div>
      <textarea
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
        placeholder="Quer contar algo? (opcional)"
        rows={3}
        maxLength={1000}
        className="mt-3 w-full rounded-md border border-neutral-300 px-3 py-2 outline-none focus:border-amber-500"
      />
      <button
        type="button"
        disabled={nota === null || pendente}
        onClick={() => iniciar(async () => setR(await avaliarServico(token, nota!, comentario)))}
        className="mt-2 w-full rounded-md bg-amber-500 px-4 py-3 font-bold text-neutral-950 disabled:opacity-50"
      >
        {pendente ? "Enviando..." : "Enviar avaliação"}
      </button>
      {r.erro && <p className="mt-2 text-red-700">{r.erro}</p>}
    </div>
  );
}
