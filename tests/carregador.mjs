// Faz o Node entender os imports "@/..." do projeto (e sem extensão) nos testes.
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`
      import { existsSync } from "node:fs";
      import { pathToFileURL, fileURLToPath } from "node:url";
      const raiz = ${JSON.stringify(new URL("../src/", import.meta.url).href)};
      export async function resolve(especificador, contexto, proximo) {
        let alvo = especificador;
        if (alvo.startsWith("@/")) alvo = raiz + alvo.slice(2);
        if ((alvo.startsWith("file:") || alvo.startsWith(".")) && !/\\.[cm]?[jt]sx?$/.test(alvo)) {
          const base = alvo.startsWith("file:") ? alvo : new URL(alvo, contexto.parentURL).href;
          for (const ext of [".ts", ".tsx", "/index.ts"]) {
            if (existsSync(fileURLToPath(base + ext))) return proximo(base + ext, contexto);
          }
        }
        return proximo(alvo, contexto);
      }
    `),
);
