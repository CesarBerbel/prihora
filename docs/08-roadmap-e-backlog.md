# 08 — Roadmap e backlog

Estimativas em **pontos relativos** (1 = meio dia de uma pessoa experiente; 13 = épico a partir).
Não são compromissos de calendário — servem para sequenciar e detetar desequilíbrios.

---

## 8.1 Princípio de sequenciamento

> Construir de dentro para fora: **motor de disponibilidade → agenda → perfil público → link direto → marketplace**.

O marketplace é a última coisa a ser construída e a primeira a ser prometida. Invertê-lo produz um
diretório com dados falsos — exatamente o produto que se quer evitar. Cada fase entrega valor sozinha:

| Fase | Entrega valor mesmo se nada mais existir? |
|---|---|
| Agenda | Sim — substitui o caderno |
| Perfil público + link | Sim — substitui o "manda DM para marcar" |
| Marketplace | Só com densidade de oferta |

---

## 8.2 Épicos

| ID | Épico | Pontos | Fase |
|---|---|---|---|
| E-00 | Fundações (auth, infra, CI, observabilidade, design system) | 40 | MVP |
| E-01 | Motor de disponibilidade | 34 | MVP |
| E-02 | Serviços e catálogo | 21 | MVP |
| E-03 | Horários, bloqueios e ausências | 21 | MVP |
| E-04 | Agenda do profissional | 34 | MVP |
| E-05 | Reserva e ciclo de vida da marcação | 34 | MVP |
| E-06 | Perfil público e link direto | 21 | MVP |
| E-07 | Portfólio e media | 13 | MVP |
| E-08 | Clientes (CRM leve) | 13 | MVP |
| E-09 | Marketplace: busca, filtros, ranking v1 | 34 | MVP |
| E-10 | Avaliações verificadas | 13 | MVP |
| E-11 | Notificações (email + in-app) | 21 | MVP |
| E-12 | Dashboard e relatórios v1 | 13 | MVP |
| E-13 | Backoffice v1 | 21 | MVP |
| E-14 | Onboarding do profissional | 21 | MVP |
| E-15 | RGPD: consentimentos, exportação, eliminação | 13 | MVP |
| E-16 | Estabelecimentos e equipas | 34 | Fase 2 |
| E-17 | Disponível agora | 8 | MVP |
| E-18 | Atendimento ao domicílio | 13 | MVP |
| E-19 | Assinaturas e planos | 21 | Fase 2 |
| E-20 | Push, SMS e WhatsApp | 21 | Fase 2 |
| E-21 | Sincronização com calendários externos | 13 | Fase 2 |
| E-22 | Comissão de aquisição | 21 | Fase 3 |
| E-23 | Pagamentos in-app e sinal | 34 | Fase 3 |
| E-24 | Ranking avançado e personalização | 21 | Fase 3 |

**Total MVP: ~380 pontos.** Com equipa de 3–4 pessoas, ordem de grandeza de **5 a 7 meses** até um MVP
sólido, ou **3 a 4 meses** para o corte mínimo descrito em 8.4.

---

## 8.3 Sequenciamento por marcos

### Marco 0 — Fundações (semanas 1–3) · `E-00`

- Repositório, ambientes, CI/CD, migrações, observabilidade (logs, traces, alertas).
- Autenticação por OTP, sessões, papéis e permissões.
- Design system mínimo: tipografia, cores, botões, campos, cartões, estados vazios e de erro.
- **Critério de saída:** um utilizador entra por OTP e vê um painel vazio.

### Marco 1 — O profissional consegue trabalhar (semanas 4–9) · `E-02` `E-03` `E-01` `E-04` `E-08`

- Serviços com preço, duração, buffers e modalidades.
- Horários semanais, exceções, bloqueios e férias.
- **Motor de disponibilidade** com testes exaustivos de sobreposição, fusos e mudanças de hora.
- Agenda dia/semana/mês, marcação manual, estados, base de clientes.
- **Critério de saída:** a Ana consegue largar o caderno. Primeiro momento em que o produto é usável
  a sério — e o primeiro grupo de teste real.

### Marco 2 — O profissional recebe reservas (semanas 10–15) · `E-06` `E-14` `E-05` `E-07` `E-11` `E-15`

- Perfil público com serviços, portfólio, disponibilidade e políticas.
- Onboarding completo com kit de partilha.
- Reserva ponta a ponta: automática e por aprovação, cancelamento, remarcação, expiração.
- Notificações por email e in-app; jobs de lembrete e expiração.
- RGPD: consentimentos, exportação, eliminação.
- **Critério de saída:** um cliente reserva pelo link do Instagram sem falar com ninguém.
  **Momento de lançamento comercial** (venda do SaaS, ainda sem marketplace).

### Marco 3 — O marketplace abre (semanas 16–22) · `E-09` `E-10` `E-12` `E-13` `E-17` `E-18`

- Busca por intenção, filtros, ordenação, geolocalização, ranking v1.
- Avaliações verificadas.
- Dashboard e relatórios v1; backoffice v1; "Disponível agora"; atendimento ao domicílio.
- **Gate de abertura por zona:** >= 40 profissionais ativos com agenda mantida **e** >= 60% dos slots
  da semana modelados. Sem isto, o marketplace fica desligado por zona (feature flag).
