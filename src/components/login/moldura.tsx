import Image from "next/image";

/** Fundo das telas de entrada (login, código, ligar a verificação). */
export function Moldura({ titulo, children, largura = "max-w-sm" }: { titulo: string; children: React.ReactNode; largura?: string }) {
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="fita h-2" aria-hidden />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className={`cartao w-full ${largura} p-8`}>
          <div className="mb-6 flex flex-col items-center text-center">
            <Image src="/logo.png" alt="" width={64} height={64} priority />
            <h1 className="mt-3 font-display text-3xl font-black uppercase tracking-wider text-amarelo">{titulo}</h1>
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}
