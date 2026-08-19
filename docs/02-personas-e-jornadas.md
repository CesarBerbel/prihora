# 02 — Personas e jornadas

## 2.1 Personas

### P1 — Ana, 29 — Nail designer independente *(persona primária da oferta)*

Trabalha em casa, num quarto convertido em estúdio. 4 a 6 clientes por dia. Tem 3.400 seguidores no
Instagram e é lá que mostra o trabalho. Agenda no caderno e no WhatsApp.

- **Jobs to be done:** encher a agenda; parar de responder "quanto custa?" 20 vezes por dia;
  não perder o horário quando alguém falha; parecer profissional.
- **Dores:** perde 1h/dia em mensagens; esquece de anotar; buracos na agenda por cancelamento tardio;
  clientes que não aparecem.
- **Nível técnico:** usa o telemóvel para tudo, não usa computador. **Mobile-first é obrigatório.**
- **O que a faria abandonar:** ter de reintroduzir a agenda toda; a plataforma mostrar um horário que
  ela não tem; qualquer coisa que a faça parecer mal com o cliente.
- **Gatilho de adoção:** "põe este link na bio e deixas de responder mensagens de preço".

### P2 — Rui, 35 — Barbeiro, dono de barbearia com 3 cadeiras

Tem estabelecimento fixo. Ele e mais 2 barbeiros. Fluxo alto, serviços curtos e padronizados,
muito walk-in.

- **JTBD:** ver a agenda da equipa num ecrã; distribuir clientes entre cadeiras; saber o que cada
  barbeiro faturou.
- **Dores:** telefone toca durante o corte; não sabe a ocupação real; conflito entre agendas.
- **Necessidade específica:** "qualquer profissional disponível" e visão de agenda por recurso.

### P3 — Marta, 41 — Esteticista com espaço alugado numa clínica

Serviços longos (60–90min), preço mais alto, clientes recorrentes com protocolos de várias sessões.

- **JTBD:** manter a recorrência; registar histórico e observações por cliente; reduzir no-shows caros.
- **Necessidade específica:** notas por cliente, histórico clínico leve, remarcação assistida.

### P4 — Sofia, 27 — Cliente urbana *(persona primária da procura)*

Trabalha em escritório, decide em cima da hora, valoriza conveniência e prova visual.

- **JTBD:** "quero fazer as unhas amanhã depois do trabalho, perto de casa, até €30".
- **Dores:** não sabe a quem recorrer numa zona nova; odeia negociar por mensagem; quer ver fotos reais.
- **Comportamento:** decide por portfólio + avaliação + distância + horário, nesta ordem.
- **Ponto de abandono:** se não houver horário compatível na primeira tela de resultados.

### P5 — Helena, 52 — Cliente fiel

Vai à mesma cabeleireira há 8 anos. Não quer descobrir ninguém; quer marcar sem telefonar.

- **JTBD:** repetir o de sempre, sem falar com ninguém.
- **Implicação de produto:** o fluxo pelo **link direto** deve funcionar sem sequer criar conta pesada
  (login por OTP, sem password) e o "repetir serviço" deve ser 2 toques.

### P6 — Tiago — Operador da plataforma (interno)

Responsável por curadoria, moderação, suporte e saúde do marketplace.

- **JTBD:** garantir que perfis listados são reais e mantidos; resolver disputas; monitorizar métricas.

## 2.2 Matriz persona × módulo

| Módulo | Ana (indep.) | Rui (estab.) | Marta (recorrência) | Sofia (descoberta) | Helena (fiel) |
|---|---|---|---|---|---|
| Busca no marketplace | — | — | — | ●●● | ○ |
| Perfil público / link direto | ●●● | ●● | ●●● | ●● | ●●● |
| Agenda | ●●● | ●●● | ●●● | — | — |
| Serviços e preços | ●●● | ●● | ●●● | ●● | ○ |
| Portfólio | ●●● | ● | ●● | ●●● | ○ |
| Clientes (CRM) | ●● | ●● | ●●● | — | — |
| Equipa e permissões | — | ●●● | ○ | ○ | ○ |
| Avaliações | ●● | ●● | ●● | ●●● | ○ |
| "Disponível agora" | ●●● | ●● | ● | ●● | ○ |
| Relatórios | ● | ●●● | ●● | — | — |

