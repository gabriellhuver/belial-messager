/**
 * Insere o template de demonstração do sistema (DEMO_SISTEMA).
 * Uso: NODE_PATH=./lambdas/receive-message/node_modules node scripts/seed-template-demo.js
 */
const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI || '';
const DB_NAME = process.env.MONGODB_DB_NAME || 'belial_messager';

const subject = 'Belial Messenger: sistema de mensageria escalável em 1h';

const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Belial Messenger</title>
</head>
<body style="margin:0; padding:0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f5f5f5; color: #1a1a1a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f5f5f5;">
    <tr>
      <td align="center" style="padding: 32px 16px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width: 600px; background: #ffffff; border-radius: 12px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); overflow: hidden;">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #2d3748 0%, #1a202c 100%); padding: 32px 40px; text-align: center;">
              <h1 style="margin: 0; font-size: 26px; font-weight: 700; color: #ffffff; letter-spacing: -0.5px;">Belial Messenger</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: rgba(255,255,255,0.85);">Sistema de mensageria escalável</p>
            </td>
          </tr>
          <!-- Intro -->
          <tr>
            <td style="padding: 40px 40px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; line-height: 1.6; color: #374151;">Olá \{\{data.nome\}\},</p>
              <p style="margin: 0 0 24px; font-size: 16px; line-height: 1.6; color: #374151;">Em cerca de 1 hora foi possível montar um sistema de mensageria eficaz e pronto para crescer. Este e-mail é um exemplo do que o sistema entrega: HTML rico, templates dinâmicos e entrega confiável.</p>
            </td>
          </tr>
          <!-- Vantagens -->
          <tr>
            <td style="padding: 0 40px 24px;">
              <h2 style="margin: 0 0 16px; font-size: 18px; font-weight: 600; color: #1a202c;">Vantagens do sistema</h2>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr><td style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">
                  <strong style="color: #2563eb;">Escalabilidade</strong> — Fila SQS + Lambdas: processamento assíncrono e escalável sob demanda.
                </td></tr>
                <tr><td style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">
                  <strong style="color: #2563eb;">Idempotência</strong> — Evita envios duplicados mesmo com retentativas ou reprocessamento da fila.
                </td></tr>
                <tr><td style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">
                  <strong style="color: #2563eb;">Multi-canal</strong> — E-mail (SendGrid) hoje; SMS e outros canais plugáveis, com credenciais no banco.
                </td></tr>
                <tr><td style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">
                  <strong style="color: #2563eb;">Templates dinâmicos</strong> — Merge de payload (ex.: \{\{data.nome\}\}) em HTML, subject e texto.
                </td></tr>
                <tr><td style="padding: 10px 0;">
                  <strong style="color: #2563eb;">Auditoria</strong> — Todas as mensagens e resultados de envio persistidos no MongoDB.
                </td></tr>
              </table>
            </td>
          </tr>
          <!-- Como foi feito -->
          <tr>
            <td style="padding: 0 40px 32px;">
              <h2 style="margin: 0 0 16px; font-size: 18px; font-weight: 600; color: #1a202c;">Como foi feito</h2>
              <p style="margin: 0 0 12px; font-size: 14px; line-height: 1.6; color: #6b7280;">API REST (API Gateway + Lambda) recebe o request, valida e grava em <strong>messages</strong>. Uma mensagem por entrega vai para a fila <strong>SQS</strong>. A Lambda <strong>dispatch</strong> consome a fila, busca template e credenciais do provider no <strong>MongoDB</strong>, aplica o merge do payload no template e envia via <strong>SendGrid</strong> (ou outro provider). Resultado é salvo em <strong>dispatches</strong>.</p>
              <p style="margin: 12px 0 0; font-size: 14px; line-height: 1.6; color: #6b7280;">Stack: Node.js, AWS (Lambda, SQS, API Gateway), MongoDB, SendGrid. Configurável via console AWS e scripts de seed para templates e credenciais.</p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding: 24px 40px; background: #f9fafb; border-top: 1px solid #e5e7eb; font-size: 12px; color: #9ca3af;">
              Este e-mail foi gerado pelo Belial Messenger. Demonstração de capacidade do sistema.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

const text = `Belial Messenger - Sistema de mensageria escalável

Olá {{data.nome}},

Em cerca de 1 hora foi possível montar um sistema de mensageria eficaz e pronto para crescer.

VANTAGENS DO SISTEMA
- Escalabilidade: Fila SQS + Lambdas, processamento assíncrono.
- Idempotência: Evita envios duplicados.
- Multi-canal: E-mail (SendGrid) hoje; SMS e outros plugáveis.
- Templates dinâmicos: Merge de payload em HTML e texto.
- Auditoria: Mensagens e resultados no MongoDB.

COMO FOI FEITO
API recebe o request, valida e grava em messages. Uma mensagem por entrega vai para a fila SQS. A Lambda dispatch consome a fila, busca template e credenciais no MongoDB, aplica o merge e envia via SendGrid. Resultado em dispatches.

Stack: Node.js, AWS (Lambda, SQS, API Gateway), MongoDB, SendGrid.`;

const template = {
  business_unit_code: 'CLUBEW',
  message_type_code: 'DEMO_SISTEMA',
  subject,
  html: html.trim(),
  text,
};

async function run() {
  if (!MONGODB_URI) throw new Error('Defina MONGODB_URI');
  const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const db = client.db(DB_NAME);
  const col = db.collection('templates');
  await col.updateOne(
    { business_unit_code: template.business_unit_code, message_type_code: template.message_type_code },
    { $set: template },
    { upsert: true }
  );
  console.log('Template DEMO_SISTEMA inserido/atualizado. Use message_type_code: "DEMO_SISTEMA" na API.');
  await client.close();
}

run().catch((err) => { console.error(err); process.exit(1); });
