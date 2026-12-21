-- Frente E (21/12/2026): verificação em duas etapas (código do aplicativo autenticador, TOTP
-- do Supabase Auth). Obrigatória para o dono e opcional para os outros perfis; o sistema
-- pede o código no login (aparelho novo ou depois de sair).
--
-- Trava no banco, não só na tela: quem tem a verificação ligada e ainda não digitou o
-- código nesta sessão (aal1) fica sem perfil. Então só a senha roubada não abre nada, nem
-- chamando a API do Supabase direto. Quem ainda não ligou a verificação continua como antes
-- (a tela obriga o dono a ligar no primeiro acesso).
create or replace function public.perfil_atual()
returns public.perfil
language sql
stable
security definer
set search_path = ''
as $$
  select u.perfil
  from public.usuarios u
  where u.id = auth.uid() and u.ativo
    and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
         or not exists (select 1 from auth.mfa_factors f
                         where f.user_id = auth.uid() and f.status::text = 'verified'))
$$;

revoke execute on function public.perfil_atual() from anon, public;
grant execute on function public.perfil_atual() to authenticated;
