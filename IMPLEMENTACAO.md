# Implementação — MVP completo (marcos 0 a 3)

Este documento descreve o que existe em código, as decisões que foram fechadas para
poder construir, e o que ficou deliberadamente de fora. A especificação continua a ser
a fonte de intenção; isto é o registo do que foi feito com ela.

Estado: **todo o MVP do [roadmap](docs/08-roadmap-e-backlog.md) está implementado** —
marcos 0 a 3, incluindo o backoffice. As fases 2 e 3 estão bloqueadas em decisões de
negócio e integrações externas; ver §6.

Critérios de saída cumpridos:
- marco 1 — *«a Ana consegue largar o caderno»*;
- marco 2 — *«um cliente reserva pelo link do Instagram sem falar com ninguém»*;
- marco 3 — *«um cliente que não conhece ninguém encontra e reserva»*, com o gate de
  densidade por zona a controlar quando a busca abre.

---

## 1. Como correr

```bash
docker compose up -d db        # Postgres 16 com PostGIS e btree_gist
cp .env.example .env
npm install
npm run db:migrate
npm run db:seed                # a Ana do doc 02, com serviços, horários e marcações
npm run dev                    # http://localhost:3000
```

Entrar com `ana@exemplo.pt` em `/entrar`; o código de seis dígitos aparece na consola
do servidor (e no ecrã, fora de produção). O perfil público da Ana fica em
`/ana-ribeiro`.

Em desenvolvimento, os emails (códigos de acesso e notificações) são escritos na
consola do servidor. Para enviar a sério, defina `MAIL_TRANSPORT=smtp` e `SMTP_URL`; em
produção `console` é recusado no arranque — os códigos de acesso não podem acabar no
registo do servidor.

Um profissional novo entra em **`/onboarding`** e retoma sempre onde ficou. O fluxo do
cliente é `/ana-ribeiro` → `Marcar` → serviço → hora → entrar → confirmar, e depois
`/marcacoes`. O backoffice tem entrada própria em **`/admin/entrar`**, com
`admin@exemplo.pt`.

Os papéis de equipa atribuem-se na base de dados — não há registo pela interface:

```sql
UPDATE users SET roles = array_append(roles, 'admin')
 WHERE email = 'alguem@exemplo.pt' AND NOT 'admin' = ANY(roles);
```

```bash
npm run test                   # núcleo: álgebra, fusos, motor, ranking     (148 testes)
npm run db:test:create
npm run test:db                # integração, concorrência, desempenho       (176 testes)
npm run typecheck
npm run jobs                   # expiração, auto-conclusão, lembretes, retenção,
                               # convites de avaliação e reconciliação do índice
```

---

## 2. Stack

| Camada | Escolha | Porquê |
|---|---|---|
| Aplicação | Next.js 15 (App Router), React 19, TypeScript estrito | PWA para ambos os lados (AD-02); SSR necessário para o perfil público ser indexável (R-06) |
| Base de dados | PostgreSQL 16 + PostGIS + `btree_gist` | A restrição de exclusão de RN-070 não existe noutro motor sem a reimplementar mal |
| Acesso a dados | `postgres.js` com SQL explícito | A forma da consulta é decisão de produto na agenda; migrações em SQL puro, com checksum |
| Testes | Vitest + fast-check | Testes de propriedade são o que o doc 12 considera mais importante |

Não há ORM. A restrição de exclusão, o bloqueio consultivo e os triggers de versão
são SQL que nenhuma abstração deve esconder.

---

## 3. Arquitetura