- **Critério de saída:** um cliente que não conhece ninguém encontra e reserva.

### Marco 4 — Monetização e escala (mês 6+)

`E-16` `E-19` `E-20` `E-21`, depois `E-22` `E-23` `E-24`.

---

## 8.4 Corte mínimo (se for preciso encurtar)

**Manter obrigatoriamente**

- Motor de disponibilidade correto e atómico (E-01, E-05) — é o produto.
- Serviços, horários, bloqueios (E-02, E-03).
- Agenda com marcação manual (E-04).
- Perfil público + link direto + reserva (E-06).
- Notificações transacionais por email (E-11 parcial).
- Onboarding (E-14) e RGPD mínimo (E-15).

**Adiável sem perda estrutural**

| Item | Porquê é adiável |
|---|---|
| Marketplace e busca (E-09) | O link direto entrega valor sozinho; o marketplace precisa de densidade inexistente ainda |
| Avaliações (E-10) | Sem volume de atendimentos não há avaliações significativas |
| Relatórios (E-12) | O dashboard "hoje" chega no início |
| Estabelecimentos (E-16) | O alvo inicial é o independente |
| Disponível agora (E-17) | Depende de haver procura no marketplace |
| Portfólio (E-07) | Pode arrancar com 3 fotos simples sem metadados |

**Nunca cortar, mesmo sob pressão:** a atomicidade da reserva (RN-070) e a expiração de pedidos (RN-063).
Uma dupla marcação ou um slot preso destroem uma confiança que nenhuma funcionalidade posterior recupera.

---

## 8.5 Backlog priorizado do MVP

| Prio | História | Épico | Pontos |
|---|---|---|---|
| P0 | US-001 Entrar por OTP | E-00 | 5 |
| P0 | US-050 Criar serviço | E-02 | 5 |
| P0 | US-051 Definir horário | E-03 | 5 |
| P0 | US-052 Bloquear horário | E-03 | 3 |
| P0 | US-053 Antecedência mínima | E-01 | 2 |
| P0 | Motor de disponibilidade (cálculo de slots) | E-01 | 13 |
| P0 | Restrição anti-sobreposição + reserva atómica | E-05 | 8 |
| P0 | US-060 Agenda do dia | E-04 | 8 |
| P0 | US-061 Marcação manual | E-04 | 5 |
| P0 | US-063 Estados do atendimento | E-04 | 3 |
| P0 | US-070 Ficha de cliente | E-08 | 5 |
| P0 | US-040 Onboarding | E-14 | 13 |
| P0 | US-041 Gerir link público | E-06 | 3 |
| P0 | US-020 Perfil público | E-06 | 8 |
| P0 | US-021 Reserva automática | E-05 | 8 |
| P0 | US-022 Reserva com aprovação | E-05 | 8 |
| P0 | US-062 Aprovar/recusar | E-05 | 3 |
| P0 | US-030 Cancelar | E-05 | 3 |
| P0 | US-031 Remarcar | E-05 | 5 |
| P0 | US-100 Lembretes e transacionais | E-11 | 8 |
| P0 | Jobs: expiração, auto-conclusão, convite de avaliação | E-11 | 5 |
| P0 | US-110 RGPD exportar/eliminar | E-15 | 8 |
| P0 | US-090 Moderação | E-13 | 5 |
| P0 | US-092 Suspender profissional | E-13 | 3 |
| P1 | US-010 Busca por intenção | E-09 | 13 |
| P1 | US-011 Filtros e ordenação | E-09 | 8 |
| P1 | US-012 Filtro por modalidade | E-09 | 3 |
| P1 | US-042 Score de completude | E-06 | 5 |
| P1 | US-071 Portfólio | E-07 | 8 |
| P1 | US-072 Avaliações | E-10 | 8 |
| P1 | US-023 Ao domicílio | E-18 | 8 |
| P1 | US-054 Disponível agora | E-17 | 5 |
| P1 | US-032 Repetir serviço | E-05 | 3 |
| P1 | Dashboard hoje/semana/origem | E-12 | 8 |
| P1 | US-091 Procura sem oferta | E-13 | 5 |
| P2 | US-024 Qualquer profissional | E-16 | 8 |
| P2 | US-080 Equipa e permissões | E-16 | 13 |
| P2 | US-002 Papéis acumulados | E-00 | 3 |

---

## 8.6 Riscos de sequenciamento

| Risco | Sinal de alerta | Ação |
|---|---|---|
| Construir o marketplace cedo demais | Buscas com 3 resultados e slots desatualizados | Manter o gate de densidade por zona |
| Motor de disponibilidade subestimado | Bugs de fuso, sobreposição, buffers | Bateria de testes de propriedade desde o Marco 1 |
| Onboarding demasiado longo | Taxa de conclusão < 60% | Cortar passos, pré-preencher mais, permitir saltar tudo exceto serviços e horários |
| Profissionais que não mantêm a agenda | Slots publicados que não existem | RN-113 (dormência) + medição de precisão dos slots |
| Dispersão geográfica na aquisição | Muitas cidades, nenhuma com densidade | Limitar aquisição a 1–2 cidades até ao gate |
