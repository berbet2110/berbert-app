-- INSTALAÇÃO COMPLETA DO BANCO DO SISTEMA BERBERT (projeto novo do Supabase).
-- Cole este arquivo INTEIRO no SQL Editor do Supabase e clique em "Run". Pode rodar mais de uma vez.
-- Depois: crie o seu login no sistema (o primeiro usuário vira administrador) e restaure o backup
-- em Configurações -> Restaurar / importar backup.

-- ############################################################
-- Tabelas, regras de acesso e funções do sistema (supabase/schema.sql)
-- ############################################################

-- =====================================================================
-- Dedetizadora Berbert - estrutura do banco de dados (Supabase)
-- Execute este arquivo inteiro no "SQL Editor" do Supabase, uma única vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Funcionários (perfis de acesso)
-- Cada login do Supabase Auth tem um perfil com as permissões dele.
-- Módulos possíveis em "permissoes": clientes, agenda, orcamentos, laudos, financeiro
-- ---------------------------------------------------------------------
create table if not exists public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  admin boolean not null default false,
  ativo boolean not null default false,
  permissoes text[] not null default '{}',
  criado_em timestamptz not null default now()
);

-- Funções de verificação usadas pelas regras de segurança (RLS).
create or replace function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ativo from perfis where id = auth.uid()), false);
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ativo and admin from perfis where id = auth.uid()), false);
$$;

create or replace function public.tem_acesso(modulo text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ativo and (admin or modulo = any (permissoes))
                   from perfis where id = auth.uid()), false);
$$;

-- Cria o perfil automaticamente quando um login é criado.
-- O PRIMEIRO usuário vira administrador. Os demais começam DESATIVADOS e sem
-- permissões, até que um administrador os libere na tela "Funcionários".
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  primeiro boolean;
begin
  perform pg_advisory_xact_lock(4242);
  primeiro := not exists (select 1 from perfis);
  insert into perfis (id, nome, email, admin, ativo)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), coalesce(new.email, ''), primeiro, primeiro);
  return new;
end;
$$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.novo_usuario();

alter table public.perfis enable row level security;

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select
  using (id = auth.uid() or public.eh_admin());

drop policy if exists perfis_admin_alterar on public.perfis;
create policy perfis_admin_alterar on public.perfis for update
  using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists perfis_admin_excluir on public.perfis;
create policy perfis_admin_excluir on public.perfis for delete
  using (public.eh_admin() and id <> auth.uid());

-- ---------------------------------------------------------------------
-- Dados do sistema. Cada registro guarda seus campos em "dados" (JSON).
-- ---------------------------------------------------------------------
create table if not exists public.clientes (
  id text primary key, dados jsonb not null default '{}',
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now()
);
create table if not exists public.agendamentos (like public.clientes including all);
create table if not exists public.orcamentos (like public.clientes including all);
create table if not exists public.laudos (like public.clientes including all);
create table if not exists public.financeiro (like public.clientes including all);

-- Configurações da empresa (nome, CNPJ, responsável técnico...)
create table if not exists public.config (
  chave text primary key, valor jsonb not null default '{}'
);

alter table public.clientes enable row level security;
alter table public.agendamentos enable row level security;
alter table public.orcamentos enable row level security;
alter table public.laudos enable row level security;
alter table public.financeiro enable row level security;
alter table public.config enable row level security;

-- Clientes: todo funcionário ativo pode VER (para aparecer o nome na agenda,
-- nos laudos etc.), mas só quem tem o módulo "clientes" pode cadastrar/alterar.
drop policy if exists clientes_ler on public.clientes;
create policy clientes_ler on public.clientes for select using (public.usuario_ativo());
drop policy if exists clientes_inserir on public.clientes;
create policy clientes_inserir on public.clientes for insert with check (public.tem_acesso('clientes'));
drop policy if exists clientes_alterar on public.clientes;
create policy clientes_alterar on public.clientes for update
  using (public.tem_acesso('clientes')) with check (public.tem_acesso('clientes'));
drop policy if exists clientes_excluir on public.clientes;
create policy clientes_excluir on public.clientes for delete using (public.tem_acesso('clientes'));