```text
src/core/          nucleo puro — sem base de dados, sem relogio, sem rede
  time/interval.ts    algebra de intervalos semiabertos  (passo 1 do §12.15)
  time/zone.ts        calendario civil <-> UTC, DST      (passo 2)
  availability/       motor: schedule, params, engine    (passos 3 a 5)

  profile/            completude (RN-110) e regras do slug (RN-006)
  onboarding/         passos, horario predefinido e lista de ativacao (doc 13)
  privacy/            finalidades, bases de licitude e retencao (doc 09 §9.5)
  marketplace/        motor de ranking (RN-120 a RN-125)

src/db/            esquema, migracoes, seed
src/server/        repositorio, cache, reserva atomica, ciclo de vida, auth, perfil,
                   atribuicao, notificacoes, backoffice, privacidade, busca,
                   indice de dias, avaliacoes, media, geocodificacao, jobs
src/app/           Next.js: /entrar, /onboarding, /painel, /admin, /[slug],
                   /[slug]/reservar, /marcacoes, /api/disponibilidade
src/ui/            design system minimo
```

A regra que estrutura tudo: **o motor não sabe que existe uma base de dados.** Recebe
um retrato completo (`AvailabilitySnapshot`) e um `ctx.now` injetado. É isso que torna
possível testar mudanças de hora com datas fixas e reproduzir qualquer caso de suporte.

### As quatro operações públicas (§12.1)

| Operação | Onde | Estado |
|---|---|---|
| `getSlots` | [`src/core/availability/engine.ts`](src/core/availability/engine.ts) | ✅ |
| `getFreeIntervals` | idem | ✅ |
| `checkSlot` | idem | ✅ |
| `hasAvailability` | idem | ✅ |

`getSlots` e `checkSlot` partilham `evaluateSlot`. Não há duas implementações da mesma
regra — é a regra de ouro do §12.15, e é verificada pela propriedade P1.

---

## 4. Decisões fechadas

| Decisão | Resolução | Nota |
|---|---|---|
| **AD-01** — onde vive a disponibilidade | Cálculo a pedido. Cache de 60 s sobre o **retrato**, não sobre os slots | Guardar slots seria guardar uma resposta que depende do relógio; erra exatamente nas fronteiras de `min_notice` |
| **AD-02** — nativo ou web | Web (Next.js), PWA-ready | Como recomendado |
| **AD-06** — estabelecimentos | Tabelas criadas desde já, interface adiada | Como recomendado |

### Decisões novas, tomadas para poder construir

**O painel passou de oito ligacoes planas a seis pontos com submenu.** A barra ja
transbordava com oito e ia crescer para catorze. Os grupos sao por PERGUNTA e nao por
tipo de dados — "o que tenho para fazer" (Agenda), "o que vendo e quando" (Servicos),
"quem sou para quem me procura" (Perfil) — e o rotulo de cada grupo e tambem uma ligacao,
para quem ja sabe para onde vai nao ter de abrir um menu.

**Os formularios embutidos passaram a ecra proprio**: nova marcacao (P-05), novo servico,
bloqueios e ferias (P-09) e definicoes de marcacao (P-17). Viviam em colunas de um terco
da largura, ao lado de listas — o sitio onde a pessoa esta a olhar quando quer VER, e nao
quando quer ESCREVER. Ficam atalhos onde eles estavam.

**Tres ecras que faltavam.** P-02 (o resumo do dia, separado da agenda), P-06 (pedidos por
responder) e P-04 (detalhe da marcacao). O P-06 era a lacuna mais seria: aprovar ou
recusar so era possivel dentro da agenda de um dia, pelo que um pedido para dai a duas
semanas ficava invisivel e expirava sozinho (RN-063) — o cliente recebia um "nao houve
resposta" que ninguem escolheu dar. As ferias tambem nao tinham interface: duas semanas
de descanso custavam catorze bloqueios a mao, e bastava esquecer um dia.

**Atendimentos de hora em hora, por omissao.** RN-045 admite 15, 30 ou 60 minutos de
grelha, e a omissao era 15. Com essa grelha, um dia de trabalho normal produz vinte e
oito horas de inicio e o ecra do cliente vira uma parede de numeros quase iguais. Passa a
60 (migracao 0017), incluindo para os perfis que ja existiam — deixa-los para tras dava-
-lhes um ecra pior do que o de quem chegasse a seguir, sem forma de perceberem porque.
Continua a um clique em `/painel/horarios`. O que se perde sao pontos de partida, e nao
capacidade: o que encolhe e a margem para encaixar alguem entre dois compromissos.

