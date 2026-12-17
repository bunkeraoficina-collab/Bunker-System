/** Link wa.me com mensagem pronta. Devolve null se o telefone não servir. */
export function linkWhatsApp(telefone: string | null | undefined, mensagem: string): string | null {
  let n = String(telefone ?? "").replace(/\D/g, "");
  if (n.length === 10 || n.length === 11) n = `55${n}`;
  if (n.length < 12) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(mensagem)}`;
}
