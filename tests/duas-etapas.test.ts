// Verificação em duas etapas: limpeza do código, nomes de aparelho e mensagens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { codigoCompleto, limparCodigo, nomeAparelho, traduzirErroMFA } from "@/lib/duas-etapas";

test("código aceita espaços e traços e corta em 6", () => {
  assert.equal(limparCodigo("123 456"), "123456");
  assert.equal(limparCodigo("12-34-567"), "123456");
  assert.ok(codigoCompleto(" 123456 "));
  assert.ok(!codigoCompleto("12345"));
});

test("nome do aparelho não repete", () => {
  const dia = new Date("2026-12-21T15:00:00Z");
  assert.equal(nomeAparelho([], dia), "Celular 21/12/2026");
  assert.equal(nomeAparelho(["Celular 21/12/2026"], dia), "Celular 21/12/2026 (2)");
  assert.equal(nomeAparelho(["Celular 21/12/2026", "Celular 21/12/2026 (2)"], dia), "Celular 21/12/2026 (3)");
});

test("erros em português", () => {
  assert.match(traduzirErroMFA({ code: "mfa_verification_failed" }), /Código errado/);
  assert.match(traduzirErroMFA({ message: "Invalid TOTP code entered" }), /Código errado/);
  assert.match(traduzirErroMFA({ code: "mfa_totp_enroll_not_enabled" }), /desligada no Supabase/);
  assert.equal(traduzirErroMFA({ message: "" }), "Não deu certo. Tente de novo.");
});
