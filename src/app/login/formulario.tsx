"use client";

import { useActionState, useEffect } from "react";
import { apagarCopiaLocal } from "@/lib/offline/banco-local";
import { entrar, type EstadoLogin } from "./actions";

export function FormularioLogin({ aviso }: { aviso?: string }) {
  const [estado, acao, enviando] = useActionState<EstadoLogin, FormData>(entrar, {});

  // Na tela de login (inclusive depois de sair), apaga as telas guardadas para uso offline.
  // As OS que ainda não foram enviadas continuam guardadas no banco local do navegador.
  useEffect(() => {
    if ("caches" in window) {
      caches.keys().then((ks) => ks.filter((k) => k.startsWith("bunker-paginas")).forEach((k) => caches.delete(k)));
    }
    // A cópia de clientes e motos do modo offline também sai do aparelho.
    if ("indexedDB" in window) apagarCopiaLocal().catch(() => undefined);
  }, []);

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
