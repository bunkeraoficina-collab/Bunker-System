-- Aviso no WhatsApp quando a OS fica pronta.
-- Registra cada aviso (pelo link wa.me ou pela API oficial da Meta), guarda o modelo
-- da mensagem e as chaves do envio automático (desligado por padrão).

-- Cliente pode pedir para não receber avisos pelo WhatsApp (LGPD).
alter table public.clientes
  add column if not exists aceita_avisos_whatsapp boolean not null default true;

create table public.avisos_whatsapp (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null references public.ordens_servico (id) on delete cascade,
  cliente_id uuid references public.clientes (id) on delete set null,
  tipo text not null default 'pronta' check (tipo in ('pronta')),
  -- link: abriu o WhatsApp com a mensagem pronta (quem clicou ainda aperta "enviar").
  -- api: mandado sozinho pela API oficial.
  meio text not null check (meio in ('link', 'api')),
  situacao text not null check (situacao in ('aberto', 'enviado', 'erro')),
  telefone text not null check (telefone ~ '^\+55[1-9]{2}[0-9]{8,9}$'),
  mensagem text not null check (length(mensagem) <= 2000),
  erro text check (length(erro) <= 500),
  id_mensagem text check (length(id_mensagem) <= 200),
  enviado_por uuid default auth.uid() references public.usuarios (id) on delete set null,
  criado_em timestamptz not null default now()
);
create index avisos_whatsapp_os_idx on public.avisos_whatsapp (os_id, criado_em desc);

create trigger avisos_whatsapp_historico after insert or update or delete on public.avisos_whatsapp
  for each row execute function public.registrar_alteracao();

alter table public.avisos_whatsapp enable row level security;
-- Toda a equipe ativa vê e registra avisos (o mecânico também marca OS como pronta).
-- Ninguém altera um aviso registrado; só o dono apaga.
create policy "equipe ve avisos_whatsapp" on public.avisos_whatsapp for select to authenticated
  using (public.eh_usuario_ativo());
create policy "equipe registra avisos_whatsapp" on public.avisos_whatsapp for insert to authenticated
  with check (public.eh_usuario_ativo() and enviado_por = auth.uid());
create policy "dono apaga avisos_whatsapp" on public.avisos_whatsapp for delete to authenticated
  using (public.eh_dono());

insert into public.configuracoes (chave, valor, descricao) values
  ('whatsapp_modelo_pronta',
   to_jsonb('Olá, {nome}! Aqui é da {oficina}. 🏍️' || chr(10) || chr(10) ||
            'Sua {moto} ({placa}) está *pronta* para retirada! OS #{os}, total {total}.' || chr(10) || chr(10) ||
            'Pode passar aqui {horario}.' || chr(10) || chr(10) ||
            'Acompanhe e, depois da entrega, avalie o serviço: {link}'),
   'Mensagem do aviso "moto pronta" no WhatsApp. Campos: {nome} {moto} {placa} {os} {total} {horario} {oficina} {link}'),
  ('whatsapp_horario', to_jsonb('de segunda a sexta, das 8h às 18h, e sábado até o meio-dia'::text),
   'Horário para retirar a moto, usado no aviso do WhatsApp'),
  ('whatsapp_api_ativo', 'false'::jsonb,
   'Envia o aviso sozinho pela API oficial do WhatsApp (precisa dos secrets WHATSAPP_TOKEN e WHATSAPP_PHONE_ID)'),
  ('whatsapp_api_auto_pronta', 'false'::jsonb,
   'Com a API ligada, manda o aviso sozinho assim que a OS é marcada como pronta'),
  ('whatsapp_api_modelo', to_jsonb('moto_pronta'::text),
   'Nome do modelo de mensagem aprovado na Meta'),
  ('whatsapp_api_idioma', to_jsonb('pt_BR'::text),
   'Idioma do modelo aprovado na Meta')
on conflict (chave) do nothing;
