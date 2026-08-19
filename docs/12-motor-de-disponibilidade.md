# 12 — Motor de disponibilidade (especificação técnica)

> Este é o componente sobre o qual assenta a promessa central do produto. Se estiver errado, tudo o
> resto é irrelevante: o marketplace mostra horários que não existem e a confiança perde-se de forma
> irrecuperável. Deve ser construído primeiro, isolado, e ser o módulo com maior cobertura de testes.

Referências: regras [RN-040 a RN-056](04-regras-de-negocio.md), entidades do [doc 05](05-modelo-de-dados.md),
decisão [AD-01](11-decisoes-e-riscos.md).

---

## 12.1 Responsabilidades

O motor tem **quatro** operações públicas e nada mais. Toda a lógica de disponibilidade do sistema passa
por aqui — agenda, perfil público, marketplace e API são consumidores, nunca reimplementadores.

| Operação | Uso | Alvo p95 |
|---|---|---|
| `getSlots(prof, service, range, mode, ctx)` | Perfil público, seleção de hora, agenda | 150 ms (1 dia) / 400 ms (30 dias) |
| `getFreeIntervals(prof, range)` | Agenda do profissional, encaixes, validação de bloqueios | 100 ms |
| `checkSlot(prof, service, start, mode, ctx)` | Revalidação antes de reservar; **é a autoridade final** | 30 ms |
| `hasAvailability(profs[], service?, range, ctx)` | Filtro e ranking do marketplace | 800 ms (50 profs x 7 dias) |

**Invariante de consistência:** para qualquer `t` devolvido por `getSlots`, uma chamada imediata a
`checkSlot(t)` sem alterações de estado entre ambas tem de devolver `true`. Qualquer divergência é um bug
de severidade máxima.

## 12.2 Contrato

### Entrada

```text
professional_id   uuid
service_id        uuid
range             { from: date, to: date }   // datas civis no fuso do profissional
mode              at_venue | at_professional_home | at_client_home
ctx               {
                    now: timestamptz,        // injetado, nunca lido do relogio dentro do motor
                    client_geo?: Point,      // obrigatorio em at_client_home
                    client_user_id?: uuid,   // para regras anti-abuso e historico
                    ignore_appointment_id?: uuid  // usado em remarcacao
                  }
```

`now` injetado é deliberado: torna o motor puro e testável, e permite reproduzir qualquer caso de suporte.
`ignore_appointment_id` permite remarcar sem que a própria marcação bloqueie o novo slot.

### Saída

```text
{
  timezone: "Europe/Lisbon",
  service: { duration_min, buffer_before_min, buffer_after_min, price_cents, travel_fee_cents? },
  days: [
    {
      date: "2026-08-20",
      slots: [
        { start: "2026-08-20T13:00:00Z", local: "14:00", occupancy: {from, to} }
      ],
      closed_reason?: "no_working_hours" | "time_off" | "exception" | "fully_booked" | "past"
    }
  ]
}
```

`closed_reason` não é decoração: alimenta os estados vazios do doc 06 (dizer *porquê* não há horário
converte muito melhor do que uma lista vazia) e é essencial para depurar reclamações de profissionais.

---

## 12.3 Modelo de intervalos

Toda a lógica reduz-se a **álgebra de intervalos semiabertos** `[início, fim)` em UTC. Semiabertos porque
elimina de raiz a classe de bugs em que uma marcação das 10:00–11:00 e outra das 11:00–12:00 se
consideram sobrepostas.

```text
Operacoes necessarias (implementar uma vez, testar exaustivamente):

  merge(intervals)          -> uniao normalizada, ordenada, sem sobreposicoes
  subtract(base, holes)     -> base menos holes
  intersect(a, b)           -> intersecao de duas listas
  contains(interval, sub)   -> sub esta contido em interval
  overlaps(a, b)            -> a.from < b.to AND b.from < a.to
```

Estas cinco funções são o núcleo. Devem ser puras, sem dependência de fuso, base de dados ou relógio,
e cobertas por testes de propriedade antes de qualquer outra coisa ser escrita.

### Dois intervalos por marcação

Cada marcação tem **dois** intervalos distintos, e confundi-los é o erro mais provável do projeto:

