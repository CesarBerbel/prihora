# 06 — Fluxos e telas

## 6.1 Inventário de ecrãs (MVP)

### App Cliente (web responsiva, mobile-first)

| Código | Ecrã | Rota |
|---|---|---|
| C-01 | Home / descoberta por intenção | `/` |
| C-02 | Resultados da busca | `/procurar` |
| C-03 | Perfil público do profissional | `/:slug` |
| C-04 | Seleção de serviço | `/:slug/reservar` |
| C-05 | Seleção de data e hora | `/:slug/reservar/:serviceId` |
| C-06 | Identificação (OTP) | `/entrar` |
| C-07 | Revisão e confirmação | `/:slug/reservar/:serviceId/confirmar` |
| C-08 | Marcação criada (sucesso / a aguardar aprovação) | `/marcacoes/:code` |
| C-09 | As minhas marcações | `/marcacoes` |
| C-10 | Detalhe da marcação | `/marcacoes/:code` |
| C-11 | Cancelar / remarcar | `/marcacoes/:code/alterar` |
| C-12 | Favoritos | `/favoritos` |
| C-13 | Avaliar atendimento | `/marcacoes/:code/avaliar` |
| C-14 | A minha conta e privacidade | `/conta` |

### Painel Profissional

| Código | Ecrã | Rota |
|---|---|---|
| P-01 | Onboarding (9 passos) | `/pro/onboarding` |
| P-02 | Dashboard | `/pro` |
| P-03 | Agenda (dia/semana/mês) | `/pro/agenda` |
| P-04 | Detalhe/edição de marcação | `/pro/agenda/:id` |
| P-05 | Nova marcação manual | `/pro/agenda/nova` |
| P-06 | Pedidos pendentes | `/pro/pedidos` |
| P-07 | Serviços | `/pro/servicos` |
| P-08 | Disponibilidade e horários | `/pro/disponibilidade` |
| P-09 | Bloqueios e férias | `/pro/disponibilidade/bloqueios` |
| P-10 | Clientes | `/pro/clientes` |
| P-11 | Ficha de cliente | `/pro/clientes/:id` |
| P-12 | Portfólio | `/pro/portfolio` |
| P-13 | Perfil público (editor + pré-visualização) | `/pro/perfil` |
| P-14 | Avaliações | `/pro/avaliacoes` |
| P-15 | Relatórios | `/pro/relatorios` |
| P-16 | Equipa (Business) | `/pro/equipa` |
| P-17 | Definições | `/pro/definicoes` |

### Backoffice

`/admin` com secções: utilizadores, profissionais, estabelecimentos, categorias, moderação,
denúncias, métricas, definições de ranking, auditoria.

---

## 6.2 Fluxo — Reserva pelo marketplace

```text
C-01 Home
  | escolhe: servico + quando + onde
  v
C-02 Resultados  --- sem resultados ---> estado vazio inteligente
  |                                      (alargar raio / outra data / servicos proximos)
  | toca no cartao       \
  |                       +-- ou toca direto num slot do cartao --> C-07
  v
C-03 Perfil publico
  | Reservar
  v
C-04 Servico  ->  C-05 Data e hora
  |
  v
C-06 OTP (so aqui; nunca antes)
  |
  v
C-07 Revisao: servico, profissional, data, duracao, preco, taxa, morada, politica
  | Confirmar --> validacao atomica (RN-070)
  |                   |
  |                   +-- SLOT_TAKEN --> volta a C-05 com slots atualizados e aviso
  v
C-08  modo auto      -> "Confirmado" + .ics + partilhar
      modo aprovacao -> "Pedido enviado" + prazo de resposta visivel
```

**Decisões de UX não negociáveis**

1. Pedir conta o mais tarde possível (C-06 só depois de escolher o horário).
2. Nunca mostrar lista vazia — sempre uma alternativa acionável.
3. O erro `SLOT_TAKEN` não pode fazer perder contexto: mantém serviço e dia, atualiza só as horas.
4. O preço total (com taxa de deslocação) tem de estar visível **antes** do botão de confirmar.

## 6.3 Fluxo — Aprovação pelo profissional

