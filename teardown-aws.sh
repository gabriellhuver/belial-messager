#!/usr/bin/env bash
# Remove todos os recursos AWS do Belial Messenger (API Gateway, Lambdas, SQS, IAM roles).
# MongoDB NÃO é tocado (está no seu servidor).

set -e
REGION="${AWS_REGION:-$(aws configure get region 2>/dev/null)}"
REGION="${REGION:-us-east-1}"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)

QUEUE_NAME="belial-messager-queue"
RECEIVE_FN="belial-receive-message"
DISPATCH_FN="belial-dispatch"
API_NAME="belial-messager"
RECEIVE_ROLE="belial-receive-message-role"
DISPATCH_ROLE="belial-dispatch-role"

echo "=== Teardown Belial (AWS) - Region: $REGION ==="
echo "MongoDB não será alterado."
echo ""

# 1. API Gateway
echo "[1/5] Removendo API Gateway..."
API_ID=$(aws apigateway get-rest-apis --region "$REGION" --query "items[?name=='$API_NAME'].id" --output text 2>/dev/null || true)
if [ -n "$API_ID" ]; then
  aws apigateway delete-rest-api --rest-api-id "$API_ID" --region "$REGION"
  echo "  API $API_NAME ($API_ID) removida."
else
  echo "  Nenhuma API encontrada."
fi

# 2. Event source mapping (Lambda dispatch <- SQS) precisa ser removido antes de deletar a Lambda
echo "[2/5] Removendo event source mapping (SQS -> dispatch)..."
UUIDs=$(aws lambda list-event-source-mappings --function-name "$DISPATCH_FN" --region "$REGION" --query 'EventSourceMappings[].UUID' --output text 2>/dev/null || true)
for uuid in $UUIDs; do
  aws lambda delete-event-source-mapping --uuid "$uuid" --region "$REGION" 2>/dev/null && echo "  Mapping $uuid removido." || true
done
if [ -z "$UUIDs" ]; then echo "  Nenhum mapping encontrado."; fi

# 3. Lambdas
echo "[3/5] Removendo Lambdas..."
aws lambda delete-function --function-name "$RECEIVE_FN" --region "$REGION" 2>/dev/null && echo "  $RECEIVE_FN removida." || echo "  $RECEIVE_FN não encontrada."
aws lambda delete-function --function-name "$DISPATCH_FN" --region "$REGION" 2>/dev/null && echo "  $DISPATCH_FN removida." || echo "  $DISPATCH_FN não encontrada."

# 4. SQS
echo "[4/5] Removendo fila SQS..."
QUEUE_URL=$(aws sqs get-queue-url --queue-name "$QUEUE_NAME" --region "$REGION" --query 'QueueUrl' --output text 2>/dev/null || true)
if [ -n "$QUEUE_URL" ]; then
  aws sqs delete-queue --queue-url "$QUEUE_URL" --region "$REGION"
  echo "  Fila $QUEUE_NAME removida."
else
  echo "  Fila não encontrada."
fi

# 5. IAM roles (detach policies + delete role)
echo "[5/5] Removendo IAM roles..."
for ROLE in "$RECEIVE_ROLE" "$DISPATCH_ROLE"; do
  if aws iam get-role --role-name "$ROLE" 2>/dev/null; then
    for policy in $(aws iam list-role-policies --role-name "$ROLE" --query 'PolicyNames[]' --output text 2>/dev/null); do
      aws iam delete-role-policy --role-name "$ROLE" --policy-name "$policy" 2>/dev/null || true
    done
    for policy in $(aws iam list-attached-role-policies --role-name "$ROLE" --query 'AttachedPolicies[].PolicyArn' --output text 2>/dev/null); do
      aws iam detach-role-policy --role-name "$ROLE" --policy-arn "$policy" 2>/dev/null || true
    done
    aws iam delete-role --role-name "$ROLE" 2>/dev/null && echo "  Role $ROLE removida." || echo "  Falha ao remover $ROLE (pode ter dependências)."
  else
    echo "  Role $ROLE não encontrada."
  fi
done

echo ""
echo "=== Teardown concluído. MongoDB intacto. ==="
