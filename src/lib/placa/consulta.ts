/**
 * Consulta de veículo pela placa em um serviço externo (pago por consulta).
 * A chave fica só no servidor: PLACA_API_KEY (Cloudflare → Variables and Secrets → Secret).
 * Hoje o serviço configurado é o SimplesAPI; para trocar, mude só este arquivo.
 */

export type DadosPlaca = {
  marca: string | null;
  modelo: string | null;
  ano: number | null;
  cor: string | null;
};

export type RespostaPlaca =
  | { ok: true; dados: DadosPlaca }
  | { ok: false; motivo: "sem_chave" | "invalida" | "nao_encontrada" | "falha"; mensagem: string };

/** Só letras e números, maiúsculas: ABC1D23 ou ABC1234. */
export function limparPlaca(valor: string): string {
  return valor.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export const placaValida = (p: string) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p);

export const consultaPlacaAtiva = () => Boolean(process.env.PLACA_API_KEY);

const maiusculaInicial = (s: string) =>
  s.toLowerCase().replace(/(^|[\s/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function numeroAno(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isInteger(n) && n > 1900 && n < 2100 ? n : null;
}

export async function consultarPlaca(placa: string): Promise<RespostaPlaca> {
  const chave = process.env.PLACA_API_KEY;
  if (!chave) {
    return { ok: false, motivo: "sem_chave", mensagem: "A consulta automática ainda não foi ligada. Preencha à mão." };
  }
  const limpa = limparPlaca(placa);
  if (!placaValida(limpa)) {
    return { ok: false, motivo: "invalida", mensagem: "Placa inválida. Confira as letras e os números." };
  }

  const base = process.env.PLACA_API_URL ?? "https://api.simplesapi.com.br/v1/vehicle/plate";
  let resp: Response;
  try {
    resp = await fetch(base, {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ plate: limpa }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, motivo: "falha", mensagem: "Não deu para consultar agora. Preencha à mão." };
  }

  if (resp.status === 404) {
    return { ok: false, motivo: "nao_encontrada", mensagem: "Placa não encontrada no serviço. Preencha à mão." };
  }
  if (resp.status === 422) {
    return { ok: false, motivo: "invalida", mensagem: "Placa inválida. Confira as letras e os números." };
  }
  if (!resp.ok) {
    return { ok: false, motivo: "falha", mensagem: "O serviço de consulta não respondeu. Preencha à mão." };
  }

  let json: unknown;
  try {
    json = await resp.json();
  } catch {
    return { ok: false, motivo: "falha", mensagem: "Resposta inesperada do serviço. Preencha à mão." };
  }
  const raiz = (json ?? {}) as Record<string, unknown>;
  const v = ((raiz.vehicle_info ?? raiz) ?? {}) as Record<string, unknown>;
  const marca = texto(v.brand);
  const modelo = texto(v.model);
  if (!marca && !modelo) {
    return { ok: false, motivo: "nao_encontrada", mensagem: "Placa não encontrada no serviço. Preencha à mão." };
  }
  return {
    ok: true,
    dados: {
      marca: marca ? maiusculaInicial(marca) : null,
      modelo,
      ano: numeroAno(v.model_year) ?? numeroAno(v.year) ?? numeroAno(v.manufacture_year),
      cor: texto(v.color) ? maiusculaInicial(texto(v.color)!) : null,
    },
  };
}
