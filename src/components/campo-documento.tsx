"use client";

import { useState, useTransition } from "react";
import { consultarDadosDoCpf } from "@/app/(app)/clientes/cpf-actions";
import { conferirDocumento, mascararDocumento, soDigitos } from "@/lib/documento";

type Props = { defaultValue?: string; nascimentoInicial?: string | null; situacaoInicial?: string | null };

/**
 * CPF / CNPJ com máscara e conferência dos dígitos. Para CPF, também dá para consultar nome e data de nascimento
 * pelo CPF, mas só depois de marcar que o cliente foi avisado.
 */
export function CampoDocumento({ defaultValue, nascimentoInicial, situacaoInicial }: Props) {
  const [valor, setValor] = useState(defaultValue ? mascararDocumento(defaultValue) : "");
  const [erro, setErro] = useState("");
  const [nascimento, setNascimento] = useState(nascimentoInicial ?? "");
  const [avisado, setAvisado] = useState(false);
  const [situacao, setSituacao] = useState(situacaoInicial ?? "");
  const [consultou, setConsultou] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  const ehCpf = soDigitos(valor).length === 11;

  function conferir(v: string) {
    if (!soDigitos(v)) return setErro("");
    const r = conferirDocumento(v);
    setErro(r.ok ? "" : r.erro);
  }

  function consultar() {
    iniciar(async () => {
      try {
        const r = await consultarDadosDoCpf(valor, nascimento, avisado);
        if (!r.ok) return setAviso({ ok: false, texto: r.mensagem });
        const nome = document.getElementById("nome") as HTMLInputElement | null;
        if (nome) nome.value = r.dados.nome;
        if (r.dados.nascimento) setNascimento(r.dados.nascimento);
        setSituacao(r.dados.situacao ?? "");
        setConsultou(true);
        const regular = !r.dados.situacao || r.dados.situacao === "REGULAR";
        setAviso({
          ok: regular && !r.dados.falecido && !r.menor,
          texto:
            `Nome preenchido e CPF conferido com a data de nascimento.` +
            (r.dados.situacao ? ` Situação do CPF: ${r.dados.situacao}.` : "") +
            (r.dados.falecido ? " Titular consta como falecido." : "") +
            (r.menor ? " Cliente menor de 18 anos: cadastre também o responsável." : ""),
        });
      } catch {
        setAviso({ ok: false, texto: navigator.onLine ? "Não deu para consultar. Preencha à mão." : "Sem internet. Preencha à mão." });
      }
    });
  }

  return (
    <div className="sm:col-span-2">
      <div className="grid gap-4 sm:grid-cols-2">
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
              setConsultou(false);
            }}
            onBlur={(e) => conferir(e.target.value)}
            aria-invalid={Boolean(erro)}
          />
          {erro && <p className="mt-1 text-xs text-ferrugem" role="alert">{erro}</p>}
        </div>
        <div>
          <label className="rotulo" htmlFor="data_nascimento">Data de nascimento</label>
          <input
            id="data_nascimento"
            name="data_nascimento"
            type="date"
            className="campo"
            value={nascimento}
            onChange={(e) => {
              setNascimento(e.target.value);
              setConsultou(false);
            }}
          />
        </div>
      </div>

      {ehCpf && (
        <div className="mt-3 rounded-md border border-borda p-3 text-sm">
          <label className="flex items-start gap-2 text-papel">
            <input
              type="checkbox"
              name="cpf_aviso"
              checked={avisado}
              onChange={(e) => setAvisado(e.target.checked)}
              className="mt-1 accent-amarelo"
            />
            <span>
              Avisei o cliente que vamos consultar o CPF dele (com a data de nascimento que ele informou) para
              confirmar o nome e a situação na Receita, e ele concordou. Se ele não quiser, preencha à mão.
            </span>
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" onClick={consultar} disabled={pendente || !avisado || !nascimento} className="botao-secundario">
              {pendente ? "Consultando..." : "Consultar CPF"}
            </button>
            {!nascimento && <span className="text-xs text-apagado">Informe a data de nascimento para consultar.</span>}
            {situacao && <span className="text-xs text-apagado">Situação na Receita: {situacao}</span>}
          </div>
          {aviso && (
            <p className={`mt-2 text-xs ${aviso.ok ? "text-verde" : "text-ferrugem"}`} role="status">{aviso.texto}</p>
          )}
          {consultou && (
            <>
              <input type="hidden" name="cpf_consultado" value="1" />
              <input type="hidden" name="cpf_situacao" value={situacao} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
