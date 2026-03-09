# Plano – Belial Messenger (SQS + Lambdas + MongoDB)

## Visão geral

- **Entrada**: API REST recebe o contrato (business_unit_code, deliveries, message_type_code, payload). Autenticação via header `belial-api-key`.
- **Fila**: Lambda de API valida, grava em **messages** (auditoria), e publica uma mensagem por entrega na fila SQS.
- **Saída**: Lambda dispatch (trigger SQS) busca template e credenciais do provider no MongoDB, faz merge do payload no template, envia (EMAIL, SMS, etc.) e grava resultado em **dispatches**. Credenciais dos providers (SendGrid, SMS, etc.) vêm do DB.

---

## Arquitetura

```
Cliente
   │
   ▼
API Gateway (POST /message ou /send)
   │
   ▼
Lambda: receive-message
   │  (valida, opcionalmente grava “pedido” no MongoDB)
   ▼
SQS (fila única, ex: belial-messager-queue)
   │
   ▼
Lambda: dispatch (trigger por mensagem SQS)
   │  - Lê template (MongoDB: business_unit_code + message_type_code)
   │  - Lê credenciais do provider no MongoDB (por dispatch_type: EMAIL, SMS, etc.)
   │  - Merge payload no template
   │  - Envia via provider (SendGrid/Twilio/etc.)
   │  - Salva resultado do dispatch no MongoDB
   ▼
Providers (SendGrid, SMS, etc.) — credenciais no DB
```

---

## O que será criado (código)

1. **Lambda `receive-message`** (Node.js)
   - Valida header **`belial-api-key`** (valor esperado via env `BELIAL_API_KEY`). Se ausente ou inválido → 401.
   - Validação do contrato (business_unit_code, deliveries, message_type_code, payload).
   - **Check de idempotência**: se vier `idempotency_key`, consulta se já foi aceito; se sim, retorna 200 com a mesma resposta, sem enfileirar.
   - Persiste o request na coleção **messages** (auditoria).
   - Para cada item em `deliveries`, publica uma mensagem na fila SQS.
   - Resposta 202 com `request_id` (ou 200 idempotente).

2. **Lambda `dispatch`** (Node.js)
   - Trigger: SQS (fila belial-messager).
   - **Check de idempotência**: antes de enviar, consulta **dispatches** por `dispatch_dedup_key`; se já existir envio com sucesso, não reenvia.
   - Lê template no MongoDB (business_unit_code + message_type_code).
   - Lê **credenciais do provider** no MongoDB (coleção `provider_credentials` ou similar: por `dispatch_type` — EMAIL, SMS, etc.).
   - Merge do payload no template; envia via provider correspondente (EMAIL → SendGrid, SMS → Twilio/outro).
   - Grava resultado em **dispatches**.

3. **MongoDB**
   - **templates**: documento por (business_unit_code, message_type_code) — subject, html, text, etc.
   - **dispatches**: registro por tentativa (destino, status, dispatch_dedup_key, provider, erro).
   - **messages**: auditoria — cada request recebido (body, request_id, idempotency_key, created_at). Persistido pela receive-message antes de enfileirar.
   - **provider_credentials**: credenciais por canal (ex: `dispatch_type: "EMAIL"`, `provider: "sendgrid"`, `credentials: { apiKey: "..." }`). Carregadas pelo dispatch, não por env.

4. **Documentação**
   - `AWS-CONSOLE-SETUP.md`: SQS, Lambdas (env: `BELIAL_API_KEY`, Mongo URI, nome da fila; sem SendGrid no env — credenciais no DB), API Gateway, IAM.

---

## Estrutura de pastas sugerida

```
belial-messager/
├── lambdas/
│   ├── receive-message/
│   │   ├── package.json
│   │   ├── index.js
│   │   └── (validação/parse)
│   └── dispatch/
│       ├── package.json
│       ├── index.js
│       └── (template merge, sendgrid, mongo)
├── docs/
│   └── AWS-CONSOLE-SETUP.md
├── todo.md
├── docker-senha-prd.md
└── PLANO.md (este arquivo)
```

---

## Contrato da API (relembre)

```json
{
  "business_unit_code": "CLUBEW",
  "deliveries": [
    { "dispatch_type": "EMAIL", "email": "destino@exemplo.com" }
  ],
  "message_type_code": "SAIU_PARA_ENTREGA",
  "payload": {},
  "idempotency_key": "uuid-opcional-para-evitar-duplicacao"
}
```

- **Enfileiramento**: uma mensagem SQS por item em `deliveries` (cada mensagem contém o request completo + o item da entrega), para o dispatcher processar um destinatário por vez e gravar resultado individual.

---

## Formato do template

O conteúdo do template (HTML, subject, text) usa placeholders **`{{caminho}}`** que são substituídos pelo valor do **payload** do request. O contexto do merge é o objeto **payload**; suporta notação por ponto e por índice de array.

**Sintaxe:**
- `{{data.nome}}` → valor em `payload.data.nome`
- `{{cursos[0].nome}}` → valor em `payload.cursos[0].nome`
- `{{cursos[1].nome}}` → valor em `payload.cursos[1].nome`

**Exemplo de payload do request:**

```json
{
  "payload": {
    "data": {
      "nome": "João"
    },
    "cursos": [
      { "id": 1, "nome": "Curso 1" },
      { "id": 2, "nome": "Curso 2" }
    ]
  }
}
```

**Exemplo de HTML no template (campo `html` no documento do template):**

