import { Search } from "lucide-react";

/** Caixa de busca simples (GET), mantém os outros filtros da página. */
export function Busca({
  valor,
  placeholder,
  ocultos = {},
}: {
  valor?: string;
  placeholder: string;
  ocultos?: Record<string, string | undefined>;
}) {
  return (
    <form className="relative flex-1" role="search">
      {Object.entries(ocultos).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-apagado" size={18} aria-hidden />
      <input name="q" defaultValue={valor} placeholder={placeholder} className="campo pl-10" aria-label={placeholder} />
    </form>
  );
}

/** Texto seguro para usar dentro de filtros .or() / .ilike() do Supabase. */
export function termoBusca(q: string | string[] | undefined): string {
  return String(Array.isArray(q) ? q[0] : q ?? "")
    // Tira tudo que o PostgREST usa como separador ou curinga dentro de .or().
    .replace(/[%,()*\\"'`:;{}[\]<>]/g, " ")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 60);
}
