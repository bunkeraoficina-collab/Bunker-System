import Link from "next/link";

export default function NaoEncontrado() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <p className="font-display text-6xl font-black text-amarelo">404</p>
      <p className="mt-2 text-apagado">Essa tela não existe.</p>
      <Link href="/" className="botao mt-6">Voltar ao início</Link>
    </div>
  );
}
