const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const { MongoClient } = require('mongodb');
const { v4: uuidv4 } = require('uuid');
const { getApiKey, validateContract } = require('./validate');
const { logError } = require('./logError');

const QUEUE_URL = process.env.QUEUE_URL || '';
const MONGODB_URI = process.env.MONGODB_URI || '';
const BELIAL_API_KEY = process.env.BELIAL_API_KEY || '';
const DB_NAME = process.env.MONGODB_DB_NAME || 'belial_messager';

let mongoClient = null;

function parseBody(event) {
  if (typeof event.body === 'string') {
    try {
      return JSON.parse(event.body);
    } catch {
      return null;
    }
  }
  return event.body || null;
}

function response(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  };
}

async function getMongo() {
  if (!mongoClient) {
    mongoClient = new MongoClient(MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });
  }
  if (!mongoClient.topology?.isConnected()) await mongoClient.connect();
  return mongoClient.db(DB_NAME);
}

exports.handler = async (event) => {
  console.log('[receive-message] Invocação iniciada');

  const apiKey = getApiKey(event);
  if (!BELIAL_API_KEY || apiKey !== BELIAL_API_KEY) {
    console.warn('[receive-message] status=401 - API key ausente ou inválida');
    return response(401, { error: 'Unauthorized', message: 'belial-api-key inválido ou ausente' });
  }

  const body = parseBody(event);
  if (!body || typeof body !== 'object') {
    console.warn('[receive-message] status=400 - Body JSON inválido');
    return response(400, { error: 'Bad Request', message: 'Body JSON inválido' });
  }

  console.log('[receive-message] Body ok', {
    business_unit_code: body.business_unit_code,
    message_type_code: body.message_type_code,
    deliveries_count: (body.deliveries || []).length,
  });

  const validation = validateContract(body);
  if (!validation.valid) {
    console.warn('[receive-message] status=400 - Validação falhou', validation.errors);
    return response(400, { error: 'Validation', errors: validation.errors });
  }

  const idempotencyKey = body.idempotency_key && String(body.idempotency_key).trim() ? body.idempotency_key : null;

  let db;
  try {
    db = await getMongo();
    console.log('[receive-message] MongoDB conectado, db:', DB_NAME);
  } catch (err) {
    mongoClient = null;
    logError('[receive-message] status=503 MongoDB connection failed', err, { step: 'getMongo' });
    return response(503, {
      error: 'Service Unavailable',
      message: 'MongoDB indisponível. Verifique MONGODB_URI (ex.: MongoDB Atlas acessível da AWS).',
    });
  }
  const messagesCol = db.collection('messages');

  if (idempotencyKey) {
    const existing = await messagesCol.findOne(
      { idempotency_key: idempotencyKey, status: 'accepted' },
      { projection: { request_id: 1, created_at: 1 } }
    );
    if (existing) {
      console.log('[receive-message] status=200 idempotente - request já aceito', { request_id: existing.request_id, status_salvo: 'accepted' });
      return response(200, {
        request_id: existing.request_id,
        status: 'accepted',
        idempotent: true,
        created_at: existing.created_at,
      });
    }
  }

  const requestId = uuidv4();
  const now = new Date();
  const messageDoc = {
    request_id: requestId,
    idempotency_key: idempotencyKey || null,
    status: 'accepted',
    business_unit_code: body.business_unit_code,
    message_type_code: body.message_type_code,
    deliveries_count: body.deliveries.length,
    payload: body.payload || {},
    created_at: now,
  };
  try {
    await messagesCol.insertOne(messageDoc);
    console.log('[receive-message] Mensagem persistida em messages', { request_id: requestId, status_salvo: 'accepted' });
  } catch (err) {
    logError('[receive-message] status=503 insertOne(messages) failed', err, { request_id: requestId });
    return response(503, { error: 'Service Unavailable', message: 'Falha ao persistir mensagem.', detail: err.message });
  }

  const sqs = new SQSClient({});
  for (let i = 0; i < body.deliveries.length; i++) {
    const payload = {
      request_id: requestId,
      business_unit_code: body.business_unit_code,
      message_type_code: body.message_type_code,
      payload: body.payload || {},
      idempotency_key: idempotencyKey,
      delivery_index: i,
      delivery: body.deliveries[i],
    };
    try {
      await sqs.send(
        new SendMessageCommand({
          QueueUrl: QUEUE_URL,
          MessageBody: JSON.stringify(payload),
        })
      );
      console.log('[receive-message] Enfileirado na SQS', { request_id: requestId, delivery_index: i, dispatch_type: body.deliveries[i].dispatch_type });
    } catch (err) {
      logError('[receive-message] status=503 SQS SendMessage failed', err, { request_id: requestId, delivery_index: i, queue_url: QUEUE_URL ? 'set' : 'missing' });
      return response(503, { error: 'Service Unavailable', message: 'Falha ao enfileirar.', detail: err.message });
    }
  }

  console.log('[receive-message] status=202 Concluído - mensagem salva e enfileirada', { request_id: requestId, status_salvo: 'accepted', enqueued: body.deliveries.length });
  return response(202, {
    request_id: requestId,
    status: 'accepted',
    enqueued: body.deliveries.length,
    created_at: now.toISOString(),
  });
};
