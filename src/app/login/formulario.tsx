"use client";

import { useActionState } from "react";
import { entrar, type EstadoLogin } from "./actions";

export function FormularioLogin({ aviso }: { aviso?: string }) {
  const [estado, acao, enviando] = useActionState<EstadoLogin, FormData>(entrar, {});

  return (
    <form action={acao} className="space-y-4">
      <div>
        <label htmlFor="email" className="rotulo">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="email" required className="campo" />
      </div>
      <div>
        <label htmlFor="senha" className="rotulo">Senha</label>
        <input id="senha" name="senha" type="password" autoComplete="current-password" required className="campo" />
      </div>

      {(estado.erro || aviso) && (
        <p role="alert" className="rounded-md border border-ferrugem/60 bg-ferrugem/15 px-3 py-2 text-sm text-papel">
          {estado.erro ?? aviso}
        </p>
      )}

      <button type="submit" disabled={enviando} className="botao w-full">
        {enviando ? "Entrando..." : "Entrar"}
      </button>
    </form>
  );
}
