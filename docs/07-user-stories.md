# 07 — User stories e critérios de aceite

Formato: história + critérios em Gherkin. Cada história referencia as regras de negócio (doc 04) que a governam.
Prioridade: **P0** = bloqueia o MVP · **P1** = MVP desejável · **P2** = pós-MVP.

---

## E1 — Identidade e conta

### US-001 · Entrar sem password · P0 · RN-002

> Como cliente, quero entrar com o meu email ou telemóvel e um código, para não ter de criar nem lembrar passwords.

```gherkin
Cenário: código válido
  Dado que introduzo um email válido
  Quando peço o código
  Então recebo um código de 6 dígitos válido por 10 minutos
  E ao introduzi-lo corretamente fico autenticado
  E sou devolvido exatamente ao ponto onde estava antes de entrar

Cenário: código expirado
  Dado que o código foi emitido há mais de 10 minutos
  Quando o introduzo
  Então vejo "código expirado" e a opção de pedir novo

Cenário: tentativas excedidas
  Dado que errei o código 5 vezes
  Quando tento novamente
  Então fico bloqueado durante 15 minutos
  E é-me oferecido o outro canal (SMS ou email)
```

### US-002 · Acumular papéis · P1 · RN-003, RN-004

> Como profissional, quero poder reservar serviços de outros profissionais com a mesma conta.

```gherkin
Cenário: profissional reserva noutro profissional
  Dado que tenho perfil profissional ativo
  Quando abro o perfil de outro profissional
  Então posso reservar normalmente como cliente

Cenário: auto-reserva bloqueada
  Quando tento reservar no meu próprio perfil
  Então a ação é bloqueada com explicação
```

---

## E2 — Descoberta e busca

### US-010 · Procurar por intenção · P0 · M1.1, M1.5

> Como cliente, quero dizer o que quero, quando e onde, para ver apenas profissionais que me servem.

```gherkin
Cenário: busca com disponibilidade
  Dado que escolho "Unhas", "Hoje" e "Perto de mim"
  Quando pesquiso
  Então vejo profissionais a até 10 km com pelo menos um slot livre hoje
  E cada cartão mostra nome, foto, nota, distância, preço mínimo e até 3 horas reais

Cenário: profissional sem disponibilidade no período
  Dado que a Ana não tem slots livres hoje
  Quando pesquiso com filtro "Hoje"
  Então a Ana não aparece na lista filtrada
  E aparece na lista sem filtro temporal com "próximo horário: amanhã 10:00"

Cenário: sem resultados
  Quando nenhuma combinação corresponde
  Então vejo sugestões acionáveis: alargar raio, mudar data, categorias próximas
  E o sistema regista o evento de busca sem resultados
```

### US-011 · Filtrar e ordenar · P0 · M1.5, M1.6

```gherkin
Cenário: filtros combinados
  Dado que aplico "até €30", "até 5 km" e "nota >= 4,5"
  Então todos os resultados cumprem as três condições em simultâneo
  E o número de resultados é exibido
  E cada filtro pode ser removido individualmente

Cenário: ordenação
  Quando ordeno por "mais cedo disponível"
  Então os resultados ficam ordenados pelo primeiro slot livre, ascendente
```

### US-012 · Filtrar por modalidade · P0 · RN-024, RN-141

```gherkin
Cenário: ao domicílio
  Dado que filtro por "ao domicílio" e indico a minha morada
  Então só vejo profissionais cujo raio de deslocação cobre a minha morada
  E o cartão mostra a taxa de deslocação, se existir
```

---

## E3 — Perfil público e reserva

### US-020 · Ver perfil público · P0 · M2

> Como cliente, quero ver serviços, preços, trabalhos e avaliações antes de decidir.

```gherkin
Cenário: perfil completo
  Quando abro prihora.pt/ana-nails
  Então vejo cabeçalho, serviços com preço e duração, portfólio, avaliações,
       próximos horários, localização, políticas e um botão de reserva sempre visível

Cenário: perfil novo sem avaliações
  Dado que o profissional tem menos de 3 avaliações
  Então não é exibida nota média
  E é exibido "Novo na Prihora" com o número de atendimentos concluídos
```

