-- Estoque de produtos por lote e validade (aba "Estoque").
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).

create table if not exists public.estoque (like public.clientes including all);
alter table public.estoque enable row level security;
drop policy if exists estoque_acesso on public.estoque;
create policy estoque_acesso on public.estoque for all
  using (public.tem_acesso('estoque')) with check (public.tem_acesso('estoque'));

-- ============================================================
-- FIM DO ARQUIVO. Se esta linha aparece no editor, o texto foi copiado inteiro.
-- ============================================================
