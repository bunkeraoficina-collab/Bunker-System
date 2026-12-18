/**
 * Consulta de CPF por um serviço externo (pago por consulta): hoje o CPF.CNPJ, pacote 7 (CPF B),
 * que devolve nome completo e data de nascimento a partir do CPF.
 *
 * Chave: CPF_API_KEY (Cloudflare → Variables and Secrets → Secret). É o token da conta CPF.CNPJ.
 * Opcional: CPF_API_PACOTE (padrão 7; o 26 também devolve a situação na Receita, por R$ 0,37).
 * O token vai no caminho da URL por exigência do serviço: nunca registre essa URL em log.
 * Para trocar de serviço, mude só este arquivo.
 *
 * LGPD: só consulte depois de avisar o cliente. O dado devolvido é pessoal: não vai para log.
 */
import { soDigitos } from "@/lib/documento";

export type DadosCpf = {
  nome: string;
  nascimento: string | null; // AAAA-MM-DD
  situacao: string | null; // só nos pacotes que trazem (REGULAR, SUSPENSA...)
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

const ERROS: Record<number, string> = {
  100: "CPF inválido. Confira os números.",
  101: "CPF inválido. Confira os números.",
  102: "CPF não encontrado no serviço. Preencha à mão.",
  1000: "A chave do serviço está presa a um IP. No painel do CPF.CNPJ, libere para qualquer IP.",
  1001: "Acabou o saldo da consulta de CPF. Recarregue na conta do CPF.CNPJ.",
  1002: "A conta do CPF.CNPJ está suspensa ou inativa.",
  1003: "Esse CPF acabou de ser consultado. Espere 1 minuto.",
  1004: "O pacote de consulta configurado não está disponível.",
  1007: "Muitas consultas seguidas. Espere um minuto.",
  1008: "Muitas consultas seguidas. Espere um minuto.",
  1010: "Esse CPF não está disponível para consulta. Preencha à mão.",
};

export async function consultarCpf(cpf: string): Promise<RespostaCpf> {
  const chave = process.env.CPF_API_KEY;
  if (!chave) return { ok: false, mensagem: "A consulta de CPF ainda não foi ligada. Preencha à mão." };

  const digitos = soDigitos(cpf);
  if (digitos.length !== 11) return { ok: false, mensagem: "CPF inválido. Confira os números." };
  const pacote = /^\d{1,3}$/.test(process.env.CPF_API_PACOTE ?? "") ? process.env.CPF_API_PACOTE : "7";

  let resp: Response;
  try {
    resp = await fetch(`https://api.cpfcnpj.com.br/${encodeURIComponent(chave)}/${pacote}/${digitos}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return { ok: false, mensagem: "Não deu para consultar agora. Preencha à mão." };
  }

  let json: unknown = null;
  try {
    json = await resp.json();
  } catch {
    /* resposta sem JSON */
  }
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;

  if (o.status !== 1) {
    const codigo = Number(o.erroCodigo);
    return { ok: false, mensagem: ERROS[codigo] ?? "O serviço de consulta não respondeu. Preencha à mão." };
  }

  const nome = typeof o.nome === "string" ? o.nome.trim() : "";
  if (!nome) return { ok: false, mensagem: "O serviço não devolveu o nome. Preencha à mão." };

  const situacaoBruta = [o.situacao, o.situacaoReceita, o.situacaoCadastral].find((v) => typeof v === "string" && v.trim()) as
    | string
    | undefined;
  const situacao = situacaoBruta ? situacaoBruta.trim().toUpperCase() : null;
  const obito = o.obito ?? o.dataObito ?? o.anoObito;

  return {
    ok: true,
    dados: {
      nome: nomeProprio(nome),
      nascimento: typeof o.nascimento === "string" ? normalizarNascimento(o.nascimento) : null,
      situacao,
      falecido: situacao === "TITULAR FALECIDO" || Boolean(obito),
    },
  };
}
