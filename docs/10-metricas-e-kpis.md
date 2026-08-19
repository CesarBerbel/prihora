# 10 — Métricas e KPIs

## 10.1 North star

> **Marcações concluídas por profissional ativo por semana.**

Escolhida porque só sobe se as três coisas que importam acontecerem em conjunto: o profissional mantém a
agenda, os clientes reservam, e o atendimento acontece de facto. Métricas mais fáceis (registos,
downloads, perfis criados) sobem sem que nada de valor tenha acontecido.

**Definição operacional**

```text
NSM = marcacoes com status "completed" na semana
      -------------------------------------------
      profissionais ativos na semana

profissional ativo = tem pelo menos 1 servico ativo, horario definido
                     e pelo menos 1 sessao ou 1 marcacao nos ultimos 14 dias
```

Metas indicativas: 5 no fim do marco 2 · 12 no fim do marco 3 · 20 no fim do primeiro ano.

---

## 10.2 Métricas por camada

### Aquisição de oferta

| Métrica | Definição | Alvo inicial |
|---|---|---|
| Profissionais registados / semana | | — |
| Taxa de conclusão do onboarding | concluíram / iniciaram | > 65% |
| Tempo mediano de onboarding | do passo 1 ao "publicar" | < 8 min |
| Time-to-first-value | do registo à 1.ª marcação (qualquer origem) | < 48 h |
| % que atinge completude 70 | | > 70% em 14 dias |

### Ativação e retenção da oferta

| Métrica | Definição | Alvo |
|---|---|---|
| Profissionais ativos semanais | ver definição acima | — |
| Retenção às 4 / 12 semanas | ainda ativos | > 60% / > 45% |
| **Manutenção da agenda** | % de profissionais com >= 1 alteração de agenda nos últimos 7 dias | **> 80%** |
| **Precisão dos slots** | 1 − (reservas que falham por conflito ÷ total de tentativas) | **> 98%** |
| Taxa de dormência | perfis dormentes ÷ perfis publicados | < 15% |

> As duas métricas a negrito são as mais importantes do produto inteiro. Se descerem, o marketplace
> está a mentir aos clientes e nada mais importa.

### Procura

| Métrica | Definição | Alvo |
|---|---|---|
| Buscas / semana | | — |
| **Taxa de busca sem resultados** | buscas com 0 resultados ÷ total | **< 10%** |
| Busca → visualização de perfil | | > 40% |
| Perfil → início de reserva | | > 25% |
| Início → marcação criada | | > 60% |
| **Conversão global da busca** | busca → marcação | **> 6%** |
| Tempo até reservar | mediana | < 3 min |

### Qualidade da marcação

| Métrica | Alvo |
|---|---|
| Taxa de confirmação (aprovação aceite ÷ pedidos) | > 85% |
| Tempo mediano de resposta a pedidos | < 2 h |
| Taxa de expiração de pedidos | < 5% |
| Taxa de cancelamento pelo cliente | < 12% |
| Taxa de cancelamento pelo profissional | < 3% |
| Taxa de no-show | < 5% |
| Taxa de conclusão (completed ÷ confirmed) | > 90% |
| Taxa de avaliação (avaliadas ÷ concluídas) | > 30% |

### Efeito de rede e monetização

| Métrica | Definição | Porquê importa |
|---|---|---|
| Mistura de origens | % marketplace / link direto / manual | Mede se o marketplace já está a criar valor |
| **Marcações incrementais** | marcações marketplace com cliente novo para aquele profissional | Base da comissão; é a única prova de valor de aquisição |
| Repetição pós-marketplace | % de clientes marketplace que voltam ao mesmo profissional | Mede a qualidade do match |
| Conversão Free → Pro | | Saúde do modelo SaaS |
| Churn de assinatura mensal | | < 5% |
| Densidade por zona | profissionais ativos por cidade/bairro | Gate de abertura do marketplace |
| Cobertura de procura | % de buscas com >= 5 resultados | Saúde do marketplace |