| Intervalo | Campos | Significado |
|---|---|---|
| **Serviço** | `starts_at` / `ends_at` | O que o cliente vê e para o que se apresenta. Tem de caber no horário de trabalho. |
| **Ocupação** | `blocked_starts_at` / `blocked_ends_at` | Serviço + buffers. É o que bloqueia a agenda e o que a restrição de exclusão da base de dados verifica. |

```text
       buffer_before        servico (duracao)        buffer_after
   |<------ 10min ------>|<------ 60min ------>|<----- 10min ----->|
   |                     |                     |                   |
13:50                 14:00                 15:00               15:10
   |                     |                     |                   |
   +---------------------- OCUPACAO (80 min) ----------------------+
                         +---- SERVICO (60) ---+
                          exibido: "14:00, 60 min"
```

## 12.4 Buffers e fronteiras do horário de trabalho

Regra adotada (refina [RN-040](04-regras-de-negocio.md), condição 5):

> O **intervalo de serviço** tem de estar contido no horário de trabalho.
> O **intervalo de ocupação** pode transbordar as fronteiras do horário de trabalho, mas nunca pode
> sobrepor-se à ocupação de outra marcação ou bloqueio.

Justificação: o buffer é tempo de preparação e limpeza do próprio profissional. Exigir que caiba dentro
do horário impediria a primeira marcação do dia de começar à hora de abertura — comportamento que os
profissionais leem imediatamente como bug.

```text
Horario: 09:00-13:00.  Servico 60min, buffer_before 10, buffer_after 10.

  ACEITE   09:00  servico 09:00-10:00, ocupacao 08:50-10:10
                  (a ocupacao transborda 10 min antes da abertura: permitido)
  ACEITE   12:00  servico 12:00-13:00, ocupacao 11:50-13:10
  RECUSADO 12:30  servico 12:30-13:30 -> sai do horario de trabalho
```

Existe a definição `buffers_within_working_hours` (por omissão `false`) para profissionais que queiram o
comportamento estrito. Não expor no MVP; deixar o campo no modelo.

---

## 12.5 Algoritmo de `getSlots`

```text
ENTRADA: prof P, servico S, intervalo de datas D, modalidade M, contexto ctx

FASE 0 — Precondicoes (falha rapida, sem tocar em calendarios)
  0.1  P existe e status em {active}                          senao -> PROFESSIONAL_UNAVAILABLE
  0.2  S existe e S.active                                    senao -> SERVICE_UNAVAILABLE
  0.3  P habilitado a executar S (professional_services)      senao -> SERVICE_NOT_OFFERED
  0.4  M pertence a S.modes                                   senao -> MODE_NOT_SUPPORTED
  0.5  se M == at_client_home:
         ctx.client_geo presente                              senao -> ADDRESS_REQUIRED
         distancia(P.base, ctx.client_geo) <= P.travel_radius_km  senao -> OUT_OF_RADIUS
  0.6  resolver parametros efetivos:
         duracao   = override do professional_services, senao S.duration_min
         preco     = override, senao S.price_cents
         bb, ba    = buffers de S, senao os de P
         grelha    = P.slot_granularity_min
         tz        = P.timezone

FASE 1 — Janela temporal admissivel
  earliest = max(ctx.now + P.min_notice_minutes, inicio de D)
  latest   = min(ctx.now + P.max_advance_days,   fim de D)
  se earliest >= latest -> devolver dias vazios com closed_reason "past"

FASE 2 — Por cada data d em D (iterada no fuso tz, nao em UTC)
  2.1  janelas = working_hours(P, local, weekday(d))
       se existe schedule_exception(P, d):
            se is_closed -> janelas = []           closed_reason = "exception"
            senao        -> janelas = intervalo da excecao
       se janelas vazio -> closed_reason = "no_working_hours"; proximo dia
  2.2  converter cada janela de hora local para UTC       <-- ver 12.7 (DST)
  2.3  acumular em working[]

FASE 3 — Obstaculos (uma unica consulta por intervalo completo, nunca por dia)
  3.1  ocupadas = SELECT blocked_starts_at, blocked_ends_at
                  FROM appointments
                  WHERE professional_id = P
                    AND status IN ('requested','confirmed','in_progress')
                    AND tstzrange(blocked_starts_at, blocked_ends_at) && intervalo_pedido
                    AND id <> ctx.ignore_appointment_id
  3.2  ausencias = time_off expandido (incl. recorrencias) no intervalo
  3.3  se M == at_client_home e travel_buffer ativo:
            alargar cada ocupada adjacente com o tempo de deslocacao (ver 12.6)
  3.4  obstaculos = merge(ocupadas + ausencias)

FASE 4 — Intervalos livres
  livres = subtract(working, obstaculos)
  livres = intersect(livres, [earliest, latest])

FASE 5 — Geracao de candidatos
  para cada intervalo livre L:
    para cada t alinhado a grelha, a partir de ceilToGrid(L.from):
        servico   = [t, t + duracao)
        ocupacao  = [t - bb, t + duracao + ba)
        aceitar t SE:
           contains(janela_de_trabalho_que_contem_L, servico)   <-- servico dentro do horario
           E nao overlaps(ocupacao, qualquer obstaculo)          <-- ocupacao livre de conflito
           E t >= earliest E t + duracao <= latest
        parar quando t + duracao > L.to

FASE 6 — Pos-filtros (fase 2)
  6.1  limite diario de atendimentos de P
  6.2  limite de horas consecutivas

SAIDA: dias com slots ordenados; dias sem slots com closed_reason "fully_booked"
```

