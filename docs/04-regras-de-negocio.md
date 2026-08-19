# 04 — Regras de negócio

Cada regra tem identificador estável (**RN-xxx**), usado nos critérios de aceite do doc 07 e nos testes.

Convenções globais:
- Datas/horas persistidas em **UTC**, apresentadas no fuso do profissional (por omissão `Europe/Lisbon`).
- Valores monetários em **cêntimos de euro**, inteiros.
- Toda transição de estado de marcação gera registo imutável em `appointment_events`.

---

## 4.1 Contas, identidade e papéis

| ID | Regra |
|---|---|
| RN-001 | Um utilizador é identificado por email **ou** telemóvel; ambos únicos globalmente quando verificados. |
| RN-002 | Autenticação primária por **OTP** de 6 dígitos, válido 10 min, máx. 5 tentativas, reenvio após 60 s. Password é opcional e só para contas profissionais. |
| RN-003 | Uma conta pode acumular papéis: cliente, profissional, staff, admin. Ser profissional não impede reservar como cliente. |
| RN-004 | Um profissional não pode reservar consigo próprio nem avaliar-se. |
| RN-005 | Um perfil profissional pertence a exatamente um utilizador (owner). Pode estar associado a 0..N estabelecimentos. |
| RN-006 | O slug público é único, imutável nos primeiros 30 dias após publicação e alterável no máximo 2 vezes por ano; o slug antigo redireciona (301) durante 12 meses. |
| RN-007 | Slugs reservados (admin, api, app, pro, ajuda, sobre, blog, ...) não podem ser atribuídos. |
| RN-008 | Papéis em estabelecimento: **owner** (total), **manager** (tudo exceto faturação e eliminação), **professional** (só a própria agenda, clientes e serviços), **receptionist** (agenda de toda a equipa, sem relatórios financeiros). |
| RN-009 | Remover um profissional de um estabelecimento não elimina marcações passadas; as futuras entram em revisão obrigatória pelo gestor. |
| RN-010 | Suspender um profissional retira-o da busca e do marketplace de imediato; marcações confirmadas mantêm-se e são sinalizadas ao suporte. |
| RN-011 | Eliminar conta de cliente anonimiza dados pessoais mas preserva marcações concluídas pseudonimizadas (necessidade contabilística/estatística do profissional). Ver doc 09. |

---

## 4.2 Serviços e preços

| ID | Regra |
|---|---|
| RN-020 | Um serviço pertence a um profissional **ou** a um estabelecimento. Se pertencer ao estabelecimento, precisa de pelo menos um profissional habilitado para ser reservável. |
| RN-021 | Duração mínima 5 min, máxima 8 h, em múltiplos de 5. |
| RN-022 | Tipos de preço: **fixed** (valor exato), **from** (exibido como "desde X"), **on_request** (não reservável online, exceto se o profissional permitir com valor a combinar). |
| RN-023 | Serviços on_request reserváveis criam sempre marcação em modo **aprovação**, independentemente da definição global. |
| RN-024 | Cada serviço define as modalidades aceites: at_venue, at_professional_home, at_client_home. Pelo menos uma. |
| RN-025 | Buffers antes/depois definidos por serviço; na ausência, herdam do profissional. Intervalo 0–120 min. |
| RN-026 | A duração **ocupada** na agenda é buffer_before + duration + buffer_after. A duração **exibida** ao cliente é apenas duration. |
| RN-027 | Alterar preço ou duração não altera marcações já criadas — cada marcação guarda snapshot de nome, preço e duração. |
| RN-028 | Em estabelecimento, preço e duração podem ser sobrepostos por profissional. O valor efetivo é o override, se existir. |
| RN-029 | Desativar um serviço remove-o da reserva imediatamente; marcações futuras existentes mantêm-se válidas. |
| RN-030 | Eliminar serviço com marcações futuras é bloqueado — apenas desativar. |
| RN-031 | Taxa de deslocação aplica-se a at_client_home, é somada ao total e exibida em separado antes da confirmação. |

---

## 4.3 Motor de disponibilidade