---

## 10.3 Funil instrumentado

```text
CLIENTE
  visita  -> busca  -> resultados  -> perfil  -> inicia reserva
       -> escolhe slot  -> identifica-se  -> confirma  -> comparece  -> avalia

PROFISSIONAL
  registo -> onboarding iniciado -> servicos -> horarios -> publicado
       -> link partilhado -> 1a marcacao -> 10a marcacao -> ativo 4 semanas
```

Cada seta é um evento medido, com taxa de queda visível num painel semanal.

## 10.4 Eventos de analytics

Convenção: `objeto_acao`, snake_case, com propriedades explícitas. Nenhum evento contém dados pessoais
diretos — apenas identificadores opacos.

| ID | Evento | Propriedades principais |
|---|---|---|
| EVT-001 | `search_performed` | categoria, texto?, quando, lat/lng arredondados, filtros, nº resultados |
| EVT-002 | `search_no_results` | categoria, zona, quando, filtros |
| EVT-003 | `search_result_clicked` | posição, professional_id, tinha_slots |
| EVT-004 | `profile_viewed` | professional_id, origem (search/direct/qr/social), tem_portfolio |
| EVT-005 | `booking_started` | professional_id, service_id, origem |
| EVT-006 | `slot_selected` | antecedência em horas, período do dia |
| EVT-007 | `auth_required_shown` | passo do funil |
| EVT-008 | `booking_submitted` | modo (auto/aprovação), modalidade, valor |
| EVT-009 | `booking_failed` | motivo (slot_taken, out_of_radius, validation) |
| EVT-010 | `booking_created` | appointment_id, source, is_first_with_professional |
| EVT-011 | `booking_approved` / `booking_declined` | tempo até resposta, motivo |
| EVT-012 | `booking_expired` | tempo desde o pedido |
| EVT-013 | `booking_cancelled` | por quem, antecedência, dentro/fora da política |
| EVT-014 | `booking_rescheduled` | por quem, nº de remarcações |
| EVT-015 | `booking_completed` | duração real vs. prevista |
| EVT-016 | `no_show_marked` | antecedência do último contacto |
| EVT-017 | `review_submitted` | nota média, tem comentário |
| EVT-018 | `pro_onboarding_step` | passo, concluído, tempo no passo |
| EVT-019 | `pro_published` | score de completude, nº serviços |
| EVT-020 | `pro_link_shared` | canal (qr, copiar, stories) |
| EVT-021 | `availability_changed` | tipo (horário, bloqueio, férias) |
| EVT-022 | `available_now_activated` | duração, slots livres no momento |
| EVT-023 | `manual_booking_created` | cliente novo ou existente |
| EVT-024 | `plan_upgraded` / `plan_cancelled` | de, para, motivo |

## 10.5 Painéis

| Painel | Público | Frequência |
|---|---|---|
| Saúde do marketplace (densidade, cobertura, buscas sem resultado por zona) | Produto e operações | Diário |
| Funil de reserva | Produto | Diário |
| Qualidade da agenda (manutenção, precisão dos slots, conflitos) | Engenharia e produto | Diário, com alertas |
| Aquisição e retenção de oferta | Crescimento | Semanal |
| Monetização (planos, churn, marcações incrementais) | Direção | Mensal |
| Operacional (latência, erros, jobs) | Engenharia | Contínuo, com alertas |

## 10.6 Contra-métricas

Métricas que devem ser vigiadas justamente porque otimizar as principais pode degradá-las:

| Se otimizarmos... | Vigiar |
|---|---|
| Volume de marcações | Taxa de no-show e de cancelamento tardio |
| Velocidade do onboarding | % de perfis publicados com informação insuficiente |
| Exposição no marketplace | Precisão dos slots (perfis expostos sem agenda real) |
| Conversão de reserva | Satisfação pós-atendimento e taxa de repetição |
| Adoção de "Disponível agora" | Frequência de ativações sem slot livre (sinal de abuso) |
