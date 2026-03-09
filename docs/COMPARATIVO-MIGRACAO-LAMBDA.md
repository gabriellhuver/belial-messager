# Comparativo: MS Java (Camel) em cluster vs Belial Messenger (Lambda)

## Dados de produção (referência)

- **Fonte:** `Explore-data-2026-03-05 21_56_03.csv`
- **Período da amostra:** 18:51 até 21:51 (3 horas), pontos a cada 10 segundos
- **Registros:** 1.081 linhas de métrica
- **Valores da coluna:** faixa ~39.500 a ~41.900 (métrica por timestamp)

Interpretação possível: volume de disparos/backlog na casa de **dezenas de milhares** no janela observada. Para os números abaixo usamos cenários mensais (baixo, médio, alto) para você encaixar na sua realidade.

---

## Cenários de volume (mensal)

| Cenário | Disparos/mês | Disparos/dia (≈) | Uso típico |
|--------|----------------|-------------------|------------|
| Baixo  | 50.000        | ~1.700            | Poucos eventos, picos esporádicos |
| Médio  | 500.000       | ~16.500           | Operação contínua, vários canais |
| Alto   | 2.000.000     | ~66.500           | Alto volume, campanhas + transacional |

*(Ajuste os números conforme o que o CSV representa na sua operação: total de disparos no período, fila, etc.)*

---

## Hoje: MS Java com Apache Camel (cluster)

### Características assumidas

- Aplicação Java (microserviço) com Apache Camel
- Provável execução em cluster (ex.: 2+ instâncias para HA)
- Escalabilidade limitada a subir mais nós no cluster
- Infraestrutura sempre ligada (servidor/cluster 24×7)

### Prós

- Controle total do ambiente e da stack (Java, Camel).
- Latência previsível quando a fila está sob controle.
- Pode reutilizar integrações e conhecimento já existentes em Camel.
- Sem cold start; processo já em memória.

### Contras

- **Não escala elástico:** pico de disparos exige mais máquinas/nós, muitas vezes subdimensionadas no dia a dia.
- **Custo fixo alto:** servidor(es) e possível load balancer pagos 24×7, mesmo com pouco uso.
- **Operação:** deploy, patches, monitoração de JVM e cluster.
- **Capacidade limitada por instância:** throughput máximo por nó; para crescer, escala vertical ou mais nós.
- **Risco de ponto único:** se o cluster cair, todo o fluxo para até recuperar.

---

## Proposta: Belial Messenger (Lambda + SQS + API Gateway)

### Características

- API (API Gateway) + Lambda receive-message → SQS → Lambda dispatch.
- Escala automática por demanda (Lambda e SQS).
- Pagamento por uso (request, duração, mensagens na fila).
- Sem servidor para gerenciar (Lambda, SQS, MongoDB e SendGrid como serviços).

### Prós

- **Escalabilidade elástica:** picos de disparos são absorvidos pela AWS (mais invocações Lambda, mais mensagens na SQS) sem provisionar servidor novo.
- **Custo variável:** pago pelo que usar; em períodos de pouco uso, custo cai.
- **Menos operação:** não há cluster Java para manter; foco em código, config e monitoração (CloudWatch, MongoDB).
- **Resiliência:** SQS desacopla recebimento do envio; falhas temporárias podem ser retentadas (DLQ opcional).
- **Idempotência e auditoria:** lógica de idempotência e coleções `messages` e `dispatches` no MongoDB.
- **Multi-canal preparado:** mesmo desenho para e-mail, SMS, etc., com credenciais no banco.

### Contras

- **Cold start:** primeira invocação ou nova instância Lambda pode acrescentar ~1–3 s; para API síncrona pode ser perceptível; para consumo da fila impacta menos.
- **Vendor lock-in AWS:** Lambda, SQS, API Gateway; migrar para outro cloud exige adaptação.
- **Limites da AWS:** concorrência de Lambda e throughput de SQS; para volumes muito altos pode ser preciso pedir aumento de cota.
- **Mudança de stack:** de Java/Camel para Node.js e serviços gerenciados; curva de aprendizado e possível migração de rotas Camel.

---

## Estimativa de custos (AWS, região us-east-1)

### Premissas

- **Lambda:** 1 request = 1 disparo (receive-message grava 1 request; dispatch processa 1 mensagem SQS por disparo).
- **Duração média:** receive-message ~500 ms, dispatch ~2 s (template + SendGrid).
- **Memória:** 128 MB para ambas.
- **SQS:** 1 mensagem = 1 disparo (envio + consumo).
- **API Gateway:** 1 request REST = 1 chamada à API (1 request pode gerar N disparos).
- Preços aproximados (consultar calculator AWS para valores atuais).

### Cenário BAIXO (50.000 disparos/mês)