**Nota sobre a Fase 5:** os candidatos alinham-se à grelha global do dia (múltiplos de `grelha` a partir
da meia-noite local), não ao início de cada intervalo livre. Caso contrário, cancelar uma marcação
produziria horários desalinhados (13:47) e os profissionais perderiam a confiança no sistema.

---

## 12.6 Atendimento ao domicílio e tempo de deslocação

Sem tratamento explícito, um profissional que atende ao domicílio recebe marcações consecutivas em
pontos opostos da cidade — e falha as duas.

**MVP (simples e defensável):** buffer fixo de deslocação, definido pelo profissional
(`travel_buffer_min`, por omissão 30), aplicado sempre que uma marcação `at_client_home` é adjacente a
outra marcação em morada diferente.

```text
FASE 3.3 — alargamento por deslocacao

  para cada marcacao vizinha V da ocupacao candidata:
      se V.mode == at_client_home OU candidata.mode == at_client_home:
          se morada(V) != morada(candidata):
              exigir intervalo >= travel_buffer_min entre as ocupacoes
```

**Fase 2 (real):** tempo de trajeto por matriz de distâncias, com resultados em cache por par de pontos
arredondados (grelha de ~500 m) e TTL de 24 h. Nunca chamar o serviço externo dentro do caminho crítico
de `getSlots` — pré-calcular no momento em que a marcação vizinha é criada e persistir o buffer efetivo.

**Regra de segurança:** na dúvida, ser conservador. É preferível não oferecer um slot que talvez desse do
que oferecer um que faz o profissional chegar atrasado. O custo dos dois erros não é simétrico.

---

## 12.7 Fusos horários e mudança de hora

Fonte de bugs silenciosos que só aparecem duas vezes por ano — e sempre em produção, num domingo.

**Regras invioláveis**

1. Persistir sempre em UTC (`timestamptz`). Nunca `timestamp` sem fuso.
2. Horários de trabalho persistem como **hora local** (`time`) + `weekday`, nunca como UTC. "A Ana abre às
   09:00" continua verdade depois da mudança de hora; "a Ana abre às 08:00 UTC" deixa de ser.
3. A iteração de dias faz-se no **calendário civil do profissional**, não em UTC. Um dia pode ter 23 ou 25 horas.
4. A conversão local → UTC acontece uma única vez, na fase 2.2, com biblioteca de fusos (IANA), nunca com
   aritmética de offsets fixos.
5. Marcações existentes **nunca** são reinterpretadas: guardam o instante absoluto. Se o profissional
   mudar de fuso, as marcações antigas mantêm o instante e a exibição muda — comportamento correto e que
   deve ser comunicado na interface.

**Casos a testar explicitamente em `Europe/Lisbon`**

