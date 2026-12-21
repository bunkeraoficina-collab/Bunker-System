"use client";

import { useEffect, useState } from "react";
import { codigoCompleto, limparCodigo, traduzirErroMFA } from "@/lib/duas-etapas";
import { criarClienteNavegador } from "@/lib/supabase/client";
import { sair } from "../actions";

type Fator = { id: string; friendly_name?: string };

export function DigitarCodigo() {
  const [fatores, setFatores] = useState<Fator[]>([]);
  const [fator, setFator] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    criarClienteNavegador()
      .auth.mfa.listFactors()
      .then(({ data, error }) => {
        if (error) return setErro(traduzirErroMFA(error));
        const lista = (data?.totp ?? []) as Fator[];
        setFatores(lista);
        setFator(lista[0]?.id ?? "");
      });
  }, []);

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!codigoCompleto(codigo) || !fator) return setErro("Digite os 6 números do aplicativo.");
    setEnviando(true);
    setErro(undefined);
    const { error } = await criarClienteNavegador().auth.mfa.challengeAndVerify({ factorId: fator, code: limparCodigo(codigo) });
    if (error) {
      setErro(traduzirErroMFA(error));
      setCodigo("");
      setEnviando(false);
      return;
    }
    // Recarrega por inteiro: o servidor passa a ver a sessão confirmada.
    window.location.replace("/");
  }

  return (
    <>
    <form onSubmit={confirmar} className="space-y-4">
      <p className="text-center text-sm text-apagado">
        Abra o aplicativo autenticador no celular e digite o código de 6 números da Bunker. Só pedimos isto ao entrar num aparelho.
      </p>
      {fatores.length > 1 && (
        <div>
          <label htmlFor="fator" className="rotulo">Aparelho</label>
          <select id="fator" className="campo" value={fator} onChange={(e) => setFator(e.target.value)}>
            {fatores.map((f) => <option key={f.id} value={f.id}>{f.friendly_name || "Celular"}</option>)}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="codigo" className="rotulo">Código</label>
        <input
          id="codigo"
          className="campo text-center font-mono text-2xl tracking-[0.4em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={7}
          value={codigo}
          onChange={(e) => {
            const v = limparCodigo(e.target.value);
            setCodigo(v);
          }}
        />
      </div>
      {erro && <p role="alert" className="rounded-md border border-ferrugem/60 bg-ferrugem/15 px-3 py-2 text-sm text-papel">{erro}</p>}
      <button type="submit" className="botao w-full" disabled={enviando || !fator}>
        {enviando ? "Conferindo..." : "Entrar"}
      </button>
      <p className="text-center text-xs text-apagado">
        Perdeu o celular? Use o outro aparelho cadastrado ou peça para remover a verificação no painel do Supabase
        (Authentication &gt; Users &gt; o usuário &gt; MFA).
      </p>
    </form>
    <form action={sair} className="mt-3">
      <button type="submit" className="w-full text-center text-sm text-apagado underline hover:text-papel">Sair</button>
    </form>
    </>
  );
}
