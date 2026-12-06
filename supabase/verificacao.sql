-- Verificação de autenticidade dos certificados e laudos (QR Code impresso no documento -> verificar.html?c=<id>).
-- Mostra só o essencial para confirmar o documento: número, tipo, cliente, cidade, datas e serviços.
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).

create or replace function public.verificar_documento(p_id text) returns jsonb
language sql stable security definer set search_path = public
as $fn$
  select jsonb_build_object(
    'numero', l.dados -> 'numero',
    'tipo', l.dados ->> 'tipo',
    'data', l.dados ->> 'data',
    'validade', case
      when l.dados ->> 'tipo' = 'certificado' then l.dados ->> 'vencimento'
      when l.dados ->> 'tipo' = 'caixa' and coalesce(l.dados ->> 'validadeMeses', '') ~ '^[0-9]+$'
        then to_char((l.dados ->> 'data')::date + ((l.dados ->> 'validadeMeses') || ' months')::interval, 'YYYY-MM-DD')
      when coalesce(l.dados ->> 'garantiaDias', '') ~ '^[0-9]+$'
        then to_char((l.dados ->> 'data')::date + (l.dados ->> 'garantiaDias')::int, 'YYYY-MM-DD')
      else null end,
    'servicos', coalesce(l.dados ->> 'servicos', l.dados ->> 'pragas'),
    'cliente', coalesce(nullif(l.dados ->> 'contratanteNome', ''), c.dados ->> 'nome'),
    'cidade', c.dados ->> 'cidade',
    'empresa', (select jsonb_build_object('empresa', e.valor -> 'empresa', 'cnpj', e.valor -> 'cnpj', 'telefone', e.valor -> 'telefone')
      from config e where e.chave = 'empresa'))
  from laudos l left join clientes c on c.id = l.dados ->> 'clienteId'
  where length(coalesce(p_id, '')) >= 20 and l.id = p_id
$fn$;
revoke all on function public.verificar_documento(text) from public;
grant execute on function public.verificar_documento(text) to anon, authenticated;

-- ============================================================
-- FIM DO ARQUIVO. Se esta linha aparece no editor, o texto foi copiado inteiro.
-- ============================================================
