"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  Bell,
  Bike,
  Boxes,
  CalendarDays,
  Factory,
  ListChecks,
  Percent,
  ShoppingCart,
  Truck,
  History,
  House,
  KanbanSquare,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
  Upload,
} from "lucide-react";
import type { GrupoMenu } from "@/lib/menu";
import { sair } from "@/app/login/actions";
import { ModoOffline } from "@/components/offline/modo-offline";

const ICONES: Record<string, LucideIcon> = {
  home: House,
  kanban: KanbanSquare,
  wrench: Wrench,
  users: Users,
  bike: Bike,
  package: Package,
  wallet: Wallet,
  chart: BarChart3,
  receipt: Receipt,
  shield: ShieldCheck,
  history: History,
  settings: Settings,
  upload: Upload,
  calendar: CalendarDays,
  cart: ShoppingCart,
  boxes: Boxes,
  truck: Truck,
  factory: Factory,
  list: ListChecks,
  percent: Percent,
  bell: Bell,
};

type Props = {
  menu: GrupoMenu[];
  nome: string;
  perfil: string;
  /** Aviso para o dono no topo de todas as telas (ex.: cópia de segurança falhou). */
  alerta?: string | null;
  children: React.ReactNode;
};

export function Casca({ menu, nome, perfil, alerta, children }: Props) {
  const caminho = usePathname();
  // Guarda em qual tela o menu do celular foi aberto: ao trocar de tela ele fecha sozinho.
  const [abertoEm, setAbertoEm] = useState<string | null>(null);
  const aberto = abertoEm === caminho;
  const setAberto = (v: boolean) => setAbertoEm(v ? caminho : null);

  const lateral = (
    <nav className="flex h-full flex-col">
      <Link href="/" className="flex items-center gap-3 px-5 py-5">
        <Image src="/logo.png" alt="" width={40} height={40} />
        <div className="leading-none">
          <span className="block font-display text-2xl font-black uppercase tracking-wider text-amarelo">
            Bunker
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-apagado">
            Sistema
          </span>
        </div>
      </Link>
      <div className="fita mx-5 mb-3 h-1 rounded" aria-hidden />

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {menu.map((grupo, i) => (
          <div key={grupo.titulo ?? i} className="mt-3">
            {grupo.titulo && (
              <p className="px-2 pb-1 font-mono text-[11px] uppercase tracking-[0.2em] text-apagado/70">
                {grupo.titulo}
              </p>
            )}
            <ul className="space-y-0.5">
              {grupo.itens.map((item) => {
                const Icone = ICONES[item.icone] ?? House;
                const ativo =
                  item.href === "/" ? caminho === "/" : caminho.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={ativo ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-md px-2 py-2 text-sm transition ${
                        ativo
                          ? "bg-amarelo text-fundo font-semibold"
                          : "text-texto hover:bg-parede hover:text-papel"
                      }`}
                    >
                      <Icone size={18} aria-hidden />
                      <span className="flex-1">{item.rotulo}</span>
                      {item.fase > 0 && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            ativo ? "bg-fundo/20" : "bg-aco text-apagado"
                          }`}
                          title={`Chega na fase ${item.fase}`}
                        >
                          F{item.fase}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-borda p-4">
        <p className="truncate text-sm font-medium text-papel">{nome}</p>
        <p className="mb-2 font-mono text-xs uppercase tracking-wider text-apagado">{perfil}</p>
        <Link href="/login/duas-etapas" className="mb-3 block text-xs text-apagado underline hover:text-papel">
          Verificação em duas etapas
        </Link>
        <form action={sair}>
          <button type="submit" className="botao-secundario w-full">
            <LogOut size={16} aria-hidden /> Sair
          </button>
        </form>
      </div>
    </nav>
  );

  return (
    <div className="min-h-dvh lg:flex">
      {/* Notebook: menu fixo à esquerda */}
      <aside className="hidden w-64 shrink-0 border-r border-borda bg-painel lg:block">
        <div className="sticky top-0 h-dvh">{lateral}</div>
      </aside>

      {/* Celular: barra no topo e menu que desliza */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-borda bg-painel/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/logo.png" alt="" width={32} height={32} />
          <span className="font-display text-xl font-black uppercase tracking-wider text-amarelo">
            Bunker
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="rounded-md p-2 text-papel hover:bg-parede"
          aria-label="Abrir menu"
        >
          <Menu size={22} />
        </button>
      </header>

      {aberto && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            className="absolute inset-0 bg-black/60"
            aria-label="Fechar menu"
            onClick={() => setAberto(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-borda bg-painel">
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="absolute right-3 top-5 rounded-md p-1.5 text-apagado hover:bg-parede"
              aria-label="Fechar menu"
            >
              <X size={20} />
            </button>
            {lateral}
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-8">
        {alerta && (
          <Link
            href="/configuracoes/copias"
            role="alert"
            className="mb-5 block rounded-md border border-ferrugem/60 bg-ferrugem/15 px-3 py-2 text-sm text-papel hover:bg-ferrugem/25 print:hidden"
          >
            {alerta} <span className="underline">Ver cópias de segurança</span>
          </Link>
        )}
        {children}
      </main>
      <ModoOffline />
    </div>
  );
}