> Núcleo do produto. Fonte única de verdade, partilhada por agenda e marketplace.

### RN-040 — Condições para um slot ser oferecido

Um instante `t` é oferecido como início possível do serviço `S` com o profissional `P` se **todas** forem verdadeiras:

```text
 1. P ativo (nao suspenso, nao em ferias em t)
 2. S ativo
 3. P habilitado a executar S
 4. modalidade pedida pertence as modalidades de S
 5. [t, t + duration] contido no horario de trabalho de P no local L    (ver RN-056)
 6. [t - buffer_before, t + duration + buffer_after] nao interseta a ocupacao de
    nenhuma marcacao de P em estado bloqueante
 7. nao interseta nenhum bloqueio ou ausencia de P
 8. t >= agora + min_notice_minutes            (antecedencia minima)
 9. t <= agora + max_advance_days              (janela maxima)
10. t alinhado a grelha de slots
11. se modalidade == at_client_home:
       distancia(base de P, morada do cliente) <= raio de deslocacao
       e ha tempo de trajeto suficiente face as marcacoes adjacentes
12. limite diario de atendimentos nao atingido (fase 2)
```

| ID | Regra |
|---|---|
| RN-041 | Estados **bloqueantes** (ocupam agenda): requested, confirmed, in_progress. **Não bloqueantes**: completed, cancelled_*, declined, no_show, expired. |
| RN-042 | requested bloqueia o slot enquanto o profissional decide, evitando overbooking. Ao expirar, o slot é libertado automaticamente. |
| RN-043 | Horário de trabalho definido por (profissional, local, dia da semana), com múltiplos intervalos por dia (ex.: 09:00–13:00 e 14:30–19:00). |
| RN-044 | Exceções por data (feriado, horário especial) prevalecem sobre o horário semanal. |
| RN-045 | Granularidade da grelha configurável (15/30/60 min), por omissão 15. Slots alinhados a partir da hora cheia. |
| RN-046 | Antecedência mínima por omissão 2 h; janela máxima por omissão 90 dias. |
| RN-047 | Disponibilidade **calculada a pedido**, nunca replicada. Cache admissível com TTL <= 60 s e invalidação por evento (marcação criada/alterada/cancelada, bloqueio, horário, serviço). |
| RN-048 | Orçamento de desempenho: um dia de um profissional em **< 150 ms** (p95); pesquisa de 50 profissionais x 7 dias em **< 800 ms** (p95). |
| RN-049 | Em estabelecimento, "qualquer profissional disponível" devolve a união dos slots dos profissionais habilitados; a atribuição concreta ocorre na confirmação (RN-072). |
| RN-050 | Um slot exibido **não é uma reserva**. A disponibilidade é reavaliada e travada no momento da submissão (RN-070). |

### "Disponível agora"

| ID | Regra |
|---|---|
| RN-051 | O profissional ativa uma janela available_now com duração à escolha (1–6 h, por omissão 3 h) e término automático. |
| RN-052 | A ativação **não cria** disponibilidade: apenas destaca a que já existe por RN-040. Sem slot livre, a ativação é rejeitada com explicação. |
| RN-053 | Enquanto ativa, o profissional recebe boost no ranking para pesquisas com filtro "agora" ou "hoje" dentro do seu raio. |
| RN-054 | A janela termina ao ser preenchida (se configurado) ou ao expirar. |
| RN-055 | Limite de ativações por plano (Free 2/semana; Pro e Business ilimitado) para não desvalorizar o sinal. |

### Buffers e fronteiras do horário de trabalho