**C-05 escolhe primeiro o dia, depois a hora.** O doc 06 nao desenha este ecra, e a
primeira versao pos catorze dias em coluna com todos os horarios de cada um — varias
centenas de ligacoes numa pagina, e sem forma de ver onde havia vagas sem rolar ate la.
Passa a haver uma faixa de dias, cada um com quantas vagas tem, e **nenhum vem escolhido
de antemao** — as horas so aparecem depois de a pessoa dizer de que dia esta a falar,
agrupadas em manha, tarde e noite (fronteiras as 12h e as 19h, em
`core/availability/periods.ts`, com teste).

Continua tudo em ligacoes renderizadas no servidor: cada dia e um endereco proprio,
navegavel com Tab e partilhavel. O doc 09 §9.6 aponta este ecra como o mais propenso a
falhar no teclado, e a forma mais segura de nao falhar foi nao inventar um widget onde
uma lista de ligacoes chega.

**A busca deixou de recusar por zona (desvio ao doc 08).** O doc 08 desenha um portao
de densidade: abaixo do limiar, a busca nao responde naquela cidade. A implementacao
passa a responder sempre — se houver alguem no sitio pedido sao esses; se nao houver,
sao os mais proximos, **por ordem de distancia**, com um aviso acima dos cartoes a dizer
que ali nao ha ninguem e a que distancia fica o primeiro.

Isto contraria a letra do doc 08 e vale a pena dizer porque nao contraria a intencao. O
risco que R-01 quer evitar e a pessoa concluir que a plataforma esta vazia, e esse risco
nasce de **mostrar pouco a fingir que e tudo**. Dizer "ainda nao ha ninguem em Braga; o
mais proximo fica a 317 km" nao finge nada: e informacao, e a pessoa decide. O que o
codigo nunca faz e mostrar resultados distantes sem os marcar como tal.

O conhecimento que o portao protegia — saber onde falta oferta — passa a ser recolhido
de forma **mais** completa: cada busca que cai para fora da regiao regista um sinal de
procura com o sitio pedido, e antes essas buscas nem chegavam a existir. A lista de
zonas deixa de filtrar resultados e passa a significar apenas onde ha mais oferta, que e
o que o texto do site agora diz.

Fica por resolver o que acontece quando houver muitos profissionais: a etapa 1 deixou de
filtrar por localidade e traz ate 300 candidatos antes de os dividir entre "na regiao" e
"os mais proximos". Com o volume do piloto e irrelevante; a prazo, a divisao tem de
descer para SQL.

**O site publico serve dois lados, e a ordem muda com a realidade.** O doc 06 desenha
C-01 como ecra de descoberta — busca, categorias, quando, onde. Mas a fase A do doc 01
§1.5 e explicita ao dizer *oferta primeiro, sem prometer procura*, e a busca so esta
aberta onde houve densidade. Uma home so de descoberta seria, para a maioria das visitas,
um formulario que nao devolve nada. A home passa a servir os dois publicos e a reordenar-se
sozinha: onde a busca esta aberta, ela vem primeiro; onde nao esta, nem aparece, e o site
diz em texto que ainda nao abriu. Nao ha em lado nenhum a promessa de clientes novos — o
que se promete e o que ja funciona no dia 1.

**As paginas legais sao renderizadas a partir do codigo.** Privacidade le finalidades,
prazos de retencao e consequencias da eliminacao de `src/core/privacy/policy.ts`, que e o
mesmo modulo que alimenta o painel de consentimentos e o trabalho de retencao. Um prazo
publicado que nao corresponde ao que o sistema faz nao e uma imprecisao de copy: e uma
declaracao falsa perante o titular dos dados. O que depende de decisao por tomar — papeis
de AD-05, entidade societaria, planos pagos de AD-03 — esta assinalado como pendente, e
nao preenchido com texto plausivel.