| Data | Situação | Comportamento exigido |
|---|---|---|
| Último domingo de março, 01:00 → 02:00 | A hora 01:00–02:00 não existe | Nenhum slot gerado nesse intervalo; horário 00:00–08:00 tem 7 h reais, não 8 |
| Último domingo de outubro, 02:00 → 01:00 | A hora 01:00–02:00 ocorre duas vezes | Slots gerados para **ambas** as ocorrências, distinguidas em UTC; a exibição tem de as desambiguar |
| Marcação criada antes da mudança para depois dela | — | A hora local exibida mantém-se; o instante UTC é o correto |
| Turno que atravessa a mudança | Ex.: 23:00–03:00 | A duração real do turno muda em 1 h; o motor não pode assumir duração fixa |

Estes casos devem estar no conjunto de testes desde o primeiro dia, com datas fixas conhecidas —
não gerados dinamicamente a partir do ano corrente.

---

## 12.8 Turnos que atravessam a meia-noite

Um turno `22:00–02:00` de sexta pertence a dois dias civis. Tratamento:

- Persistir como `weekday=5, start=22:00, end=02:00` com `end < start` a significar "termina no dia seguinte".
- Na fase 2.2, expandir para `[sexta 22:00, sábado 02:00)` em hora local, depois converter.
- Um slot cujo serviço atravesse a meia-noite pertence, para efeitos de agrupamento na resposta, ao **dia
  do início**.
- A agenda diária do profissional mostra a continuação do dia anterior no topo, visualmente marcada.

Aplica-se sobretudo a tatuadores e barbearias com horário noturno. Não é um caso raro o suficiente para
ser ignorado no MVP.

---

## 12.9 `hasAvailability` — a consulta do marketplace

Calcular a disponibilidade completa de 500 profissionais para responder a uma busca é inviável. A
estratégia é **filtrar barato, calcular caro só no fim**.

```text
ETAPA 1 — Filtro relacional (indexado, milissegundos)
  profissionais ativos
  + categoria/servico compatível
  + dentro do raio geografico (indice GiST)
  + visibility = listed E completeness_score >= 70
  -> tipicamente 50 a 300 candidatos

ETAPA 2 — Filtro por indice de dias (tabela availability_day_index)
  WHERE date BETWEEN ... AND has_free_slot AND max_free_block_min >= duracao_do_servico
  -> tipicamente 20 a 80 candidatos

ETAPA 3 — Ranking barato (doc 04, RN-120) sobre os candidatos restantes
  -> ordenar e cortar nos 50 primeiros

ETAPA 4 — Calculo real de slots (getSlots) apenas para os que vao ser exibidos
  -> em paralelo, com limite de concorrencia
  -> os 2 ou 3 primeiros slots de cada cartao vem daqui, sempre frescos
```

### `availability_day_index`

| Campo | Tipo | Notas |
|---|---|---|
| professional_id | uuid | PK composta com date |
| date | date | no fuso do profissional |
| has_free_slot | bool | |
| first_free_at | timestamptz | para ordenar por "mais cedo disponível" |
| free_minutes | int | total livre no dia |
| max_free_block_min | int | maior bloco contíguo — permite descartar serviços longos |
| updated_at | timestamptz | |

**Este índice é um filtro, nunca uma fonte de exibição.** Pode estar desatualizado alguns segundos; o
pior efeito possível é um profissional aparecer nos resultados e a etapa 4 devolver zero slots — caso em
que o cartão é omitido. O inverso (mostrar um horário que não existe) é impossível por construção, porque
os horários exibidos vêm sempre da etapa 4.

**Atualização:** por evento, na mesma transação que altera o estado — criação/alteração/cancelamento de
marcação, bloqueio, ausência, horário, exceção, serviço, estado do profissional. Mais um job de
reconciliação noturno que recalcula os próximos 14 dias de todos os profissionais ativos e **alerta em
caso de divergência** (a divergência indica um caminho de invalidação em falta, que é sempre um bug).

---

## 12.10 Cache e invalidação

| Camada | Chave | TTL | Invalidação |
|---|---|---|---|
| Intervalos livres por dia | `avail:{prof}:{date}:v{ver}` | 60 s | Incremento de `ver` do profissional |
| Índice de dias | tabela persistente | — | Por evento, na transação |
| Perfil público (HTML) | `profile:{slug}` | 5 min | Alteração de perfil, serviços ou portfólio |
| Resultados de busca | não cachear | — | Dependem de geo e hora |