### US-021 · Reservar com confirmação automática · P0 · RN-062, RN-070

```gherkin
Cenário: reserva bem-sucedida
  Dado que a Ana tem modo automático e o slot das 15:00 está livre
  Quando confirmo a reserva
  Então a marcação fica em estado "confirmado"
  E recebo confirmação por email com ficheiro .ics
  E a Ana é notificada
  E o slot desaparece da disponibilidade pública em menos de 60 segundos

Cenário: slot tomado entretanto
  Dado que outro cliente confirmou o mesmo slot primeiro
  Quando submeto a reserva
  Então recebo o erro SLOT_TAKEN
  E vejo os horários atualizados do mesmo dia
  E as minhas escolhas anteriores (serviço, notas) são preservadas

Cenário: submissão repetida
  Dado que submeto duas vezes por falha de rede
  Então é criada apenas uma marcação (idempotência por chave de pedido)
```

### US-022 · Reservar com aprovação · P0 · RN-042, RN-063, RN-065

```gherkin
Cenário: pedido enviado
  Dado que a profissional exige aprovação
  Quando submeto a reserva
  Então a marcação fica "a aguardar aprovação"
  E o slot fica bloqueado para os restantes clientes
  E vejo até quando espero resposta

Cenário: pedido expira
  Dado que passaram 24 horas sem resposta
  Então a marcação passa a "expirado"
  E o slot volta a ficar disponível
  E sou notificado com sugestões de alternativas

Cenário: pedido recusado
  Quando a profissional recusa com motivo
  Então recebo o motivo e sugestões de horários alternativos da mesma profissional
```

### US-023 · Reservar ao domicílio · P0 · RN-140 a RN-144

```gherkin
Cenário: dentro do raio
  Dado que a minha morada está a 4 km e o raio é 8 km
  Quando reservo
  Então a taxa de deslocação é somada e exibida em separado antes de confirmar
  E o total é exibido antes do botão confirmar

Cenário: fora do raio
  Dado que a minha morada está a 15 km e o raio é 8 km
  Então a reserva é bloqueada com explicação da distância
  E são sugeridos profissionais que cobrem a minha zona

Cenário: privacidade da morada
  Dado que a marcação está "a aguardar aprovação"
  Então a profissional vê apenas a zona e o código postal
  Quando a marcação fica confirmada
  Então a profissional passa a ver a morada completa
```

### US-024 · Escolher "qualquer profissional" · P1 · RN-049, RN-072

```gherkin
Cenário: união de disponibilidades
  Dado um estabelecimento com 3 profissionais que fazem o serviço
  Quando escolho "qualquer profissional disponível"
  Então vejo a união dos slots livres dos três
  E ao confirmar, é-me atribuído um profissional concreto segundo a regra de prioridade
  E o nome do profissional atribuído aparece na confirmação
```

---

## E4 — Gestão da marcação pelo cliente

### US-030 · Cancelar dentro da política · P0 · RN-080, RN-081

```gherkin
Cenário: dentro da janela
  Dado que a janela livre é 12 h e faltam 30 h
  Quando cancelo
  Então a marcação é cancelada sem penalização
  E o slot volta a ficar disponível imediatamente
  E a profissional é notificada

Cenário: fora da janela
  Dado que faltam 4 h para o atendimento
  Quando cancelo
  Então vejo aviso explícito da política antes de confirmar
  E o cancelamento é registado como tardio no meu histórico
```

### US-031 · Remarcar · P0 · RN-082, RN-083

