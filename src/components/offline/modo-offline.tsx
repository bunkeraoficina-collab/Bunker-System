"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CloudCheck, CloudOff, RefreshCw, Trash2, X } from "lucide-react";
import {
  lerCache,
  listarFila,
  proximoProvisorio,
  salvarNaFila,
  tirarDaFila,
  type ClienteLocal,
  type EstadoSinc,
  type MotoLocal,
  type OSPendente,
  type UsuarioLocal,
} from "@/lib/offline/banco-local";
import { quando, separarPorUsuario } from "@/lib/offline/fila";
import { sincronizarAgora } from "@/lib/offline/navegador";

function assinarConexao(avisar: () => void) {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
}
const useOnline = () => useSyncExternalStore(assinarConexao, () => navigator.onLine, () => true);

/**
 * Modo offline: aviso de "sem internet", fila de OS esperando envio e o formulário de OS que funciona sem internet.
 * Fica no layout, então está carregado (e guardado pelo service worker) em todas as telas.
 */
export function ModoOffline() {
  const online = useOnline();
  const router = useRouter();
  const [fila, setFila] = useState<OSPendente[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const [estado, setEstado] = useState<EstadoSinc>({});
  const [usuario, setUsuario] = useState<UsuarioLocal>();

  const recarregarFila = useCallback(async () => {
    setFila(await listarFila());
    setEstado((await lerCache<EstadoSinc>("sinc")) ?? {});
    setUsuario(await lerCache<UsuarioLocal>("usuario"));
  }, []);

  const sincronizar = useCallback(async () => {
    if (!navigator.onLine) return;
    setEnviando(true);
    try {
      const { resultado } = await sincronizarAgora();
      if (resultado && resultado.enviadas.length > 0) {
        setAviso(`Enviadas: ${resultado.enviadas.map((e) => `${e.provisorio} virou OS #${e.numero}`).join(", ")}.`);
        router.refresh();
      }
    } catch {
      // Banco local indisponível (modo privado do navegador): tenta de novo na próxima vez.
    } finally {
      setEnviando(false);
      await recarregarFila();
    }
  }, [recarregarFila, router]);

  // Registra o service worker, envia o que estiver pendente e mantém a cópia de clientes/motos.
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const inicio = setTimeout(sincronizar, 1500);
    const ciclo = setInterval(sincronizar, 5 * 60 * 1000);
    window.addEventListener("online", sincronizar);
    return () => {
      clearTimeout(inicio);
      clearInterval(ciclo);
      window.removeEventListener("online", sincronizar);
    };
  }, [sincronizar]);

  const { minhas, deOutros } = separarPorUsuario(fila, usuario?.id);
  const pendentes = minhas.length;
  const comErro = minhas.some((f) => f.erro) || Boolean(estado.erro);

  // Tudo em dia: só um selo discreto com o horário da última sincronização.
  if (online && pendentes === 0 && deOutros.length === 0 && !aberto && !aviso && !estado.erro) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        title="Modo offline: tudo enviado"
        className="fixed bottom-2 right-2 z-40 flex items-center gap-1 rounded-full border border-borda bg-painel/90 px-2.5 py-1 text-xs text-apagado hover:text-papel print:hidden"
      >
        <CloudCheck size={13} aria-hidden /> {estado.ultima_ok ? `Sincronizado ${quando(estado.ultima_ok)}` : "Sincronizando..."}
      </button>
    );
  }

  return (
    <>
      <div className="fixed inset-x-3 bottom-3 z-50 flex flex-wrap items-center gap-2 rounded-lg border border-borda bg-painel/95 px-4 py-3 text-sm shadow-lg backdrop-blur sm:left-auto sm:max-w-md print:hidden">
        {!online && (
          <span className="flex items-center gap-2 font-medium text-amarelo">
            <CloudOff size={16} aria-hidden /> Sem internet
          </span>
        )}
        {pendentes > 0 && (
          <span className="text-papel">
            {pendentes} OS esperando envio{minhas.some((f) => f.erro) && <span className="text-ferrugem"> (com erro)</span>}
          </span>
        )}
        {deOutros.length > 0 && <span className="text-apagado">{deOutros.length} de outro usuário</span>}
        {estado.erro && pendentes === 0 && <span className="text-ferrugem">Falha ao sincronizar</span>}
        <span className="w-full text-xs text-apagado">Última sincronização: {quando(estado.ultima_ok)}</span>
        {aviso && <span className="text-verde">{aviso}</span>}
        <span className="ml-auto flex gap-2">
          {online && pendentes > 0 && (
            <button type="button" className="botao-secundario" onClick={sincronizar} disabled={enviando}>
              <RefreshCw size={14} className={enviando ? "animate-spin" : ""} aria-hidden /> Enviar
            </button>
          )}
          {online && pendentes === 0 && comErro && (
            <button type="button" className="botao-secundario" onClick={sincronizar} disabled={enviando}>
              <RefreshCw size={14} className={enviando ? "animate-spin" : ""} aria-hidden /> Tentar de novo
            </button>
          )}
          {(!online || pendentes > 0 || deOutros.length > 0 || comErro) && (
            <button type="button" className="botao" onClick={() => setAberto(true)}>
              {online ? "Ver" : "Nova OS"}
            </button>
          )}
          {aviso && (
            <button type="button" aria-label="Fechar aviso" className="rounded p-1 text-apagado hover:text-papel" onClick={() => setAviso(undefined)}>
              <X size={16} />
            </button>
          )}
        </span>
      </div>

      {aberto && (
        <PainelOffline
          minhas={minhas}
          deOutros={deOutros}
          estado={estado}
          usuario={usuario}
          online={online}
          aoFechar={() => setAberto(false)}
          aoMudar={recarregarFila}
        />
      )}
    </>
  );
}