**Versionamento por profissional em vez de invalidação por chave:** cada profissional tem um contador
`availability_version`, incrementado em qualquer alteração que afete a disponibilidade. As chaves de cache
incluem-no. Não é preciso enumerar e apagar chaves de dias — as antigas expiram sozinhas. Elimina toda
uma classe de bugs de invalidação incompleta.

```text
Eventos que incrementam availability_version:
  marcacao criada / confirmada / cancelada / recusada / expirada / remarcada
  bloqueio ou ausencia criada / alterada / removida
  horario de trabalho ou excecao alterada
  servico ativado / desativado / duracao ou buffers alterados
  professional_services alterado
  definicoes de antecedencia, janela, grelha ou raio alteradas
  estado do profissional alterado
```

**TTL de 60 segundos é um compromisso deliberado:** aceita-se uma janela de até 60 s em que a agenda
mudou e a cache ainda não expirou. O custo é uma colisão `SLOT_TAKEN` ocasional na reserva — recuperável
e visível ao utilizador. O benefício é uma redução de uma ordem de grandeza na carga de leitura. A taxa
de `SLOT_TAKEN` é monitorizada (doc 10): se subir acima de 2%, o TTL é o primeiro suspeito.

---

## 12.11 Reserva atómica

`getSlots` é uma sugestão. `checkSlot` dentro da transação de escrita é a autoridade.

```sql
BEGIN;

-- 1. Idempotencia: a mesma chave de pedido nunca cria duas marcacoes
INSERT INTO booking_requests (request_key, client_user_id)
VALUES ($request_key, $client)
ON CONFLICT (request_key) DO NOTHING
RETURNING id;
-- se nao devolveu linha -> devolver a marcacao ja criada por esta chave

-- 2. Bloqueio consultivo por profissional: serializa reservas concorrentes
--    do mesmo profissional sem bloquear os restantes
SELECT pg_advisory_xact_lock(hashtext($professional_id));

-- 3. Revalidacao completa de RN-040 com dados lidos DENTRO da transacao
--    (nunca a partir de cache, nunca a partir do que o cliente enviou)

-- 4. Insercao; a restricao de exclusao e a ultima linha de defesa
INSERT INTO appointments (...) VALUES (...);

COMMIT;
```

```sql
-- Rede de seguranca ao nivel da base de dados (doc 05)
ALTER TABLE appointments ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(blocked_starts_at, blocked_ends_at) WITH &&
  ) WHERE (status IN ('requested','confirmed','in_progress'));
```

**Porquê os três mecanismos em simultâneo** — não é redundância desnecessária:

| Mecanismo | Protege contra |
|---|---|
| Chave de idempotência | Duplo clique, retentativa de rede, reenvio de formulário |
| Bloqueio consultivo | Corrida entre revalidação e inserção (o clássico *check-then-act*) |
| Restrição de exclusão | Qualquer caminho de escrita que esqueça os anteriores — incluindo migrações, scripts de suporte e código futuro |

A restrição de exclusão é a única garantia que sobrevive a um programador distraído dentro de dois anos.

**Tratamento de erro:** `exclusion_violation` (SQLSTATE 23P01) traduz-se em `SLOT_TAKEN`, nunca num erro
500. O cliente recebe os slots atualizados do mesmo dia e mantém todo o contexto (doc 06, §6.8).

### Remarcação

```sql
BEGIN;
  SELECT pg_advisory_xact_lock(hashtext($professional_id));
  -- revalidar o novo slot com ignore_appointment_id = marcacao_antiga
  INSERT INTO appointments (..., rescheduled_from_id = $antiga);
  UPDATE appointments SET status = 'cancelled_by_client' WHERE id = $antiga;
COMMIT;
```

Ordem deliberada: **criar antes de cancelar**. Se a criação falhar, a marcação original permanece intacta
(RN-082). Cancelar primeiro deixaria o cliente sem nada em caso de colisão.

---

## 12.12 Códigos de erro

