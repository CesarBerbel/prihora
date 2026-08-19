# 13 — Onboarding do profissional (especificação)

> O onboarding é onde se ganha ou se perde a oferta. Um marketplace sem profissionais não tem produto, e
> um profissional que abandona a meio do registo raramente volta. O [doc 08](08-roadmap-e-backlog.md)
> atribui-lhe 13 pontos; este documento é o que esses pontos compram.

Referências: jornada em [02 §2.5](02-personas-e-jornadas.md), ecrã P-01 em
[06 §6.6](06-fluxos-e-telas.md), história [US-040](07-user-stories.md), score de completude
[RN-110](04-regras-de-negocio.md), evento [EVT-018](10-metricas-e-kpis.md).

---

## 13.1 Objetivo e métricas

| Métrica | Alvo | Porquê |
|---|---|---|
| Taxa de conclusão (publicou ÷ iniciou) | **> 65%** | Abaixo disto, o custo de aquisição duplica |
| Tempo mediano do passo 1 ao "publicar" | **< 8 min** | É o tempo entre dois atendimentos |
| Queda máxima num único passo | **< 12%** | Um passo que perde mais do que isto está mal desenhado |
| Perfis que atingem completude 70 em 14 dias | **> 70%** | Abaixo de 70 não entram no marketplace ([RN-061](04-regras-de-negocio.md)) |
| Time-to-first-value (registo → 1.ª marcação) | **< 48 h** | O valor tem de chegar antes do esquecimento |

**Definição de sucesso do onboarding:** não é "criou conta". É **"publicou o perfil e partilhou o link"**.
Só a partir daí o produto começa a trabalhar para a pessoa.

---

## 13.2 Princípios de desenho

1. **O momento "aha" é o passo 9**, não o passo 1. Tudo antes existe apenas para lá chegar. A pessoa vê a
   sua própria página, com o seu nome e o seu trabalho, e um link para partilhar. Todo o resto do
   onboarding deve ser subordinado a esse momento.

2. **Três passos obrigatórios, seis opcionais.** Obrigatórios: registo, serviços, horários — o mínimo
   para existir disponibilidade. Todos os outros podem ser saltados com um botão visível, nunca escondido.

3. **Pré-preencher em vez de perguntar.** Escolher a categoria "Unhas" deve produzir imediatamente uma
   lista de serviços típicos com preços e durações realistas, editáveis. A pessoa corrige em vez de criar.
   Esta é a alavanca mais forte de todo o documento: reduz o passo mais pesado de ~4 minutos para ~40 segundos.

4. **Uma decisão por ecrã.** Em telemóvel, entre atendimentos, com as mãos ocupadas. Nada de formulários
   longos com dez campos.

5. **Guardar a cada passo.** O onboarding é retomável a partir de qualquer dispositivo, no ponto exato
   onde ficou. Ninguém termina isto de uma sentada.

6. **Nunca pedir agora o que se pode pedir depois.** Fotos de portfólio, políticas, redes sociais e dados
   fiscais podem ser pedidos ao longo dos primeiros dias, com contexto, em vez de num muro inicial.

7. **Mostrar o progresso e o que falta**, sempre com o benefício associado — "faltam 2 passos para
   apareceres nas buscas", nunca "perfil 55% completo".

---

## 13.3 Pontos de entrada

O onboarding não começa sempre no mesmo sítio, e o contexto muda o primeiro ecrã.

| Origem | Contexto | Adaptação |
|---|---|---|
| Site público → "Sou profissional" | Frio, a avaliar | Ecrã de valor antes do registo; foco no link e na agenda |
| Convite de estabelecimento | Já tem contexto e equipa | Salta categoria e localização (herda do estabelecimento); começa nos serviços |
| Indicação de outro profissional | Confiança emprestada | Mostra quem indicou; oferece o mesmo catálogo de serviços dessa pessoa como ponto de partida |
| Campanha por vertical (ex.: "para nail designers") | Categoria já conhecida | Salta o passo 2; entra direto na localização |
| Cliente que quer passar a profissional | Já tem conta | Salta o passo 1 inteiro |

