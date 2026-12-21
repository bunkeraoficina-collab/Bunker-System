"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { copiaManual } from "./actions";

export function BotaoCopiaAgora() {
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="botao"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            setMsg({});
            const r = await copiaManual();
            setMsg(r.ok ? { ok: `Cópia guardada: ${r.arquivo}` } : { erro: r.erro });
            router.refresh();
          })
        }
      >
        {pendente ? "Fazendo a cópia..." : "Fazer cópia agora"}
      </button>
      {msg.ok && <p className="text-sm text-verde" role="status">{msg.ok}</p>}
      {msg.erro && <p className="text-sm text-ferrugem" role="alert">{msg.erro}</p>}
    </div>
  );
}
