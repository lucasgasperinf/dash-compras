// Gera a proposta "Compras da semana" sob demanda (botão "Gerar de novo agora" no app). Exige login Microsoft da Amora.
// A leitura da proposta salva vai pelo hub.js (?q=proposta). A geração automática é a proposta-semanal.js (segunda, 6h).
const { gerarProposta } = require('./lib/proposta');
const HUB_URL = 'https://taqbvuysdkmunvhteyws.supabase.co';
const HUB_ANON = require('./lib/proposta').HUB_ANON;

exports.handler = async function (event) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ error: 'use POST' }) };
  const auth = (event.headers || {}).authorization || '';
  let email = null;
  if (/^Bearer\s+\S+/.test(auth)) {
    try {
      const r = await fetch(`${HUB_URL}/auth/v1/user`, { headers: { apikey: HUB_ANON, Authorization: auth } });
      if (r.ok) { const u = await r.json(); if (/@amoradistribuidora\.com\.br$/i.test(u.email || '')) email = u.email; }
    } catch (e) { /* sem login */ }
  }
  if (!email) return { statusCode: 401, headers, body: JSON.stringify({ error: 'Entre com a sua conta Microsoft da Amora.' }) };
  const TOKEN = process.env.HUB_COMPRAS_TOKEN;
  if (!TOKEN) return { statusCode: 500, headers, body: JSON.stringify({ error: 'HUB_COMPRAS_TOKEN não configurado no Netlify' }) };
  try {
    const dados = await gerarProposta(TOKEN, 'manual: ' + email);
    return { statusCode: 200, headers, body: JSON.stringify(dados) };
  } catch (err) {
    return { statusCode: 502, headers, body: JSON.stringify({ error: err.message }) };
  }
};
