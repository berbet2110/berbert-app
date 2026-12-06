// Agenda do Google: busca o calendário pelo "endereço secreto no formato iCal" e devolve o texto .ics ao sistema.
//   { acao: 'status' }          qualquer funcionário ativo: diz se a agenda está ligada.
//   { acao: 'eventos' }         qualquer funcionário ativo: devolve o .ics da agenda.
//   { acao: 'salvar', url }     só administrador: guarda o endereço (vazio = desliga).
// O endereço secreto dá acesso de leitura à agenda, por isso fica só no servidor (tabela fiscal_segredos,
// que nenhum usuário consegue ler) e nunca vai para o navegador.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CHAVE = 'google_ical';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function perfil(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  if (!data?.user) return null;
  const { data: p } = await admin.from('perfis').select('admin, ativo').eq('id', data.user.id).single();
  return p && p.ativo ? p : null;
}

// Aceita só endereços de agenda do próprio Google, para a função não servir de ponte para outros sites.
function enderecoValido(url: string) {
  try {
    const u = new URL(url.trim().replace(/^webcal:/i, 'https:'));
    return u.protocol === 'https:' && u.hostname === 'calendar.google.com' && /\/calendar\/ical\/.+\.ics$/.test(u.pathname) ? u.toString() : null;
  } catch { return null; }
}

async function lerEndereco() {
  const { data } = await admin.from('fiscal_segredos').select('valor').eq('chave', CHAVE).maybeSingle();
  return data?.valor || '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const p = await perfil(req);
    if (!p) return resposta({ erro: 'Entre no sistema para usar a agenda do Google.' }, 401);
    const { acao, url } = await req.json().catch(() => ({}));

    if (acao === 'status') return resposta({ configurado: Boolean(await lerEndereco()) });

    if (acao === 'salvar') {
      if (!p.admin) return resposta({ erro: 'Só o administrador pode ligar a agenda do Google.' }, 403);
      if (!url) {
        await admin.from('fiscal_segredos').delete().eq('chave', CHAVE);
        return resposta({ configurado: false });
      }
      const ok = enderecoValido(String(url));
      if (!ok) return resposta({ erro: 'Endereço inválido. Copie o "Endereço secreto no formato iCal" nas configurações da agenda do Google (termina em .ics).' }, 400);
      const teste = await fetch(ok);
      if (!teste.ok) return resposta({ erro: `O Google não aceitou o endereço (erro ${teste.status}). Confira se copiou o endereço secreto inteiro.` }, 400);
      const texto = await teste.text();
      if (!texto.includes('BEGIN:VCALENDAR')) return resposta({ erro: 'O endereço não devolveu uma agenda. Confira se é o endereço no formato iCal.' }, 400);
      const { error } = await admin.from('fiscal_segredos').upsert({ chave: CHAVE, valor: ok, atualizado_em: new Date().toISOString() });
      if (error) throw error;
      return resposta({ configurado: true, eventos: (texto.match(/BEGIN:VEVENT/g) || []).length });
    }

    if (acao === 'eventos') {
      const end = await lerEndereco();
      if (!end) return resposta({ configurado: false });
      const r = await fetch(end);
      if (!r.ok) return resposta({ erro: `Não foi possível ler a agenda do Google (erro ${r.status}).` }, 502);
      return resposta({ configurado: true, ics: await r.text() });
    }

    return resposta({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    return resposta({ erro: (e as Error).message || String(e) }, 500);
  }
});
