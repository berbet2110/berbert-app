-- Contratos com visitas recorrentes (aba "Contratos").
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).

create table if not exists public.contratos (like public.clientes including all);
alter table public.contratos enable row level security;
drop policy if exists contratos_acesso on public.contratos;
create policy contratos_acesso on public.contratos for all
  using (public.tem_acesso('contratos')) with check (public.tem_acesso('contratos'));

-- ============================================================
-- FIM DO ARQUIVO. Se esta linha aparece no editor, o texto foi copiado inteiro.
-- ============================================================