```gherkin
Cenário: remarcação bem-sucedida
  Quando escolho um novo horário disponível
  Então a marcação antiga é cancelada e a nova criada na mesma operação
  E a nova mantém a ligação à original
  E a profissional é notificada da alteração

Cenário: falha na criação da nova
  Dado que o novo slot foi ocupado no instante da submissão
  Então a marcação original mantém-se inalterada
  E vejo mensagem de erro com horários atualizados

Cenário: limite de remarcações
  Dado que já remarquei duas vezes
  Então a opção de remarcar deixa de estar disponível
  E é sugerido cancelar e criar nova marcação
```

### US-032 · Repetir serviço · P1 · M4.6

```gherkin
Cenário: agendar novamente
  Dado que tenho um atendimento concluído
  Quando toco em "agendar novamente"
  Então o serviço e o profissional vêm pré-selecionados
  E vou direto para a escolha de data e hora
  E a marcação criada tem origem "repeat"
```

---

## E5 — Onboarding e perfil do profissional

### US-040 · Concluir onboarding em menos de 8 minutos · P0 · doc 02 §2.5

```gherkin
Cenário: percurso completo
  Dado que escolho a categoria "Unhas"
  Então recebo uma lista sugerida de serviços típicos com duração e preço editáveis
  E posso aceitar todos com um toque
  E o horário semanal vem pré-preenchido com um padrão editável

Cenário: retoma
  Dado que abandono no passo 5
  Quando volto a entrar
  Então retomo exatamente no passo 5 com o já preenchido guardado

Cenário: publicação
  Quando concluo o onboarding
  Então recebo o meu link prihora.pt/<slug>, um QR code e uma imagem pronta para stories
  E vejo o meu score de completude e o que falta para entrar nas buscas
```

### US-041 · Gerir o link público · P0 · RN-006, RN-007

```gherkin
Cenário: slug disponível
  Quando escrevo "ana-nails"
  Então vejo em tempo real se está disponível
  E slugs reservados são rejeitados com explicação

Cenário: alterar slug
  Dado que já publiquei há mais de 30 dias
  Quando altero o slug
  Então o antigo passa a redirecionar para o novo durante 12 meses
  E fico com 1 alteração restante no ano
```

### US-042 · Aparecer no marketplace · P0 · RN-061, RN-110

```gherkin
Cenário: perfil incompleto
  Dado que o meu score de completude é 55
  Então o meu perfil não é listado nas buscas
  E o painel indica exatamente o que falta, com ação direta para cada item
  E o meu link direto continua a funcionar normalmente

Cenário: atingir o limiar
  Quando o score chega a 70
  Então passo a ser listado nas buscas
  E sou notificado de que já apareço no marketplace
```

---

## E6 — Serviços e disponibilidade

### US-050 · Criar serviço · P0 · RN-020 a RN-031

```gherkin
Cenário: serviço válido
  Quando crio "Gel" com 60 min, €28, modalidade no estúdio
  Então o serviço fica ativo e passa a gerar disponibilidade
  E aparece no meu perfil público

Cenário: buffers
  Dado que defino 10 min de buffer depois
  Então a agenda ocupa 70 min por marcação
  E o cliente continua a ver "60 min"

Cenário: alterar preço não afeta marcações existentes
  Dado que tenho marcações futuras a €28
  Quando altero o preço para €32
  Então as marcações existentes mantêm €28
  E as novas usam €32
```

### US-051 · Definir horário de trabalho · P0 · RN-043, RN-044

```gherkin
Cenário: intervalos múltiplos
  Quando defino terça 09:00-13:00 e 14:30-19:00
  Então não são oferecidos slots entre as 13:00 e as 14:30

Cenário: exceção por data
  Quando marco 15 de agosto como fechado
  Então nenhum slot é oferecido nesse dia, apesar do horário semanal
```

### US-052 · Bloquear horário · P0 · RN-040 (condição 7)

```gherkin
Cenário: bloqueio imediato
  Dado que o slot das 14:00 estava visível no marketplace
  Quando bloqueio as 14:00
  Então o slot deixa de ser oferecido em menos de 60 segundos
  E marcações já confirmadas nesse horário não são afetadas

Cenário: bloqueio sobre marcação existente
  Quando tento bloquear um período com marcação confirmada
  Então sou avisado e tenho de decidir explicitamente entre cancelar a marcação ou ajustar o bloqueio
```

