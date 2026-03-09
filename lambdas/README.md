# Lambdas Belial Messenger

## receive-message

Recebe o POST da API, valida `belial-api-key`, contrato e idempotência, persiste em **messages** e enfileira na SQS.

**Env:** `BELIAL_API_KEY`, `MONGODB_URI`, `QUEUE_URL`, `MONGODB_DB_NAME` (opcional).

## dispatch

Consumidora SQS: idempotência em **dispatches**, lê template e credenciais no MongoDB, faz merge do payload no template e envia (EMAIL via SendGrid; SMS placeholder).

**Env:** `MONGODB_URI`, `MONGODB_DB_NAME` (opcional).

## Como gerar ZIP para upload no Console AWS

Em cada pasta (`receive-message` e `dispatch`):

```bash
cd lambdas/receive-message
npm install
cd ..
zip -r receive-message.zip receive-message -x "receive-message/node_modules/.package-lock.json"
```

```bash
cd lambdas/dispatch
npm install
cd ..
zip -r dispatch.zip dispatch -x "dispatch/node_modules/.package-lock.json"
```

Ou, a partir da raiz do projeto:

```bash
cd lambdas/receive-message && npm install && zip -r ../receive-message.zip . -x "*.git*" && cd ../..
cd lambdas/dispatch && npm install && zip -r ../dispatch.zip . -x "*.git*" && cd ../..
```

Os arquivos `receive-message.zip` e `dispatch.zip` ficarão em `lambdas/`. No Console AWS, em cada Lambda use **Upload from** → **.zip file** e envie o ZIP correspondente.