-- Demais módulos: só quem tem o módulo pode ver e alterar.
drop policy if exists agendamentos_acesso on public.agendamentos;
create policy agendamentos_acesso on public.agendamentos for all
  using (public.tem_acesso('agenda')) with check (public.tem_acesso('agenda'));

drop policy if exists orcamentos_acesso on public.orcamentos;
create policy orcamentos_acesso on public.orcamentos for all
  using (public.tem_acesso('orcamentos')) with check (public.tem_acesso('orcamentos'));

drop policy if exists laudos_acesso on public.laudos;
create policy laudos_acesso on public.laudos for all
  using (public.tem_acesso('laudos')) with check (public.tem_acesso('laudos'));

drop policy if exists financeiro_acesso on public.financeiro;
create policy financeiro_acesso on public.financeiro for all
  using (public.tem_acesso('financeiro')) with check (public.tem_acesso('financeiro'));

drop policy if exists config_ler on public.config;
create policy config_ler on public.config for select using (public.usuario_ativo());
drop policy if exists config_admin on public.config;
create policy config_admin on public.config for all
  using (public.eh_admin()) with check (public.eh_admin());

-- ---------------------------------------------------------------------
-- Numeração sequencial de orçamentos e laudos (sem números repetidos,
-- mesmo com vários funcionários emitindo ao mesmo tempo).
-- ---------------------------------------------------------------------
create sequence if not exists public.seq_orcamento;
create sequence if not exists public.seq_laudo;

create or replace function public.proximo_numero(tipo text) returns bigint
language plpgsql security definer set search_path = public as $$
begin
  if tipo = 'orcamento' and tem_acesso('orcamentos') then
    return nextval('seq_orcamento');
  elsif tipo = 'laudo' and tem_acesso('laudos') then
    return nextval('seq_laudo');
  end if;
  raise exception 'Sem permissão para gerar número de %', tipo;
end;
$$;

-- Usado ao restaurar um backup, para a numeração continuar de onde parou.
create or replace function public.ajustar_numeracao(orcamento bigint, laudo bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then
    raise exception 'Apenas administradores';
  end if;
  if orcamento > 0 then
    perform setval('seq_orcamento', greatest(orcamento, (select last_value from seq_orcamento)));
  end if;
  if laudo > 0 then
    perform setval('seq_laudo', greatest(laudo, (select last_value from seq_laudo)));
  end if;
end;
$$;

-- Link da Ordem de Servico para o tecnico (sem login).
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).
-- Quem tem o link ve SOMENTE os dados daquela ordem e grava SOMENTE a execucao dela.

create index if not exists orcamentos_token_tecnico_idx on public.orcamentos ((dados ->> 'tokenTecnico'));

drop function if exists public.os_enviar(text, jsonb);

create or replace function public.os_publica(p_token text) returns jsonb
language sql stable security definer set search_path = public
as $fn$
  with ordem as (
    select dados from orcamentos
    where length(coalesce(p_token, '')) >= 24 and dados ->> 'tokenTecnico' = p_token
    limit 1
  ),
  cli as (
    select clientes.dados from clientes, ordem where clientes.id = ordem.dados ->> 'clienteId'
  ),
  emp as (
    select valor from config where chave = 'empresa'
  ),
  cat as (
    select valor from config where chave = 'catalogos'
  )
  select jsonb_build_object(
    'numero', ordem.dados -> 'numero',
    'data', ordem.dados -> 'data',
    'ordem', ordem.dados - 'tokenTecnico' - 'importado' - 'anotacoes',
    'cliente', (select jsonb_build_object(
        'codigo', cli.dados -> 'codigo', 'nome', cli.dados -> 'nome', 'fantasia', cli.dados -> 'fantasia',
        'documento', cli.dados -> 'documento', 'endereco', cli.dados -> 'endereco', 'bairro', cli.dados -> 'bairro',
        'cidade', cli.dados -> 'cidade', 'cep', cli.dados -> 'cep', 'telefone', cli.dados -> 'telefone',
        'contato', cli.dados -> 'contato',
        'iscas', (select coalesce(jsonb_agg(i order by (i ->> 'numero')::int), '[]'::jsonb)
          from jsonb_array_elements(case when jsonb_typeof(cli.dados -> 'iscas') = 'array' then cli.dados -> 'iscas' else '[]'::jsonb end) i
          where coalesce((i ->> 'ativo')::boolean, true))) from cli),
    'empresa', (select jsonb_build_object('empresa', emp.valor -> 'empresa', 'telefone', emp.valor -> 'telefone',
        'telefoneIntoxicacao', emp.valor -> 'telefoneIntoxicacao') from emp),
    'produtos', coalesce((select jsonb_agg(prod) from cat, jsonb_array_elements(coalesce(cat.valor -> 'produtos', '[]'::jsonb)) prod
        where coalesce((prod ->> 'ativo')::boolean, true)), '[]'::jsonb),
    'colaboradores', coalesce((select jsonb_agg(jsonb_build_object('id', colab ->> 'id', 'codigo', colab ->> 'codigo', 'nome', colab ->> 'nome'))
        from cat, jsonb_array_elements(coalesce(cat.valor -> 'colaboradores', '[]'::jsonb)) colab), '[]'::jsonb)
  )
  from ordem
