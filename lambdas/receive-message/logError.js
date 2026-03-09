/**
 * Serializa erro para log detalhado (message, code, stack).
 * Evita logar objetos gigantes; mantém contexto útil para debug.
 */
function logError(prefix, err, context = {}) {
  const payload = {
    ...context,
    error_name: err?.name,
    error_message: err?.message ?? String(err),
    error_code: err?.code ?? err?.reason?.code,
  };
  if (err?.stack) payload.error_stack = err.stack;
  if (err?.response?.body) payload.response_body = typeof err.response.body === 'string' ? err.response.body.slice(0, 500) : JSON.stringify(err.response.body).slice(0, 500);
  if (err?.cause) payload.cause = err.cause?.message ?? String(err.cause);
  if (err?.detail) payload.detail = err.detail;
  console.error(prefix, JSON.stringify(payload));
}

module.exports = { logError };
