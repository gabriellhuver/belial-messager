# Configuração AWS (Console) — Belial Messenger

Passo a passo do zero até ter um endpoint POST que recebe mensagens, enfileira na SQS e dispara e-mail (SendGrid). Tudo via **Console AWS**.

---

## Pré-requisitos

- Conta AWS
- MongoDB acessível (URI). Se for local/VM, a Lambda só alcança se estiver na mesma rede ou com URI público; para produção recomenda-se MongoDB Atlas ou instância em VPC.
- Chave da API (ex.: a que está em `api.key`): use como valor do header `belial-api-key`
- SendGrid: API Key e e-mail remetente (para gravar em `provider_credentials` no MongoDB)

---

## 1. Região

No canto superior direito do Console AWS, escolha a **região** (ex.: **us-east-1**). Todos os recursos abaixo devem ser criados na mesma região.

---

## 2. Fila SQS

1. No Console: **Services** → **SQS** → **Create queue**.
2. **Type**: Standard.
3. **Name**: `belial-messager-queue`.
4. **Configuration** (opcional):
   - Visibility timeout: 60 seconds (ou maior se os templates forem pesados).
   - Message retention: 4 days (padrão).
5. **Create queue**.
6. Na lista, abra a fila e anote a **URL** (ex.: `https://sqs.us-east-1.amazonaws.com/123456789012/belial-messager-queue`). Você vai usar como `QUEUE_URL` na Lambda receive-message.

*(Opcional: criar uma Dead Letter Queue e associar depois às tentativas falhas; pode ser feito em um segundo momento.)*

---

## 3. Roles IAM para as Lambdas

### 3.1 Role da Lambda `receive-message`

1. **Services** → **IAM** → **Roles** → **Create role**.
2. **Trusted entity**: AWS service → **Lambda** → Next.
3. **Permissions**: não anexe política ainda → Next.
4. **Role name**: `belial-receive-message-role` → Create role.
5. Abra a role → **Add permissions** → **Attach policies**:
   - `AWSLambdaBasicExecutionRole` (logs no CloudWatch).
6. **Add permissions** → **Create inline policy** → aba **JSON** e use (troque `REGION`, `ACCOUNT_ID` e `belial-messager-queue` se diferente):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["sqs:SendMessage"],
      "Resource": "arn:aws:sqs:REGION:ACCOUNT_ID:belial-messager-queue"
    }
  ]
}
```

7. **Review policy** → Name: `belial-receive-sqs` → Create policy.

Anote o **ARN da role** (ex.: `arn:aws:iam::123456789012:role/belial-receive-message-role`).

### 3.2 Role da Lambda `dispatch`

1. **Create role** → Lambda → Next → **Role name**: `belial-dispatch-role` → Create role.
2. Anexe **AWSLambdaBasicExecutionRole**.
3. **Add permissions** → **Create inline policy** → JSON:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "sqs:ReceiveMessage",
        "sqs:DeleteMessage",
        "sqs:GetQueueAttributes"
      ],
      "Resource": "arn:aws:sqs:REGION:ACCOUNT_ID:belial-messager-queue"
    }
  ]
}
```

4. Name: `belial-dispatch-sqs` → Create policy.

Substitua `REGION` e `ACCOUNT_ID` pelos seus valores.

---

## 4. Lambda `receive-message`

1. **Services** → **Lambda** → **Create function**.
2. **Author from scratch**.
3. **Function name**: `belial-receive-message`.
4. **Runtime**: Node.js 18.x (ou 20.x).
5. **Permissions**: expand **Change default execution role** → **Use an existing role** → selecione `belial-receive-message-role`.
6. **Create function**.

### Código