$fn$;

create or replace function public.os_enviar(p_token text, p_execucao jsonb) returns text
language sql security definer set search_path = public
as $fn$
  with alvo as (
    select id, (dados -> 'execucao' ->> 'enviadoEm') is not null as enviado
    from orcamentos
    where length(coalesce(p_token, '')) >= 24 and dados ->> 'tokenTecnico' = p_token
    limit 1
  ),
  gravado as (
    update orcamentos
       set dados = orcamentos.dados || jsonb_build_object(
             'execucao', p_execucao || jsonb_build_object('enviadoEm', now()),
             'status', 'executado'),
           atualizado_em = now()
      from alvo
     where orcamentos.id = alvo.id
       and not alvo.enviado
       and jsonb_typeof(p_execucao) = 'object'
       and length(p_execucao::text) <= 2000000
    returning orcamentos.id
  )
  select case
    when not exists (select 1 from alvo) then 'invalido'
    when (select enviado from alvo) then 'ja_enviado'
    when exists (select 1 from gravado) then 'ok'
    else 'dados_invalidos'
  end
$fn$;

grant execute on function public.os_publica(text) to anon, authenticated;
grant execute on function public.os_enviar(text, jsonb) to anon, authenticated;

-- Aba "Ligações": registro das ligações (vencimentos e prospecção) e o último serviço de cada cliente.
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).

create table if not exists public.ligacoes (
  id text primary key, dados jsonb not null default '{}',
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now()
);
alter table public.ligacoes enable row level security;

drop policy if exists ligacoes_acesso on public.ligacoes;
create policy ligacoes_acesso on public.ligacoes for all
  using (public.tem_acesso('ligacoes')) with check (public.tem_acesso('ligacoes'));

-- Último serviço (não cancelado) de cada cliente: número, data, situação, descrição e valor.
-- Quem tem a aba Ligações vê isto mesmo sem acesso aos orçamentos.
create or replace function public.ultimos_servicos() returns jsonb
language sql stable security definer set search_path = public
as $fn$
  select coalesce(jsonb_agg(u), '[]'::jsonb) from (
    select distinct on (o.dados ->> 'clienteId')
      o.dados ->> 'clienteId' as "clienteId",
      o.dados -> 'numero' as numero,
      o.dados ->> 'data' as data,
      o.dados ->> 'status' as status,
      (select string_agg(i ->> 'descricao', ', ') from jsonb_array_elements(
        case when jsonb_typeof(o.dados -> 'itens') = 'array' then o.dados -> 'itens' else '[]'::jsonb end) i) as descricao,
      (select coalesce(sum(
          case when jsonb_typeof(i -> 'qtd') = 'number' then (i ->> 'qtd')::numeric else 1 end *
          case when jsonb_typeof(i -> 'valor') = 'number' then (i ->> 'valor')::numeric else 0 end), 0)
        from jsonb_array_elements(
        case when jsonb_typeof(o.dados -> 'itens') = 'array' then o.dados -> 'itens' else '[]'::jsonb end) i) as valor
    from orcamentos o
    where public.tem_acesso('ligacoes')
      and coalesce(o.dados ->> 'clienteId', '') <> ''
      and o.dados ->> 'status' in ('executado', 'finalizado', 'em_execucao', 'aprovado')
      and coalesce(o.dados ->> 'data', '') ~ '^\d{4}-\d{2}-\d{2}'
    order by o.dados ->> 'clienteId', o.dados ->> 'data' desc, o.id desc
  ) u
