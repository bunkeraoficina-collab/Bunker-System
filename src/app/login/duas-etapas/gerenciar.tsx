"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { codigoCompleto, limparCodigo, nomeAparelho, traduzirErroMFA } from "@/lib/duas-etapas";
import { dataHora } from "@/lib/formato";
import { criarClienteNavegador } from "@/lib/supabase/client";

type Fator = { id: string; friendly_name?: string; created_at: string; status: string; factor_type: string };
type Cadastro = { id: string; qr: string; segredo: string };

export function GerenciarDuasEtapas({ obrigatoria }: { obrigatoria: boolean }) {
  const [fatores, setFatores] = useState<Fator[] | null>(null);
  const [cadastro, setCadastro] = useState<Cadastro | null>(null);
  const [codigo, setCodigo] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [ocupado, setOcupado] = useState(false);

  const recarregar = useCallback(async () => {
    const { data, error } = await criarClienteNavegador().auth.mfa.listFactors();
    if (error) return setMsg({ erro: traduzirErroMFA(error) });
    setFatores(((data?.all ?? []) as Fator[]).filter((f) => f.factor_type === "totp"));
  }, []);

  useEffect(() => {
    // Carrega os aparelhos cadastrados ao abrir a tela.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    recarregar();
  }, [recarregar]);

  const verificados = (fatores ?? []).filter((f) => f.status === "verified");

  async function comecar() {
    setOcupado(true);
    setMsg({});
    const supabase = criarClienteNavegador();
    // Cadastro começado e abandonado antes atrapalha o novo: sai antes.
    for (const f of (fatores ?? []).filter((x) => x.status !== "verified")) await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      issuer: "Bunker",
      friendlyName: nomeAparelho((fatores ?? []).map((f) => f.friendly_name ?? "")),
    });
    setOcupado(false);
    if (error || !data) return setMsg({ erro: traduzirErroMFA(error) });
    setCadastro({ id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret });
    setCodigo("");
  }

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!cadastro) return;
    if (!codigoCompleto(codigo)) return setMsg({ erro: "Digite os 6 números que aparecem no aplicativo." });
    setOcupado(true);
    const { error } = await criarClienteNavegador().auth.mfa.challengeAndVerify({ factorId: cadastro.id, code: limparCodigo(codigo) });
    setOcupado(false);
    if (error) return setMsg({ erro: traduzirErroMFA(error) });
    setCadastro(null);
    setMsg({ ok: "Pronto! A verificação em duas etapas está ligada. O código só será pedido quando você entrar num aparelho." });
    await recarregar();
  }

  async function remover(f: Fator) {
    if (!confirm(`Remover "${f.friendly_name || "Celular"}"? O código desse aparelho deixa de valer.`)) return;
    setOcupado(true);
    const { error } = await criarClienteNavegador().auth.mfa.unenroll({ factorId: f.id });
    setOcupado(false);
    if (error) return setMsg({ erro: traduzirErroMFA(error) });
    setMsg({ ok: "Aparelho removido." });
    await recarregar();
  }

  if (fatores === null) return <p className="text-center text-sm text-apagado">Carregando...</p>;

  return (
    <div className="space-y-5 text-sm">
      {verificados.length === 0 && !cadastro && (
        <div className="space-y-2 text-apagado">
          {obrigatoria && (
            <p className="rounded-md border border-amarelo/50 bg-amarelo/10 px-3 py-2 text-papel">
              Para proteger o financeiro e os dados da oficina, a conta do dono precisa da verificação em duas etapas. É uma vez só por aparelho.
            </p>
          )}
          <p>
            Além da senha, o sistema pede um código de 6 números que muda a cada 30 segundos, gerado por um aplicativo no seu celular
            (Google Authenticator, Microsoft Authenticator ou o próprio app Senhas do iPhone). Só é pedido quando você entra num aparelho
            novo ou depois de sair.
          </p>
        </div>
      )}

      {verificados.length > 0 && (
        <div>
          <p className="rotulo">Aparelhos cadastrados</p>
          <ul className="divide-y divide-borda rounded-md border border-borda">
            {verificados.map((f) => (
              <li key={f.id} className="flex items-center gap-2 px-3 py-2">
                <span className="text-papel">{f.friendly_name || "Celular"}</span>
                <span className="text-xs text-apagado">desde {dataHora(f.created_at)}</span>
                {(!obrigatoria || verificados.length > 1) && (
                  <button type="button" className="ml-auto text-xs text-apagado underline hover:text-ferrugem" disabled={ocupado} onClick={() => remover(f)}>
                    Remover
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {cadastro ? (
        <form onSubmit={confirmar} className="space-y-3">
          <p className="text-papel">1. No aplicativo autenticador, toque em adicionar e leia este QR code:</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cadastro.qr} alt="QR code da verificação em duas etapas" className="mx-auto h-48 w-48 rounded bg-white p-2" />
          <p className="text-apagado">
            Não dá para ler? Digite esta chave no aplicativo: <code className="break-all font-mono text-amarelo">{cadastro.segredo}</code>
          </p>
          <p className="text-apagado">Dica: leia o mesmo QR também num segundo celular (ou tablet) de confiança. Se perder um, o outro continua gerando o código.</p>
          <label htmlFor="codigo-novo" className="rotulo text-papel">2. Digite o código que apareceu</label>
          <input
            id="codigo-novo"
            className="campo text-center font-mono text-2xl tracking-[0.4em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={codigo}
            onChange={(e) => setCodigo(limparCodigo(e.target.value))}
          />
          <div className="flex gap-2">
            <button type="submit" className="botao flex-1" disabled={ocupado}>{ocupado ? "Conferindo..." : "Confirmar"}</button>
            <button type="button" className="botao-secundario" onClick={() => setCadastro(null)}>Cancelar</button>
          </div>
        </form>
      ) : (
        <button type="button" className={verificados.length ? "botao-secundario w-full" : "botao w-full"} disabled={ocupado} onClick={comecar}>
          {verificados.length ? "Adicionar outro aparelho" : "Ligar a verificação em duas etapas"}
        </button>
      )}

      {msg.erro && <p role="alert" className="rounded-md border border-ferrugem/60 bg-ferrugem/15 px-3 py-2 text-papel">{msg.erro}</p>}
      {msg.ok && <p role="status" className="text-verde">{msg.ok}</p>}

      {(verificados.length > 0 || !obrigatoria) && (
        <Link href="/" className="block text-center text-apagado underline hover:text-papel">Ir para o sistema</Link>
      )}
    </div>
  );
}
