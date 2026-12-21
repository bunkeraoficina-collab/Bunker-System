/** ZIP mínimo (sem compressão) para o backup: não precisa de biblioteca. */
const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i++) c = TABELA_CRC[(c ^ dados[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function criarZip(arquivos: { nome: string; conteudo: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let deslocamento = 0;
  const agora = new Date();
  const hora = (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1);
  const dia = ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();

  for (const a of arquivos) {
    const nome = enc.encode(a.nome);
    const dados = enc.encode(a.conteudo);
    const crc = crc32(dados);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nomes em UTF-8
    local.setUint16(10, hora, true);
    local.setUint16(12, dia, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, dados.length, true);
    local.setUint32(22, dados.length, true);
    local.setUint16(26, nome.length, true);
    partes.push(new Uint8Array(local.buffer), nome, dados);

    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(12, hora, true);
    c.setUint16(14, dia, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, dados.length, true);
    c.setUint32(24, dados.length, true);
    c.setUint16(28, nome.length, true);
    c.setUint32(42, deslocamento, true);
    central.push(new Uint8Array(c.buffer), nome);
    deslocamento += 30 + nome.length + dados.length;
  }

  const tamanhoCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true);
  fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamanhoCentral, true);
  fim.setUint32(16, deslocamento, true);

  const todas = [...partes, ...central, new Uint8Array(fim.buffer)];
  const saida = new Uint8Array(todas.reduce((s, p) => s + p.length, 0));
  let pos = 0;
  for (const p of todas) {
    saida.set(p, pos);
    pos += p.length;
  }
  return saida;
}

/**
 * Lê um ZIP (sem compressão ou "deflate", o que o Windows, o Excel e o OficinaSystem geram)
 * e devolve os arquivos de texto pelo nome (sem pastas, em minúsculas). Roda no navegador,
 * sem biblioteca: usa o DecompressionStream nativo.
 */
export async function lerZip(bytes: Uint8Array, limiteBytes = 50_000_000): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Fim do diretório central: procura de trás para frente (pode haver comentário no fim).
  let fim = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new Error("O arquivo não é um ZIP válido.");
  const total = dv.getUint16(fim + 10, true);
  let pos = dv.getUint32(fim + 16, true);
  const dec = new TextDecoder();
  const saida = new Map<string, Uint8Array>();
  let somado = 0;

  for (let n = 0; n < total; n++) {
    if (pos + 46 > bytes.length || dv.getUint32(pos, true) !== 0x02014b50) throw new Error("O ZIP está corrompido.");
    const metodo = dv.getUint16(pos + 10, true);
    const comprimido = dv.getUint32(pos + 20, true);
    const tamanho = dv.getUint32(pos + 24, true);
    const tamNome = dv.getUint16(pos + 28, true);
    const tamExtra = dv.getUint16(pos + 30, true);
    const tamComent = dv.getUint16(pos + 32, true);
    const local = dv.getUint32(pos + 42, true);
    const nomeCompleto = dec.decode(bytes.subarray(pos + 46, pos + 46 + tamNome));
    pos += 46 + tamNome + tamExtra + tamComent;

    if (nomeCompleto.endsWith("/")) continue; // pasta
    somado += tamanho;
    if (somado > limiteBytes) throw new Error("O ZIP é grande demais para importar.");
    if (local + 30 > bytes.length || dv.getUint32(local, true) !== 0x04034b50) throw new Error("O ZIP está corrompido.");
    const inicio = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const bruto = bytes.subarray(inicio, inicio + comprimido);

    let dados: Uint8Array;
    if (metodo === 0) dados = bruto;
    else if (metodo === 8) {
      const fluxo = new Blob([bruto as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      dados = new Uint8Array(await new Response(fluxo).arrayBuffer());
    } else throw new Error(`O arquivo ${nomeCompleto} está compactado de um jeito que o sistema não lê.`);

    const nome = (nomeCompleto.split("/").pop() ?? nomeCompleto).toLowerCase();
    saida.set(nome, dados);
  }
  return saida;
}