7. Na função, em **Code source**:
   - **Opção A (recomendada)**: Na sua máquina, dentro de `lambdas/receive-message` rode `npm install`, depois crie um ZIP com o conteúdo da pasta (incluindo `node_modules`, `index.js`, `validate.js`). Em **Code source** → **Upload from** → **.zip file** e envie o ZIP. Veja `lambdas/README.md` para comandos.
   - **Opção B**: Criar manualmente os arquivos **index.js** e **validate.js** no editor inline e colar o conteúdo (sem dependências externas além do runtime; para `@aws-sdk/client-sqs`, `mongodb` e `uuid` você precisaria de Layer ou incluir no ZIP).
8. **Configuration** → **General configuration** → **Edit** → **Timeout**: 10 s → **Save**.

9. **Handler**: deixe `index.handler` (padrão se o arquivo principal for `index.js`).

### Variáveis de ambiente

10. **Configuration** → **Environment variables** → **Edit** → **Add**:

| Key             | Value (exemplo) |
|-----------------|------------------|
| `BELIAL_API_KEY` | (valor da sua API key, ex. o que está em `api.key`) |
| `MONGODB_URI`    | `mongodb://user:pass@host:port/?authSource=admin` |
| `QUEUE_URL`      | URL da fila SQS (passo 2) |
| `MONGODB_DB_NAME`| `belial_messager` (opcional; padrão é esse) |

11. **Save**.

### Teste rápido (opcional)

12. **Test** → **Create new event** → evento de teste com body de API Gateway:

```json
{
  "headers": { "belial-api-key": "SUA_API_KEY_AQUI" },
  "body": "{\"business_unit_code\":\"CLUBEW\",\"message_type_code\":\"SAIU_PARA_ENTREGA\",\"deliveries\":[{\"dispatch_type\":\"EMAIL\",\"email\":\"seu@email.com\"}],\"payload\":{}}"
}
```

Execute; deve retornar 202 e `request_id`. Confira na fila SQS que a mensagem entrou (e no MongoDB na coleção `messages`).

---

## 5. Lambda `dispatch`

1. **Create function** → **Author from scratch**.
2. **Function name**: `belial-dispatch`.
3. **Runtime**: Node.js 18.x (ou 20.x).
4. **Execution role**: **Use an existing role** → `belial-dispatch-role`.
5. **Create function**.

### Código

6. Faça upload de um ZIP com o conteúdo de `lambdas/dispatch` (após `npm install` na pasta; incluir `node_modules`, `index.js`, `templateMerge.js`, `providers.js`). Ver `lambdas/README.md` para comandos.

7. **Handler**: `index.handler`.

### Variáveis de ambiente

9. **Configuration** → **Environment variables**:

| Key              | Value |
|------------------|--------|
| `MONGODB_URI`    | Mesmo URI do MongoDB |
| `MONGODB_DB_NAME`| `belial_messager` (opcional) |

### Trigger SQS

10. **Add trigger** → **SQS** → selecione a fila `belial-messager-queue` → **Add**.
11. **Configuration** → **General configuration** → **Edit**: **Timeout** 30 s (ou mais se o MongoDB/SendGrid forem lentos).

---

## 6. API Gateway (endpoint público)

