const crypto = require('crypto');
const { MongoClient } = require('mongodb');
const { mergeTemplateDoc } = require('./templateMerge');
const { dispatchByType } = require('./providers');
const { logError } = require('./logError');

const MONGODB_URI = process.env.MONGODB_URI || '';
const DB_NAME = process.env.MONGODB_DB_NAME || 'belial_messager';

let mongoClient = null;

async function getMongo() {
  if (!mongoClient) {
    mongoClient = new MongoClient(MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
  }
  if (!mongoClient.topology?.isConnected()) await mongoClient.connect();
  return mongoClient.db(DB_NAME);
}

function computeDedupKey(payload) {
  const { request_id, business_unit_code, message_type_code, idempotency_key, delivery_index, delivery } = payload;
  const dest = delivery?.email || delivery?.phone || '';
  const base = idempotency_key
    ? `${idempotency_key}|${business_unit_code}|${message_type_code}|${dest}|${delivery_index}`
    : `${request_id}|${business_unit_code}|${message_type_code}|${dest}|${delivery_index}`;
  return crypto.createHash('sha256').update(base).digest('hex');
}

exports.handler = async (event) => {
  const records = event.Records || [];
  const statusCounts = { sent: 0, error: 0, skipped: 0 };
  console.log('[dispatch] Invocação iniciada', { records_count: records.length });

  let db;
  try {
    db = await getMongo();
    console.log('[dispatch] MongoDB conectado');
  } catch (err) {
    mongoClient = null;
    logError('[dispatch] MongoDB connection failed', err, { step: 'getMongo' });
    throw err;
  }

  const dispatchesCol = db.collection('dispatches');
  const templatesCol = db.collection('templates');
  const providerCredsCol = db.collection('provider_credentials');

  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    const body = (() => {
      try {
        return JSON.parse(record.body);
      } catch (e) {
        logError('[dispatch] Parse body falhou', e, { messageId: record.messageId, body_preview: (record.body || '').slice(0, 200) });
        return null;
      }
    })();
    if (!body || !body.delivery) {
      statusCounts.skipped++;
      console.warn('[dispatch] Record ignorado (body/delivery ausente)', { index: i });
      continue;
    }

    const dedupKey = computeDedupKey(body);
    console.log('[dispatch] Processando', {
      request_id: body.request_id,
      delivery_index: body.delivery_index,
      dispatch_type: body.delivery.dispatch_type,
      destination: body.delivery.email || body.delivery.phone,
      dedup_key: dedupKey.slice(0, 16) + '...',
    });

    const existing = await dispatchesCol.findOne({ dispatch_dedup_key: dedupKey, status: 'sent' });
    if (existing) {
      statusCounts.skipped++;
      console.log('[dispatch] Idempotente: dispatch já enviado, pulando', { request_id: body.request_id, delivery_index: body.delivery_index, status_salvo: 'sent (já existia)' });
      continue;
    }

    let status = 'error';
    let providerResult = null;
    let errorMessage = null;

    try {
      const [templateDoc] = await templatesCol
        .find({
          business_unit_code: body.business_unit_code,
          message_type_code: body.message_type_code,
        })
        .limit(1)
        .toArray();

      if (!templateDoc) {
        throw new Error(`Template não encontrado: ${body.business_unit_code} / ${body.message_type_code}`);
      }
      console.log('[dispatch] Template encontrado', { business_unit_code: body.business_unit_code, message_type_code: body.message_type_code });

      const providerDoc = await providerCredsCol.findOne({ dispatch_type: body.delivery.dispatch_type });
      if (!providerDoc || !providerDoc.credentials) {
        throw new Error(`Credenciais do provider não encontradas para: ${body.delivery.dispatch_type}`);
      }
      console.log('[dispatch] Provider credenciais ok', { dispatch_type: body.delivery.dispatch_type });

      const merged = mergeTemplateDoc(
        { subject: templateDoc.subject, html: templateDoc.html, text: templateDoc.text },
        body.payload || {}
      );

      providerResult = await dispatchByType(
        body.delivery.dispatch_type,
        providerDoc.credentials,
        body.delivery,
        merged
      );
      status = 'sent';
      console.log('[dispatch] Enviado com sucesso - status=sent', { request_id: body.request_id, delivery_index: body.delivery_index, provider_result: providerResult });
    } catch (err) {
      status = 'error';
      errorMessage = err.message || String(err);
      console.warn('[dispatch] Falha no envio - status=error', { request_id: body.request_id, delivery_index: body.delivery_index, error: errorMessage });
      logError('[dispatch] Erro ao enviar', err, {
        request_id: body.request_id,
        delivery_index: body.delivery_index,
        dispatch_type: body.delivery.dispatch_type,
        destination: body.delivery.email || body.delivery.phone,
      });
    }

    try {
      await dispatchesCol.insertOne({
        dispatch_dedup_key: dedupKey,
        request_id: body.request_id,
        business_unit_code: body.business_unit_code,
        message_type_code: body.message_type_code,
        delivery_index: body.delivery_index,
        destination: body.delivery.email || body.delivery.phone,
        dispatch_type: body.delivery.dispatch_type,
        status,
        provider_result: providerResult || null,
        error: errorMessage,
        created_at: new Date(),
      });
      if (status === 'sent') statusCounts.sent++;
      else statusCounts.error++;
      console.log('[dispatch] Dispatch salvo em dispatches', { request_id: body.request_id, status_salvo: status, destination: body.delivery.email || body.delivery.phone });
    } catch (err) {
      logError('[dispatch] insertOne(dispatches) failed', err, { request_id: body.request_id, delivery_index: body.delivery_index });
    }
  }

  console.log('[dispatch] Concluído', { records_processed: records.length, status_resumo: statusCounts });
  return { ok: true };
};