Em todos os casos, o número de passos visível na barra de progresso reflete o percurso real — nunca
mostrar 9 passos a quem só vai fazer 6.

---

## 13.4 Os nove passos

Orçamento de tempo total: **7 minutos**. A coluna "orçamento" é requisito de desenho — se um passo o
excede em teste com utilizadores, é redesenhado, não aceite.

| # | Passo | Obrigatório | Orçamento | Saltável |
|---|---|---|---|---|
| 1 | Registo | Sim | 45 s | — |
| 2 | Atividade e especialidades | Sim | 30 s | — |
| 3 | Onde atendes | Não | 45 s | Sim |
| 4 | Serviços e preços | **Sim** | 90 s | — |
| 5 | Horários | **Sim** | 60 s | — |
| 6 | Perfil (foto e bio) | Não | 60 s | Sim |
| 7 | Portfólio | Não | 90 s | Sim |
| 8 | Políticas | Não | 30 s | Sim |
| 9 | Publicar e partilhar | — | 30 s | — |

### Passo 1 — Registo

**Objetivo:** identidade verificada com o mínimo de atrito.

| Campo | Tipo | Validação |
|---|---|---|
| Telemóvel **ou** email | um dos dois | E.164 / formato válido; unicidade (RN-001) |
| Código OTP | 6 dígitos | 10 min, 5 tentativas (RN-002) |
| Nome | texto | 2–60 caracteres |

- **Telemóvel primeiro** para profissionais: é o identificador que usam e o canal onde respondem.
- Sem password neste passo; pode ser definida depois, nas definições.
- Aceitação dos termos por consentimento explícito e registado, com a versão aceite.

```text
+-----------------------------------+
|  Comeca a receber marcacoes       |
|                                   |
|  A tua agenda, o teu portfolio    |
|  e novos clientes num so lugar.   |
|                                   |
|  Telemovel                        |
|  [ +351 ___ ___ ___           ]   |
|                                   |
|        [   Continuar   ]          |
|                                   |
|  Ja tens conta? Entrar            |
+-----------------------------------+
```

### Passo 2 — Atividade e especialidades

**Objetivo:** conhecer a categoria, porque é ela que pré-preenche tudo o que vem a seguir.

| Campo | Tipo | Notas |
|---|---|---|
| Categoria principal | escolha única | 8 categorias de topo, com ícone |
| Especialidades | escolha múltipla | Sugeridas pela categoria; máx. 6; campo livre permitido |

Escolha única na categoria é deliberado: determina o catálogo de serviços, o horário predefinido e a
taxonomia de busca. Quem faz unhas **e** pestanas escolhe a principal e acrescenta a segunda como
especialidade — pode adicionar serviços de ambas depois, sem ambiguidade no arranque.

### Passo 3 — Onde atendes

**Objetivo:** modalidade e geolocalização. Saltável, mas com o custo explicado.

| Campo | Tipo | Notas |
|---|---|---|
| Modalidades | múltipla | No meu espaço · Em casa do cliente · Em casa do profissional |
| Morada | texto com sugestão | Geocodificada; só a zona é pública até haver confirmação |
| Raio de deslocação | slider 1–30 km | Só se atende ao domicílio; predefinido 10 km |
| Taxa de deslocação | valor | Opcional; predefinido 0 |

Se for saltado, o perfil é publicável apenas por link direto, sem geolocalização — não aparece em buscas
por proximidade. A interface diz exatamente isso, sem drama e sem bloquear.

### Passo 4 — Serviços e preços · *o passo decisivo*

**Objetivo:** ter serviços reserváveis em menos de 90 segundos.

