/** CEP: máscara e consultas gratuitas (ViaCEP, com BrasilAPI de reserva). Sem chave, sem cadastro. */

export type EnderecoCep = {
  cep: string; // 00000-000
  rua: string;
  bairro: string;
  cidade: string;
  uf: string;
};

export const limparCep = (v: string) => v.replace(/\D/g, "").slice(0, 8);
export const cepValido = (v: string) => /^\d{8}$/.test(limparCep(v));
export const mascararCep = (v: string) => limparCep(v).replace(/^(\d{5})(\d)/, "$1-$2");

const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
export const ufValida = (v: string) => UFS.has(v.toUpperCase());

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function pegarJson(url: string): Promise<{ status: number; json: unknown } | null> {
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6_000) });
    const json = r.ok ? await r.json().catch(() => null) : null;
    return { status: r.status, json };
  } catch {
    return null;
  }
}

function doViaCep(o: Record<string, unknown>): EnderecoCep {
  return {
    cep: mascararCep(texto(o.cep)),
    rua: texto(o.logradouro),
    bairro: texto(o.bairro),
    cidade: texto(o.localidade),
    uf: texto(o.uf).toUpperCase(),
  };
}

/** Endereço de um CEP. `null` = o CEP não existe; `"falha"` = nenhum serviço respondeu. */
export async function buscarCep(cep: string): Promise<EnderecoCep | null | "falha"> {
  const c = limparCep(cep);
  if (c.length !== 8) return null;

  const via = await pegarJson(`https://viacep.com.br/ws/${c}/json/`);
  if (via?.json && typeof via.json === "object") {
    const o = via.json as Record<string, unknown>;
    if (o.erro) return null;
    return doViaCep(o);
  }
  if (via?.status === 400) return null;

  const br = await pegarJson(`https://brasilapi.com.br/api/cep/v2/${c}`);
  if (br?.json && typeof br.json === "object") {
    const o = br.json as Record<string, unknown>;
    return {
      cep: mascararCep(texto(o.cep) || c),
      rua: texto(o.street),
      bairro: texto(o.neighborhood),
      cidade: texto(o.city),
      uf: texto(o.state).toUpperCase(),
    };
  }
  if (br?.status === 404) return null;
  return "falha";
}

/** Busca reversa: CEPs possíveis para UF + cidade + parte do nome da rua (até 50). */
export async function buscarCepPorEndereco(uf: string, cidade: string, rua: string): Promise<EnderecoCep[] | "falha"> {
  const r = await pegarJson(
    `https://viacep.com.br/ws/${encodeURIComponent(uf.toUpperCase())}/${encodeURIComponent(cidade.trim())}/${encodeURIComponent(rua.trim())}/json/`,
  );
  if (!r) return "falha";
  if (r.status === 400) return [];
  if (!Array.isArray(r.json)) return "falha";
  return (r.json as Record<string, unknown>[]).filter((o) => o && typeof o === "object" && !o.erro).map(doViaCep);
}

/** Texto do endereço como fica gravado no cliente. */
export function comporEndereco(p: { rua: string; numero?: string; complemento?: string; bairro: string; cidade: string; uf: string; cep: string }): string {
  const linha1 = [p.rua, p.numero?.trim() && `nº ${p.numero.trim()}`, p.complemento?.trim()].filter(Boolean).join(", ");
  const cidadeUf = [p.cidade, p.uf].filter(Boolean).join("/");
  return [linha1, p.bairro, cidadeUf, p.cep && `CEP ${p.cep}`].filter(Boolean).join(" - ");
}