| Código | HTTP | Significado | Ação na interface |
|---|---|---|---|
| `SLOT_TAKEN` | 409 | O slot foi ocupado entre a exibição e a submissão | Recarregar slots do dia, manter contexto, mensagem neutra |
| `SLOT_INVALID` | 422 | O instante não satisfaz RN-040 (desalinhado, fora do horário) | Recarregar; se persistir, é bug — registar |
| `MIN_NOTICE_VIOLATION` | 422 | Abaixo da antecedência mínima | Explicar a antecedência e mostrar o primeiro slot válido |
| `MAX_ADVANCE_VIOLATION` | 422 | Além da janela máxima | Indicar até quando é possível marcar |
| `OUT_OF_RADIUS` | 422 | Morada fora do raio de deslocação | Mostrar distância e sugerir alternativas |
| `ADDRESS_REQUIRED` | 422 | Falta morada em atendimento ao domicílio | Pedir morada |
| `SERVICE_UNAVAILABLE` | 410 | Serviço desativado entretanto | Sugerir serviços equivalentes |
| `SERVICE_NOT_OFFERED` | 422 | O profissional não executa este serviço | — |
| `MODE_NOT_SUPPORTED` | 422 | Modalidade não aceite para o serviço | — |
| `PROFESSIONAL_UNAVAILABLE` | 410 | Suspenso, em pausa ou eliminado | Sugerir semelhantes |
| `BOOKING_LIMIT_REACHED` | 429 | Limites anti-abuso de RN-074 | Explicar sem revelar o limite exato |
| `DUPLICATE_BOOKING` | 409 | Sobreposição com marcação do próprio cliente | Mostrar a marcação em conflito |

---

## 12.13 Casos-limite

Cada linha deve ter um teste nomeado. A coluna "comportamento" é a especificação — não deixar à
interpretação de quem implementa.

| # | Caso | Comportamento exigido |
|---|---|---|
| 1 | Serviço mais longo do que qualquer janela de trabalho | Dia devolve `closed_reason: fully_booked`; nunca slot parcial |
| 2 | Buffer maior do que o intervalo livre entre duas marcações | Nenhum slot; o intervalo é inutilizável |
| 3 | Duas janelas de trabalho contíguas (09:00–13:00 e 13:00–19:00) | Tratadas como uma só após `merge`; serviço pode atravessar as 13:00 |
| 4 | Duas janelas com intervalo (09:00–13:00 e 14:30–19:00) | Serviço não pode atravessar o intervalo |
| 5 | Bloqueio parcialmente sobreposto a uma janela | Subtrair apenas a parte sobreposta |
| 6 | Bloqueio sobre marcação confirmada existente | Bloqueio permitido; a marcação **não** é afetada; o profissional é avisado do conflito e decide (RN-052) |
| 7 | Marcação existente fora do horário de trabalho (criada manualmente) | Continua a bloquear a agenda; horário de trabalho não a invalida |
| 8 | `min_notice` maior do que a janela do dia | Dia sem slots, `closed_reason: past` |
| 9 | Pedido para data no passado | Dia vazio, sem erro |
| 10 | Profissional sem horário definido | Todos os dias com `closed_reason: no_working_hours`; perfil não listado (RN-061) |
| 11 | Serviço desativado entre `getSlots` e `checkSlot` | `SERVICE_UNAVAILABLE` na reserva |
| 12 | Preço ou duração alterados entre exibição e reserva | A marcação usa os valores no momento da **confirmação**; se divergirem do exibido, mostrar ao cliente e exigir nova confirmação |
| 13 | Remarcação para um slot adjacente à própria marcação | Permitida — `ignore_appointment_id` remove-a dos obstáculos |
| 14 | Profissional em dois estabelecimentos no mesmo horário | A agenda é do profissional, não do estabelecimento: o conflito é detetado independentemente do local |
| 15 | Ausência recorrente (almoço diário) sobreposta a exceção de data | A exceção de data prevalece (RN-044) |
| 16 | 29 de fevereiro / ano bissexto | Sem tratamento especial; nunca aritmética manual de datas |
| 17 | Grelha de 15 min com serviço de 50 min | Slots às 09:00, 09:15, 09:30... — a grelha rege o **início**, não a duração |
| 18 | Marcação `requested` que expira durante a navegação do cliente | O slot reaparece na atualização seguinte; nenhuma ação especial |
| 19 | Profissional muda o fuso horário do perfil | Marcações existentes mantêm o instante; horários de trabalho mantêm a hora local; avisar explicitamente |
| 20 | Horário de trabalho reduzido com marcações já existentes fora do novo horário | As marcações mantêm-se; avisar o profissional com a lista dos conflitos |

