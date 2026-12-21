// Cópia de segurança fora do banco: nomes por data de São Paulo, retenção (30 diárias,
// 12 mensais, 20 antes de importar, 10 manuais) e o alerta para o dono.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertaCopias, nomeCopia, nomeValido, paraApagar, type RegistroCopia } from "@/lib/copias/regras";

test("nomes usam a data de São Paulo", () => {
  const madrugada = new Date("2026-12-22T06:00:00Z"); // 03:00 em SP, dia 22
  assert.equal(nomeCopia("diaria", madrugada), "diarias/2026-12-22.zip");
  assert.equal(nomeCopia("mensal", madrugada), "mensais/2026-12.zip");
  const noite = new Date("2026-12-22T01:30:05Z"); // 22:30 do dia 21 em SP
  assert.equal(nomeCopia("diaria", noite), "diarias/2026-12-21.zip");
  assert.equal(nomeCopia("antes_importacao", noite), "antes-importacao/2026-12-21_22-30-05.zip");
  for (const t of ["diaria", "mensal", "antes_importacao", "manual"] as const) assert.ok(nomeValido(nomeCopia(t, noite)));
});

test("download só aceita nomes de cópia", () => {
  assert.ok(!nomeValido("../segredo"));
  assert.ok(!nomeValido("diarias/../../x.zip"));
  assert.ok(!nomeValido("outra/2026-12-21.zip"));
  assert.ok(nomeValido("mensais/2026-12.zip"));
});

test("retenção: ficam 30 diárias e 12 mensais, as mais novas", () => {
  const diarias = Array.from({ length: 45 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 10, 1) + i * 86_400_000);
    return `diarias/${d.toISOString().slice(0, 10)}.zip`;
  });
  const mensais = Array.from({ length: 15 }, (_, i) => `mensais/${2025 + Math.floor((i + 9) / 12)}-${String(((i + 9) % 12) + 1).padStart(2, "0")}.zip`);
  const manuais = Array.from({ length: 12 }, (_, i) => `manuais/2026-12-${String(i + 1).padStart(2, "0")}_10-00-00.zip`);
  const estranho = "leia-me.txt";
  const apagar = paraApagar([...diarias, ...mensais, ...manuais, estranho]);
  const sobra = (pasta: string, lista: string[]) => lista.filter((n) => n.startsWith(pasta) && !apagar.includes(n));

  assert.equal(sobra("diarias/", diarias).length, 30);
  assert.deepEqual(sobra("diarias/", diarias), diarias.slice(-30), "as 30 mais novas ficam");
  assert.equal(sobra("mensais/", mensais).length, 12);
  assert.deepEqual(sobra("mensais/", mensais), mensais.slice(-12));
  assert.equal(sobra("manuais/", manuais).length, 10);
  assert.ok(!apagar.includes(estranho), "arquivo desconhecido nunca é apagado");
  assert.deepEqual(paraApagar(diarias.slice(0, 5)), [], "com poucas, nada sai");
});

const r = (criada_em: string, ok: boolean, tipo: RegistroCopia["tipo"] = "diaria", erro: string | null = null): RegistroCopia => ({ criada_em, tipo, ok, erro });

test("alerta: nunca rodou, falhou, atrasou ou em dia", () => {
  const agora = new Date("2026-12-22T12:00:00Z");
  assert.match(alertaCopias([], agora)!, /ainda não está funcionando/);
  assert.match(alertaCopias([r("2026-12-22T06:00:00Z", false, "diaria", "Bucket sumiu"), r("2026-12-21T06:00:00Z", true)], agora)!, /falhou: Bucket sumiu/);
  assert.match(alertaCopias([r("2026-12-20T06:00:00Z", true)], agora)!, /há 54 horas/);
  assert.equal(alertaCopias([r("2026-12-22T06:00:00Z", true), r("2026-12-21T06:00:00Z", true)], agora), null);
  // Só cópia manual não conta como automática.
  assert.match(alertaCopias([r("2026-12-22T10:00:00Z", true, "manual")], agora)!, /ainda não está funcionando/);
});

// ---------------------------------------------------------------------------
// Cópia completa com R2 e banco de mentira
// ---------------------------------------------------------------------------
import { executarCopia, type Armazenamento } from "@/lib/copias/nucleo";
import { lerZip } from "@/lib/zip";

