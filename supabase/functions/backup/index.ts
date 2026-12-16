// Backup automático: copia todos os dados para a pasta privada "backups" do Supabase.
//   Agendado (todo dia de madrugada): chamado pelo próprio banco (pg_cron) com o cabeçalho x-backup-chave.
//   Pelo sistema (só administrador): { acao: 'listar' } | { acao: 'fazer' } | { acao: 'baixar', arquivo }.
// O arquivo tem o mesmo formato do botão "Baixar backup", então pode ser restaurado em Configurações.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const COLECOES = ['clientes', 'agendamentos', 'orcamentos', 'laudos', 'financeiro', 'ligacoes', 'contratos', 'estoque', 'notas'];
const MANTER = 14; // quantos backups guardar: duas semanas de backups diários (os mais antigos são apagados)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function ehAdmin(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const { data } = await admin.auth.getUser(token);
  if (!data?.user) return false;
  const { data: p } = await admin.from('perfis').select('admin, ativo').eq('id', data.user.id).single();
  return Boolean(p && p.admin && p.ativo);
}

async function lerTudo(tabela: string) {
  const linhas: { id: string; dados: Record<string, unknown> }[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await admin.from(tabela).select('id, dados').order('id').range(de, de + 999);
    if (error) throw error;
    linhas.push(...data);
    if (data.length < 1000) break;
  }
  return linhas.map(({ id, dados }) => ({ ...dados, id }));
}

async function fazerBackup(origem: string) {
  const obj: Record<string, unknown> = {};
  for (const c of COLECOES) obj[c] = await lerTudo(c);
  const { data: cfg } = await admin.from('config').select('chave, valor').in('chave', ['empresa', 'catalogos']);
  const { certificado: _c, ...empresa } = (cfg?.find((x) => x.chave === 'empresa')?.valor || {}) as Record<string, unknown>;
  const { data: seq } = await admin.rpc('numeracao_atual');
  obj.config = { ...empresa, ...(seq || {}) };
  obj.catalogos = cfg?.find((x) => x.chave === 'catalogos')?.valor || {};
  obj.exportadoEm = new Date().toISOString();
  const texto = JSON.stringify(obj);
  const agora = new Date(Date.now() - 3 * 3600_000).toISOString(); // horário de Brasília no nome
  const nome = `backup-berbert-${agora.slice(0, 10)}_${agora.slice(11, 16).replace(':', 'h')}.json`;
  const up = await admin.storage.from('backups').upload(nome, new Blob([texto], { type: 'application/json' }), { upsert: true, contentType: 'application/json' });
  if (up.error) throw up.error;
  // Guarda só os mais recentes.
  const { data: lista } = await admin.storage.from('backups').list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } });
  const velhos = (lista || []).filter((f) => f.name.endsWith('.json')).slice(MANTER).map((f) => f.name);
  if (velhos.length) await admin.storage.from('backups').remove(velhos);
  const resumo = {
    ultimo: new Date().toISOString(), arquivo: nome, tamanho: texto.length, origem,
    contagem: Object.fromEntries(COLECOES.map((c) => [c, (obj[c] as unknown[]).length])),
  };
  await admin.from('config').upsert({ chave: 'backup_info', valor: resumo });
  return resumo;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    // Chamada agendada pelo banco.
    const chave = req.headers.get('x-backup-chave');
    if (chave) {
      const { data } = await admin.from('fiscal_segredos').select('valor').eq('chave', 'backup_agendado').maybeSingle();
      if (!data || data.valor !== chave) return resposta({ erro: 'Chave inválida.' }, 401);
      return resposta(await fazerBackup('automático'));
    }
    if (!(await ehAdmin(req))) return resposta({ erro: 'Só o administrador pode ver os backups.' }, 403);
    const corpo = await req.json().catch(() => ({}));
    if (corpo.acao === 'fazer') return resposta(await fazerBackup('manual'));
    if (corpo.acao === 'listar') {
      const { data: lista } = await admin.storage.from('backups').list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } });
      const { data: info } = await admin.from('config').select('valor').eq('chave', 'backup_info').maybeSingle();
      return resposta({
        info: info?.valor || null,
        arquivos: (lista || []).filter((f) => f.name.endsWith('.json')).map((f) => ({ nome: f.name, tamanho: f.metadata?.size || 0, criado: f.created_at })),
      });
    }
    if (corpo.acao === 'baixar') {
      const nome = String(corpo.arquivo || '');
      if (!/^backup-berbert-[\w-]+\.json$/.test(nome)) return resposta({ erro: 'Arquivo inválido.' }, 400);
      const { data, error } = await admin.storage.from('backups').createSignedUrl(nome, 120, { download: nome });
      if (error) throw error;
      return resposta({ url: data.signedUrl });
    }
    return resposta({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    return resposta({ erro: 'Erro no servidor: ' + String((e as Error)?.message || e).slice(0, 200) }, 500);
  }
});