---

## 12.14 Plano de testes

### Testes de propriedade (o mais importante)

Gerar aleatoriamente horários, buffers, bloqueios, marcações e definições, e verificar invariantes que
têm de valer **sempre**:

```text
P1  Todo slot devolvido por getSlots passa checkSlot sem alteracoes de estado entre ambos
P2  Nenhum slot devolvido sobrepoe a ocupacao de qualquer marcacao bloqueante existente
P3  O intervalo de servico de todo slot esta contido numa janela de trabalho
P4  Todo slot respeita min_notice e max_advance
P5  Todo slot esta alinhado a grelha
P6  subtract(merge(X), merge(Y)) nao produz intervalos negativos, invertidos ou vazios
P7  A ordem de aplicacao dos obstaculos nao altera o resultado (comutatividade)
P8  Reservar todos os slots devolvidos, um a um, sucede sempre — e o conjunto seguinte fica vazio
P9  Cancelar uma marcacao devolve exatamente os slots que existiam antes de a criar
P10 getSlots e independente do momento da chamada, dado o mesmo ctx.now
```

P8 e P9 são os mais valiosos: apanham simultaneamente erros de geração, de buffers e de invalidação.

### Testes de concorrência

| Teste | Critério de aceitação |
|---|---|
| N=50 clientes reservam o mesmo slot em simultâneo | Exatamente 1 sucesso, 49 `SLOT_TAKEN`, nenhum erro 500 |
| Reserva concorrente com bloqueio do profissional no mesmo instante | Um dos dois vence; estado final coerente; sem sobreposição |
| Remarcação concorrente com nova reserva no slot de destino | Uma vence; a original só é cancelada se a nova for criada |
| Duplo clique no botão confirmar | Uma única marcação (idempotência) |
| Expiração de pedido concorrente com aprovação | Estado final determinístico; sem transição dupla |

Devem correr no CI, não apenas localmente. Um teste de concorrência que não corre em cada alteração
deixa de proteger no momento em que passa a ser preciso.

### Testes de regressão obrigatórios

- As quatro situações de mudança de hora da tabela 12.7, com datas fixas.
- Os 20 casos-limite de 12.13.
- Reprodução de cada incidente de produção, adicionada antes da correção.

### Desempenho

| Cenário | Alvo |
|---|---|
| 1 profissional, 1 dia, agenda vazia | < 20 ms |
| 1 profissional, 1 dia, 12 marcações e 3 bloqueios | < 50 ms |
| 1 profissional, 30 dias | < 400 ms |
| 50 profissionais, 7 dias, em paralelo | < 800 ms |
| Índice de dias, 5.000 profissionais, 14 dias | reconciliação noturna < 10 min |

---

## 12.15 Ordem de implementação

Sequência deliberada: cada passo é verificável isoladamente e nada depende de código ainda por escrever.

| # | Passo | Verificável por |
|---|---|---|
| 1 | Álgebra de intervalos (`merge`, `subtract`, `intersect`, `contains`, `overlaps`) | Testes de propriedade puros, sem base de dados |
| 2 | Expansão de horários de trabalho e exceções, com fusos e DST | Testes com datas fixas |
| 3 | `getFreeIntervals` (working − obstáculos) | Casos-limite 1–10 |
| 4 | `getSlots` (geração de candidatos com buffers e grelha) | P1–P7, casos 11–20 |
| 5 | `checkSlot` reutilizando exatamente o mesmo predicado | P1 |
| 6 | Restrição de exclusão + transação de reserva | Testes de concorrência |
| 7 | Cache versionada | Comparação com/sem cache: resultados idênticos |
| 8 | `availability_day_index` + reconciliação | Job noturno sem divergências |
| 9 | `hasAvailability` para o marketplace | Desempenho |

**Regra de ouro:** `getSlots` e `checkSlot` partilham a mesma função de predicado. Se forem duas
implementações da mesma regra, divergem — e a divergência aparece como "reservei e depois disseram que
não havia vaga", que é precisamente o problema que o produto existe para eliminar.
