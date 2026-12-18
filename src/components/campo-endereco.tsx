"use client";

import { useState, useTransition } from "react";
import { consultarCep, procurarCepPorRua } from "@/app/(app)/clientes/cep-actions";
import { comporEndereco, mascararCep, type EnderecoCep } from "@/lib/cep";

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

/**
 * Endereço do cliente: digite o CEP e a rua, o bairro e a cidade vêm sozinhos.
 * Quem não sabe o CEP procura pelo nome da rua. O texto final continua editável.
 */
export function CampoEndereco({ defaultValue }: { defaultValue?: string }) {
  const [endereco, setEndereco] = useState(defaultValue ?? "");
  const [cep, setCep] = useState("");
  const [numero, setNumero] = useState("");
  const [complemento, setComplemento] = useState("");
  const [achado, setAchado] = useState<EnderecoCep | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  const [procurando, setProcurando] = useState(false);
  const [uf, setUf] = useState("");
  const [cidade, setCidade] = useState("");
  const [rua, setRua] = useState("");
  const [lista, setLista] = useState<EnderecoCep[]>([]);
  const [pendenteRua, iniciarRua] = useTransition();

  function aplicar(e: EnderecoCep, n = numero, c = complemento) {
    setAchado(e);
    setEndereco(comporEndereco({ ...e, numero: n, complemento: c }));
  }

  function buscar() {
    iniciar(async () => {
      try {
        const r = await consultarCep(cep);
        if (!r.ok) return setAviso({ ok: false, texto: r.mensagem });
        setCep(r.endereco.cep);
        aplicar(r.endereco);
        setAviso({ ok: true, texto: "Endereço preenchido. Digite o número e confira." });
      } catch {
        setAviso({ ok: false, texto: navigator.onLine ? "Não deu para buscar. Preencha à mão." : "Sem internet. Preencha à mão." });
      }
    });
  }

  function procurar() {
    iniciarRua(async () => {
      try {
        const r = await procurarCepPorRua(uf, cidade, rua);
        if (!r.ok) {
          setLista([]);
          return setAviso({ ok: false, texto: r.mensagem });
        }
        setLista(r.lista);
        setAviso({ ok: true, texto: `${r.lista.length} resultado(s). Escolha o seu.` });
      } catch {
        setAviso({ ok: false, texto: navigator.onLine ? "Não deu para buscar." : "Sem internet." });
      }
    });
  }

  function escolher(e: EnderecoCep) {
    setCep(e.cep);
    aplicar(e);
    setLista([]);
    setProcurando(false);
    setAviso({ ok: true, texto: "Endereço preenchido. Digite o número e confira." });
  }

  return (
    <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
      <div>
        <label className="rotulo" htmlFor="cep">CEP</label>
        <div className="flex gap-2">
          <input
            id="cep"
            className="campo"
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="00000-000"
            value={cep}
            onChange={(e) => setCep(mascararCep(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                buscar();
              }
            }}
          />
          <button type="button" onClick={buscar} disabled={pendente} className="botao-secundario shrink-0">
            {pendente ? "..." : "Buscar"}
          </button>
        </div>
      </div>
      <div>
        <label className="rotulo" htmlFor="numero-end">Número</label>
        <input
          id="numero-end"
          className="campo"
          value={numero}
          onChange={(e) => {
            setNumero(e.target.value);
            if (achado) aplicar(achado, e.target.value, complemento);
          }}
        />
      </div>
      <div>
        <label className="rotulo" htmlFor="complemento-end">Complemento</label>
        <input
          id="complemento-end"
          className="campo"
          value={complemento}
          onChange={(e) => {
            setComplemento(e.target.value);
            if (achado) aplicar(achado, numero, e.target.value);
          }}
        />
      </div>

      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="endereco">Endereço</label>
        <input id="endereco" name="endereco" className="campo" value={endereco} onChange={(e) => { setEndereco(e.target.value); setAchado(null); }} />
      </div>

      <div className="sm:col-span-3">
        <button type="button" onClick={() => setProcurando((v) => !v)} className="text-sm text-amarelo underline">
          {procurando ? "Fechar a busca por rua" : "Não sei o CEP: procurar pelo nome da rua"}
        </button>
        {procurando && (
          <div className="mt-2 grid gap-2 sm:grid-cols-[6rem_1fr_1fr_auto]">
            <select aria-label="Estado" className="campo" value={uf} onChange={(e) => setUf(e.target.value)}>
              <option value="">UF</option>
              {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
            <input aria-label="Cidade" className="campo" placeholder="Cidade" value={cidade} onChange={(e) => setCidade(e.target.value)} />
            <input aria-label="Nome da rua" className="campo" placeholder="Nome da rua" value={rua} onChange={(e) => setRua(e.target.value)} />
            <button type="button" onClick={procurar} disabled={pendenteRua} className="botao-secundario">
              {pendenteRua ? "Buscando..." : "Procurar"}
            </button>
            {lista.length > 0 && (
              <ul className="max-h-56 overflow-auto rounded-md border border-borda sm:col-span-4">
                {lista.map((e) => (
                  <li key={`${e.cep}-${e.rua}-${e.bairro}`}>
                    <button type="button" onClick={() => escolher(e)} className="block w-full px-3 py-2 text-left text-sm hover:bg-parede">
                      <span className="font-mono text-amarelo">{e.cep}</span> {e.rua} · {e.bairro} · {e.cidade}/{e.uf}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {aviso && (
        <p className={`text-xs sm:col-span-3 ${aviso.ok ? "text-verde" : "text-ferrugem"}`} role="status">{aviso.texto}</p>
      )}
    </div>
  );
}
