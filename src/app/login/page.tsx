import type { Metadata } from "next";
import Image from "next/image";
import { FormularioLogin } from "./formulario";

export const metadata: Metadata = { title: "Entrar" };

export default async function PaginaLogin({ searchParams }: PageProps<"/login">) {
  const { motivo } = await searchParams;
  const aviso =
    motivo === "inativo" ? "Seu acesso está desativado. Fale com o dono da oficina." : undefined;

  return (
    <main className="flex min-h-dvh flex-col">
      <div className="fita h-2" aria-hidden />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="cartao w-full max-w-sm p-8">
          <div className="mb-8 flex flex-col items-center text-center">
            <Image src="/logo.png" alt="" width={96} height={96} priority />
            <h1 className="mt-4 font-display text-4xl font-black uppercase tracking-wider text-amarelo">
              Bunker
            </h1>
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-apagado">
              Sistema da oficina
            </p>
          </div>
          <FormularioLogin aviso={aviso} />
          <p className="mt-6 text-center text-xs text-apagado">
            Esqueceu a senha? Peça ao dono da oficina para criar uma nova.
          </p>
        </div>
      </div>
    </main>
  );
}