1. **Services** → **API Gateway** → **Create API**.
2. Escolha **REST API** (não Private) → **Build**.
3. **API name**: `belial-messager` → **Create API**.
4. No painel esquerdo: **Resources** → selecione **/** → **Actions** → **Create Resource**.
   - **Resource Name**: `message`.
   - **Resource Path**: `/message`.
   - **Create Resource**.
5. Com `/message` selecionado → **Actions** → **Create Method** → escolha **POST** → ✓.
6. **Integration type**: Lambda Function.
   - **Lambda Region**: mesma região das Lambdas.
   - **Lambda Function**: `belial-receive-message`.
   - **Save** → **OK** (quando pedir permissão para a API Gateway invocar a Lambda).
7. **Actions** → **Deploy API**.
   - **Deployment stage**: **[New Stage]** → **Stage name**: `prod` (ou `default`) → **Deploy**.
8. No stage (ex.: **prod**), anote **Invoke URL** (ex.: `https://abc123xyz.execute-api.us-east-1.amazonaws.com/prod`).

O endpoint final será: **`https://.../prod/message`** (método **POST**).

---

## 7. Dados no MongoDB

A Lambda **dispatch** espera:

- **Coleção `templates`**: um documento por par (business_unit_code, message_type_code).
- **Coleção `provider_credentials`**: um documento por dispatch_type (ex.: EMAIL) com as credenciais do provider.

### Exemplo: template

Inserir na DB `belial_messager`, coleção `templates`:

```json
{
  "business_unit_code": "CLUBEW",
  "message_type_code": "SAIU_PARA_ENTREGA",
  "subject": "Olá {{data.nome}}, seu pedido saiu para entrega",
  "html": "<h1>Olá {{data.nome}}</h1><p>Seu curso é {{cursos[0].nome}}</p>",
  "text": "Olá {{data.nome}}. Seu curso é {{cursos[0].nome}}"
}
```

### Exemplo: credenciais SendGrid (EMAIL)

Coleção `provider_credentials`:

```json
{
  "dispatch_type": "EMAIL",
  "provider": "sendgrid",
  "credentials": {
    "apiKey": "SG.xxxx...",
    "fromEmail": "noreply@seudominio.com"
  }
}
```

*(Ajuste `fromEmail` para um remetente verificado no SendGrid.)*

### Índices recomendados (opcional, no MongoDB)

- `messages`: índice em `idempotency_key` (para o check de idempotência).
- `dispatches`: índice em `dispatch_dedup_key` (para o segundo check de idempotência).
- `templates`: índice composto `{ business_unit_code: 1, message_type_code: 1 }`.
- `provider_credentials`: índice em `dispatch_type`.

---

## 8. Testar o endpoint

Substitua `ENDPOINT` pela Invoke URL + `/message` (ex.: `https://abc123xyz.execute-api.us-east-1.amazonaws.com/prod/message`) e `SUA_API_KEY` pela chave configurada em `BELIAL_API_KEY`:

```bash
curl -X POST "ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "belial-api-key: SUA_API_KEY" \
  -d '{
    "business_unit_code": "CLUBEW",
    "message_type_code": "SAIU_PARA_ENTREGA",
    "deliveries": [
      { "dispatch_type": "EMAIL", "email": "destino@email.com" }
    ],
    "payload": {
      "data": { "nome": "João" },
      "cursos": [
        { "id": 1, "nome": "Curso 1" },
        { "id": 2, "nome": "Curso 2" }
      ]
    }
  }'
```

Resposta esperada (202):

```json
{
  "request_id": "uuid...",
  "status": "accepted",
  "enqueued": 1,
  "created_at": "..."
}
```

Depois de alguns segundos, a Lambda **dispatch** processa a mensagem da fila, monta o HTML com o merge do payload, envia o e-mail via SendGrid e grava um documento na coleção **dispatches**. Verifique o e-mail e, se quiser, os documentos em **messages** e **dispatches** no MongoDB.

---

## 9. Resumo do que foi configurado

| Recurso        | Nome / Valor |
|----------------|--------------|
| Fila SQS       | `belial-messager-queue` |
| Lambda API     | `belial-receive-message` (env: BELIAL_API_KEY, MONGODB_URI, QUEUE_URL) |
| Lambda worker  | `belial-dispatch` (env: MONGODB_URI), trigger SQS |
| API Gateway    | REST API `belial-messager`, stage `prod`, recurso POST `/message` |
| Endpoint       | `https://{api-id}.execute-api.{region}.amazonaws.com/prod/message` |

Para produção: use URI do MongoDB em rede acessível às Lambdas (ex.: Atlas), proteja a API key (e credenciais no DB) e, se quiser, ative DLQ e CORS no API Gateway conforme o PLANO.md.