### US-053 · Antecedência mínima · P0 · RN-046

```gherkin
Cenário: respeitar antecedência
  Dado que exijo 2 horas de antecedência e são 14:00
  Então o primeiro slot oferecido é às 16:00 ou depois
```

### US-054 · Ficar disponível agora · P1 · RN-051 a RN-055

```gherkin
Cenário: ativação com slot livre
  Dado que tenho as 16:00 livres e são 14:30
  Quando ativo "Disponível agora" por 3 horas
  Então ganho destaque nas buscas com filtro "agora" e "hoje" no meu raio
  E a janela termina automaticamente às 17:30

Cenário: ativação sem slot livre
  Dado que não tenho nenhum slot livre nas próximas 3 horas
  Quando tento ativar
  Então a ativação é recusada com explicação clara

Cenário: limite do plano gratuito
  Dado que já ativei 2 vezes esta semana no plano Free
  Então vejo o limite atingido e a opção de subscrever Pro
```

---

## E7 — Agenda do profissional

### US-060 · Ver a agenda do dia · P0 · P2.1, P2.2

```gherkin
Cenário: vista diária
  Quando abro a agenda
  Então vejo os compromissos do dia por ordem cronológica
  E cada um mostra cliente, serviço, hora, duração, valor, origem e estado
  E os buffers e bloqueios são visualmente distintos dos atendimentos
```

### US-061 · Criar marcação manual · P0 · RN-068, RN-090

```gherkin
Cenário: cliente novo em linha
  Quando crio marcação e escrevo um nome não existente
  Então posso criar o cliente ali mesmo com nome e telemóvel
  E a marcação fica com origem "manual"
  E o cliente passa a existir na minha base

Cenário: conflito de horário
  Quando escolho um horário sobreposto a outra marcação
  Então sou avisado do conflito
  E posso forçar (encaixe deliberado) mediante confirmação explícita

Cenário: registo retroativo
  Quando registo um atendimento de ontem
  Então é criado já em estado "concluído"
  E conta para as estatísticas e para o histórico do cliente
```

### US-062 · Aprovar ou recusar pedidos · P0 · RN-064, RN-065

```gherkin
Cenário: aceitar em um toque
  Dado que recebo notificação de novo pedido
  Quando toco em "Aceitar" na própria notificação
  Então a marcação fica confirmada sem passos adicionais
  E o cliente é notificado imediatamente

Cenário: recusar com motivo
  Quando recuso
  Então tenho de escolher um motivo da lista ou escrever um
  E o cliente recebe o motivo e alternativas
```

### US-063 · Marcar estados do atendimento · P0 · RN-086, RN-087

```gherkin
Cenário: concluir
  Quando marco como concluído
  Então o cliente fica elegível para avaliar após 1 hora
  E o valor entra na faturação realizada

Cenário: não compareceu
  Dado que passaram mais de 15 minutos da hora de início
  Quando marco "não compareceu"
  Então o contador de no-shows do cliente aumenta
  E o cliente é notificado e pode contestar durante 7 dias

Cenário: auto-conclusão
  Dado que uma marcação confirmada terminou há mais de 24 horas sem ação
  Então passa automaticamente a concluída
  E sou avisado antes de isso acontecer
```

---

## E8 — Clientes, portfólio e avaliações

### US-070 · Consultar ficha de cliente · P0 · P5.2

```gherkin
Cenário: histórico
  Quando abro a ficha de uma cliente
  Então vejo contactos, todos os atendimentos, total gasto, último e próximo atendimento,
       cancelamentos, no-shows e as minhas notas privadas
  E as notas privadas nunca são visíveis para a cliente
```

### US-071 · Publicar portfólio · P0 · P6

