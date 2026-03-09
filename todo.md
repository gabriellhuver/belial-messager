- Messenger

Objetivo eh criar um messenger utilizando fila sqs + lambdas


contratos de API serao

{
    "business_unit_code": "CLUBEW", // Cara unicade de negocio tem seu template
    "deliveries": [
        {
            "dispatch_type": "EMAIL",
            "email": "destino@exemplo.com",
        }
    ],
    "message_type_code": "SAIU_PARA_ENTREGA", // Tipo de template que sera utilizado
    "payload": {
       // Aceita parametros que serao mergeados no template
    }
}

Sera utilizado mongodb para salvar os templates e resultados os dispatchs.

Devre ser escalavel. 

Ja tenho o DB de producao no arqquivo /belial-messager/docker-senha-prd.md

Criar os lambdas de de API para receber a mensagem, jogar na fila e lambdas que distribuem, usarei a sendgrid para envio de email


criar apenas o necessario, quero configurar tudo via console AWS porem quero uma documentacao de como fazer isso, subir o API gateway, os lambdas e etc, de preferencia fazer em NodeJS.

Planejar e me perguntar se falta algo