import { moeda } from "@/lib/formato";

/** Ranking em barras horizontais (uma cor só): nome e valor em texto, a barra mostra o tamanho. */
export function BarrasHorizontais({ itens, cor, vazio = "Nada no período." }: { itens: { nome: string; valor: number }[]; cor: string; vazio?: string }) {
  const maximo = Math.max(1, ...itens.map((i) => i.valor));
  const total = itens.reduce((s, i) => s + i.valor, 0);
  if (itens.length === 0) return <p className="text-sm text-apagado">{vazio}</p>;
  return (
    <ul className="space-y-2">
      {itens.map((i) => (
        <li key={i.nome} title={`${i.nome}: ${moeda(i.valor)} (${Math.round((i.valor / (total || 1)) * 100)}%)`}>
          <div className="flex justify-between gap-2 text-sm">
            <span className="truncate text-texto">{i.nome}</span>
            <span className="font-mono text-papel">{moeda(i.valor)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-parede">
            <div className={`h-2 rounded-full ${cor}`} style={{ width: `${Math.max((i.valor / maximo) * 100, 1)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
