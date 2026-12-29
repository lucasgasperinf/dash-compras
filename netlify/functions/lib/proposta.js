// Compras da semana: agente COMPRADOR (monta a proposta) + agente REVISOR (confere linha a linha com regras independentes).
// Roda sozinho toda segunda às 6h (proposta-semanal.js) e sob demanda pelo app (proposta.js). Nada vai ao SiG nem ao fornecedor:
// a Amanda aceita, ajusta ou recusa no Compras › Compras da semana, e o aceito vira OC em rascunho.
// Regras combinadas com o Lucas em 29/12/2026: curva A = 40 dias, B = 30 dias, C = só repor o zerado; sem teto de caixa; só a Amanda aprova.

const HUB_URL = 'https://taqbvuysdkmunvhteyws.supabase.co';
const HUB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRhcWJ2dXlzZGttdW52aHRleXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5NzgyNzcsImV4cCI6MjEwNDU1NDI3N30.aRgUg3WYwUuZ548MZdsmzLa93TXDLjVgbnCYh_sBpq8';
const IMP_URL = 'https://wnacxxayxfqviksmvxkc.supabase.co';
const IMP_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InduYWN4eGF5eGZxdmlrc212eGtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0NzM0NjUsImV4cCI6MjEwMjA0OTQ2NX0.6INx_9kjEJc4Z9ERLvzUruwHnInRwKISZRpZrRm0IM4';

const REGRAS = {
  alvo: { A: 40, B: 30, C: 30 },   // dias de estoque depois que o pedido chega (C: só quando está zerado)
  folga: 5,                        // dias de segurança além do prazo de entrega
  leadPadrao: 15,                  // fornecedor sem prazo medido nem cadastro
  janelaOc: 90,                    // OC aberta mais velha que isso não conta como "a caminho"
  excessoMax: 90,                  // revisor: cobertura depois da compra acima disso = excesso
  inativoDias: 45,                 // revisor: sem venda há mais de 45 dias = inativo
  inativoPed: 3,                   // revisor: até 3 pedidos em 90 dias = inativo
  validadeDias: 180,               // revisor: lote com sobra vencendo em até 180 dias = escoar antes de comprar
  pedidoMin: 500,                  // revisor: pedido abaixo disso (sem curva A zerada) espera juntar com a próxima
};
const RX_SAZ = /panet|chocot+on|natal|p[aá]scoa|colomba|ovo de|advent|butter cookies/i;
const MARCAS_PADRAO = { Nutella: { s: 'nao' }, Lotus: { s: 'nao' } };

