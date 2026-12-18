/* Service worker do Bunker System: deixa as telas abrirem sem internet.
   - Arquivos do app (/_next/static, ícones): guardados para sempre (mudam de nome a cada versão).
   - Páginas: tenta a internet; sem internet, mostra a última versão guardada; se não tiver, mostra a página inicial guardada.
   - Dados (Supabase) e ações de formulário: nunca guardados aqui; a OS offline usa o banco local do navegador. */

const VERSAO = "v1";
const ESTATICOS = `bunker-estaticos-${VERSAO}`;
const PAGINAS = `bunker-paginas-${VERSAO}`;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(PAGINAS).then((c) => c.addAll(["/"]).catch(() => undefined)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((chaves) => Promise.all(chaves.filter((k) => ![ESTATICOS, PAGINAS].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/login") || url.pathname.startsWith("/o/") || url.pathname === "/sw.js") return;
  // Telas com dados pessoais ou financeiros nunca vão para o cache do aparelho.
  if (/^\/(imprimir|financeiro|lancamentos|usuarios|historico|relatorios|comissoes|configuracoes|caixa|fiscal|compras|balcao|recibo|relacionamento|configuracoes)(\/|$)/.test(url.pathname)) return;

  // Arquivos do app: cache primeiro.
  if (url.pathname.startsWith("/_next/static/") || /\.(png|svg|ico|webmanifest|woff2?)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(
        (salvo) =>
          salvo ||
          fetch(req).then((resp) => {
            if (resp.ok) {
              const copia = resp.clone();
              caches.open(ESTATICOS).then((c) => c.put(req, copia));
            }
            return resp;
          }),
      ),
    );
    return;
  }

  // Navegação entre telas: internet primeiro, cópia guardada se cair.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp.ok && !resp.redirected) {
            const copia = resp.clone();
            caches.open(PAGINAS).then((c) => c.put(url.pathname, copia));
          }
          return resp;
        })
        .catch(async () => (await caches.match(url.pathname)) || (await caches.match("/")) || Response.error()),
    );
  }
});