```gherkin
Cenário: upload
  Quando carrego uma foto
  Então é comprimida e são geradas as variantes necessárias
  E posso associá-la a um serviço e a uma categoria
  E ela aparece no meu perfil público após aprovação da moderação

Cenário: conteúdo impróprio
  Dado que a moderação automática sinaliza a imagem
  Então fica pendente de revisão manual e não é publicada entretanto
```

### US-072 · Avaliar atendimento · P0 · RN-100 a RN-105

```gherkin
Cenário: avaliação elegível
  Dado que tenho um atendimento concluído há 2 horas
  Quando abro o convite de avaliação
  Então posso pontuar cada critério de 1 a 5 e escrever um comentário opcional
  E a avaliação fica associada àquela marcação

Cenário: tentativa sem atendimento
  Dado que não tenho marcação concluída com este profissional
  Então não consigo avaliar de forma alguma

Cenário: janela fechada
  Dado que passaram 31 dias desde a conclusão
  Então já não consigo avaliar

Cenário: resposta do profissional
  Quando o profissional responde à minha avaliação
  Então a resposta aparece publicamente junto da avaliação
  E o profissional não pode responder uma segunda vez
```

---

## E9 — Estabelecimento

### US-080 · Convidar profissional para a equipa · P1 · RN-008, RN-009

```gherkin
Cenário: convite
  Quando convido por email
  Então a pessoa recebe convite e, ao aceitar, passa a membro com o papel atribuído
  E a agenda dela passa a aparecer na vista da equipa

Cenário: permissões
  Dado que sou "professional" numa equipa
  Então vejo apenas a minha agenda e os meus clientes
  E não tenho acesso a relatórios financeiros da equipa

Cenário: remoção com marcações futuras
  Quando removo um membro com marcações futuras
  Então sou obrigado a decidir o destino de cada marcação antes de concluir
```

---

## E10 — Backoffice

### US-090 · Moderar conteúdo · P0 · B5

```gherkin
Cenário: fila de moderação
  Quando abro a moderação
  Então vejo itens pendentes ordenados por antiguidade e por risco
  E posso aprovar ou rejeitar com motivo
  E toda a decisão fica registada na auditoria com autor e data
```

### US-091 · Ver procura sem oferta · P0 · B7

```gherkin
Cenário: lacunas do marketplace
  Quando abro as métricas
  Então vejo as combinações categoria + zona com mais buscas sem resultados
  E posso exportar a lista para orientar a aquisição de profissionais
```

### US-092 · Suspender profissional · P0 · RN-010

```gherkin
Cenário: suspensão
  Quando suspendo um profissional
  Então ele deixa de aparecer em buscas e no marketplace imediatamente
  E as marcações confirmadas mantêm-se e são sinalizadas ao suporte
  E o profissional é notificado com o motivo
```

---

## E11 — Notificações

### US-100 · Receber lembretes · P0 · RN-130, RN-134

```gherkin
Cenário: lembretes do cliente
  Dado que tenho marcação amanhã às 15:00
  Então recebo lembrete 24 h antes e outro 2 h antes
  E cada lembrete inclui ligação direta para cancelar ou remarcar

Cenário: horário de silêncio
  Dado que um lembrete cairia às 23:30
  Então é adiado para as 08:00, exceto se o atendimento for antes disso

Cenário: transacionais não desativáveis
  Quando desativo comunicações de marketing
  Então continuo a receber confirmações, alterações e cancelamentos
```

---

## E12 — Privacidade

### US-110 · Exportar e eliminar os meus dados · P0 · doc 09

```gherkin
Cenário: exportação
  Quando peço os meus dados
  Então recebo, em até 30 dias, um ficheiro legível com perfil, marcações, avaliações e consentimentos

Cenário: eliminação
  Quando peço a eliminação da conta
  Então os meus dados pessoais são anonimizados
  E as marcações concluídas permanecem pseudonimizadas para efeitos contabilísticos do profissional
  E sou informado por escrito do que é conservado e porquê
```
