// Lê o Hub de Dados central (SiG). Uso: /.netlify/functions/hub?q=painel | ruptura | estoque | validade | sugestao | importados
// Env var no Netlify: HUB_COMPRAS_TOKEN. A anon key do Hub é pública (já está no index.html).

const HUB_URL  = 'https://taqbvuysdkmunvhteyws.supabase.co';
const HUB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRhcWJ2dXlzZGttdW52aHRleXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5NzgyNzcsImV4cCI6MjEwNDU1NDI3N30.aRgUg3WYwUuZ548MZdsmzLa93TXDLjVgbnCYh_sBpq8';
const RPCS = {
  painel: 'hub_painel_compras',
  ruptura: 'hub_ruptura_compras',
  estoque: 'hub_estoque_compras',
  validade: 'hub_validade_compras',
  sugestao: 'hub_sugestao_compras',
  pedidos: 'hub_pedidos_compras',
  leadtime: 'hub_leadtime_compras',
  fotos: 'hub_fotos_compras',
  premio: 'hub_premio_compras',
  entradas: 'hub_entradas_compras',
  proposta: 'hub_proposta_compras',
  importados: 'compras_importados', // projeto da ferramenta de Importação (amoraimport)
};
const IMP_URL  = 'https://wnacxxayxfqviksmvxkc.supabase.co';
const IMP_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InduYWN4eGF5eGZxdmlrc212eGtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0NzM0NjUsImV4cCI6MjEwMjA0OTQ2NX0.6INx_9kjEJc4Z9ERLvzUruwHnInRwKISZRpZrRm0IM4';

// Login obrigatório (22/12/26): só quem entrou com a conta Microsoft da Amora. O Compras manda o token da sessão do Portal;
// o Portal Finanças (prêmio/fotos) manda o token da sessão dele, conferido no projeto Supabase do Finanças.
const FIN_URL  = 'https://pbzjrizsqqujthugcqqc.supabase.co';
const FIN_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBiempyaXpzcXF1anRodWdjcXFjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzMTUyODEsImV4cCI6MjEwODg5MTI4MX0.ugsfeo6n7Imbmhkpo3X67o1IftI1u6z-i_rKNRZwH1I';
async function usuario(event, porFinancas) {
  const auth = (event.headers || {}).authorization || '';
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const [url, key] = porFinancas ? [FIN_URL, FIN_ANON] : [HUB_URL, HUB_ANON];
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: auth } });
    if (!r.ok) return null;
    const u = await r.json();
    return /@amoradistribuidora\.com\.br$/i.test(u.email || '') ? u.email : null;
  } catch (e) { return null; }
}

exports.handler = async function (event) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const q = (event.queryStringParameters || {}).q;
  // O Portal Finanças (Bônus e PLR) lê só o prêmio e as fotos do Compras
  const orig = (event.headers || {}).origin || '';
  const daFinancas = /^https:\/\/(amorafinancas\.netlify\.app|[a-z0-9-]+--amorafinancas\.netlify\.app)$/.test(orig);
  if (['premio', 'fotos'].includes(q) && daFinancas) {
    headers['Access-Control-Allow-Origin'] = orig;
    headers['Access-Control-Allow-Headers'] = 'Authorization';
    headers['Vary'] = 'Origin';
  }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  const email = await usuario(event, daFinancas && ['premio', 'fotos'].includes(q));
  if (!email) return { statusCode: 401, headers, body: JSON.stringify({ error: 'Entre com a sua conta Microsoft da Amora.' }) };
  const rpc = RPCS[q];
  const base = q === 'importados' ? IMP_URL : HUB_URL, key = q === 'importados' ? IMP_ANON : HUB_ANON;
  if (!rpc) return { statusCode: 400, headers, body: JSON.stringify({ error: 'consulta inválida' }) };

  const TOKEN = process.env.HUB_COMPRAS_TOKEN;
  if (!TOKEN) return { statusCode: 500, headers, body: JSON.stringify({ error: 'HUB_COMPRAS_TOKEN não configurado no Netlify' }) };

  try {
    const res = await fetch(`${base}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ p_token: TOKEN }),
    });
    const data = await res.json();
    if (!res.ok) return { statusCode: res.status, headers, body: JSON.stringify({ error: (data && data.message) || 'Erro no Hub' }) };
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (err) {
    return { statusCode: 502, headers, body: JSON.stringify({ error: err.message }) };
  }
};