type PropsPainel = {
  minhas: OSPendente[];
  deOutros: OSPendente[];
  estado: EstadoSinc;
  usuario?: UsuarioLocal;
  online: boolean;
  aoFechar: () => void;
  aoMudar: () => Promise<void>;
};

function PainelOffline({ minhas, deOutros, estado, usuario, online, aoFechar, aoMudar }: PropsPainel) {
  const [clientes, setClientes] = useState<ClienteLocal[]>([]);
  const [motos, setMotos] = useState<MotoLocal[]>([]);
  const [clienteId, setClienteId] = useState("");
  const [motoId, setMotoId] = useState("");
  const [busca, setBusca] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [rodada, setRodada] = useState(0);

  useEffect(() => {
    (async () => {
      setClientes((await lerCache<ClienteLocal[]>("clientes")) ?? []);
      setMotos((await lerCache<MotoLocal[]>("motos")) ?? []);
    })();
  }, []);

  const termo = busca.trim().toLowerCase();
  const encontrados = termo.length >= 2
    ? clientes.filter((c) => c.nome.toLowerCase().includes(termo) || (c.telefone ?? "").includes(termo) ||
        motos.some((m) => m.cliente_id === c.id && m.placa.toLowerCase().includes(termo.replace(/[^a-z0-9]/g, "")))).slice(0, 8)
    : [];
  const cliente = clientes.find((c) => c.id === clienteId);
  const motosDoCliente = motos.filter((m) => m.cliente_id === clienteId);

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (k: string) => String(f.get(k) ?? "").trim();
    const nome = cliente?.nome ?? t("cliente_nome");
    const moto = motosDoCliente.find((m) => m.id === motoId);
    if (!nome) return setMsg({ erro: "Escolha ou escreva o cliente." });
    if (!moto && (!t("placa") || !t("modelo"))) return setMsg({ erro: "Informe placa e modelo da moto." });
    const km = t("km") ? Number(t("km").replace(/\D/g, "")) : undefined;

    const provisorio = await proximoProvisorio();
    await salvarNaFila({
      id: crypto.randomUUID(),
      provisorio,
      criado_em: new Date().toISOString(),
      usuario_id: usuario?.id,
      usuario_nome: usuario?.nome,
      cliente: cliente ? { id: cliente.id, nome: cliente.nome } : { nome, telefone: t("cliente_telefone") || undefined },
      moto: moto ? { id: moto.id, placa: moto.placa, modelo: moto.modelo } : { placa: t("placa"), modelo: t("modelo"), marca: t("marca") || undefined },
      km_entrada: km,
      defeito_relatado: t("defeito") || undefined,
      previsao: t("previsao") || undefined,
    });
    await aoMudar();
    setMsg({ ok: `Guardada como ${provisorio}. Vai para o sistema sozinha quando a internet voltar.` });
    setClienteId("");
    setMotoId("");
    setBusca("");
    setRodada((n) => n + 1);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center print:hidden" role="dialog" aria-modal="true" aria-label="OS sem internet">
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-xl border border-borda bg-painel p-5 sm:rounded-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold uppercase text-papel">OS sem internet</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded p-1 text-apagado hover:text-papel"><X size={20} /></button>
        </div>

        <div className="mb-4 rounded-md border border-borda px-3 py-2 text-sm">
          <p className="text-papel">
            Última sincronização: <strong>{quando(estado.ultima_ok)}</strong>
            {estado.ultima_tentativa && estado.ultima_tentativa !== estado.ultima_ok && (
              <span className="text-apagado"> · última tentativa {quando(estado.ultima_tentativa)}</span>
            )}
          </p>
          {estado.erro && <p className="text-ferrugem" role="alert">{estado.erro}</p>}
          {!online && <p className="text-amarelo">Sem internet agora. O que for guardado aqui sobe sozinho quando a conexão voltar.</p>}
          {online && minhas.length === 0 && deOutros.length === 0 && !estado.erro && <p className="text-verde">Nada esperando envio.</p>}
        </div>

        {minhas.length > 0 && (
          <>
            <h3 className="rotulo">Esperando envio ({minhas.length})</h3>
            <ListaFila itens={minhas} aoMudar={aoMudar} podeDescartar />
          </>
        )}
        {deOutros.length > 0 && (
          <>
            <h3 className="rotulo">De outro usuário ({deOutros.length})</h3>
            <p className="mb-2 text-xs text-apagado">
              Abertas neste aparelho por outra pessoa. Sobem no nome dela quando ela entrar de novo aqui.
            </p>
            <ListaFila itens={deOutros} aoMudar={aoMudar} />
          </>
        )}

        {!online && (
          <form key={rodada} onSubmit={guardar} className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="off-busca">Cliente já cadastrado (nome, telefone ou placa)</label>
              {cliente ? (
                <div className="flex items-center gap-2">
                  <span className="campo">{cliente.nome}</span>
                  <button type="button" className="botao-secundario" onClick={() => { setClienteId(""); setMotoId(""); }}>Trocar</button>
                </div>
              ) : (
                <>
                  <input id="off-busca" className="campo" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar na cópia guardada" />
                  {encontrados.length > 0 && (
                    <ul className="mt-1 rounded-md border border-borda">
                      {encontrados.map((c) => (
                        <li key={c.id}>
                          <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-parede" onClick={() => setClienteId(c.id)}>
                            {c.nome} <span className="text-apagado">{c.telefone}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>

            {!cliente && (
              <>
                <div><label className="rotulo" htmlFor="off-nome">Ou cliente novo: nome</label><input id="off-nome" name="cliente_nome" className="campo" /></div>
                <div><label className="rotulo" htmlFor="off-tel">Telefone</label><input id="off-tel" name="cliente_telefone" className="campo" inputMode="tel" /></div>
              </>
            )}

            {motosDoCliente.length > 0 && (
              <div className="sm:col-span-2">
                <label className="rotulo" htmlFor="off-moto">Moto</label>
                <select id="off-moto" className="campo" value={motoId} onChange={(e) => setMotoId(e.target.value)}>
                  <option value="">Outra moto (preencher abaixo)</option>
                  {motosDoCliente.map((m) => <option key={m.id} value={m.id}>{m.placa} · {m.marca} {m.modelo}</option>)}
                </select>
              </div>
            )}
            {!motoId && (
              <>
                <div><label className="rotulo" htmlFor="off-placa">Placa</label><input id="off-placa" name="placa" className="campo uppercase" /></div>
                <div><label className="rotulo" htmlFor="off-modelo">Modelo</label><input id="off-modelo" name="modelo" className="campo" /></div>
                <div><label className="rotulo" htmlFor="off-marca">Marca</label><input id="off-marca" name="marca" className="campo" /></div>
              </>
            )}
            <div><label className="rotulo" htmlFor="off-km">Km na entrada</label><input id="off-km" name="km" className="campo" inputMode="numeric" /></div>
            <div><label className="rotulo" htmlFor="off-prev">Previsão</label><input id="off-prev" name="previsao" type="date" className="campo" /></div>
            <div className="sm:col-span-2"><label className="rotulo" htmlFor="off-def">Defeito relatado</label><textarea id="off-def" name="defeito" rows={3} className="campo" /></div>

            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <button type="submit" className="botao">Guardar OS</button>
              {msg.erro && <p className="text-sm text-ferrugem" role="alert">{msg.erro}</p>}
              {msg.ok && <p className="text-sm text-verde" role="status">{msg.ok}</p>}
            </div>
            <p className="text-xs text-apagado sm:col-span-2">
              O número de verdade (OS #...) sai quando a internet voltar. Peças e serviços você adiciona depois, na OS.
            </p>
          </form>
        )}
        {online && minhas.length > 0 && <p className="text-sm text-apagado">Com internet: use o botão Enviar. Se uma OS der erro, corrija o cadastro e tente de novo, ou descarte.</p>}
      </div>
    </div>
  );
}

function ListaFila({ itens, aoMudar, podeDescartar }: { itens: OSPendente[]; aoMudar: () => Promise<void>; podeDescartar?: boolean }) {
  return (
    <ul className="mb-5 divide-y divide-borda rounded-md border border-borda text-sm">
      {itens.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
          <span className="rounded bg-aco px-1.5 font-mono text-xs text-amarelo">{p.provisorio}</span>
          <span className="text-papel">{p.cliente.nome}</span>
          <span className="font-mono text-apagado">{p.moto.placa}</span>
          <span className="text-xs text-apagado">
            aberta {quando(p.criado_em)}
            {p.usuario_nome && ` por ${p.usuario_nome}`}
            {p.tentativas ? ` · ${p.tentativas} tentativa${p.tentativas > 1 ? "s" : ""}` : ""}
          </span>
          {p.erro && <span className="w-full text-xs text-ferrugem">{p.erro}</span>}
          {podeDescartar && (
            <button
              type="button"
              className="ml-auto rounded p-1 text-apagado hover:text-ferrugem"
              aria-label={`Descartar ${p.provisorio}`}
              onClick={async () => {
                if (confirm(`Descartar a ${p.provisorio}? Ela ainda não foi enviada.`)) {
                  await tirarDaFila(p.id);
                  await aoMudar();
                }
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
