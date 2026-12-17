import { SITUACOES } from "@/lib/formato";
import type { SituacaoOS } from "@/lib/tipos";

export function SeloSituacao({ situacao }: { situacao: SituacaoOS }) {
  const s = SITUACOES[situacao];
  return (
    <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${s.cor}`}>
      {s.rotulo}
    </span>
  );
}
