"use client";

import { useState, useTransition } from "react";
import type { Resultado } from "@/lib/tipos";

/** Botão que chama uma Server Action com campos fixos (mudar situação, remover item...). */
export function BotaoAcao({
  acao,
  campos,
  children,
  className = "botao-secundario",
  titulo,
}: {
  acao: (anterior: Resultado, form: FormData) => Promise<Resultado>;
  campos: Record<string, string>;
  children: React.ReactNode;
  className?: string;
  titulo?: string;
}) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string>();

  return (
    <>
      <button
        type="button"
        title={titulo}
        aria-label={titulo}
        disabled={pendente}
        className={`${className} ${pendente ? "opacity-60" : ""}`}
        onClick={() =>
          iniciar(async () => {
            const dados = new FormData();
            Object.entries(campos).forEach(([k, v]) => dados.set(k, v));
            const r = await acao({}, dados);
            setErro(r?.erro);
          })
        }
      >
        {children}
      </button>
      {erro && <span className="text-xs text-ferrugem" role="alert">{erro}</span>}
    </>
  );
}
