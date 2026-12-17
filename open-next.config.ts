import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Sistema com login: todas as telas são dinâmicas, então não há cache de páginas para guardar.
export default defineCloudflareConfig({});