Ao entrar, a lista **já vem preenchida** com 5 a 8 serviços típicos da categoria, todos pré-selecionados,
com duração e preço medianos de mercado, editáveis em linha (catálogo em §13.5).

```text
+-------------------------------------+
| Os teus servicos                    |
| Escolhemos os mais comuns. Ajusta   |
| os precos ou remove o que nao fazes.|
|                                     |
| [x] Manicure                        |
|     [30] min        [ 15 ] EUR      |
| [x] Manicure com verniz gel         |
|     [60] min        [ 25 ] EUR      |
| [x] Unhas de gel - aplicacao        |
|     [90] min        [ 35 ] EUR      |
| [x] Manutencao de gel               |
|     [75] min        [ 28 ] EUR      |
| [ ] Pedicure                        |
|     [45] min        [ 20 ] EUR      |
|                                     |
| + Adicionar outro servico           |
|                                     |
|       [    Continuar    ]           |
+-------------------------------------+
```

- Mínimo para avançar: **1 serviço** ativo com duração e preço.
- Buffers **não** são pedidos aqui — herdam o valor predefinido da categoria e ajustam-se depois.
  Perguntar por "tempo de limpeza entre clientes" durante o registo perde gente.
- Preço "sob consulta" está disponível mas nunca vem predefinido: um perfil sem preços converte muito pior.

### Passo 5 — Horários

**Objetivo:** ter disponibilidade real. Sem isto não há produto.

A grelha semanal vem preenchida com o padrão da categoria (§13.6). A pessoa desliga dias e ajusta horas.

```text
+-------------------------------------+
| Quando trabalhas?                   |
|                                     |
| Seg  [ desligado ]                  |
| Ter  [09:00] - [19:00]              |
| Qua  [09:00] - [19:00]              |
| Qui  [09:00] - [19:00]              |
| Sex  [09:00] - [20:00]              |
| Sab  [09:00] - [17:00]              |
| Dom  [ desligado ]                  |
|                                     |
| Pausa de almoco  [13:00] - [14:00]  |
| Aplicar a todos os dias      [x]    |
|                                     |
| Com estes horarios tens             |
| 34 horas disponiveis por semana.    |
|                                     |
|       [    Continuar    ]           |
+-------------------------------------+
```

- "Copiar para os restantes dias" num único toque.
- A pausa de almoço é criada como **bloqueio recorrente**, não como duas janelas de trabalho — é mais
  fácil de alterar depois e não fragmenta o horário no motor de disponibilidade.
- O feedback das horas semanais torna concreto o que a pessoa acabou de configurar. É também o primeiro
  sinal de erro: quem vê "4 horas por semana" percebe imediatamente que se enganou.

### Passo 6 — Perfil

| Campo | Tipo | Notas |
|---|---|---|
| Fotografia | upload ou câmara | Rosto ou logótipo; recorte quadrado assistido |
| Headline | texto, máx. 80 | Pré-preenchida: "Nail designer em Alvalade" |
| Bio | texto, máx. 500 | Três sugestões prontas, editáveis |
| Redes sociais | Instagram, TikTok | Opcional; base para importar portfólio na fase 3 |

Saltável, mostrando o impacto. Qualquer afirmação quantificada ("perfis com foto recebem mais marcações")
só entra na interface quando existirem dados reais — nunca inventada.

### Passo 7 — Portfólio

- Upload múltiplo, direto da galeria do telemóvel.
- Mínimo sugerido: 3 fotos. Metadados (título, serviço associado) **não** são pedidos aqui — são
  sugeridos depois, no painel, com contexto.
- Saltável, com lembrete no dia seguinte.
- Compressão e remoção de EXIF no cliente antes do upload (doc 09).

### Passo 8 — Políticas

| Campo | Predefinição | Notas |
|---|---|---|
| Confirmação das marcações | **Automática** | Alternativa: aprovar cada pedido |
| Antecedência mínima | 2 horas | slider |
| Cancelamento gratuito até | 12 horas antes | slider |

