#!/usr/bin/env bash
set -e

# ---- Configuração (sempre carregada) ----
REGION="${AWS_REGION:-$(aws configure get region 2>/dev/null)}"
REGION="${REGION:-us-east-1}"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
QUEUE_NAME="belial-messager-queue"
RECEIVE_ROLE="belial-receive-message-role"
DISPATCH_ROLE="belial-dispatch-role"
RECEIVE_FN="belial-receive-message"
DISPATCH_FN="belial-dispatch"
API_NAME="belial-messager"
STAGE="prod"

# Definir antes de rodar: export MONGODB_URI="..." BELIAL_API_KEY="..."
MONGODB_URI="${MONGODB_URI:-mongodb://USER:PASSWORD@HOST:27019/?authSource=admin}"
BELIAL_API_KEY="${BELIAL_API_KEY:-your-belial-api-key}"
DB_NAME="${MONGODB_DB_NAME:-belial_messager}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Carregar estado de recursos já existentes (para rodar um passo sozinho)
QUEUE_URL=""
QUEUE_ARN="arn:aws:sqs:${REGION}:${ACCOUNT_ID}:${QUEUE_NAME}"
if aws sqs get-queue-url --queue-name "$QUEUE_NAMExplore-data-2026-03-05 21_56_03.csvE" --region "$REGION" 2>/dev/null; then
  QUEUE_URL=$(aws sqs get-queue-url --queue-name "$QUEUE_NAME" --region "$REGION" --query 'QueueUrl' --output text)
fi
RECEIVE_ROLE_ARN="arn:aws:iam::${ACCOUNT_ID}:role/${RECEIVE_ROLE}"
DISPATCH_ROLE_ARN="arn:aws:iam::${ACCOUNT_ID}:role/${DISPATCH_ROLE}"
API_ID=$(aws apigateway get-rest-apis --region "$REGION" --query "items[?name=='$API_NAME'].id" --output text 2>/dev/null || true)

# ---- Passos ----
step_1_sqs() {
  echo "[1/8] Fila SQS"
  aws sqs create-queue --queue-name "$QUEUE_NAME" --attributes VisibilityTimeout=60 --region "$REGION" 2>/dev/null || true
  QUEUE_URL=$(aws sqs get-queue-url --queue-name "$QUEUE_NAME" --region "$REGION" --query 'QueueUrl' --output text)
  echo "  OK - Fila: $QUEUE_URL"
}

step_2_iam_receive() {
  echo "[2/8] IAM role: receive-message"
  if [ -z "$QUEUE_URL" ]; then
    QUEUE_URL=$(aws sqs get-queue-url --queue-name "$QUEUE_NAME" --region "$REGION" --query 'QueueUrl' --output text)
  fi
  QUEUE_ARN="arn:aws:sqs:${REGION}:${ACCOUNT_ID}:${QUEUE_NAME}"
  TRUST_LAMBDA='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
  aws iam create-role --role-name "$RECEIVE_ROLE" --assume-role-policy-document "$TRUST_LAMBDA" --description "Belial receive-message" 2>/dev/null || true
  aws iam attach-role-policy --role-name "$RECEIVE_ROLE" --policy-arn "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" 2>/dev/null || true
  RECEIVE_SQS_POLICY='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["sqs:SendMessage"],"Resource":"'"$QUEUE_ARN"'"}]}'
  aws iam put-role-policy --role-name "$RECEIVE_ROLE" --policy-name "belial-receive-sqs" --policy-document "$RECEIVE_SQS_POLICY"
  echo "  OK - Role: $RECEIVE_ROLE"
}

step_3_iam_dispatch() {
  echo "[3/8] IAM role: dispatch"
  if [ -z "$QUEUE_URL" ]; then
    QUEUE_URL=$(aws sqs get-queue-url --queue-name "$QUEUE_NAME" --region "$REGION" --query 'QueueUrl' --output text)
  fi
  QUEUE_ARN="arn:aws:sqs:${REGION}:${ACCOUNT_ID}:${QUEUE_NAME}"
  TRUST_LAMBDA='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
  aws iam create-role --role-name "$DISPATCH_ROLE" --assume-role-policy-document "$TRUST_LAMBDA" --description "Belial dispatch" 2>/dev/null || true
  aws iam attach-role-policy --role-name "$DISPATCH_ROLE" --policy-arn "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" 2>/dev/null || true
  DISPATCH_SQS_POLICY='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["sqs:ReceiveMessage","sqs:DeleteMessage","sqs:GetQueueAttributes"],"Resource":"'"$QUEUE_ARN"'"}]}'
  aws iam put-role-policy --role-name "$DISPATCH_ROLE" --policy-name "belial-dispatch-sqs" --policy-document "$DISPATCH_SQS_POLICY"
  echo "  OK - Role: $DISPATCH_ROLE"
}