**`marketplaceCoverage` ao lado de `isFeatureEnabled`.** Sao perguntas diferentes:
`isFeatureEnabled('marketplace')` responde *esta aberta aqui?* e devolve `false` sem zona
quando ha lista; o site precisa de *esta aberta nalgum lado, e onde?*. A home antiga usava
a primeira e escondia o formulario de busca mesmo com Lisboa ligada.

**Podologia como nona categoria.** §13.5 e a tabela de §13.6 listam **oito** categorias;
a podologia é uma adição ao catálogo, pedida depois, e não a implementação de um
requisito escrito — a divergência entre o documento e a base é deliberada. Ao contrário
das outras oito, é uma profissão de saúde regulamentada, e isso decide os valores: o
horário é de consultório (abre à segunda, como massagem e estética, e fecha ao sábado à
tarde) e os intervalos entre atendimentos nunca descem abaixo de 15 minutos, porque não
são folga — são desinfeção entre doentes. Um buffer curto aqui não atrasa a agenda:
constrói uma agenda que não pode ser cumprida em segurança. A cirurgia ungueal usa preço
`from` pela mesma razão que a tatuagem em §13.5.

Fica **por decidir** se as notas de marcação desta categoria são dados de saúde na
aceção do art. 9.º do RGPD. Se forem, exigem base legal própria e não podem seguir o
mesmo tratamento das restantes — é matéria para o parecer de **AD-05**, que já estava
pendente. Nada no código assume ainda uma resposta.

**Cache do retrato, não dos slots.** O doc 12 §12.10 propõe cachear intervalos livres
por dia. A implementação cacheia o retrato completo lido da base, com a mesma chave
versionada e o mesmo TTL. O efeito na carga de leitura é equivalente; a diferença é que
nenhum valor dependente de `ctx.now` chega a entrar em cache.

**Ordem da remarcação.** O §12.11 mostra `INSERT` da nova antes do `UPDATE` da antiga,
com o argumento de que uma criação falhada não pode deixar o cliente sem nada. A
implementação inverte a ordem **dentro da mesma transação**, e o argumento continua
satisfeito: se a criação falhar, o rollback repõe a original intacta — há um teste que
o verifica. A inversão é necessária porque a restrição de exclusão compara intervalos
de *ocupação*: remarcar para um horário adjacente sobrepõe o buffer da própria marcação,
e o insert seria recusado por um conflito consigo mesma. O bloqueio consultivo garante
que nenhuma reserva concorrente vê a agenda no estado intermédio.

**O que significa «forçar um encaixe» (US-061).** A história diz que o profissional pode
forçar uma marcação sobreposta com confirmação explícita; RN-070 diz que a sobreposição
é impossível por construção. A leitura adotada: **o encaixe aparara buffers, nunca
atendimentos.** Ao forçar, a marcação nova entra sem buffers próprios e os buffers das
marcações vizinhas são reduzidos até à fronteira do respetivo atendimento — cada corte
fica registado em `appointment_events`. Se os atendimentos se sobrepuserem mesmo, a
restrição de exclusão recusa e o encaixe não acontece. Na prática o conflito real é
quase sempre buffer-contra-buffer, que é o que isto resolve.

**O marketplace está construído mas fica desligado por zona.** O doc 08 é categórico:
construí-lo antes de haver densidade produz *«um diretório com dados falsos — exatamente
o produto que se quer evitar»*. A distinção que faço é entre **construir** e **abrir**: o
código existe e está testado, a `feature_flag` `marketplace` está desligada, e a página de
cobertura mostra quantos profissionais faltam por zona antes de a ligar. Hoje, Lisboa
precisa de mais 39.

**Os horários nos resultados vêm sempre do cálculo, nunca do índice.** O
`availability_day_index` filtra candidatos; a etapa 4 calcula. Por isso o pior efeito
possível de um índice desatualizado é um profissional aparecer nos candidatos e o cartão
ser omitido — mostrar um horário que não existe é impossível por construção. A
reconciliação noturna **alerta** em vez de corrigir em silêncio: uma divergência significa
um caminho de invalidação em falta, que é sempre um bug.