Predefinições deliberadas: a confirmação automática converte muito melhor e cria o hábito de confiar na
agenda. Quem precisa de aprovar muda em dois toques — mas a maioria nunca altera o predefinido, e o
predefinido deve ser o que funciona melhor para ambos os lados.

### Passo 9 — Publicar · *o momento "aha"*

```text
+-------------------------------------+
|      O teu perfil esta no ar        |
|                                     |
|   prihora.pt/ana-nails               |
|   [ Copiar ]     [ Ver perfil ]     |
|                                     |
|   +-----------------------------+   |
|   |                             |   |
|   |        [ QR CODE ]          |   |
|   |                             |   |
|   +-----------------------------+   |
|                                     |
|   [ Partilhar nos stories ]         |
|   [ Poe o link na tua bio ]         |
|                                     |
|   Faltam 2 coisas para apareceres   |
|   nas buscas:                       |
|     - 3 fotos de trabalhos          |
|     - foto de perfil                |
|   [ Fazer agora ]      [ Depois ]   |
+-------------------------------------+
```

- O **slug** é gerado do nome, com edição em linha e verificação de disponibilidade em tempo real
  (RN-006, RN-007).
- A imagem para stories é gerada no servidor com a foto, o nome, os serviços principais e o link.
- Com completude < 70, a mensagem é sobre **aparecer nas buscas**, nunca sobre percentagens — e deixa
  claro que o link direto já funciona desde já.

---

## 13.5 Catálogo pré-preenchido por categoria

Dados de arranque (*seed*) da tabela `services` canónicos, geridos em backoffice (B4). Preços indicativos
de mercado em Portugal, a **calibrar por zona** antes do lançamento — um preço predefinido desajustado é
pior do que nenhum, porque ancora mal e faz a pessoa duvidar do produto.

Marcados com ● os que vêm pré-selecionados.

### Unhas

| ● | Serviço | Duração | Preço | Buffer |
|---|---|---|---|---|
| ● | Manicure | 30 min | €15 | 5 |
| ● | Manicure com verniz gel | 60 min | €25 | 10 |
| ● | Unhas de gel — aplicação | 90 min | €35 | 10 |
| ● | Manutenção de gel | 75 min | €28 | 10 |
| ● | Pedicure | 45 min | €20 | 10 |
| | Pedicure com verniz gel | 60 min | €28 | 10 |
| | Remoção de gel | 30 min | €10 | 5 |
| | Nail art (por unha) | 15 min | €5 | 0 |

### Cabelo

| ● | Serviço | Duração | Preço | Buffer |
|---|---|---|---|---|
| ● | Corte | 45 min | €18 | 10 |
| ● | Corte e brushing | 60 min | €28 | 10 |
| ● | Brushing | 30 min | €15 | 5 |
| ● | Coloração de raiz | 90 min | €35 | 15 |
| ● | Madeixas | 150 min | €60 | 15 |
| | Tratamento capilar | 45 min | €25 | 10 |
| | Penteado | 60 min | €35 | 10 |
| | Corte criança | 30 min | €12 | 5 |

### Barba

| ● | Serviço | Duração | Preço | Buffer |
|---|---|---|---|---|
| ● | Corte de cabelo | 30 min | €12 | 5 |
| ● | Corte e barba | 45 min | €18 | 5 |
| ● | Barba | 20 min | €8 | 5 |
| ● | Corte à máquina | 20 min | €10 | 5 |
| | Corte criança | 30 min | €10 | 5 |
| | Barba com toalha quente | 30 min | €12 | 5 |

### Tatuagem

| ● | Serviço | Duração | Preço | Buffer |
|---|---|---|---|---|
| ● | Consulta e orçamento | 30 min | €0 | 10 |
| ● | Tatuagem pequena | 60 min | €50 | 20 |
| ● | Sessão (1 hora) | 60 min | €70 | 20 |
| ● | Sessão (meio dia) | 240 min | €250 | 30 |
| | Sessão (dia inteiro) | 420 min | €400 | 30 |
| | Retoque | 45 min | €0 | 20 |

