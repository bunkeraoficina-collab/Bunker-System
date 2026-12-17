import type { NextConfig } from "next";

// Sistema interno com login: todas as telas são dinâmicas (leem a sessão),
// então o modelo de Cache Components fica desligado.
const nextConfig: NextConfig = {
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