**As imagens são re-codificadas, não sanitizadas.** O `sharp` reconstrói o ficheiro a
partir dos pixels, o que remove todos os metadados por construção — não há lista de
campos EXIF a apagar que possa ficar incompleta. Importa porque uma foto tirada no
estúdio carrega as coordenadas do estúdio, e uma tirada em casa da cliente carrega a
morada dela.

**As avaliações são verificadas por estrutura, não por heurística.** Só existe avaliação
onde existe uma marcação concluída, uma por marcação, dentro da janela. Isto não *deteta*
avaliações falsas: torna-as impossíveis. O doc 09 lista a fábrica de avaliações como
ameaça específica deste produto.

**O profissional responde às avaliações mas não as apaga** (RN-104, RN-106). Contestar
cria uma denúncia para a equipa decidir, e a avaliação mantém-se visível entretanto. Uma
plataforma onde o avaliado apaga o que não gosta não tem avaliações, tem publicidade.

**AD-05 continua por decidir, e a implementação segue a leitura conservadora.** A questão
— se a Prihora é responsável conjunto ou subcontratante dos dados que o profissional
guarda sobre os *seus* clientes — exige parecer jurídico. A exportação já **separa as duas
categorias**: «a sua conta» e «dados guardados por profissionais», esta última com o
responsável identificado. Essa separação sobrevive a qualquer das respostas; construí-la
depois custaria muito mais do que construí-la agora.

**O catálogo do onboarding vive em tabela, não em código.** O doc 13 §13.5 avisa que os
preços são indicativos e devem ser **calibrados por zona antes do lançamento** — «um
preço predefinido desajustado é pior do que nenhum, porque ancora mal». Calibrar preços
não pode exigir um deploy, por isso `catalog_services` é dado de referência gerível no
backoffice (B4).

**O portfólio não aparece no percurso do onboarding.** É o passo 7 na especificação, mas
E-07 não existe: não há carregamento de imagens. §13.3 diz que a barra de progresso
reflete o percurso real — «nunca mostrar 9 passos a quem só vai fazer 6» — por isso o
fluxo tem 8 passos e o 7 fica marcado como indisponível no código, não escondido.

**A pausa de almoço exigiu recorrências no motor.** §13.5 pede que a pausa seja um
bloqueio recorrente e não duas janelas de trabalho. Guardar uma regra que o cálculo
ignorasse produziria disponibilidade errada — a pior falha possível neste produto — por
isso o motor passou a expandir um subconjunto de RRULE (`FREQ=DAILY`, `FREQ=WEEKLY` com
`BYDAY`, `UNTIL`). Regras exóticas ficam de fora por decisão: R-08 avisa que é isso que
impede o motor de se tornar inauditável.

**Dois níveis no backoffice.** `staff` vê tudo, modera e resolve denúncias; `admin`
além disso suspende contas, verifica perfis, mexe na taxonomia, nas feature flags e usa
a impersonação. A separação segue o espírito de RN-008: quem trata do dia a dia não
precisa das chaves que mudam o estado do negócio. Não há caminho na aplicação para
alguém se tornar administrador — os papéis atribuem-se na base de dados.

**Entrada própria do backoffice**, em `/admin/entrar`, e não por três razões que não são
de estética: (1) **nunca cria contas** — a entrada pública cria na primeira vez, esta só
autentica quem já existe; (2) a sessão que abre dura **12 horas**, não 30 dias; (3) trata
«conta inexistente» e «conta sem acesso» com a **mesma mensagem**, para não servir de
oráculo a quem procura descobrir quem tem as chaves. Vive fora do grupo de rotas
`(gestao)` para não cair no guarda que protege o resto de `/admin` — caso contrário a
própria página de entrada exigiria estar autenticado.

**Sem sessão, `/admin` redireciona para a entrada; com sessão mas sem o papel, devolve
404.** Não há nada a ganhar em confirmar a um utilizador qualquer que existe uma área
onde ele não entra.

