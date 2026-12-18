"use client";

import { useState } from "react";
import { conferirDocumento, mascararDocumento, soDigitos } from "@/lib/documento";

/** CPF / CNPJ com máscara e conferência dos dígitos (não consulta nenhum serviço). */
export function CampoDocumento({ defaultValue }: { defaultValue?: string }) {
  const [valor, setValor] = useState(defaultValue ? mascararDocumento(defaultValue) : "");
  const [erro, setErro] = useState("");

  function conferir(v: string) {
    if (!soDigitos(v)) return setErro("");
    const r = conferirDocumento(v);
    setErro(r.ok ? "" : r.erro);
  }

  return (
    <div>
      <label className="rotulo" htmlFor="cpf_cnpj">CPF / CNPJ</label>
      <input
        id="cpf_cnpj"
        name="cpf_cnpj"
        className="campo"
        inputMode="numeric"
        autoComplete="off"
        maxLength={18}
        value={valor}
        onChange={(e) => {
          setValor(mascararDocumento(e.target.value));
          setErro("");
        }}
        onBlur={(e) => conferir(e.target.value)}
        aria-invalid={Boolean(erro)}
      />
      {erro && <p className="mt-1 text-xs text-ferrugem" role="alert">{erro}</p>}
    </div>
  );
}