```html
<h1>Olá {{data.nome}}</h1>
<p>Seu curso é {{cursos[0].nome}}</p>
<p>Seu curso é {{cursos[1].nome}}</p>
```

**Resultado após o merge:**

```html
<h1>Olá João</h1>
<p>Seu curso é Curso 1</p>
<p>Seu curso é Curso 2</p>
```

Implementação no dispatch: percorrer o template, identificar `{{...}}`, extrair o caminho (ex: `data.nome`, `cursos[0].nome`), resolver o valor no objeto `payload` (suporte a `.` e `[i]`) e substituir. Se o caminho não existir, pode deixar vazio ou o placeholder original (definir comportamento).

---

## Autenticação

- **Header obrigatório**: `belial-api-key`.
- **Validação**: na Lambda `receive-message`, comparar o valor do header com a variável de ambiente `BELIAL_API_KEY`. Se o header estiver ausente ou diferente → resposta **401 Unauthorized**.
- A chave válida fica apenas em configuração (env no Lambda / API Gateway), não no código. Ex.: definir `BELIAL_API_KEY` no console da Lambda com o valor da API key (ex.: o que está em `api.key` localmente; esse arquivo deve estar no `.gitignore`).

---

## Idempotência e não duplicação de envios

Objetivo: o mesmo envio lógico não deve resultar em mais de um e-mail (ou SMS) para o mesmo destinatário, mesmo com retentativas do cliente, reprocessamento da fila ou entrega duplicada do SQS.

### 1. Chave de idempotência no request (opcional) — primeiro check

- O cliente pode enviar **`idempotency_key`** (string única, ex: UUID) no body.
- **Lambda receive-message**:
  - Se `idempotency_key` vier preenchida: consulta MongoDB (coleção **messages** ou índice por `idempotency_key`) por essa chave.
  - Se já existir registro com status `accepted` (ou equivalente) dentro da janela (ex: 24h): responde **200** com o mesmo `request_id`/resposta que foi retornado na primeira vez, **sem enfileirar de novo**.
  - Se não existir: grava o request na coleção **messages** (auditoria), com `idempotency_key` e status `accepted`, gera `request_id`, enfileira as mensagens na SQS e responde **202** com `request_id`.
- Janela de idempotência: TTL index no MongoDB em `created_at` (ex: 24h ou 7 dias).

### 2. Não duplicar envio no dispatcher (obrigatório) — segundo check

- O SQS entrega **at least once**: a mesma mensagem pode ser processada mais de uma vez.
- **Lambda dispatch**, antes de chamar SendGrid:
  - Calcula um **dispatch_dedup_key** único por “entrega lógica”, por exemplo:  
    `sha256(idempotency_key + business_unit_code + message_type_code + email + delivery_index)`  
    ou, se não houver idempotency_key:  
    `sha256(message_id_sqs + receipt_handle)` (menos ideal, mas evita duplicata na mesma entrega SQS).
  - Consulta a coleção **dispatches** por `dispatch_dedup_key` (ou por `idempotency_key` + `email` + `message_type_code`).
  - Se já existir documento com **status `sent`** (ou `delivered`): considera sucesso idempotente, **não chama SendGrid**, faz **delete** da mensagem na SQS e retorna.
  - Se não existir ou existir com status de falha: segue fluxo normal (SendGrid, grava resultado em **dispatches** com `dispatch_dedup_key` e status).

Assim, mesmo que a mesma mensagem SQS seja processada duas vezes, o segundo processamento vê o registro já gravado e não reenvia o e-mail.

### 3. Resumo

| Camada | O que faz |
|--------|-----------|
| **API (receive-message)** | Se vier `idempotency_key` repetida na janela → não enfileira de novo; devolve resposta igual à primeira. |
| **Dispatcher (dispatch)** | Antes de enviar, verifica se já existe dispatch com sucesso para aquela “entrega lógica” (chave por idempotency_key + destinatário + tipo); se existir, não envia de novo. |

- **Sem** `idempotency_key`: ainda há proteção contra duplicata **dentro do SQS** (mesma mensagem processada 2x) via `dispatch_dedup_key` baseado em identificadores da mensagem + destinatário.
- **Com** `idempotency_key`: evita também duplicata por **retentativa do cliente** (mesmo request enviado 2x) e dá comportamento idempotente de ponta a ponta.

Recomendação: aceitar `idempotency_key` opcional no contrato e implementar as duas camadas acima.

---

## Decisões fechadas

| Tema | Decisão |
|------|--------|
| **Autenticação** | Header `belial-api-key`; valor válido em env `BELIAL_API_KEY`. 401 se ausente ou inválido. |
| **Canais** | Múltiplos (EMAIL, SMS, etc.). Dispatch trata por `dispatch_type`; credenciais dos providers vêm do **DB** (coleção `provider_credentials`). |
| **Idempotência** | Check duplo: (1) receive-message consulta por `idempotency_key` e não enfileira de novo; (2) dispatch consulta `dispatches` por `dispatch_dedup_key` e não reenvia. |
| **Rate limit** | Sem rate limit por enquanto. |
| **Auditoria** | Coleção **messages**: cada request recebido persistido antes de enfileirar (body, request_id, idempotency_key, created_at). |

---

## Ainda em aberto (se quiser fechar depois)

- **MongoDB em produção**: URI (env ou Secrets Manager) quando subir na AWS.
- **DLQ**: recomendado para produção; doc pode incluir passo opcional.
- **CORS**: habilitar no API Gateway se a API for chamada de outro domínio.