step_4_package() {
  echo "[4/8] Empacotar Lambdas (npm install + zip)"
  cd "$SCRIPT_DIR/lambdas/receive-message"
  npm install --production --no-package-lock 2>/dev/null || npm install --production
  zip -q -r /tmp/receive-message.zip . -x "*.git*"
  cd "$SCRIPT_DIR/lambdas/dispatch"
  npm install --production --no-package-lock 2>/dev/null || npm install --production
  zip -q -r /tmp/dispatch.zip . -x "*.git*"
  cd "$SCRIPT_DIR"
  echo "  OK - /tmp/receive-message.zip e /tmp/dispatch.zip"
}

step_5_lambda_receive() {
  echo "[5/8] Lambda: receive-message"
  if [ -z "$QUEUE_URL" ]; then
    QUEUE_URL=$(aws sqs get-queue-url --queue-name "$QUEUE_NAME" --region "$REGION" --query 'QueueUrl' --output text)
  fi
  if [ ! -f /tmp/receive-message.zip ]; then
    echo "  Rodando passo 4 antes (package)..."
    step_4_package
  fi
  echo "  Aguardando 10s (IAM)..."
  sleep 10
  if aws lambda get-function --function-name "$RECEIVE_FN" --region "$REGION" 2>/dev/null; then
    aws lambda update-function-code --function-name "$RECEIVE_FN" --zip-file "fileb:///tmp/receive-message.zip" --region "$REGION" --output text --query 'LastModified'
    aws lambda update-function-configuration --function-name "$RECEIVE_FN" --timeout 10 --environment "Variables={BELIAL_API_KEY=$BELIAL_API_KEY,MONGODB_URI=$MONGODB_URI,QUEUE_URL=$QUEUE_URL,MONGODB_DB_NAME=$DB_NAME}" --region "$REGION" --output text --query 'LastModified'
    echo "  OK - Lambda atualizada"
  else
    aws lambda create-function \
      --function-name "$RECEIVE_FN" \
      --runtime "nodejs18.x" \
      --role "$RECEIVE_ROLE_ARN" \
      --handler "index.handler" \
      --zip-file "fileb:///tmp/receive-message.zip" \
      --timeout 10 \
      --environment "Variables={BELIAL_API_KEY=$BELIAL_API_KEY,MONGODB_URI=$MONGODB_URI,QUEUE_URL=$QUEUE_URL,MONGODB_DB_NAME=$DB_NAME}" \
      --region "$REGION" \
      --output text --query 'FunctionArn'
    echo "  OK - Lambda criada"
  fi
}

step_6_lambda_dispatch() {
  echo "[6/8] Lambda: dispatch"
  if [ -z "$QUEUE_URL" ]; then
    QUEUE_URL=$(aws sqs get-queue-url --queue-name "$QUEUE_NAME" --region "$REGION" --query 'QueueUrl' --output text)
  fi
  QUEUE_ARN="arn:aws:sqs:${REGION}:${ACCOUNT_ID}:${QUEUE_NAME}"
  if [ ! -f /tmp/dispatch.zip ]; then
    echo "  Rodando passo 4 antes (package)..."
    step_4_package
  fi
  if aws lambda get-function --function-name "$DISPATCH_FN" --region "$REGION" 2>/dev/null; then
    aws lambda update-function-code --function-name "$DISPATCH_FN" --zip-file "fileb:///tmp/dispatch.zip" --region "$REGION" --output text --query 'LastModified'
    aws lambda update-function-configuration --function-name "$DISPATCH_FN" --timeout 30 --environment "Variables={MONGODB_URI=$MONGODB_URI,MONGODB_DB_NAME=$DB_NAME}" --region "$REGION" --output text --query 'LastModified'
    echo "  OK - Lambda atualizada"
  else
    aws lambda create-function \
      --function-name "$DISPATCH_FN" \
      --runtime "nodejs18.x" \
      --role "$DISPATCH_ROLE_ARN" \
      --handler "index.handler" \
      --zip-file "fileb:///tmp/dispatch.zip" \
      --timeout 30 \
      --environment "Variables={MONGODB_URI=$MONGODB_URI,MONGODB_DB_NAME=$DB_NAME}" \
      --region "$REGION" \
      --output text --query 'FunctionArn'
    echo "  OK - Lambda criada"
  fi
  aws lambda create-event-source-mapping --function-name "$DISPATCH_FN" --event-source-arn "$QUEUE_ARN" --batch-size 1 --region "$REGION" 2>/dev/null || echo "  (trigger SQS já existe)"
}