**Impersonação de suporte.** O doc 09 §9.4 exige justificação escrita, registo e que o
utilizador seja informado. As três acontecem: mínimo de 10 caracteres de justificação,
entrada em `audit_log`, email ao utilizador, sessão de 30 minutos, e um banner visível
em todos os ecrãs durante o acesso. Contas com papel de administração não podem ser
impersonadas.

**Redirecionamento do slug antigo: 308, não 301.** RN-006 pede 301. O `permanentRedirect`
do Next emite 308, que é igualmente permanente e preserva o método; o Google trata os dois
de forma idêntica para canonicalização. Emitir exatamente 301 exigiria middleware com
acesso à base de dados só para mudar um dígito. Se houver uma razão concreta para 301,
é uma linha de middleware — mas não a inventei.

**O que conta como prova de «cliente já era meu» (RN-094).** A regra diz que se o
profissional já tinha o cliente na sua base antes do primeiro contacto no marketplace, a
origem é `direct_link`. A implementação só aceita como prova fichas que o profissional
trouxe consigo — criadas à mão ou importadas. Uma ficha nascida de uma reserva na
plataforma não prova nada: sem esta distinção, a primeira reserva de qualquer cliente
criaria a sua própria prova de que ele já era do profissional, e nenhuma marcação seria
comissionável. Há teste para os dois lados.

**Reserva ao domicílio adiada.** RN-141 exige morada validada e geocodificada antes de
confirmar. Sem geocodificação, o raio não seria verificado — e o doc 12 §12.6 é explícito
em que o erro de oferecer o que não dá é o mais caro dos dois. O perfil e o fluxo dizem-no
e remetem para contacto directo. US-023 é P1 no backlog (§8.5).

**Alinhamento da grelha através da mudança de hora.** Os candidatos alinham-se em
múltiplos da granularidade a partir da meia-noite local. A implementação avança em UTC
a partir desse instante, o que é equivalente enquanto as transições de fuso forem
múltiplos da granularidade (60 min em `Europe/Lisbon`; a grelha é 15, 30 ou 60). O
efeito é o exigido pelo §12.7 sem código especial: a hora inexistente do avanço não
gera slots, e a hora ambígua do recuo gera as duas ocorrências.

---

## 5. O que a base de dados garante sozinha

O doc 11 (R-04) trata a dupla marcação como risco de impacto alto. Três mecanismos
independentes, em [`0006_appointments.sql`](src/db/migrations/0006_appointments.sql) e
[`create.ts`](src/server/booking/create.ts):

1. `booking_requests.request_key` único — duplo clique, retentativa, reenvio;
2. `pg_advisory_xact_lock(hashtext(professional_id))` — corrida entre revalidar e inserir;
3. `EXCLUDE USING gist` sobre `tstzrange(blocked_starts_at, blocked_ends_at)` — tudo o resto.

Mais duas defesas que não dependem da aplicação:

- `appointment_events` é **imutável**: um trigger recusa `UPDATE` e `DELETE`.
- `availability_version` sobe por trigger em qualquer escrita que afete a agenda
  ([`0007`](src/db/migrations/0007_availability_version.sql)) — marcações, bloqueios,
  horários, exceções, serviços, habilitações e definições do profissional. A cache não
  precisa de saber enumerar chaves.

Verificado por: 50 clientes concorrentes no mesmo slot → exatamente 1 sucesso, 49
`SLOT_TAKEN`, nenhum 500; e um `INSERT` direto que ignora toda a aplicação → `23P01`.

---

## 6. Cobertura face à especificação

### Histórias entregues