$fn$;

grant execute on function public.ultimos_servicos() to authenticated;

-- ############################################################
-- Pasta das fotos dos laudos (supabase/fotos.sql)
-- ############################################################

-- Fotos dos laudos (antes e depois da limpeza de caixa d'água): armazenamento de arquivos do Supabase.
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).
-- A pasta "fotos" é privada: só funcionários com acesso a Laudos veem e enviam fotos.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists fotos_ler on storage.objects;
create policy fotos_ler on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and public.tem_acesso('laudos'));

drop policy if exists fotos_enviar on storage.objects;
create policy fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.tem_acesso('laudos'));

drop policy if exists fotos_alterar on storage.objects;
create policy fotos_alterar on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and public.tem_acesso('laudos'));

drop policy if exists fotos_excluir on storage.objects;
create policy fotos_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and public.tem_acesso('laudos'));

-- ############################################################
-- Prospecção de empresas (aba Ligações) (supabase/prospeccao.sql)
-- ############################################################

-- Prospecção pela nuvem: o Supabase busca as empresas no OpenStreetMap em vez do navegador.
-- Serve para quando o navegador ou o antivírus bloqueia a busca ("Failed to fetch").
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).

create extension if not exists http with schema extensions;

create or replace function public.prospectar(p_consulta text) returns jsonb
language sql volatile security definer set search_path = public, extensions
set http.timeout_msec = 7000
as $fn$
  select case
    when public.tem_acesso('ligacoes') and length(coalesce(p_consulta, '')) between 10 and 4000 then
      (select content::jsonb from extensions.http_get(
        'https://overpass-api.de/api/interpreter?data=' || extensions.urlencode(p_consulta)))
    else null
  end
$fn$;

revoke all on function public.prospectar(text) from public, anon;
grant execute on function public.prospectar(text) to authenticated;

-- Primeiro acesso: diz à tela de login se o sistema ainda não tem nenhum usuário
-- (só então aparece a opção de criar a conta do administrador).
create or replace function public.sistema_sem_usuarios() returns boolean
language sql stable security definer set search_path = public
as $$ select not exists (select 1 from perfis) $$;
grant execute on function public.sistema_sem_usuarios() to anon, authenticated;

-- ############################################################
-- Nota fiscal: cofre do certificado (supabase/fiscal.sql)
-- ############################################################

-- Nota fiscal: cofre do certificado digital A1.
-- O arquivo .pfx fica numa pasta privada SEM regras de acesso (só as funções do servidor leem e gravam).
-- A senha fica criptografada numa tabela também sem regras de acesso. O sistema só lê o resumo
-- (titular, CNPJ, validade), guardado em config 'certificado_info'.
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certificados', 'certificados', false, 102400, null)
on conflict (id) do nothing;

create table if not exists public.fiscal_segredos (
  chave text primary key, valor text not null, atualizado_em timestamptz not null default now()
);
alter table public.fiscal_segredos enable row level security;
-- (sem policies: nenhum usuário lê ou grava; só o servidor com a chave de serviço)

-- ############################################################
-- Aprovação do orçamento pelo cliente (supabase/aprovacao.sql)
-- ############################################################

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

-- ############################################################
-- Contratos com visitas recorrentes (supabase/contratos.sql)
-- ############################################################

-- Contratos com visitas recorrentes (aba "Contratos").
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode rodar mais de uma vez).

create table if not exists public.contratos (like public.clientes including all);
alter table public.contratos enable row level security;
drop policy if exists contratos_acesso on public.contratos;
create policy contratos_acesso on public.contratos for all
  using (public.tem_acesso('contratos')) with check (public.tem_acesso('contratos'));

-- Estoque de produtos por lote e validade (supabase/estoque.sql)

create table if not exists public.estoque (like public.clientes including all);
alter table public.estoque enable row level security;
drop policy if exists estoque_acesso on public.estoque;
create policy estoque_acesso on public.estoque for all
  using (public.tem_acesso('estoque')) with check (public.tem_acesso('estoque'));

-- Verificação de autenticidade dos certificados (supabase/verificacao.sql)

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
