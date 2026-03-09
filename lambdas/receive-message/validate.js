const HEADER_API_KEY = 'belial-api-key';

function getApiKey(event) {
  const h = event.headers || {};
  const key = HEADER_API_KEY.toLowerCase();
  for (const [k, v] of Object.entries(h)) {
    if (k.toLowerCase() === key && v) return typeof v === 'string' ? v.trim() : String(v);
  }
  return event.requestContext?.authorizer?.belialApiKey || null;
}

function validateContract(body) {
  const err = [];
  if (!body.business_unit_code || typeof body.business_unit_code !== 'string') err.push('business_unit_code obrigatório (string)');
  if (!body.message_type_code || typeof body.message_type_code !== 'string') err.push('message_type_code obrigatório (string)');
  if (!Array.isArray(body.deliveries) || body.deliveries.length === 0) err.push('deliveries obrigatório (array não vazio)');
  if (body.payload !== undefined && (typeof body.payload !== 'object' || body.payload === null)) err.push('payload deve ser objeto');

  for (let i = 0; i < (body.deliveries || []).length; i++) {
    const d = body.deliveries[i];
    if (!d.dispatch_type) err.push(`deliveries[${i}].dispatch_type obrigatório`);
    if (d.dispatch_type === 'EMAIL' && !d.email) err.push(`deliveries[${i}].email obrigatório para EMAIL`);
    if (d.dispatch_type === 'SMS' && !d.phone) err.push(`deliveries[${i}].phone obrigatório para SMS`);
  }

  return err.length ? { valid: false, errors: err } : { valid: true };
}

module.exports = { getApiKey, validateContract, HEADER_API_KEY };
