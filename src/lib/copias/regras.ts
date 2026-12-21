/**
 * Regras puras da cópia de segurança fora do banco (nomes, retenção, alerta). Sem Cloudflare
 * nem Supabase, para testar no Node.
 */

export type TipoCopia = "diaria" | "mensal" | "antes_importacao" | "manual";

/** Pasta de cada tipo no R2 e quantas cópias ficam guardadas. */
export const PASTAS: Record<TipoCopia, { pasta: string; manter: number; rotulo: string }> = {
  diaria: { pasta: "diarias", manter: 30, rotulo: "Diária" },
  mensal: { pasta: "mensais", manter: 12, rotulo: "Mensal" },
  antes_importacao: { pasta: "antes-importacao", manter: 20, rotulo: "Antes de importar" },
  manual: { pasta: "manuais", manter: 10, rotulo: "Manual" },
};

/** Data e hora em São Paulo, em partes. */
function partesSP(agora: Date) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(agora).map((x) => [x.type, x.value]));
  return { ano: p.year, mes: p.month, dia: p.day, hora: p.hour, min: p.minute, seg: p.second };
}

/**
 * Nome do arquivo no R2. Diária: um por dia (rodar de novo no mesmo dia substitui).
 * Mensal: um por mês. As outras: uma por momento.
 */
export function nomeCopia(tipo: TipoCopia, agora: Date): string {
  const { ano, mes, dia, hora, min, seg } = partesSP(agora);
  const pasta = PASTAS[tipo].pasta;
  if (tipo === "diaria") return `${pasta}/${ano}-${mes}-${dia}.zip`;
  if (tipo === "mensal") return `${pasta}/${ano}-${mes}.zip`;
  return `${pasta}/${ano}-${mes}-${dia}_${hora}-${min}-${seg}.zip`;
}

/** Nome aceito para baixar (evita pedir qualquer coisa do armazenamento). */
export function nomeValido(nome: string): boolean {
  return /^(diarias|mensais|antes-importacao|manuais)\/\d{4}-\d{2}(-\d{2}(_\d{2}-\d{2}-\d{2})?)?\.zip$/.test(nome);
}

/**
 * O que apagar para ficar dentro da retenção: em cada pasta, ficam as N mais novas
 * (o nome tem a data, então a ordem do nome é a ordem do tempo). Arquivo fora das
 * pastas conhecidas nunca é apagado.
 */
export function paraApagar(nomes: string[]): string[] {
  const apagar: string[] = [];
  for (const { pasta, manter } of Object.values(PASTAS)) {
    const daPasta = nomes.filter((n) => n.startsWith(`${pasta}/`) && nomeValido(n)).sort().reverse();
    apagar.push(...daPasta.slice(manter));
  }
  return apagar;
}

export type RegistroCopia = { criada_em: string; tipo: TipoCopia; ok: boolean; erro: string | null };

/** Horas sem cópia que já contam como atraso (a diária roda uma vez por dia). */
export const HORAS_ATRASO = 30;

/**
 * Alerta mostrado ao dono no topo do sistema. `registros` vem do mais novo para o mais antigo.
 * Sem alerta: devolve null.
 */
export function alertaCopias(registros: RegistroCopia[], agora: Date): string | null {
  const ultimaOk = registros.find((r) => r.ok && (r.tipo === "diaria" || r.tipo === "mensal"));
  const ultima = registros[0];
  if (ultima && !ultima.ok) return `A última cópia de segurança falhou: ${ultima.erro ?? "erro desconhecido"}`;
  if (!ultimaOk) return "A cópia automática diária ainda não está funcionando.";
  const horas = (agora.getTime() - new Date(ultimaOk.criada_em).getTime()) / 3_600_000;
  if (horas > HORAS_ATRASO) return `Sem cópia automática há ${Math.floor(horas)} horas.`;
  return null;
}

/** Contagem por tabela a partir do manifesto (para o registro e os metadados do R2). */
export function contagemPorTabela(tabelas: Record<string, { linhas: number }>): Record<string, number> {
  return Object.fromEntries(Object.entries(tabelas).map(([k, v]) => [k, v.linhas]));
}
