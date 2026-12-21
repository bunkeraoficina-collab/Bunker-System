/**
 * Banco local no navegador (IndexedDB) para o modo offline.
 * - "fila": OS abertas sem internet, esperando envio.
 * - "cache": cópia de clientes e motos para escolher sem internet.
 */

export type ClienteLocal = { id: string; nome: string; telefone: string | null };
export type MotoLocal = { id: string; cliente_id: string; placa: string; modelo: string; marca: string | null };

export type OSPendente = {
  /** Id local, que vira o id da OS no servidor: reenviar nunca cria uma segunda OS. */
  id: string;
  provisorio: string; // número provisório mostrado ao usuário: P-1, P-2...
  criado_em: string;
  /** Quem abriu a OS neste aparelho: só essa pessoa envia (a OS sai no nome dela). */
  usuario_id?: string;
  usuario_nome?: string;
  cliente: { id?: string; nome: string; telefone?: string };
  moto: { id?: string; placa: string; modelo: string; marca?: string };
  km_entrada?: number;
  defeito_relatado?: string;
  previsao?: string;
  // Progresso do envio (para não duplicar se cair no meio).
  cliente_id?: string;
  moto_id?: string;
  os_id?: string;
  numero?: number;
  erro?: string;
  tentativas?: number;
  ultima_tentativa?: string;
};

/** Situação da sincronização guardada no aparelho (aparece na barra do modo offline). */
export type EstadoSinc = {
  /** Última vez que tudo do usuário subiu e a cópia de clientes/motos foi atualizada. */
  ultima_ok?: string;
  ultima_tentativa?: string;
  erro?: string;
};

export type UsuarioLocal = { id: string; nome: string };

const NOME = "bunker-offline";
const VERSAO = 1;

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const req = indexedDB.open(NOME, VERSAO);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("fila")) db.createObjectStore("fila", { keyPath: "id" });
      if (!db.objectStoreNames.contains("cache")) db.createObjectStore("cache");
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
}

async function operar<T>(loja: string, modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await abrir();
  return new Promise<T>((ok, falha) => {
    const tx = db.transaction(loja, modo);
    const req = fn(tx.objectStore(loja));
    tx.oncomplete = () => ok(req.result as T);
    tx.onerror = () => falha(tx.error);
  });
}

export const listarFila = () => operar<OSPendente[]>("fila", "readonly", (s) => s.getAll());
export const salvarNaFila = (os: OSPendente) => operar<IDBValidKey>("fila", "readwrite", (s) => s.put(os));
export const tirarDaFila = (id: string) => operar<undefined>("fila", "readwrite", (s) => s.delete(id));

export const lerCache = <T>(chave: string) => operar<T | undefined>("cache", "readonly", (s) => s.get(chave));
export const gravarCache = (chave: string, valor: unknown) => operar<IDBValidKey>("cache", "readwrite", (s) => s.put(valor, chave));

/** Ao sair: apaga a cópia de clientes e motos guardada no aparelho (a fila de OS fica). */
export async function apagarCopiaLocal(): Promise<void> {
  for (const chave of ["clientes", "motos", "atualizado_em", "usuario", "sinc"]) {
    await operar<undefined>("cache", "readwrite", (s) => s.delete(chave));
  }
}

/** Próximo número provisório (P-1, P-2...), guardado no próprio aparelho. */
export async function proximoProvisorio(): Promise<string> {
  const n = ((await lerCache<number>("ultimo_provisorio")) ?? 0) + 1;
  await gravarCache("ultimo_provisorio", n);
  return `P-${n}`;
}

export const normalizarPlaca = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, "");
