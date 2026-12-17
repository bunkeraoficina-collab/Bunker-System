"use client";

import { Check, Link2 } from "lucide-react";
import { useState } from "react";

/** Copia um texto (ex.: o link de aprovação) para a área de transferência. */
export function BotaoCopiar({ valor, texto }: { valor: string; texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      className="botao-secundario"
      onClick={async () => {
        await navigator.clipboard.writeText(valor);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2000);
      }}
    >
      {copiado ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />} {copiado ? "Copiado" : texto}
    </button>
  );
}