| Recurso        | Cálculo (≈)                    | Custo/mês (USD) |
|----------------|--------------------------------|------------------|
| Lambda receive | 50k × 0,5 s × 128 MB          | ~0,30            |
| Lambda dispatch| 50k × 2 s × 128 MB             | ~1,20            |
| SQS            | 50k envio + 50k consumo        | ~0,01            |
| API Gateway    | 50k requests (1 req = 1 msg)  | ~0,18            |
| **Total AWS**  |                                | **~1,70**        |

*(MongoDB e SendGrid fora da AWS; considerar separado.)*

### Cenário MÉDIO (500.000 disparos/mês)

| Recurso        | Cálculo (≈)                     | Custo/mês (USD) |
|----------------|---------------------------------|------------------|
| Lambda receive | 500k × 0,5 s × 128 MB          | ~3,00            |
| Lambda dispatch| 500k × 2 s × 128 MB            | ~12,00           |
| SQS            | 500k × 2                        | ~0,10            |
| API Gateway    | 500k                            | ~1,75            |
| **Total AWS**  |                                 | **~17**          |

### Cenário ALTO (2.000.000 disparos/mês)

| Recurso        | Cálculo (≈)                      | Custo/mês (USD) |
|----------------|-----------------------------------|------------------|
| Lambda receive | 2M × 0,5 s × 128 MB             | ~12             |
| Lambda dispatch| 2M × 2 s × 128 MB               | ~48             |
| SQS            | 2M × 2                           | ~0,40           |
| API Gateway    | 2M                               | ~7              |
| **Total AWS**  |                                  | **~67**         |

*(Valores arredondados; free tier pode reduzir nos primeiros meses.)*

---

## Comparativo com MS Java em cluster (ordem de grandeza)

### Custo típico do cenário atual (exemplo)

- **2 instâncias** (ex.: t3.medium ou equivalente): ~2 × 30 USD = **60 USD/mês** (só compute).
- Load balancer: **~20 USD/mês**.
- Manutenção, monitoração, backup: estimado **20–40 USD/mês** (tempo de equipe ou ferramentas).
- **Total aproximado:** **100–120 USD/mês** (fixo, mesmo com baixo uso).

### Economia estimada (Lambda vs cluster fixo)

| Cenário  | Disparos/mês | Lambda (≈) | Cluster fixo (≈) | Economia/mês (≈) |
|----------|----------------|------------|-------------------|-------------------|
| Baixo    | 50k           | ~2 USD     | 100–120 USD       | **~98–118 USD**   |
| Médio    | 500k          | ~17 USD    | 100–120 USD       | **~83–103 USD**   |
| Alto     | 2M            | ~67 USD    | 150–200 USD*      | **~83–133 USD**   |

\* No alto volume é provável que o cluster precise de mais nós ou instâncias maiores, aumentando o custo fixo.

### Resumo em valores

- **Até ~500k disparos/mês:** a migração para Lambda tende a **reduzir custo de infra em dezenas a mais de 100 USD/mês** (troca custo fixo por uso).
- **Acima de 1–2M disparos/mês:** Lambda continua competitivo; o cluster precisaria de mais capacidade (custo sobe), enquanto Lambda escala e o custo sobe de forma mais suave.
- **Economia anual (cenário baixo/médio):** na faixa de **~1.000–1.400 USD/ano** só em infraestrutura de compute/gateway, sem contar redução de esforço operacional.

---

## Resumo: prós e contras da migração

| Aspecto           | MS Java (Camel) cluster     | Belial (Lambda)              |
|-------------------|----------------------------|------------------------------|
| Escalabilidade    | Limitada (mais nós)         | Elástica (automática)        |
| Custo             | Fixo alto (24×7)            | Variável, pago por uso       |
| Operação          | Cluster, JVM, deploy        | Menos infra, mais código     |
| Picos de tráfego  | Pode exigir scaling manual | Absorvido pela AWS           |
| Resiliência       | Depende do desenho do cluster | SQS + retry + DLQ         |
| Latência          | Sem cold start             | Cold start possível (1–3 s)  |
| Stack             | Java, Camel                | Node.js, AWS                 |
| Lock-in           | Menor (servidor genérico)  | Maior (AWS)                  |

---

## Recomendações

1. **Usar o CSV para calibrar:** definir se a coluna é “disparos no intervalo”, “backlog” ou “total no período” e estimar disparos/dia e disparos/mês reais.
2. **Rodar um piloto:** manter o MS atual e direcionar uma parte do tráfego (ou um canal) para o Belial; comparar custo e comportamento em produção.
3. **Monitorar cold start:** se a API síncrona for crítica, considerar Provisioned Concurrency na Lambda receive-message ou um mínimo de tráfego contínuo.
4. **MongoDB e SendGrid:** custos de MongoDB (Atlas ou VM) e SendGrid não entram nos valores AWS acima; incluir no comparativo total quando for decidir a migração completa.

Se quiser, posso adaptar as premissas (disparos/mês, duração das Lambdas, número de instâncias do cluster) aos seus números reais e refazer a tabela de custos.
