-- Backup automático diário: pasta privada "backups" e agendamento no próprio banco.
-- Execute no SQL Editor do Supabase (pode rodar mais de uma vez). Troque o endereço do projeto
-- em "url" se usar outro projeto.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups', 'backups', false, 104857600, array['application/json'])
on conflict (id) do nothing;
-- (sem policies: só o servidor lê e grava os backups)

-- Numeração atual de OS e laudos, para o backup guardar e a restauração continuar dela.
create or replace function public.numeracao_atual() returns jsonb
language sql security definer set search_path = public
as $$ select jsonb_build_object('seqOrcamento', (select last_value from seq_orcamento), 'seqLaudo', (select last_value from seq_laudo)) $$;
revoke all on function public.numeracao_atual() from public, anon, authenticated;

-- Chave que o agendamento usa para chamar a função de backup (gerada uma vez).
insert into public.fiscal_segredos (chave, valor)
values ('backup_agendado', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (chave) do nothing;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Todo dia às 03:00 de Brasília (06:00 UTC).
select cron.unschedule('backup-diario') where exists (select 1 from cron.job where jobname = 'backup-diario');
select cron.schedule('backup-diario', '0 6 * * *', $cron$
  select net.http_post(
    url := 'https://igqasilxiceywdvbkouk.supabase.co/functions/v1/backup',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-backup-chave', (select valor from public.fiscal_segredos where chave = 'backup_agendado')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$cron$);

-- ============================================================
-- FIM DO ARQUIVO. Se esta linha aparece no editor, o texto foi copiado inteiro.
-- ============================================================
