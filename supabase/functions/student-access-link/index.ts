import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const appUrl = 'https://andresalles274-creator.github.io/Evolucao-Corporal/';
const headers = {
  'Access-Control-Allow-Origin': new URL(appUrl).origin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

export async function handleAccessLink(req: Request, admin: any) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'Método não permitido.' });
  const authorization = req.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) return reply(401, { error: 'Entre como coach para gerar o acesso.' });
  const { data: caller, error: authError } = await admin.auth.getUser(authorization.slice(7));
  if (authError || !caller?.user) return reply(401, { error: 'Sua sessão expirou. Entre novamente.' });
  const coach = await admin.from('coach_users').select('user_id').eq('user_id', caller.user.id).maybeSingle();
  if (coach.error || !coach.data) return reply(403, { error: 'Somente o coach pode gerar este acesso.' });
  let body;
  try { body = await req.json(); } catch { return reply(400, { error: 'Solicitação inválida.' }); }
  const id = body?.student_id;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return reply(400, { error: 'Aluno inválido.' });
  const [profile, access, targetCoach, target] = await Promise.all([
    admin.from('profiles').select('user_id,is_active').eq('user_id', id).maybeSingle(),
    admin.from('student_access_controls').select('is_suspended').eq('user_id', id).maybeSingle(),
    admin.from('coach_users').select('user_id').eq('user_id', id).maybeSingle(),
    admin.auth.admin.getUserById(id),
  ]);
  if (profile.error || access.error || targetCoach.error || target.error) return reply(500, { error: 'Não foi possível verificar a conta do aluno.' });
  if (!profile.data || profile.data.is_active === false || access.data?.is_suspended || targetCoach.data || !target.data?.user?.email || target.data.user.is_anonymous) return reply(403, { error: 'Permita o acesso deste aluno antes de gerar o link.' });
  const generated = await admin.auth.admin.generateLink({ type: 'magiclink', email: target.data.user.email });
  if (generated.error || generated.data?.user?.id !== id || !generated.data?.properties?.hashed_token) return reply(500, { error: 'Não foi possível gerar o link. Tente novamente.' });
  const url = appUrl + '#student_access=' + encodeURIComponent(generated.data.properties.hashed_token);
  return reply(200, { url });
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
Deno.serve(async req => {
    try { return await handleAccessLink(req, admin); }
    catch { return reply(500, { error: 'Não foi possível gerar o acesso.' }); }
});