function r2Falso(inicial: string[] = []) {
  const objetos = new Map<string, { dados: Uint8Array; meta?: Record<string, string> }>(inicial.map((k) => [k, { dados: new Uint8Array() }]));
  const r2: Armazenamento = {
    put: async (k, v, o) => void objetos.set(k, { dados: v, meta: o?.customMetadata }),
    get: async () => null,
    head: async (k) => (objetos.has(k) ? {} : null),
    list: async () => ({ objects: [...objetos.keys()].map((key) => ({ key, size: 0, uploaded: new Date() })), truncated: false }),
    delete: async (ks) => void [ks].flat().forEach((k) => objetos.delete(k)),
  };
  return { r2, objetos };
}

function bancoFalso(retrato: unknown) {
  const chamadas: { fn: string; args?: Record<string, unknown> }[] = [];
  return {
    chamadas,
    supabase: {
      rpc: async (fn: string, args?: Record<string, unknown>) => {
        chamadas.push({ fn, args });
        if (fn.startsWith("exportar_dados")) return retrato === "erro" ? { data: null, error: { message: "sem permissão" } } : { data: retrato, error: null };
        return { data: "id", error: null };
      },
    } as never,
  };
}

const RETRATO = {
  versao_formato: 2, versao_banco: "20261221000500", gerado_em: "2026-12-22T06:00:00Z",
  tabelas: { clientes: { colunas: ["id", "nome"], total: 2 }, agendamentos: { colunas: ["id"], total: 0 } },
  somas: {}, linhas: { clientes: [{ id: "a", nome: "Ana" }, { id: "b", nome: "Beto" }], agendamentos: [] },
};

test("diária: guarda o ZIP, cria a mensal do mês, registra contagem e aplica retenção", async () => {
  const antigas = Array.from({ length: 30 }, (_, i) => `diarias/2026-11-${String(i + 1).padStart(2, "0")}.zip`);
  const { r2, objetos } = r2Falso(antigas);
  const { supabase, chamadas } = bancoFalso(RETRATO);
  const r = await executarCopia(supabase, r2, "diaria", true, new Date("2026-12-22T06:00:00Z"));

  assert.deepEqual(r, { ok: true, arquivo: "diarias/2026-12-22.zip" });
  assert.equal(chamadas[0].fn, "exportar_dados_interno", "o Worker usa a exportação do sistema");
  const zip = await lerZip(objetos.get("diarias/2026-12-22.zip")!.dados, 10_000_000);
  const manifesto = JSON.parse(new TextDecoder().decode(zip.get("manifesto.json")!));
  assert.equal(manifesto.versao_formato, 2);
  assert.equal(manifesto.tabelas.clientes.linhas, 2);
  assert.equal(objetos.get("diarias/2026-12-22.zip")!.meta!.linhas, "2");
  assert.ok(objetos.has("mensais/2026-12.zip"), "primeira do mês vira mensal");
  assert.equal([...objetos.keys()].filter((k) => k.startsWith("diarias/")).length, 30, "ficam 30 diárias");
  assert.ok(!objetos.has("diarias/2026-11-01.zip"), "a mais antiga saiu");
  const registros = chamadas.filter((c) => c.fn === "registrar_copia_sistema");
  assert.deepEqual(registros.map((c) => c.args!.p_tipo), ["diaria", "mensal"]);
  assert.deepEqual(registros[0].args!.p_tabelas, { agendamentos: 0, clientes: 2 });
});

test("dono logado usa a exportação da tela; falha do banco vira registro de falha", async () => {
  const { r2, objetos } = r2Falso();
  const { supabase, chamadas } = bancoFalso("erro");
  const r = await executarCopia(supabase, r2, "antes_importacao", false);
  assert.equal(r.ok, false);
  assert.match(r.erro!, /sem permissão/);
  assert.equal(chamadas[0].fn, "exportar_dados");
  assert.equal(objetos.size, 0, "nada guardado pela metade");
  assert.deepEqual(chamadas.at(-1), { fn: "registrar_copia", args: { p_tipo: "antes_importacao", p_ok: false, p_erro: r.erro } });
});

test("sem bucket ligado: registra a falha e avisa", async () => {
  const { supabase, chamadas } = bancoFalso(RETRATO);
  const r = await executarCopia(supabase, null, "diaria", true);
  assert.equal(r.semArmazenamento, true);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].args!.p_ok, false);
});

test("contagem que não bate: a cópia é recusada (não guarda ZIP incompleto)", async () => {
  const { r2, objetos } = r2Falso();
  const { supabase } = bancoFalso({ ...RETRATO, tabelas: { ...RETRATO.tabelas, clientes: { colunas: ["id", "nome"], total: 3 } } });
  const r = await executarCopia(supabase, r2, "manual", false);
  assert.equal(r.ok, false);
  assert.match(r.erro!, /contou 3/);
  assert.equal(objetos.size, 0);
});