```text
Cliente reserva (modo aprovacao)
     |
     v
status = requested   (slot bloqueado, RN-042)
     |
     +--> notificacao ao profissional com Aceitar | Recusar
     |
     +--> job de expiracao agendado para approval_deadline_at (RN-063)
     |
   +-+--------------------+---------------------+
   |                      |                     |
 Aceitar               Recusar              Expirar
   |                      |                     |
   v                      v                     v
confirmed             declined              expired
   |                      |                     |
 notifica cliente     notifica cliente      notifica cliente
 + .ics               + motivo              + "nao houve resposta"
                      + alternativas        + alternativas
```

## 6.4 Fluxo — Cancelamento e remarcação

```text
Cliente abre C-10
  |
  +-- dentro da janela livre (RN-080)
  |     Cancelar -> confirmacao -> cancelled_by_client
  |                             -> notifica profissional
  |                             -> slot volta a ficar disponivel
  |
  +-- fora da janela
        Cancelar -> aviso explicito da politica
                 -> cancelado e registado como tardio (RN-081)

Remarcar (RN-082)
  escolhe novo slot -> transacao:
       cria nova marcacao (rescheduled_from = antiga)
       cancela a antiga
  falha na criacao -> nada muda, mensagem de erro
```

## 6.5 Fluxo — "Disponível agora"

```text
Dashboard: "Tens 1 vaga as 16:00"
  | toca em Disponivel agora
  v
Verifica se existe slot livre nas proximas N horas (RN-052)
  | nao ha -> recusa com explicacao ("nao tens slots livres ate as 20:00")
  | ha     -> cria availability_window (RN-051)
  v
Boost no ranking para buscas "agora"/"hoje" dentro do raio (RN-053)
  |
  +-- slot preenchido -> termina a janela (se configurado)
  +-- tempo esgotado  -> termina automaticamente
```

## 6.6 Fluxo — Onboarding do profissional

```text
P-01 passos 1..9 (ver doc 02, 2.5)
  | cada passo grava progresso; retomavel
  | obrigatorios: registo, servicos, horarios
  v
Publicar
  +-> gera slug, QR code, imagem para stories
  +-> calcula completeness_score (RN-110)
  +-> score >= 70 -> listado no marketplace
      score <  70 -> so link direto + cartao "faltam X para apareceres nas buscas"
```

---

## 6.7 Wireframes textuais

### C-01 — Home

```text
+---------------------------------+
|  Prihora                      = |
+---------------------------------+
|                                 |
|   O que procuras hoje?          |
|  +---------------------------+  |
|  | (busca) servico ou nome   |  |
|  +---------------------------+  |
|                                 |
|  [Unhas] [Cabelo] [Barba]       |
|  [Tatuagem] [Massagem]          |
|  [Estetica] [Maquilhagem]       |
|  [Sobrancelhas e cilios]        |
|                                 |
|  Quando?                        |
|  (Agora) (Hoje) (Amanha) (Data) |
|                                 |
|  Onde?                          |
|  [ Perto de mim              v] |
|                                 |
|         [  Procurar  ]          |
|                                 |
|  --- Disponivel agora perto --- |
|  [ carrossel de cartoes ]       |
+---------------------------------+
```

### C-02 — Resultados

```text
+---------------------------------+
| <  Unhas . Hoje . Lisboa    (f) |
| [Preco][Distancia][Nota][Casa]  |
+---------------------------------+
| +-----------------------------+ |
| | (foto)  Ana Nails           | |
| |         4,9 (132) . 2,1 km  | |
| |         Manicure desde 20 EUR||
| |  Hoje: (14:30)(16:00)(17:30)| |  <- tocar no slot reserva direto
| +-----------------------------+ |
| +-----------------------------+ |
| | (foto)  Studio Bella        | |
| |         4,7 (88) . 3,4 km   | |
| |         Gel desde 28 EUR    | |
| |  Hoje: (15:00)(18:00)       | |
| +-----------------------------+ |
|                                 |
| Sem horario hoje? Ver amanha >  |
+---------------------------------+
```

### C-03 — Perfil público