function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function marcaDesc(d) { const t = String(d || '').replace(/^\[[^\]]*\]\s*-?\s*/, '').split(' - ')[0].trim().split(/\s+/); return t.length > 1 ? t.slice(1).join(' ') : ''; }
function hojeBR() { const d = new Date(Date.now() - 3 * 3600e3); return d.toISOString().slice(0, 10); }
function addDias(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function difDias(a, b) { return Math.round((new Date(a + 'T12:00:00Z') - new Date(b + 'T12:00:00Z')) / 86400000); }
function segunda(iso) { const d = new Date(iso + 'T12:00:00Z'); const w = (d.getUTCDay() + 6) % 7; return addDias(iso, -w); }

async function rpc(nome, args, imp) {
  const base = imp ? IMP_URL : HUB_URL, key = imp ? IMP_ANON : HUB_ANON;
  const r = await fetch(`${base}/rest/v1/rpc/${nome}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify(args),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${nome}: ${(j && j.message) || r.status}`);
  return j;
}

// ── dados ───────────────────────────────────────────────────────────────────
async function carregar(token) {
  const a = { p_token: token };
  const [sug, lt, val, imp, ctx] = await Promise.all([
    rpc('hub_sugestao_compras', a), rpc('hub_leadtime_compras', a), rpc('hub_validade_compras', a),
    rpc('compras_importados', a, true).catch(() => null), rpc('hub_compras_ctx', a),
  ]);
  return { sug, lt, val, imp, ctx: ctx || {} };
}

function situacao(x, sit) {
  const itens = (sit && sit.itens) || {}, marcas = (sit && sit.marcas) || MARCAS_PADRAO;
  const cods = [x.cod, x.compra_cod].concat(String(x.cods || '').split(/[\s,;]+/)).filter(Boolean);
  for (const c of cods) { const e = itens[c]; if (e) return e.s === 'ativo' ? null : Object.assign({ origem: 'item' }, e); }
  for (const m of [x.marca, marcaDesc(x.desc)].filter(Boolean)) { const r = marcas[m]; if (r && r.s && r.s !== 'ativo') return Object.assign({ origem: 'marca', marca: m }, r); }
  if (RX_SAZ.test(x.desc || '')) return { s: 'saz', origem: 'auto' };
  return null;
}

function leadDe(nome, lt, cadN) {
  const c = cadN[norm(nome)], cl = c ? Number(c.lead_time_dias) || 0 : 0;
  const m = ((lt && lt.fornecedores) || []).find((f) => norm(f.forn) === norm(nome));
  const med = m ? Math.max(1, Math.round(m.n >= 3 ? m.p80 : m.med)) : 0;
  if (cl && c.lead_fixo) return { dias: cl, txt: cl + 'd (fixo no cadastro)' };
  if (m && m.n >= 3) return { dias: med, txt: med + 'd (medido em ' + m.n + ' OCs)' };
  if (cl) return { dias: cl, txt: cl + 'd (cadastro)' };
  if (m && med) return { dias: med, txt: med + 'd (só ' + m.n + ' OC' + (m.n > 1 ? 's' : '') + ')' };
  return { dias: REGRAS.leadPadrao, txt: REGRAS.leadPadrao + 'd (padrão: sem prazo medido)', padrao: true };
}

// ── agente COMPRADOR ────────────────────────────────────────────────────────
// Para cada família nacional que vende: se estoque + a caminho não aguenta até o pedido chegar (+ a cadência + folga), pede
// o consumo até a entrega + os dias-alvo da curva, em caixas. Curva C só entra quando está zerada.
function comprador(d, hoje) {
  const itens = (d.sug && d.sug.itens) || [];
  const cadN = {}; ((d.ctx && d.ctx.fornecedores) || []).forEach((f) => { if (f && f.nome) cadN[norm(f.nome)] = f; });
  const aj = (d.ctx && d.ctx.sug_ajustes) || {};
  const corte = addDias(hoje, -REGRAS.janelaOc);
  // fornecedor pela marca, para item sem OC: o mais frequente entre os itens da mesma marca
  const cnt = {};
  itens.forEach((x) => { const mk = x.marca || marcaDesc(x.desc); if (x.forn && mk) { const m = (cnt[mk] = cnt[mk] || {}); m[x.forn] = (m[x.forn] || 0) + 1; } });
  const porMarca = {}; Object.keys(cnt).forEach((mk) => { porMarca[mk] = Object.keys(cnt[mk]).sort((a, b) => cnt[mk][b] - cnt[mk][a])[0]; });

  const linhas = [];
  itens.forEach((x) => {
    if (/^\[IMP/.test(x.desc || '')) return;            // importado vai pelo plano de importação (contêiner)
    const giro = x.q90 > 0 ? x.q90 / 90 : 0;
    if (!(giro > 0)) return;
    const curva = x.curva === 'A' || x.curva === 'B' ? x.curva : 'C';
    const est = Math.max(0, x.est || 0);
    const ocs = (x.ocs || []).filter((o) => !o.dt || o.dt >= corte);
    const emOc = ocs.reduce((a, o) => a + (Number(o.saldo) || 0) * (Number(o.fator) || 1), 0);
    const disp = est + emOc;
    const forn = (aj[x.cod] && aj[x.cod].forn) || x.forn || porMarca[x.marca || marcaDesc(x.desc)] || '';
    const L = leadDe(forn, d.lt, cadN);
    const cad = L.dias <= 10 ? 7 : L.dias <= 20 ? 14 : 30;  // cadência de compra do fornecedor: semanal, quinzenal ou mensal
    const cob = disp / giro;
    let gatilho;
    if (curva === 'C') { if (est > 0 || emOc > 0) return; gatilho = 'curva C zerada'; }
    else { if (cob >= L.dias + cad + REGRAS.folga) return; gatilho = est <= 0 ? 'zerado' : 'acaba em ' + Math.floor(cob) + 'd, chega em ' + L.dias + 'd'; }
    const alvo = REGRAS.alvo[curva];
    const fator = x.compra_fator > 1 ? Number(x.compra_fator) : 1;
    const qUn = Math.max(0, Math.ceil(giro * (alvo + L.dias) - disp));
    const qtd = Math.ceil(qUn / fator);
    if (qtd <= 0) return;
    const custoC = (Number(x.custo_un) || 0) * fator;
    linhas.push({
      cod: String(x.cod), id: x.id, cCod: String(fator > 1 ? x.compra_cod : x.cod), cDesc: fator > 1 ? x.compra_desc || x.desc : x.desc,
      desc: x.desc, marca: x.marca || marcaDesc(x.desc), curva, un: fator > 1 ? x.compra_un || 'Cx' : 'Un', fator,
      giro: Math.round(giro * 100) / 100, est, emOc, cob: Math.round(cob), forn: forn || 'Sem fornecedor', lead: L.dias, leadTxt: L.txt, cadencia: cad,
      alvo, gatilho, qtd, custoC: Math.round(custoC * 100) / 100, valor: Math.round(qtd * custoC * 100) / 100,
      cobApos: Math.round((disp + qtd * fator) / giro), ult: x.ult, ped: x.ped, v90: x.v90,
      ocs: ocs.map((o) => ({ oc: o.oc, dt: o.dt, prev: o.prev, saldo: o.saldo })),
      motivo: `${curva === 'C' ? 'Curva C zerada' : 'Curva ' + curva}: ${gatilho}. Pede para ${alvo} dias depois da entrega (${L.txt}), giro ${(giro).toFixed(1)} un/dia.`,
    });
  });
  return linhas;
}

// ── agente REVISOR ──────────────────────────────────────────────────────────
// Não usa a conta do Comprador: confere cada linha contra os dados de origem e as regras da casa.
function revisor(linhas, d, hoje) {
  const sit = d.ctx && d.ctx.itens_sit;
  const sugIdx = {}; ((d.sug && d.sug.itens) || []).forEach((x) => { sugIdx[String(x.cod)] = x; });
  // família de cada código (para achar os lotes da caixa/display no código que vende)
  const fam = {}; ((d.sug && d.sug.itens) || []).forEach((x) => { [x.cod, x.compra_cod].concat(String(x.cods || '').split(/[\s,;]+/)).forEach((c) => { c = String(c || '').trim(); if (c && !fam[c]) fam[c] = String(x.cod); }); });
  const lotes = {}; ((d.val && d.val.lotes) || []).forEach((l) => {
    const f = fam[String(l.cod_lote || l.cod)] || fam[String(l.cod)] || String(l.cod);
    if (l.dias >= 0 && l.dias <= REGRAS.validadeDias && Number(l.sobra) > 0) (lotes[f] = lotes[f] || []).push(l);
  });
  const vistos = {};
  linhas.forEach((ln) => {
    const x = sugIdx[ln.cod] || {};
    const giro = x.q90 > 0 ? x.q90 / 90 : 0;
    const r = { st: 'ok', motivos: [], qtd: ln.qtd };
    const corta = (m) => { r.st = 'cortada'; r.qtd = 0; r.motivos.push(m); };
    // 1) situação do item (não recomprar, descontinuado, sazonal)
    const s = situacao(x, sit);
    if (s && s.s === 'saz') corta('Sazonal: compra pelo plano da temporada, não na reposição.');
    else if (s) corta((s.s === 'desc' ? 'Descontinuado' : 'Marcado como não recomprar') + (s.origem === 'marca' ? ' (marca ' + s.marca + ')' : '') + '.');
    // 2) inativo
    if (r.st !== 'cortada') {
      const semVenda = !x.ult || difDias(hoje, String(x.ult).slice(0, 10)) > REGRAS.inativoDias;
      if (semVenda) corta('Sem venda há mais de ' + REGRAS.inativoDias + ' dias: decidir se volta ao mix antes de comprar.');
      else if ((Number(x.ped) || 0) <= REGRAS.inativoPed) corta('Só ' + (x.ped || 0) + ' pedido(s) em 90 dias: giro de poucos clientes, não repor no automático.');
    }
    // 3) validade: lote com sobra vencendo
    if (r.st !== 'cortada' && lotes[ln.cod]) {
      const l = lotes[ln.cod].sort((a, b) => a.dias - b.dias)[0];
      corta('Tem lote ' + l.lote + ' vencendo em ' + l.dias + ' dias com sobra de ' + Math.round(l.sobra) + ': escoar antes de comprar.');
    }
    // 4) mesmo código de compra em duas linhas
    if (r.st !== 'cortada') { if (vistos[ln.cCod]) corta('Código de compra ' + ln.cCod + ' já está na linha de ' + vistos[ln.cCod] + '.'); else vistos[ln.cCod] = ln.cod; }
    // 5) excesso: a cobertura depois da compra passa do limite → reduz ao alvo da curva
    if (r.st !== 'cortada' && giro > 0) {
      const disp = Math.max(0, x.est || 0) + ln.emOc;
      const cobApos = (disp + ln.qtd * ln.fator) / giro;
      if (cobApos > REGRAS.excessoMax) {
        const q = Math.max(0, Math.ceil((giro * (ln.alvo + ln.lead) - disp) / ln.fator));
        if (q <= 0) corta('Já tem cobertura suficiente.');
        else if (q < ln.qtd) { r.st = 'ajustada'; r.qtd = q; r.motivos.push('Cobertura passaria de ' + Math.round(cobApos) + ' dias (limite ' + REGRAS.excessoMax + '): reduzido de ' + ln.qtd + ' para ' + q + '.'); }
        else r.motivos.push('A caixa de ' + ln.fator + ' un deixa ' + Math.round(cobApos) + ' dias de estoque: conferir se dá para comprar fracionado.');
      }
    }
    // 6) alertas que não mudam a quantidade
    if (r.st !== 'cortada') {
      if (!(ln.custoC > 0)) r.motivos.push('Sem custo no SiG: conferir o preço com o fornecedor.');
      const atras = ln.ocs.filter((o) => o.prev && o.prev < hoje);
      if (atras.length) r.motivos.push('OC ' + atras.map((o) => o.oc).join(', ') + ' atrasada: cobrar o fornecedor antes de pedir mais.');
      if (ln.forn === 'Sem fornecedor') { r.st = 'pendente'; r.motivos.push('Sem fornecedor: definir em Sugestões.'); }
    }
    if (r.st === 'ok' && !r.motivos.length) r.motivos.push('Confere com as regras.');
    ln.rev = r;
    ln.valorRev = Math.round(r.qtd * ln.custoC * 100) / 100;
  });
  return linhas;
}

function agrupar(linhas, hoje) {
  const G = {};
  linhas.forEach((ln) => {
    const g = (G[ln.forn] = G[ln.forn] || { forn: ln.forn, lead: ln.lead, leadTxt: ln.leadTxt, cadencia: ln.cadencia, itens: [], valor: 0, valorRev: 0, a0: 0 });
    g.itens.push(ln); g.valor += ln.valor; g.valorRev += ln.valorRev;
    if (ln.curva === 'A' && ln.est <= 0 && ln.rev.qtd > 0) g.a0++;
  });
  return Object.values(G).map((g) => {
    g.valor = Math.round(g.valor * 100) / 100; g.valorRev = Math.round(g.valorRev * 100) / 100;
    g.entrega = addDias(hoje, g.lead);
    g.cadTxt = g.cadencia === 7 ? 'semanal' : g.cadencia === 14 ? 'quinzenal' : 'mensal';
    // revisor: pedido pequeno sem curva A zerada espera juntar
    g.rev = { st: 'ok', motivo: '' };
    if (g.forn !== 'Sem fornecedor' && g.valorRev > 0 && g.valorRev < REGRAS.pedidoMin && !g.a0) {
      g.rev = { st: 'segurar', motivo: 'Pedido de R$ ' + Math.round(g.valorRev) + ' (abaixo de R$ ' + REGRAS.pedidoMin + ') e sem curva A zerada: dá para juntar com a próxima semana.' };
    }
    g.itens.sort((a, b) => (a.rev.qtd > 0 ? 0 : 1) - (b.rev.qtd > 0 ? 0 : 1) || a.curva.localeCompare(b.curva) || b.v90 - a.v90);
    return g;
  }).sort((a, b) => (a.forn === 'Sem fornecedor') - (b.forn === 'Sem fornecedor') || b.a0 - a.a0 || b.valorRev - a.valorRev);
}

async function gerarProposta(token, origem) {
  const hoje = hojeBR();
  const d = await carregar(token);
  const linhas = revisor(comprador(d, hoje), d, hoje);
  const grupos = agrupar(linhas, hoje);
  const cont = { ok: 0, ajustada: 0, cortada: 0, pendente: 0 };
  linhas.forEach((l) => { cont[l.rev.st] = (cont[l.rev.st] || 0) + 1; });
  const dados = {
    semana: segunda(hoje), gerado_em: new Date().toISOString(), hoje, origem: origem || 'agendado', regras: REGRAS,
    resumo: {
      fornecedores: grupos.filter((g) => g.itens.some((i) => i.rev.qtd > 0)).length, linhas: linhas.length, ...cont,
      valor_comprador: Math.round(linhas.reduce((a, l) => a + l.valor, 0)), valor_revisado: Math.round(linhas.reduce((a, l) => a + l.valorRev, 0)),
      segurar: grupos.filter((g) => g.rev.st === 'segurar').length, sync: d.sug && d.sug.sync,
    },
    grupos,
  };
  await rpc('hub_compras_proposta_gravar', { p_token: token, p_semana: dados.semana, p_dados: dados });
  return dados;
}

module.exports = { gerarProposta, comprador, revisor, agrupar, REGRAS, HUB_ANON };
