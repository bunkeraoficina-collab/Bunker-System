/**
 * Consulta de CPF na Receita Federal por um serviço externo (pago por consulta).
 * Confere CPF + data de nascimento e devolve o nome e a situação cadastral.
 * A chave fica só no servidor: CPF_API_KEY (Cloudflare → Variables and Secrets → Secret).
 * Hoje o serviço configurado é o CPFHub.io; para trocar, mude só este arquivo.
 *
 * LGPD: só consulte depois de avisar o cliente. O dado devolvido é pessoal: não vai para log.
 */
import { soDigitos } from "@/lib/documento";

export type DadosCpf = {
  nome: string;
  nascimento: string; // AAAA-MM-DD
  situacao: string; // REGULAR, SUSPENSA, ...
  falecido: boolean;
};

export type RespostaCpf = { ok: true; dados: DadosCpf } | { ok: false; mensagem: string };

export const consultaCpfAtiva = () => Boolean(process.env.CPF_API_KEY);

const MINUSCULAS = new Set(["da", "de", "do", "das", "dos", "e"]);
const nomeProprio = (s: string) =>
  s
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");

/** Aceita AAAA-MM-DD ou DD/MM/AAAA. */
export function normalizarNascimento(v: string): string | null {
  const t = v.trim();
  let a: string, m: string, d: string;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const br = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(t);
  if (iso) [, a, m, d] = iso;
  else if (br) [, d, m, a] = br;
  else return null;
  const data = new Date(Date.UTC(+a, +m - 1, +d));
  if (data.getUTCFullYear() !== +a || data.getUTCMonth() !== +m - 1 || data.getUTCDate() !== +d) return null;
  if (+a < 1900 || data.getTime() > Date.now()) return null;
  return `${a}-${m}-${d}`;
}

/** Idade em anos completos na data de hoje (fuso de São Paulo). */
export function idadeEm(nascimento: string, hoje: string): number {
  const [a, m, d] = nascimento.split("-").map(Number);
  const [ha, hm, hd] = hoje.split("-").map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

export async function consultarCpf(cpf: string, nascimento: string): Promise<RespostaCpf> {
  const chave = process.env.CPF_API_KEY;
  if (!chave) return { ok: false, mensagem: "A consulta de CPF ainda não foi ligada. Preencha à mão." };

  const digitos = soDigitos(cpf);
  const nasc = normalizarNascimento(nascimento);
  if (!nasc) return { ok: false, mensagem: "Data de nascimento inválida." };

  const url = process.env.CPF_API_URL ?? "https://api.cpfhub.io/cpf/realtime";
  let resp: Response;
  try {
    resp = await fetch(url, {
      method: "POST",
      headers: { "x-api-key": chave, "Content-Type": "application/json" },
      body: JSON.stringify({ cpf: digitos, birthDate: nasc }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return { ok: false, mensagem: "Não deu para consultar agora. Preencha à mão." };
  }

  if (resp.status === 400 || resp.status === 422) {
    return { ok: false, mensagem: "O CPF não confere com essa data de nascimento. Confira os dois." };
  }
  if (resp.status === 429) return { ok: false, mensagem: "Muitas consultas seguidas. Espere um minuto." };
  if (!resp.ok) return { ok: false, mensagem: "O serviço de consulta não respondeu. Preencha à mão." };

  let json: unknown;
  try {
    json = await resp.json();
  } catch {
    return { ok: false, mensagem: "Resposta inesperada do serviço. Preencha à mão." };
  }
  const raiz = (json ?? {}) as Record<string, unknown>;
  const o = ((raiz.data ?? raiz) ?? {}) as Record<string, unknown>;
  const nome = typeof o.name === "string" ? o.name.trim() : "";
  const situacao = typeof o.situation === "string" ? o.situation.trim().toUpperCase() : "";
  if (!nome) return { ok: false, mensagem: "O serviço não devolveu o nome. Preencha à mão." };

  return {
    ok: true,
    dados: {
      nome: nomeProprio(nome),
      nascimento: nasc,
      situacao: situacao || "DESCONHECIDA",
      falecido: situacao === "TITULAR FALECIDO" || (o.deathYear !== null && o.deathYear !== undefined),
    },
  };
}