Nota: nesta categoria o tipo de preço predefinido é **"desde"**, não fixo — o valor depende do tamanho e
da complexidade. É a exceção à regra de §13.4.

### Massagem

| ● | Serviço | Duração | Preço | Buffer |
|---|---|---|---|---|
| ● | Massagem de relaxamento | 60 min | €40 | 15 |
| ● | Massagem terapêutica | 60 min | €45 | 15 |
| ● | Drenagem linfática | 60 min | €45 | 15 |
| ● | Massagem desportiva | 60 min | €50 | 15 |
| | Massagem de costas | 30 min | €25 | 10 |
| | Massagem com pedras quentes | 75 min | €55 | 20 |

### Estética

| ● | Serviço | Duração | Preço | Buffer |
|---|---|---|---|---|
| ● | Limpeza de pele | 60 min | €40 | 15 |
| ● | Depilação — perna completa | 45 min | €18 | 10 |
| ● | Depilação — axilas | 15 min | €6 | 5 |
| ● | Depilação — buço | 10 min | €5 | 5 |
| ● | Depilação — virilha | 30 min | €12 | 10 |
| | Peeling químico | 60 min | €55 | 15 |
| | Radiofrequência facial | 45 min | €45 | 15 |

### Maquilhagem

| ● | Serviço | Duração | Preço | Buffer |
|---|---|---|---|---|
| ● | Maquilhagem social | 60 min | €40 | 15 |
| ● | Maquilhagem de noiva | 90 min | €120 | 30 |
| ● | Maquilhagem de dia | 45 min | €30 | 15 |
| | Prova de noiva | 60 min | €50 | 15 |
| | Aula de automaquilhagem | 90 min | €60 | 15 |

### Sobrancelhas e pestanas

| ● | Serviço | Duração | Preço | Buffer |
|---|---|---|---|---|
| ● | Design de sobrancelhas | 30 min | €12 | 5 |
| ● | Sobrancelhas com henna | 45 min | €20 | 10 |
| ● | Laminação de sobrancelhas | 60 min | €35 | 10 |
| ● | Extensão de pestanas — clássica | 120 min | €45 | 15 |
| ● | Manutenção de pestanas | 75 min | €30 | 15 |
| | Extensão de pestanas — volume russo | 150 min | €60 | 15 |
| | Lifting de pestanas | 60 min | €35 | 10 |

---

## 13.6 Horários predefinidos por categoria

| Categoria | Dias | Horário | Pausa |
|---|---|---|---|
| Unhas | Ter–Sáb | 10:00–19:00 (Sáb até 17:00) | 13:00–14:00 |
| Cabelo | Ter–Sáb | 09:30–19:00 (Sáb até 18:00) | 13:00–14:00 |
| Barba | Ter–Sáb | 09:00–19:00 (Sáb até 18:00) | 13:00–14:00 |
| Tatuagem | Ter–Sáb | 12:00–20:00 | — |
| Massagem | Seg–Sex + Sáb manhã | 10:00–20:00 (Sáb 10:00–14:00) | 13:00–14:00 |
| Estética | Seg–Sex + Sáb manhã | 10:00–19:00 (Sáb 10:00–14:00) | 13:00–14:00 |
| Maquilhagem | Ter–Sáb | 09:00–19:00 | — |
| Sobrancelhas e pestanas | Ter–Sáb | 10:00–19:00 | 13:00–14:00 |

Segunda-feira fechada é o padrão do setor em Portugal e deve ser o predefinido — quem trabalha à segunda
liga o dia num toque, o que é menos trabalho do que desligá-lo.

---

## 13.7 Persistência, retoma e estados

O onboarding é uma máquina de estados persistida, não um formulário em memória.

