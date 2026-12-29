// Rotina agendada do Netlify (nuvem, sem ninguém com o Claude ou o computador aberto): toda segunda às 6h de Brasília
// o agente Comprador monta a proposta da semana e o agente Revisor confere. Agendamento no netlify.toml.
const { gerarProposta } = require('./lib/proposta');

exports.handler = async function () {
  const TOKEN = process.env.HUB_COMPRAS_TOKEN;
  if (!TOKEN) { console.error('HUB_COMPRAS_TOKEN não configurado'); return { statusCode: 500 }; }
  try {
    const d = await gerarProposta(TOKEN, 'agendado');
    console.log('Compras da semana', d.semana, JSON.stringify(d.resumo));
    return { statusCode: 200 };
  } catch (err) {
    console.error('Falha ao gerar a proposta:', err.message);
    return { statusCode: 500 };
  }
};
