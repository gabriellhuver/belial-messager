const sgMail = require('@sendgrid/mail');

async function sendEmail(credentials, to, subject, html, text) {
  const apiKey = credentials?.apiKey || credentials?.api_key;
  if (!apiKey) throw new Error('SendGrid apiKey não encontrado nas credenciais');
  sgMail.setApiKey(apiKey);

  const msg = {
    to,
    from: credentials.fromEmail || credentials.from_email || credentials.from || 'noreply@example.com',
    subject: subject || '(sem assunto)',
    text: text || (html ? html.replace(/<[^>]+>/g, '') : ''),
    html: html || undefined,
  };
  try {
    const [res] = await sgMail.send(msg);
    return { messageId: res.headers['x-message-id'], statusCode: res.statusCode };
  } catch (err) {
    const status = err?.response?.statusCode;
    const body = err?.response?.body ? (typeof err.response.body === 'string' ? err.response.body : JSON.stringify(err.response.body)) : '';
    err.detail = `SendGrid status=${status || '?'} body=${(body || err.message).slice(0, 300)}`;
    throw err;
  }
}

async function sendSMS(credentials, to, body) {
  // Placeholder para Twilio ou outro provider; credenciais do DB
  throw new Error('SMS provider ainda não implementado');
}

async function dispatchByType(type, credentials, delivery, merged) {
  if (type === 'EMAIL') {
    const to = delivery.email;
    if (!to) throw new Error('delivery.email obrigatório para EMAIL');
    return sendEmail(credentials, to, merged.subject, merged.html, merged.text);
  }
  if (type === 'SMS') {
    const to = delivery.phone;
    if (!to) throw new Error('delivery.phone obrigatório para SMS');
    return sendSMS(credentials, delivery.phone, merged.text || merged.body);
  }
  throw new Error(`dispatch_type não suportado: ${type}`);
}

module.exports = { sendEmail, sendSMS, dispatchByType };
