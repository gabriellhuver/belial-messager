# Belial Messenger

Sistema de mensageria escalável com **AWS Lambda**, **SQS** e **MongoDB**. Recebe mensagens via API REST, enfileira e dispara por e-mail (SendGrid) ou outros canais, com templates dinâmicos e auditoria.

## Arquitetura

```
Cliente → API Gateway (POST /message) → Lambda receive-message → SQS
                                                                    → Lambda dispatch → SendGrid / SMS / etc.
MongoDB: messages (auditoria), dispatches (resultados), templates, provider_credentials
```

- **Autenticação:** header `belial-api-key`
- **Idempotência:** opcional no request + checagem no dispatch (evita duplicar envio)
- **Templates:** placeholders `{{data.nome}}`, `{{cursos[0].nome}}` etc. no HTML/text

## Pré-requisitos

- Node.js 18+
- AWS CLI configurado (para deploy)
- MongoDB acessível (URI)
- SendGrid (ou outro provider) para e-mail

## Configuração local (sem commitar segredos)

Crie localmente (já estão no `.gitignore`):

- **`api.key`** — chave da API (header `belial-api-key`)
- **`sendgrid.key`** — API key do SendGrid
- **`docker-senha-prd.md`** — URI do MongoDB (ou use variáveis de ambiente)

Antes de rodar deploy ou seeds, exporte:

```bash
export MONGODB_URI="mongodb://user:pass@host:27019/?authSource=admin"
export BELIAL_API_KEY="sua-api-key"
```

## Deploy (AWS)

```bash
./deploy.sh          # todos os passos
./deploy.sh 1        # só SQS
./deploy.sh 5        # só Lambda receive-message
# etc.
```

Ver **`docs/AWS-CONSOLE-SETUP.md`** para configuração manual no console.

## Remover recursos AWS (MongoDB não é alterado)

```bash
./teardown-aws.sh
```

## Seeds (MongoDB)

Defina `MONGODB_URI` e, para provider, tenha `sendgrid.key` ou `SENDGRID_API_KEY`:

```bash
export MONGODB_URI="mongodb://..."

# Template exemplo (CLUBEW / SAIU_PARA_ENTREGA)
NODE_PATH=./lambdas/receive-message/node_modules node scripts/seed-template.js

# Template demo (CLUBEW / DEMO_SISTEMA)
NODE_PATH=./lambdas/receive-message/node_modules node scripts/seed-template-demo.js

# Credenciais SendGrid (EMAIL)
NODE_PATH=./lambdas/receive-message/node_modules node scripts/seed-provider-credentials.js
```

## Contrato da API

**POST** `/message`  
Header: `belial-api-key: <sua-key>`

```json
{
  "business_unit_code": "CLUBEW",
  "message_type_code": "SAIU_PARA_ENTREGA",
  "deliveries": [{ "dispatch_type": "EMAIL", "email": "destino@email.com" }],
  "payload": { "data": { "nome": "João" } },
  "idempotency_key": "uuid-opcional"
}
```

Resposta **202**: `request_id`, `enqueued`. A Lambda dispatch processa a fila e envia o e-mail.

## Estrutura do projeto

```
belial-messager/
├── lambdas/
│   ├── receive-message/   # API → validação, messages, SQS
│   └── dispatch/          # SQS → template, provider, dispatches
├── scripts/               # seed-template, seed-provider-credentials, seed-template-demo
├── docs/                  # AWS-CONSOLE-SETUP, AWS-CLI-Mac, COMPARATIVO-MIGRACAO-LAMBDA
├── deploy.sh              # deploy passo a passo (1–8)
├── teardown-aws.sh        # remove API Gateway, Lambdas, SQS, IAM
├── PLANO.md               # especificação e decisões
└── README.md
```

## Documentação

- **PLANO.md** — visão geral, contrato, idempotência, formato de template
- **docs/AWS-CONSOLE-SETUP.md** — configuração manual no console AWS
- **docs/AWS-CLI-Mac.md** — instalação e configuração do AWS CLI no Mac
- **docs/COMPARATIVO-MIGRACAO-LAMBDA.md** — comparação com MS Java (Camel) e estimativa de custos

## Licença

Uso interno / conforme definido pelo time.
