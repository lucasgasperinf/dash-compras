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
  importados: 'compras_importados', // projeto da ferramenta de Importação (amoraimport)
};
const IMP_URL  = 'https://wnacxxayxfqviksmvxkc.supabase.co';
const IMP_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InduYWN4eGF5eGZxdmlrc212eGtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0NzM0NjUsImV4cCI6MjEwMjA0OTQ2NX0.6INx_9kjEJc4Z9ERLvzUruwHnInRwKISZRpZrRm0IM4';

exports.handler = async function (event) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const q = (event.queryStringParameters || {}).q;
  // O Portal Finanças (Bônus e PLR) lê só o prêmio e as fotos do Compras
  const orig = (event.headers || {}).origin || '';
  if (['premio', 'fotos'].includes(q) && /^https:\/\/(amorafinancas\.netlify\.app|[a-z0-9-]+--amorafinancas\.netlify\.app)$/.test(orig)) headers['Access-Control-Allow-Origin'] = orig;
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
