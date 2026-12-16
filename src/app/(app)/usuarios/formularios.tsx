"use client";

import { useActionState } from "react";
import { NOMES_PERFIL, type Usuario } from "@/lib/tipos";
import { atualizarUsuario, criarUsuario, trocarSenha, type Resultado } from "./actions";

function Mensagem({ r }: { r: Resultado }) {
  if (r.erro) return <p className="text-sm text-ferrugem" role="alert">{r.erro}</p>;
  if (r.ok) return <p className="text-sm text-verde" role="status">{r.ok}</p>;
  return null;
}

function SelectPerfil({ valor }: { valor?: string }) {
  return (
    <select name="perfil" defaultValue={valor ?? "atendente"} className="campo">
      {Object.entries(NOMES_PERFIL).map(([v, r]) => (
        <option key={v} value={v}>{r}</option>
      ))}
    </select>
  );
}

export function NovoUsuario() {
  const [r, acao, enviando] = useActionState<Resultado, FormData>(criarUsuario, {});
  return (
    <form action={acao} className="cartao grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label className="rotulo" htmlFor="novo-nome">Nome</label>
        <input id="novo-nome" name="nome" required className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="novo-email">E-mail</label>
        <input id="novo-email" name="email" type="email" required className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="novo-senha">Senha inicial</label>
        <input id="novo-senha" name="senha" type="text" minLength={8} required className="campo" autoComplete="off" />
      </div>
      <div>
        <label className="rotulo" htmlFor="novo-perfil">Perfil</label>
        <SelectPerfil />
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4">
        <button type="submit" disabled={enviando} className="botao">
          {enviando ? "Cadastrando..." : "Cadastrar usuário"}
        </button>
        <Mensagem r={r} />
      </div>
    </form>
  );
}

export function EditarUsuario({ usuario, souEu }: { usuario: Usuario; souEu: boolean }) {
  const [r, acao, salvando] = useActionState<Resultado, FormData>(atualizarUsuario, {});
  const [rs, acaoSenha, trocando] = useActionState<Resultado, FormData>(trocarSenha, {});

  return (
    <div className={`cartao p-5 ${usuario.ativo ? "" : "opacity-60"}`}>
      <form action={acao} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end">
        <input type="hidden" name="id" value={usuario.id} />
        <div>
          <label className="rotulo" htmlFor={`nome-${usuario.id}`}>
            Nome {souEu && <span className="text-amarelo">(você)</span>}
          </label>
          <input id={`nome-${usuario.id}`} name="nome" defaultValue={usuario.nome} required className="campo" />
          <p className="mt-1 truncate font-mono text-xs text-apagado">{usuario.email}</p>
        </div>
        <div>
          <label className="rotulo">Perfil</label>
          <SelectPerfil valor={usuario.perfil} />
        </div>
        <div>
          <label className="rotulo" htmlFor={`comissao-${usuario.id}`}>Comissão (%)</label>
          <input
            id={`comissao-${usuario.id}`}
            name="comissao"
            inputMode="decimal"
            defaultValue={String(usuario.comissao_percentual).replace(".", ",")}
            className="campo"
          />
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="ativo" defaultChecked={usuario.ativo} className="size-4 accent-amarelo" />
            Ativo
          </label>
          <button type="submit" disabled={salvando} className="botao-secundario">
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
        <div className="sm:col-span-2 lg:col-span-4"><Mensagem r={r} /></div>
      </form>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-apagado hover:text-papel">Trocar senha</summary>
        <form action={acaoSenha} className="mt-3 flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={usuario.id} />
          <input name="senha" type="text" minLength={8} required placeholder="Nova senha (mín. 8)" className="campo max-w-xs" autoComplete="off" />
          <button type="submit" disabled={trocando} className="botao-secundario">Trocar</button>
          <Mensagem r={rs} />
        </form>
      </details>
    </div>
  );
}