```text
+-------------+   passo 1    +----------+   passos 2-8   +-----------+
| nao_iniciado|------------->| em_curso |--------------->| publicado |
+-------------+              +----------+                +-----------+
                                  |                            |
                          abandono (>24h)              despublicar
                                  v                            v
                            +-----------+                 +--------+
                            | abandonado|                 | pausado|
                            +-----------+                 +--------+
```

| Campo em `professionals` | Uso |
|---|---|
| `onboarding_step` | Último passo concluído (0–9) |
| `onboarding_started_at` / `published_at` | Medição de tempo |
| `onboarding_skipped_steps` | int[] — que passos foram saltados, para os lembretes |
| `status` | draft → active na publicação |

**Regras de retoma**

| # | Regra |
|---|---|
| O-01 | Cada passo grava ao avançar. Fechar o browser nunca perde trabalho. |
| O-02 | Ao voltar a entrar, a pessoa retoma no passo seguinte ao último concluído, com o preenchido intacto. |
| O-03 | É possível navegar para trás e alterar qualquer passo já concluído sem perder os posteriores. |
| O-04 | O onboarding pode ser retomado em qualquer dispositivo — o estado vive no servidor, nunca só no cliente. |
| O-05 | Passos saltados ficam registados e voltam como sugestões no painel, uma de cada vez, nunca todas juntas. |
| O-06 | Após 24 h em `em_curso` sem atividade, um email/SMS de retoma com ligação direta ao passo exato. Máximo 2 lembretes (24 h e 72 h), depois silêncio. |
| O-07 | O perfil só é visível publicamente depois do passo 9. Antes disso o slug já está reservado, mas devolve 404. |

---

## 13.8 Depois de publicar — os primeiros 14 dias

Publicar não é o fim. A ativação real acontece na primeira marcação, e o produto tem de a perseguir.

### Lista de tarefas no painel

Substitui o "perfil 55% completo" por tarefas com benefício explícito, ordenadas por impacto:

```text
+-------------------------------------+
| Para receberes mais marcacoes       |
|                                     |
| [x] Publicar o perfil               |
| [x] Adicionar servicos              |
| [ ] Adicionar 3 fotos de trabalhos  |
|     Aparecer nas buscas             |
| [ ] Adicionar foto de perfil        |
|     Aparecer nas buscas             |
| [ ] Partilhar o link na bio         |
|     A forma mais rapida de receber  |
|     a primeira marcacao             |
| [ ] Importar os teus clientes       |
+-------------------------------------+
```

A lista desaparece assim que a completude chega a 70 **e** existe a primeira marcação. Uma lista de
tarefas eterna transforma-se em ruído e passa a ser ignorada.

### Sequência de acompanhamento

| Momento | Canal | Conteúdo | Condição |
|---|---|---|---|
| Imediato | Email | Link, QR e imagem para stories | Sempre |
| Dia 1 | Push/email | "Já partilhaste o teu link?" com o kit | Se `link_shared` não ocorreu |
| Dia 2 | Push | "Adiciona 3 fotos para apareceres nas buscas" | Se completude < 70 |
| Dia 3 | Email | "Importa os teus clientes" | Se base de clientes vazia |
| Dia 5 | Push | "A tua agenda de amanhã está livre" | Se 0 marcações |
| Dia 7 | Email | Resumo: visitas ao perfil, marcações, o que falta | Sempre |
| Dia 10 | Push | Sugestão de "Disponível agora" | Se há vagas hoje |
| Dia 14 | Email | Balanço das duas semanas e próximo passo | Sempre |

Toda esta sequência para imediatamente após a primeira marcação recebida — nessa altura o conteúdo muda
para gestão, não para ativação. Frequência máxima: **uma mensagem por dia**, e sempre com opção de
desligar num toque.

### Migração de dados existentes

Oferecida **depois** de publicar, nunca durante o onboarding — é a tarefa mais pesada e mataria a
conclusão se estivesse no caminho crítico.