| História | Onde |
|---|---|
| US-001 Entrar por OTP | [`otp.ts`](src/server/auth/otp.ts), `/entrar` |
| US-050 Criar serviço | `/painel/servicos` |
| US-051 Definir horário · US-052 Bloquear · US-053 Antecedência | `/painel/horarios`, `/painel` |
| US-060 Agenda do dia · US-061 Marcação manual | `/painel` |
| US-062 Aprovar/recusar · US-063 Estados | [`lifecycle.ts`](src/server/booking/lifecycle.ts) |
| US-070 Ficha de cliente | `/painel/clientes/[id]` |
| US-020 Perfil público (sem reserva) | [`/[slug]`](src/app/[slug]/page.tsx) |
| US-041 Gerir o link público | `/painel/perfil`, [`slug.ts`](src/core/profile/slug.ts) |
| US-042 Score de completude | [`completeness.ts`](src/core/profile/completeness.ts) |
| US-021 Reserva automática · US-022 Com aprovação | `/[slug]/reservar/…`, [`create.ts`](src/server/booking/create.ts) |
| US-030 Cancelar · US-031 Remarcar · US-032 Repetir | `/marcacoes/[code]`, `/marcacoes/[code]/alterar` |
| US-100 Lembretes e transacionais (parcial) | [`send.ts`](src/server/notifications/send.ts), [`reminders.ts`](src/server/jobs/reminders.ts) |
| Atribuição de origem (RN-090 a RN-096) | [`touches.ts`](src/server/attribution/touches.ts) |
| US-090 Moderar conteúdo · US-092 Suspender profissional | `/admin/moderacao`, `/admin/profissionais` |
| US-091 Procura sem oferta e gate de densidade | `/admin/cobertura` |
| Backoffice B1 a B10 | [`src/app/admin/`](src/app/admin/), [`queries.ts`](src/server/admin/queries.ts) |
| Entrada de equipa | [`/admin/entrar`](src/app/admin/entrar/page.tsx) |
| US-040 Onboarding em menos de 8 minutos | [`/onboarding`](src/app/onboarding/), [`steps.ts`](src/core/onboarding/steps.ts) |
| Catálogo pré-preenchido (§13.5) e horários (§13.6) | [`0012`](src/db/migrations/0012_onboarding_catalog.sql) |
| Retoma O-01 a O-07 e lembretes O-06 | [`queries.ts`](src/server/onboarding/queries.ts), [`onboarding-reminders.ts`](src/server/jobs/onboarding-reminders.ts) |
| Ausências recorrentes (P4.4) | [`recurrence.ts`](src/core/availability/recurrence.ts) |
| US-110 Exportar e eliminar · RN-011 | [`/conta`](src/app/conta/page.tsx), [`export.ts`](src/server/privacy/export.ts), [`deletion.ts`](src/server/privacy/deletion.ts) |
| Consentimentos por finalidade (RN-133) | [`consents.ts`](src/server/privacy/consents.ts) |
| Retenção (doc 05 §5.5) | [`retention.ts`](src/server/jobs/retention.ts) |
| US-010 Busca · US-011 Filtros · RN-120 a RN-125 | [`/procurar`](src/app/procurar/page.tsx), [`ranking.ts`](src/core/marketplace/ranking.ts), [`search.ts`](src/server/marketplace/search.ts) |
| `hasAvailability` e o índice de dias (§12.9) | [`engine.ts`](src/core/availability/engine.ts), [`day-index.ts`](src/server/marketplace/day-index.ts) |
| US-072 Avaliações · RN-100 a RN-108 | [`reviews.ts`](src/server/reviews/reviews.ts), `/painel/avaliacoes` |
| US-071 Portfólio · S5 media | [`images.ts`](src/server/media/images.ts), `/painel/portfolio` |
| US-054 Disponível agora · RN-051 a RN-055 | [`available-now.ts`](src/server/marketplace/available-now.ts) |
| US-023 Ao domicílio · RN-140 a RN-144 · S4 | [`geocode.ts`](src/server/geo/geocode.ts) |
| Dashboard e relatórios (P1, P9) | [`/painel/relatorios`](src/app/painel/relatorios/page.tsx) |
| Motor de disponibilidade · reserva atómica | `src/core/availability/`, [`create.ts`](src/server/booking/create.ts) |
| Jobs de expiração e auto-conclusão | [`jobs/run.ts`](src/server/jobs/run.ts) |

