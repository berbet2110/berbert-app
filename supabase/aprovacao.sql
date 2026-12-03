-- Aprovação do orçamento pelo cliente (link sem login: aprovar.html?t=...).
-- O cliente só vê o que está no orçamento e só pode aprovar ou recusar, informando o nome.
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).

create or replace function public.orcamento_publico(p_token text) returns jsonb
language sql stable security definer set search_path = public
as $fn$
  with ordem as (
    select dados from orcamentos
    where length(coalesce(p_token, '')) >= 24 and dados ->> 'tokenCliente' = p_token
    limit 1
  )
  select jsonb_build_object(
    'numero', o.dados -> 'numero', 'data', o.dados -> 'data', 'validadeDias', o.dados -> 'validadeDias',
    'itens', o.dados -> 'itens', 'desconto', o.dados -> 'desconto', 'pagamento', o.dados -> 'pagamento',
    'condicoes', o.dados -> 'condicoes', 'status', o.dados -> 'status', 'aprovacao', o.dados -> 'aprovacao',
    'cliente', (select jsonb_build_object('nome', c.dados -> 'nome', 'fantasia', c.dados -> 'fantasia', 'contato', c.dados -> 'contato')
      from clientes c where c.id = o.dados ->> 'clienteId'),
    'empresa', (select jsonb_build_object('empresa', e.valor -> 'empresa', 'telefone', e.valor -> 'telefone', 'cnpj', e.valor -> 'cnpj')
      from config e where e.chave = 'empresa'))
  from ordem o
$fn$;

-- p_decisao: 'aprovado' ou 'recusado'. Só vale uma vez (depois da resposta o link só mostra o resultado).
create or replace function public.orcamento_responder(p_token text, p_decisao text, p_nome text, p_obs text default '')
returns text
language plpgsql security definer set search_path = public
as $fn$
declare
  v_id text;
  v_aprov jsonb;
begin
  if p_decisao not in ('aprovado', 'recusado') or length(trim(coalesce(p_nome, ''))) < 2 then
    return 'invalido';
  end if;
  select id, dados -> 'aprovacao' into v_id, v_aprov from orcamentos
  where length(coalesce(p_token, '')) >= 24 and dados ->> 'tokenCliente' = p_token limit 1;
  if v_id is null then return 'invalido'; end if;
  if v_aprov is not null and v_aprov <> 'null'::jsonb then return 'ja_respondido'; end if;
  update orcamentos set dados = dados || jsonb_build_object('aprovacao', jsonb_build_object(
      'decisao', p_decisao, 'nome', left(trim(p_nome), 120), 'obs', left(coalesce(p_obs, ''), 1000), 'em', now())),
    atualizado_em = now()
  where id = v_id;
  return 'ok';
end;
$fn$;

revoke all on function public.orcamento_publico(text) from public;
revoke all on function public.orcamento_responder(text, text, text, text) from public;
grant execute on function public.orcamento_publico(text) to anon, authenticated;
grant execute on function public.orcamento_responder(text, text, text, text) to anon, authenticated;

-- ============================================================
-- FIM DO ARQUIVO. Se esta linha aparece no editor, o texto foi copiado inteiro.
-- ============================================================