| Origem | Método | Fase |
|---|---|---|
| Contactos do telemóvel | Seleção múltipla, com consentimento explícito | MVP |
| CSV (nome, telemóvel, email) | Upload com mapeamento de colunas e pré-visualização | MVP |
| Marcações futuras já combinadas | Criação manual assistida, em lista rápida | MVP |
| Google Calendar | Importação e sincronização bidirecional | Fase 2 |
| Instagram | Importação de portfólio | Fase 3 |

**Nota de privacidade:** importar contactos significa carregar dados pessoais de terceiros. Exige
consentimento informado, aviso claro da finalidade e possibilidade de eliminar em bloco. Esta importação
cai no âmbito de [AD-05](11-decisoes-e-riscos.md) e precisa de decisão jurídica antes de ser construída.

---

## 13.9 Variante — Onboarding por convite de estabelecimento

```text
Gestor convida por email/telemovel
   |
   v
Convidado recebe ligacao com contexto ("A Studio Bella convidou-te")
   |
   +-- ja tem conta Prihora -> aceitar/recusar em 1 toque -> entra na equipa
   |
   +-- nao tem conta -> onboarding reduzido:
         passo 1  Registo
         passo 2  Especialidades              (categoria herdada do estabelecimento)
         passo 4  Servicos                    (pre-selecionados do catalogo do estabelecimento,
                                               com precos herdados e editaveis se o papel permitir)
         passo 5  Horarios                    (pre-preenchidos com o horario do estabelecimento)
         passo 6  Perfil
         passo 9  Publicar
```

- Passos 3 e 8 desaparecem: localização e políticas herdam-se do estabelecimento.
- Orçamento de tempo: **4 minutos**.
- O profissional convidado mantém perfil próprio e pode sair da equipa levando a sua agenda e o seu
  histórico ([RN-009](04-regras-de-negocio.md)) — o que deve ser dito explicitamente no convite.

## 13.10 Onboarding do cliente

Não existe como percurso separado, e isso é deliberado. O cliente identifica-se **dentro** do fluxo de
reserva, o mais tarde possível (ecrã C-06 do [doc 06](06-fluxos-e-telas.md)):

```text
Escolhe profissional -> escolhe servico -> escolhe horario -> OTP -> confirma
                                                              ^
                                                      unico momento de registo
```

- Campos: telemóvel ou email + OTP + nome. Nada mais.
- Preferências, favoritos e foto são pedidos depois, em contexto, nunca à entrada.
- Um ecrã de registo antes de escolher o horário custaria uma perda de conversão que nenhuma
  funcionalidade posterior compensa.

---

## 13.11 Instrumentação

Cada passo emite [EVT-018](10-metricas-e-kpis.md) `pro_onboarding_step`:

```text
{
  step: 1..9,
  step_name: "servicos",
  action: "entered" | "completed" | "skipped" | "back",
  duration_ms,
  entry_point: "site" | "invite" | "referral" | "campaign" | "client_upgrade",
  category?,
  prefill_kept: 0..1,       // fracao dos valores pre-preenchidos que ficaram sem edicao
  items_count?              // servicos selecionados, dias ativos, fotos carregadas
}
```

`prefill_kept` é a métrica que diz se o catálogo predefinido está calibrado. Se ficar consistentemente
abaixo de 0,5 numa categoria, os preços ou durações estão errados para o mercado e devem ser revistos
em backoffice — sem tocar em código.

**Painel de onboarding (semanal)**

| Visualização | Serve para |
|---|---|
| Funil por passo, com queda absoluta e relativa | Encontrar o passo a redesenhar |
| Tempo mediano por passo vs. orçamento de §13.4 | Detetar passos que excedem o desenho |
| Taxa de "saltar" por passo | Perceber o que não devia estar no fluxo |
| `prefill_kept` por categoria | Calibrar o catálogo |
| Conclusão por ponto de entrada | Comparar canais de aquisição |
| Tempo até à primeira marcação, por percurso | Ligar onboarding a valor real |