| ID | Regra |
|---|---|
| RN-056 | O **intervalo de serviço** (o que o cliente vê) tem de estar contido no horário de trabalho. O **intervalo de ocupação** (serviço + buffers) pode transbordar as fronteiras do horário, mas nunca pode sobrepor-se à ocupação de outra marcação ou bloqueio. O buffer é tempo de preparação e limpeza do próprio profissional; exigir que caiba dentro do horário impediria a primeira marcação do dia de começar à hora de abertura. A definição `buffers_within_working_hours` (por omissão `false`) permite o comportamento estrito e não é exposta no MVP. Detalhe em [12](12-motor-de-disponibilidade.md#124-buffers-e-fronteiras-do-horário-de-trabalho). |
| RN-057 | Marcações criadas manualmente pelo profissional fora do horário de trabalho são válidas e continuam a bloquear a agenda. O horário de trabalho restringe o que é **oferecido**, não o que pode **existir**. |
| RN-058 | Reduzir o horário de trabalho não cancela marcações já existentes fora do novo horário; o profissional é avisado com a lista de conflitos e decide caso a caso. |

---

## 4.4 Reserva e ciclo de vida

### RN-060 — Máquina de estados

```text
   modo aprovacao          modo automatico
         |                        |
         v                        v
   +-----------+            +-----------+
   | requested |----aceitar->| confirmed |<---- remarcacao cria nova
   +-----------+            +-----------+
     |       |                | |     |
 recusar   expirar       iniciar |     cancelar
     |       |                |  |        |
     v       v                |  |        v
 declined  expired            |  |   cancelled_by_client
                              |  |   cancelled_by_professional
                              v  |
                     +-------------+
                     | in_progress |
                     +-------------+
                        |        |
                   concluir   nao compareceu
                        |        |
                        v        v
                  +-----------+ +---------+
                  | completed | | no_show |
                  +-----------+ +---------+
                        |
                        v
                elegivel para avaliacao
```

| ID | Regra |
|---|---|
| RN-061 | Só entram no marketplace perfis com score de completude >= 70 (RN-110), pelo menos 1 serviço ativo e horário definido. Abaixo disso o perfil existe e é reservável por link direto, mas não é listado. |
| RN-062 | Estado inicial: confirmed em modo automático; requested em modo aprovação. Definido globalmente e sobreponível por serviço. |
| RN-063 | Pedidos em requested expiram no menor entre 24 h e o momento em que faltam min_notice_minutes para o início. Ao expirar, o slot é libertado. |
| RN-064 | O profissional tem de conseguir aceitar/recusar em **um toque** a partir da notificação. |
| RN-065 | Recusar exige motivo (lista + campo livre); o motivo segue para o cliente junto de alternativas sugeridas. |
| RN-066 | A marcação guarda snapshot imutável de: nome do serviço, duração, preço, taxa de deslocação, política de cancelamento e morada. |
| RN-067 | Toda marcação tem código público curto (ex.: PRI-7K3QX) para suporte. |
| RN-068 | Clientes não criam marcações no passado. O profissional pode registar retroativamente até 90 dias, já em estado completed. |

### Atomicidade e concorrência

| ID | Regra |
|---|---|
| RN-070 | A criação é atómica: numa transação, revalida RN-040 e insere com restrição de exclusão que impede sobreposição de intervalos do mesmo profissional em estados bloqueantes. Colisão devolve SLOT_TAKEN e o cliente vê os slots atualizados sem perder contexto. |
| RN-071 | Nunca confiar na disponibilidade que o cliente viu; a verdade é a validação no commit. |
| RN-072 | Em "qualquer profissional disponível", a atribuição segue: (1) profissional com histórico com o cliente; (2) menor ocupação no dia; (3) menor fragmentação da agenda; (4) desempate aleatório estável. |
| RN-073 | Um cliente não pode ter duas marcações sobrepostas com o mesmo profissional. Sobreposição entre profissionais diferentes gera aviso, não bloqueio. |
| RN-074 | Anti-abuso: máx. 5 marcações ativas por cliente por profissional e 20 no total; clientes com 3 no-shows nos últimos 90 dias passam a exigir sempre aprovação. |

### Cancelamento e remarcação

| ID | Regra |
|---|---|
| RN-080 | Política de cancelamento definida pelo profissional: janela livre em horas (por omissão 12 h) e texto opcional. Exibida antes da confirmação e guardada no snapshot. |
| RN-081 | Dentro da janela, o cliente cancela livremente. Fora dela o cancelamento continua possível (não há retenção de valor no MVP), mas é registado como **cancelamento tardio** e conta nas estatísticas do cliente. |
| RN-082 | Remarcar = cancelar + criar, atomicamente e com ligação rescheduled_from. Se o novo slot falhar, a marcação original mantém-se intacta. |
| RN-083 | Máximo de 2 remarcações por marcação; depois, cancelar e criar nova. |
| RN-084 | Cancelamento pelo profissional exige motivo, notifica de imediato e sugere alternativas (mesmo profissional ou semelhantes). |
| RN-085 | Cancelamentos do profissional com menos de 24 h de antecedência entram no indicador de fiabilidade e afetam o ranking (RN-120). |
| RN-086 | no_show só pode ser marcado pelo profissional entre 15 min após o início e 48 h depois. Contestável pelo cliente durante 7 dias. |
| RN-087 | Marcações confirmed/in_progress cuja hora de fim passou há mais de 24 h sem ação passam a completed automaticamente, com aviso prévio ao profissional. |

---

## 4.5 Atribuição de origem

> Base técnica do modelo de comissão justo (doc 01, §1.6). Definir mal aqui compromete o negócio.

| ID | Regra |
|---|---|
| RN-090 | Toda marcação regista `source`: **marketplace** (descoberta por busca/categoria/listagem interna), **direct_link** (chegou pela página pública via link externo, QR ou acesso direto), **manual** (criada pelo profissional), **repeat** (a partir de histórico, favoritos ou "agendar novamente"). |
| RN-091 | A origem é determinada pelo servidor a partir do referrer, de parâmetros de campanha e da sessão de navegação — nunca por dado enviado pelo cliente. |
| RN-092 | Existe um registo de **primeiro contacto** por par (cliente, profissional), com a origem e a data desse primeiro contacto. É imutável. |
| RN-093 | Se o cliente descobriu o profissional pelo marketplace mas reservou depois pelo link direto **dentro de 30 dias**, a marcação é atribuída ao **marketplace** (janela de atribuição). |
| RN-094 | Se o profissional já tinha o cliente na sua base antes do primeiro contacto no marketplace, a origem é **direct_link** — o cliente é reconhecidamente dele. Prova por correspondência de telemóvel/email no registo de clientes. |
| RN-095 | Só a **primeira** marcação de um par (cliente, profissional) com origem marketplace é comissionável. As seguintes são 0%, mesmo se voltarem a passar pelo marketplace. |
| RN-096 | A origem é visível ao profissional em cada marcação e agregada no dashboard, com explicação do critério. |

---

## 4.6 Avaliações

| ID | Regra |
|---|---|
| RN-100 | Só pode avaliar quem tem marcação em estado **completed**. Uma avaliação por marcação. |
| RN-101 | Janela para avaliar: de 1 h após a conclusão até 30 dias depois. |
| RN-102 | Critérios pontuados de 1 a 5: qualidade, atendimento, pontualidade, ambiente (só at_venue), resultado. A nota exibida é a média das médias. |
| RN-103 | Comentário opcional, 0–1000 caracteres, sujeito a moderação automática + revisão manual em caso de sinalização. |
| RN-104 | O profissional pode responder publicamente uma vez por avaliação. Não pode eliminar avaliações. |
| RN-105 | A nota agregada só é exibida a partir de **3 avaliações**; abaixo disso mostra-se "novo" com o número de atendimentos concluídos. |
| RN-106 | Avaliação denunciada e confirmada como abusiva é ocultada e removida da média, com registo de auditoria. |
| RN-107 | Avaliações têm peso decrescente com a idade no cálculo do ranking (não na média exibida). |
| RN-108 | no_show não gera direito a avaliação por nenhuma das partes. |

---

## 4.7 Completude de perfil e elegibilidade

### RN-110 — Score de completude (0–100)

| Item | Pontos |
|---|---|
| Foto de perfil | 10 |
| Bio com >= 80 caracteres | 10 |
| Pelo menos 1 categoria e 1 especialidade | 10 |
| Pelo menos 3 serviços ativos com preço e duração | 20 |
| Horário de trabalho definido em >= 3 dias | 20 |
| Localização válida e geocodificada | 10 |
| Pelo menos 3 itens de portfólio | 15 |
| Políticas de cancelamento definidas | 5 |

| ID | Regra |
|---|---|
| RN-111 | Score >= 70 é condição para listagem no marketplace (RN-061). |
| RN-112 | O painel mostra sempre o que falta para atingir o próximo patamar, com ação direta. |
| RN-113 | Perfil sem qualquer marcação nem sessão nos últimos 60 dias é marcado como **dormente** e despriorizado no ranking; aos 90 dias sai da listagem até reativar. Esta regra protege a promessa de disponibilidade real. |

---

## 4.8 Ranking do marketplace

### RN-120 — Fatores

```text
score =  w1 * compatibilidade_com_a_busca      (servico, categoria, especialidade)
       + w2 * proximidade                       (decaimento por distancia)
       + w3 * disponibilidade                   (existe slot no periodo pedido; quao cedo)
       + w4 * qualidade                          (nota media ponderada por volume e recencia)
       + w5 * fiabilidade                        (taxa de confirmacao, cancelamentos do profissional, no-shows)
       + w6 * responsividade                     (tempo mediano de resposta a pedidos)
       + w7 * completude_do_perfil
       + w8 * recorrencia                        (clientes que voltam)
       - p1 * penalizacao_dormencia
       + b1 * boost_disponivel_agora             (so em buscas "agora"/"hoje")
```

| ID | Regra |
|---|---|
| RN-121 | Os pesos são configuráveis em backoffice, versionados e auditáveis. Alterações registam autor e data. |
| RN-122 | Sem slot disponível no período pedido, o profissional não aparece nos resultados filtrados por disponibilidade — aparece apenas em listagens sem filtro temporal, com indicação do próximo horário livre. |
| RN-123 | Resultados patrocinados (fase 3) são limitados a 1 em cada 5 posições e sempre rotulados como "Patrocinado". |
| RN-124 | O ranking nunca é influenciado por pagamento fora do slot patrocinado explícito. |
| RN-125 | Profissionais novos recebem exposição inicial protegida durante 30 dias (mitigação de arranque frio), limitada a uma fração das impressões. |

---

## 4.9 Notificações

| ID | Regra |
|---|---|
| RN-130 | Eventos que notificam o **cliente**: pedido enviado, marcação confirmada, pedido recusado, pedido expirado, lembrete 24 h, lembrete 2 h, remarcação, cancelamento pelo profissional, convite de avaliação. |
| RN-131 | Eventos que notificam o **profissional**: novo pedido, nova marcação automática, cancelamento pelo cliente, remarcação, lembrete do dia seguinte (resumo), nova avaliação, pedido prestes a expirar. |
| RN-132 | Canais no MVP: email + in-app. Fase 2: push e SMS. Fase 2/3: WhatsApp Business. |
| RN-133 | Notificações transacionais não são desativáveis; as de marketing exigem consentimento explícito e opt-out em cada mensagem. |
| RN-134 | Lembretes não são enviados entre as 22:00 e as 08:00; são adiados para as 08:00, exceto se o atendimento for antes disso. |
| RN-135 | Toda notificação enviada é registada (destinatário, canal, template, estado de entrega) para suporte e auditoria. |

---

## 4.10 Atendimento ao domicílio

| ID | Regra |
|---|---|
| RN-140 | O profissional define raio máximo (km), lista de concelhos servidos, taxa de deslocação e antecedência mínima específica. |
| RN-141 | A morada do cliente é validada e geocodificada antes da confirmação; fora do raio, a reserva é bloqueada com explicação. |
| RN-142 | A morada completa só é revelada ao profissional após a marcação ficar confirmed. Antes disso, mostra-se apenas a zona/código postal. |
| RN-143 | Tempo de trajeto (fase 2) é reservado na agenda como buffer adicional entre atendimentos em moradas diferentes. |
| RN-144 | O cliente pode cancelar por morada incorreta sem penalização até 2 h após a criação da marcação. |
