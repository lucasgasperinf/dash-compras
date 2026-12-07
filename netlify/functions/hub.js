// Lê o Hub de Dados central (SiG). Uso: /.netlify/functions/hub?q=painel | ruptura | estoque | validade | sugestao
// Env var no Netlify: HUB_COMPRAS_TOKEN. A anon key do Hub é pública (já está no index.html).

const HUB_URL  = 'https://taqbvuysdkmunvhteyws.supabase.co';
const HUB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRhcWJ2dXlzZGttdW52aHRleXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5NzgyNzcsImV4cCI6MjEwNDU1NDI3N30.aRgUg3WYwUuZ548MZdsmzLa93TXDLjVgbnCYh_sBpq8';
const RPCS = {
  painel: 'hub_painel_compras',
  ruptura: 'hub_ruptura_compras',
  estoque: 'hub_estoque_compras',
  validade: 'hub_validade_compras',
  sugestao: 'hub_sugestao_compras',
};

exports.handler = async function (event) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const rpc = RPCS[(event.queryStringParameters || {}).q];
  if (!rpc) return { statusCode: 400, headers, body: JSON.stringify({ error: 'consulta inválida' }) };

  const TOKEN = process.env.HUB_COMPRAS_TOKEN;
  if (!TOKEN) return { statusCode: 500, headers, body: JSON.stringify({ error: 'HUB_COMPRAS_TOKEN não configurado no Netlify' }) };

  try {
    const res = await fetch(`${HUB_URL}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: HUB_ANON, Authorization: `Bearer ${HUB_ANON}` },
      body: JSON.stringify({ p_token: TOKEN }),
    });
    const data = await res.json();
    if (!res.ok) return { statusCode: res.status, headers, body: JSON.stringify({ error: (data && data.message) || 'Erro no Hub' }) };
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (err) {
    return { statusCode: 502, headers, body: JSON.stringify({ error: err.message }) };
  }
};
