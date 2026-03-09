/**
 * Resolve path no objeto: "data.nome", "cursos[0].nome", etc.
 * Retorna undefined se o caminho não existir.
 */
function getByPath(obj, pathStr) {
  if (obj == null || pathStr == null || pathStr === '') return undefined;
  const parts = pathStr.split(/(?:\.|\[|\])+/).filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur == null) return undefined;
    const key = /^\d+$/.test(part) ? Number(part) : part;
    cur = cur[key];
  }
  return cur;
}

/**
 * Substitui placeholders {{caminho}} no texto pelo valor em payload.
 * Ex: "Olá {{data.nome}}" com payload.data.nome = "João" -> "Olá João"
 * Se o valor não existir, deixa string vazia.
 */
function mergeTemplate(text, payload) {
  if (typeof text !== 'string') return text;
  return text.replace(/\{\{([^}]+)\}\}/g, (_, path) => {
    const trimmed = path.trim();
    const value = getByPath(payload, trimmed);
    if (value === undefined || value === null) return '';
    return String(value);
  });
}

/**
 * Aplica merge em todos os campos string de um objeto (ex: template com subject, html, text).
 */
function mergeTemplateDoc(doc, payload) {
  if (!doc || !payload) return doc;
  const out = { ...doc };
  for (const key of Object.keys(out)) {
    if (typeof out[key] === 'string') {
      out[key] = mergeTemplate(out[key], payload);
    }
  }
  return out;
}

module.exports = { getByPath, mergeTemplate, mergeTemplateDoc };