step_7_apigateway() {
  echo "[7/8] API Gateway"
  RECEIVE_ARN="arn:aws:lambda:${REGION}:${ACCOUNT_ID}:function:${RECEIVE_FN}"
  if [ -z "$API_ID" ]; then
    API_ID=$(aws apigateway create-rest-api --name "$API_NAME" --region "$REGION" --query 'id' --output text)
  fi
  ROOT_ID=$(aws apigateway get-resources --rest-api-id "$API_ID" --region "$REGION" --query 'items[?path==`/`].id' --output text)
  RESOURCE_ID=$(aws apigateway get-resources --rest-api-id "$API_ID" --region "$REGION" --query "items[?pathPart=='message'].id" --output text 2>/dev/null || true)
  if [ -z "$RESOURCE_ID" ]; then
    RESOURCE_ID=$(aws apigateway create-resource --rest-api-id "$API_ID" --parent-id "$ROOT_ID" --path-part "message" --region "$REGION" --query 'id' --output text)
  fi
  aws apigateway put-method --rest-api-id "$API_ID" --resource-id "$RESOURCE_ID" --http-method POST --authorization-type NONE --region "$REGION" 2>/dev/null || true
  aws apigateway put-integration \
    --rest-api-id "$API_ID" --resource-id "$RESOURCE_ID" --http-method POST \
    --type AWS_PROXY --integration-http-method POST --uri "arn:aws:apigateway:${REGION}:lambda:path/2015-03-31/functions/${RECEIVE_ARN}/invocations" \
    --region "$REGION"
  aws lambda add-permission --function-name "$RECEIVE_FN" --statement-id "apigateway-invoke" --action "lambda:InvokeFunction" --principal "apigateway.amazonaws.com" --source-arn "arn:aws:execute-api:${REGION}:${ACCOUNT_ID}:${API_ID}/*" --region "$REGION" 2>/dev/null || true
  echo "  OK - API ID: $API_ID"
}

step_8_deploy_api() {
  echo "[8/8] Deploy do stage $STAGE"
  if [ -z "$API_ID" ]; then
    API_ID=$(aws apigateway get-rest-apis --region "$REGION" --query "items[?name=='$API_NAME'].id" --output text)
  fi
  aws apigateway create-deployment --rest-api-id "$API_ID" --stage-name "$STAGE" --region "$REGION"
  echo "  OK - Deploy concluído"
  ENDPOINT="https://${API_ID}.execute-api.${REGION}.amazonaws.com/${STAGE}/message"
  echo ""
  echo "Endpoint: $ENDPOINT"
  echo "Teste: curl -X POST \"$ENDPOINT\" -H \"Content-Type: application/json\" -H \"belial-api-key: $BELIAL_API_KEY\" -d '{\"business_unit_code\":\"CLUBEW\",\"message_type_code\":\"SAIU_PARA_ENTREGA\",\"deliveries\":[{\"dispatch_type\":\"EMAIL\",\"email\":\"seu@email.com\"}],\"payload\":{}}'"
}

# ---- Main ----
STEP="${1:-all}"
echo "=== Belial Messenger Deploy ==="
echo "Account: $ACCOUNT_ID | Region: $REGION"
echo "Passo: $STEP"
echo ""

case "$STEP" in
  1) step_1_sqs ;;
  2) step_2_iam_receive ;;
  3) step_3_iam_dispatch ;;
  4) step_4_package ;;
  5) step_5_lambda_receive ;;
  6) step_6_lambda_dispatch ;;
  7) step_7_apigateway ;;
  8) step_8_deploy_api ;;
  all)
    step_1_sqs
    step_2_iam_receive
    step_3_iam_dispatch
    echo "  Aguardando 10s (propagação IAM)..."
    sleep 10
    step_4_package
    step_5_lambda_receive
    step_6_lambda_dispatch
    step_7_apigateway
    step_8_deploy_api
    if [[ "$MONGODB_URI" == *"localhost"* ]]; then
      echo ""
      echo "AVISO: MONGODB_URI está com localhost. Para a Lambda acessar, use MongoDB Atlas ou host acessível."
    fi
    ;;
  *)
    echo "Uso: $0 [passo]"
    echo ""
    echo "Passos:"
    echo "  1 - Fila SQS"
    echo "  2 - IAM role receive-message"
    echo "  3 - IAM role dispatch"
    echo "  4 - Empacotar Lambdas (npm install + zip)"
    echo "  5 - Lambda receive-message"
    echo "  6 - Lambda dispatch (+ trigger SQS)"
    echo "  7 - API Gateway (recurso POST /message)"
    echo "  8 - Deploy do stage prod"
    echo ""
    echo "  all - Todos os passos (padrão)"
    echo ""
    echo "Exemplo: $0 1    # só cria a fila SQS"
    echo "         $0 5    # só atualiza a Lambda receive-message"
    exit 1
    ;;
esac

echo ""
echo "=== Fim ==="