●●● crítico · ●● importante · ● útil · ○ marginal · — não se aplica

## 2.3 Jornada — Cliente descobre e agenda (marketplace)

```text
1. INTENÇÃO      "quero fazer as unhas"
                 → home: O que procuras? / Quando? / Onde?
2. RESULTADOS    lista ordenada com foto, nota, distância, preço "desde", 3 slots reais
3. AVALIAÇÃO     abre perfil → portfólio, avaliações, políticas, mapa
4. ESCOLHA       seleciona serviço → calendário com slots reais
5. IDENTIFICAÇÃO login/registo por OTP (só aqui, nunca antes)
6. CONFIRMAÇÃO   revisão: serviço, profissional, data, duração, preço, morada, política
7. RESULTADO     (a) confirmado na hora  ou  (b) pedido enviado, aguarda aprovação
8. PRÉ-SERVIÇO   lembrete 24h e 2h antes; opção de remarcar/cancelar dentro da política
9. ATENDIMENTO   profissional marca como concluído
10. PÓS          pedido de avaliação; sugestão de favoritar; sugestão de repetir
```

**Pontos de fricção a vigiar:** passo 2 (se não houver resultado com horário, mostrar alternativas —
outra data, outro raio, outro profissional — nunca uma lista vazia); passo 5 (pedir conta o mais tarde
possível); passo 7b (a espera pela aprovação é o maior ponto de abandono → SLA e prazo visível).

## 2.4 Jornada — Cliente que já conhece o profissional (link direto)

```text
Instagram bio → prihora.pt/ana-nails → escolhe serviço → escolhe slot → OTP → confirmado
```

Meta: **< 60 segundos**, **sem app**, **sem password**. Este é o fluxo de maior volume nos primeiros
meses e a razão pela qual o profissional adota. Deve ser o mais polido do produto.

## 2.5 Jornada — Onboarding do profissional

```text
1. REGISTO        email/telemóvel + OTP
2. ATIVIDADE      categoria principal + especialidades
3. LOCAL          estabelecimento / casa do profissional / domicílio do cliente (+ raio e taxa)
4. SERVIÇOS       nome, duração, preço  → sugestões pré-preenchidas por categoria
5. HORÁRIOS       grelha semanal, com predefinição por categoria
6. PERFIL         foto, bio curta, redes sociais
7. PORTFÓLIO      importar 3–6 fotos (upload direto; import do Instagram em fase 2)
8. POLÍTICAS      confirmação automática ou aprovação; antecedência mínima; cancelamento
9. PUBLICAR       recebe prihora.pt/<slug> + QR code + imagem pronta para stories
```

**Meta de conclusão: < 8 minutos.** Cada passo é *skippable* exceto 1, 4 e 5 (mínimo viável para
existir disponibilidade). Perfil incompleto fica publicável mas **não entra no ranking do marketplace**
até atingir o score mínimo de completude (ver [RN-061](04-regras-de-negocio.md)).

**O momento "aha"** é o passo 9: o profissional vê a própria página e o link partilhável.
Todo o onboarding deve correr para lá.

## 2.6 Jornada — Dia típico do profissional

```text
Manhã     abre o app → "Hoje": 5 atendimentos, €145 previstos, 1 vaga às 16:00
Durante   cliente cancela 16:00 → toca "Disponível agora" → slot reexposto no marketplace
Tarde     recebe pedido de marcação → aceita em 1 toque
          cliente do WhatsApp → cria marcação manual em 20 segundos
Fim       marca atendimentos como concluídos → sistema dispara pedidos de avaliação
Semana    revê ocupação (82%), origem dos clientes (45% link, 35% marketplace, 20% manual)
```

## 2.7 Anti-persona

- **Grandes redes e franquias** — precisam de multi-filial, gestão de stock, integração com POS e
  contabilidade. Fora do escopo v1 (ver [não-objetivos](01-visao-e-estrategia.md#18-não-objetivos-explícitos)).
- **Profissional que não quer agenda digital** — se não mantém a agenda, degrada a promessa central.
  Melhor não ter do que ter com dados falsos.
- **Cliente caçador de descontos** — Prihora não compete por preço.