### Regras com teste nomeado

Os 20 casos-limite do §12.13, as quatro situações de mudança de hora do §12.7 com datas
fixas (`2026-03-29` e `2026-10-25`), as propriedades P1–P10 do §12.14 e os cinco testes
de concorrência. RN-021, RN-023, RN-025, RN-026, RN-040 a RN-046, RN-050 a RN-057,
RN-060 a RN-074, RN-080 a RN-087 têm cobertura direta. Do perfil público:
RN-006, RN-007, RN-105, RN-110 a RN-112. Da reserva pelo cliente: RN-090 a RN-095,
RN-130 a RN-135. Do backoffice: RN-010, RN-113, AD-08, e os requisitos de auditoria e
impersonação do doc 09 §9.4.

### Fora do MVP, e porquê

| Item | Estado |
|---|---|
| **E-19 Assinaturas e planos** (fase 2) | Bloqueado em **AD-03**: o preço (€14,90–19,90/mês) ainda não foi validado com profissionais. O doc 11 diz para decidir com 20 entrevistas e análise do que já pagam hoje |
| **E-22 Comissão de aquisição** (fase 3) | Bloqueado em **AD-04**: percentagem, taxa fixa ou híbrido. O doc é explícito em que cobrar antes de provar valor de aquisição destrói confiança. A infraestrutura está pronta — RN-090 a RN-096 estão implementados e `attribution_touches` já regista o que a decisão precisar |
| **E-23 Pagamentos in-app** (fase 3) | Exige fornecedor contratado, credenciais e conformidade PCI |
| **E-20 Push, SMS e WhatsApp** (fase 2) | WhatsApp Business exige aprovação de templates e conta comercial; SMS exige contrato com operador. O canal `sms` do OTP recusa-se com explicação em vez de falhar em silêncio |
| **E-21 Sincronização com calendários** (fase 2) | Exige OAuth com Google/Apple e revisão de segurança de cada fornecedor |
| **E-16 Equipas e estabelecimentos** (fase 2) | As tabelas existem desde o marco 0 (AD-06); falta a interface. O alvo inicial é o independente |
| Exportação CSV/PDF de relatórios (P9.6) | Pro, fase 2 |
| Onboarding por convite de estabelecimento (§13.9) | Depende de E-16 |
| Tempo de trajeto por matriz de distâncias (fase 2) | O buffer fixo do MVP está implementado e testado |

## 7. Dívida conhecida

- **Armazenamento de imagens na base de dados.** Simples e consistente para poucas
  centenas de profissionais; passar para armazenamento de objetos com CDN é trocar a
  implementação de [`images.ts`](src/server/media/images.ts), não migrar o modelo.
- **Moderação automática de imagens** (B5) não existe: tudo entra em fila manual. O doc
  11 (R-10) avisa que a moderação manual não escala — automatizar é o próximo passo
  quando o volume o exigir.
- **Pesos do ranking por calibrar.** Estão versionados, auditáveis e ativos, mas os
  valores iniciais são um palpite informado. RN-121 pede calibração com dados reais de
  busca, que só existem depois de a busca abrir.
- **`median_response_minutes` e `reliability_score`** são lidos pelo ranking mas ainda
  não são calculados por nenhum job — contribuem zero até lá.
- **Geocodificação depende do Nominatim**, cuja política limita a um pedido por segundo.
  Chega para gravar moradas; um volume maior exige fornecedor pago.
- **PDF da exportação RGPD**: há JSON e texto legível; o PDF fica para quando houver
  render de documentos.
- **Consentimentos sem consumidor**: marketing, analytics e localização precisa estão
  registados e marcados como «ainda não usado». A localização precisa passa a fazer
  sentido agora que a busca por proximidade existe — é o primeiro a ligar.
- **Denúncias não têm origem na interface pública**: a fila e a resolução funcionam, e o
  profissional já pode contestar avaliações, mas falta o botão de denunciar no perfil.
