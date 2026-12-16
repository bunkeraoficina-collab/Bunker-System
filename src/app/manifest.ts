import type { MetadataRoute } from "next";

// Permite "Adicionar à Tela de Início" no iPhone e no Android, sem loja de apps.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bunker System",
    short_name: "Bunker",
    description: "Sistema de gestão da Bunker, oficina de motos",
    start_url: "/",
    display: "standalone",
    background_color: "#0d0b08",
    theme_color: "#0d0b08",
    lang: "pt-BR",
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
