import type { NextConfig } from "next";
import { CABECALHOS_FIXOS } from "./src/lib/seguranca/cabecalhos";

// Sistema interno com login: todas as telas são dinâmicas (leem a sessão),
// então o modelo de Cache Components fica desligado.
const nextConfig: NextConfig = {
  // Não anuncia a tecnologia do site.
  poweredByHeader: false,
  // Código-fonte original não vai para o navegador.
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: "/:path*", headers: CABECALHOS_FIXOS }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

// Permite usar recursos da Cloudflare no `next dev`.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
