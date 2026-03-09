/**
 * Insere o template CLUBEW / SAIU_PARA_ENTREGA no MongoDB.
 * Uso (na raiz do projeto): NODE_PATH=./lambdas/receive-message/node_modules node scripts/seed-template.js
 * Ou: cd lambdas/receive-message && node ../../scripts/seed-template.js
 * Opcional: MONGODB_URI, MONGODB_DB_NAME
 */
const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI || '';
const DB_NAME = process.env.MONGODB_DB_NAME || 'belial_messager';

const template = {
  business_unit_code: 'CLUBEW',
  message_type_code: 'SAIU_PARA_ENTREGA',
  subject: 'Olá {{data.nome}}, seu pedido saiu para entrega',
  html: '<h1>Olá {{data.nome}}</h1><p>Seu pedido saiu para entrega.</p><p>Seu curso é {{cursos[0].nome}}</p><p>Seu curso é {{cursos[1].nome}}</p>',
  text: 'Olá {{data.nome}}. Seu pedido saiu para entrega. Seu curso é {{cursos[0].nome}}. Seu curso é {{cursos[1].nome}}',
};

async function run() {
  if (!MONGODB_URI) throw new Error('Defina MONGODB_URI (ex.: mongodb://user:pass@host:27019/?authSource=admin)');
  const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const db = client.db(DB_NAME);
  const col = db.collection('templates');
  const result = await col.updateOne(
    { business_unit_code: template.business_unit_code, message_type_code: template.message_type_code },
    { $set: template },
    { upsert: true }
  );
  console.log('Template inserido/atualizado:', result.upsertedCount ? 'inserted' : 'updated', '-', template.business_unit_code, '/', template.message_type_code);
  await client.close();
}

run().catch((err) => { console.error(err); process.exit(1); });