```text
+---------------------------------+
| [ capa ]                        |
| (foto)  Ana Nails               |
|         Nail designer . Alvalade|
|         4,9 (132) . 2,1 km      |
|         [Partilhar]  [Favorito] |
+---------------------------------+
| Servicos                        |
|  Manicure         30min   20 EUR|
|  Gel              60min   28 EUR|
|  Extensao         90min   45 EUR|
+---------------------------------+
| Portfolio  [#][#][#][#]  ver +  |
+---------------------------------+
| Proximos horarios               |
|  Hoje   14:30  16:00  17:30     |
|  Amanha 10:00  11:30  ...       |
+---------------------------------+
| Avaliacoes (132)                |
|  Qualidade 5,0 . Pontualidade 4,8|
|  [ lista ]                      |
+---------------------------------+
| Onde [ mapa ]     Politicas  v  |
+---------------------------------+
|        [   Reservar   ]         |  <- CTA fixo
+---------------------------------+
```

### P-02 — Dashboard

```text
+-------------------------------------------+
| Ola, Ana                          (3)     |
+-------------------------------------------+
| ! 2 pedidos a aguardar resposta    [Ver]  |
+-------------------------------------------+
| HOJE                                      |
|  5 atendimentos . 145 EUR previstos       |
|  2 clientes novos . 1 vaga livre          |
|  +-------------------------------------+  |
|  | AGORA 14:00 Maria S. . Gel . 28 EUR |  |
|  | [Iniciar] [Concluir] [Contactar]    |  |
|  +-------------------------------------+  |
|  Tens uma vaga as 16:00                   |
|  [ Ficar disponivel agora ]               |
+-------------------------------------------+
| ESTA SEMANA                               |
|  23 atendimentos . 680 EUR . 4 novos      |
|  Ocupacao ########__ 82%                  |
+-------------------------------------------+
| ORIGEM DOS CLIENTES                       |
|  Link direto  ########__ 45%              |
|  Marketplace  ######____ 35%              |
|  Manual       ####______ 20%              |
+-------------------------------------------+
```

### P-03 — Agenda (dia)

```text
+-------------------------------------------+
| <  Ter, 19 Ago  >    [Dia][Sem][Mes]  (+) |
+-------------------------------------------+
| 09:00 | Ines M. . Manicure     [direto]   |
| 09:30 | 20 EUR . confirmado               |
| 10:00 |                                   |
| 10:30 | Rita P. . Gel          [market.]  |
| 11:30 | 28 EUR . confirmado               |
| 12:00 ///// Almoco (bloqueio) /////       |
| 14:00 | Maria S. . Gel         [manual]   |
| 15:00 ..... livre .....    [+ marcar]     |
| 16:00 | Joana L. . Extensao    [market.]  |
| 17:30 ..... livre .....                   |
| 18:00 ----- fim do expediente -----       |
+-------------------------------------------+
```

### P-06 — Pedidos pendentes

```text
+-------------------------------------------+
| Pedidos (2)                               |
+-------------------------------------------+
| Maria Silva                    expira 18h |
| Extensao em Gel . 90min . 45 EUR          |
| Amanha, 15:00 . no estudio                |
| "Primeira vez, indicaram-me a Ana"        |
| [ Aceitar ]         [ Recusar ]           |
+-------------------------------------------+
| Carla Nunes                  expira 3h !  |
| Manicure . 30min . 20 EUR                 |
| Hoje, 17:30 . ao domicilio (Areeiro)      |
| [ Aceitar ]         [ Recusar ]           |
+-------------------------------------------+
```

## 6.8 Estados de erro e vazios (obrigatórios)

| Situação | Comportamento |
|---|---|
| Busca sem resultados | Sugerir alargar raio, outra data, categorias próximas. Registar `search_no_results` para o backoffice (B7). |
| Slot ocupado na submissão | Manter contexto, atualizar horas, mensagem clara. Não perder dados preenchidos. |
| Fora do raio de deslocação | Explicar a distância e sugerir modalidade no estabelecimento ou profissionais que servem a zona. |
| Profissional sem horário definido | Perfil não listado; CTA desativado com "ainda não publicou horários". |
| OTP falhado 5 vezes | Bloquear 15 min e oferecer canal alternativo. |
| Perda de rede na confirmação | Idempotência por chave de pedido — repetir não duplica a marcação. |
| Serviço desativado entre a busca e a reserva | Informar e sugerir serviços equivalentes do mesmo profissional. |
