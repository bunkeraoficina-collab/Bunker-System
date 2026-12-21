"use server";

import { revalidatePath } from "next/cache";
import { fazerCopia, type ResultadoCopia } from "@/lib/copias/gerar";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

/** Botão "Fazer cópia agora". */
export async function copiaManual(): Promise<ResultadoCopia> {
  await exigirDono();
  const r = await fazerCopia(await criarClienteServidor(), "manual", false);
  revalidatePath("/", "layout");
  return r;
}

/**
 * Chamada pela tela Importar dados logo antes de gravar. Se o armazenamento estiver ligado
 * e a cópia falhar, a importação não segue. Sem armazenamento ligado, segue (o Desfazer
 * guarda a cópia dentro do banco) e a falha fica no alerta.
 */
export async function copiaAntesDaImportacao(): Promise<ResultadoCopia> {
  await exigirDono();
  const r = await fazerCopia(await criarClienteServidor(), "antes_importacao", false);
  revalidatePath("/", "layout");
  return r;
}
