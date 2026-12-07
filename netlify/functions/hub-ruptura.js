// Netlify function: busca ruptura do Hub de Dados central.
// Env vars necessárias no Netlify: HUB_COMPRAS_TOKEN
// A chave anon do Hub já é pública (está no index.html), então pode ficar aqui hardcoded.

const HUB_URL  = 'https://taqbvuysdkmunvhteyws.supabase.co';
const HUB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRhcWJ2dXlzZGttdW52aHRleXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5NzgyNzcsImV4cCI6MjEwNDU1NDI3N30.aRgUg3WYwUuZ548MZdsmzLa93TXDLjVgbnCYh_sBpq8';

exports.handler = async function (event) {
  const cors = {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Content-Type':                 'application/json',
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors, body: '' };

  const TOKEN = process.env.HUB_COMPRAS_TOKEN;
  if (!TOKEN) {
    return { statusCode: 500, headers: cors, body: JSON.stringify({ error: 'HUB_COMPRAS_TOKEN não configurado no Netlify' }) };
  }

  try {
    const res = await fetch(`${HUB_URL}/rest/v1/rpc/hub_ruptura_compras`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', apikey: HUB_ANON, Authorization: `Bearer ${HUB_ANON}` },
      body:    JSON.stringify({ p_token: TOKEN }),
    });

    const data = await res.json();
    if (!res.ok) {
      return { statusCode: res.status, headers: cors, body: JSON.stringify({ error: data?.message || 'Erro no Hub' }) };
    }
    return { statusCode: 200, headers: cors, body: JSON.stringify(data) };
  } catch (err) {
    return { statusCode: 502, headers: cors, body: JSON.stringify({ error: err.message }) };
  }
};