---

## 13.12 Critérios de aceite

Complementam [US-040](07-user-stories.md).

```gherkin
Cenário: pré-preenchimento por categoria
  Dado que escolho a categoria "Unhas" no passo 2
  Quando chego ao passo 4
  Então vejo pelo menos 5 serviços já preenchidos com duração e preço
  E os mais comuns estão pré-selecionados
  E posso concluir o passo sem escrever nada, apenas confirmando

Cenário: mínimo viável para publicar
  Dado que concluí registo, atividade, 1 serviço e horários
  E saltei localização, perfil, portfólio e políticas
  Quando chego ao passo 9
  Então consigo publicar
  E recebo o meu link, QR e imagem para stories
  E vejo exatamente o que falta para aparecer nas buscas

Cenário: retoma noutro dispositivo
  Dado que concluí o passo 5 no telemóvel
  Quando entro no computador
  Então retomo no passo 6 com tudo o que preenchi intacto

Cenário: navegar para trás
  Dado que estou no passo 7
  Quando volto ao passo 4 e altero o preço de um serviço
  Então a alteração é guardada
  E regresso ao passo 7 sem perder o que já tinha feito

Cenário: horários geram disponibilidade real
  Dado que defini Ter–Sáb 10:00–19:00 com pausa 13:00–14:00
  E criei um serviço de 60 minutos
  Quando abro o meu perfil público
  Então vejo slots reais na próxima terça
  E não vejo nenhum slot entre as 13:00 e as 14:00

Cenário: slug em tempo real
  Quando escrevo um slug já ocupado
  Então vejo imediatamente que não está disponível
  E são-me sugeridas alternativas
  E não consigo publicar até escolher um livre

Cenário: lembrete de retoma
  Dado que abandonei no passo 5 há 24 horas
  Então recebo uma mensagem com ligação direta ao passo 5
  E, se não voltar, recebo no máximo mais uma às 72 horas

Cenário: onboarding por convite
  Dado que fui convidado por um estabelecimento
  Então não me são pedidas localização nem políticas
  E os serviços vêm pré-selecionados do catálogo do estabelecimento
  E a barra de progresso mostra apenas os passos que vou fazer
```

---

## 13.13 Anti-padrões

Erros comuns neste tipo de fluxo. Estão aqui para poderem ser recusados em revisão de código com uma
referência, em vez de discutidos caso a caso.

| Anti-padrão | Porquê falha | O que fazer |
|---|---|---|
| Pedir tudo antes de mostrar valor | A pessoa não sabe ainda se vale a pena | Só 3 passos obrigatórios; o valor aparece no passo 9 |
| Ecrã de boas-vindas com carrossel de 4 slides | Toda a gente salta; adiciona 15 s de atrito | Uma frase no passo 1 e nada mais |
| Pedir dados fiscais no registo | Sinaliza custo antes de qualquer benefício | Só quando subscrever um plano pago |
| Exigir fotografia de perfil | É o passo com maior abandono em telemóvel | Saltável, relembrado depois |
| Barra "perfil 55% completo" | Mede o esforço da pessoa, não o benefício dela | Tarefas com o benefício explícito |
| Formulário único e longo | Ilegível em telemóvel; erro num campo perde tudo | Uma decisão por ecrã |
| Perguntar buffers e antecedência mínima no registo | Vocabulário que a pessoa ainda não tem | Predefinidos por categoria, ajustáveis depois |
| Importar clientes durante o onboarding | A tarefa mais pesada, no pior momento | Depois de publicar |
| Bloquear a publicação até 100% completo | Impede o "aha" e mata a ativação | Publicar cedo; melhorar depois |
| Onboarding só disponível em computador | O público-alvo gere o negócio pelo telemóvel | Mobile-first, sem exceções |
