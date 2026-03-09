/**
 * Insere/atualiza credenciais do SendGrid na coleção provider_credentials (EMAIL).
 * Lê a API key de sendgrid.key na raiz do projeto ou da variável SENDGRID_API_KEY.
 *
 * Uso (na raiz do projeto):
 *   NODE_PATH=./lambdas/receive-message/node_modules node scripts/seed-provider-credentials.js
 *
 * Opcional: SENDGRID_FROM_EMAIL (remetente verificado no SendGrid)
 */
const path = require('path');
const fs = require('fs');
const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI || '';
const DB_NAME = process.env.MONGODB_DB_NAME || 'belial_messager';
const FROM_EMAIL = process.env.SENDGRID_FROM_EMAIL || 'noreply@seudominio.com';

function getSendGridKey() {
  if (process.env.SENDGRID_API_KEY) {
    return process.env.SENDGRID_API_KEY.trim();
  }
  const keyPath = path.join(__dirname, '..', 'sendgrid.key');
  if (!fs.existsSync(keyPath)) {
    throw new Error('Arquivo sendgrid.key não encontrado. Crie na raiz do projeto ou defina SENDGRID_API_KEY.');
  }
  return fs.readFileSync(keyPath, 'utf8').trim();
}

async function run() {
  const apiKey = getSendGridKey();
  if (!apiKey) throw new Error('SendGrid API key vazia.');
  if (!MONGODB_URI) throw new Error('Defina MONGODB_URI');

  const doc = {
    dispatch_type: 'EMAIL',
    provider: 'sendgrid',
    credentials: {
      apiKey,
      fromEmail: FROM_EMAIL,
    },
  };

  const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const db = client.db(DB_NAME);
  const col = db.collection('provider_credentials');
  const result = await col.updateOne(
    { dispatch_type: 'EMAIL' },
    { $set: doc },
    { upsert: true }
  );
  console.log('Credenciais SendGrid (EMAIL) inseridas/atualizadas. fromEmail:', FROM_EMAIL);
  await client.close();
}

run().catch((err) => { console.error(err); process.exit(1); });
