# 11 — Decisões em aberto e riscos

## 11.1 Decisões pendentes

Cada decisão condiciona trabalho concreto. A indicação **quando decidir** é o momento mais tardio
possível sem custo de retrabalho.

### AD-01 · Onde vive a disponibilidade

**Questão:** cálculo sempre a pedido, ou materialização de slots numa tabela?

| Opção | A favor | Contra |
|---|---|---|
| Cálculo a pedido (recomendado) | Uma só fonte de verdade; impossível dessincronizar; regras mudam sem migração | Custo por pedido; exige otimização cuidada na busca |
| Slots materializados | Busca trivialmente rápida | Duas fontes de verdade; invalidação complexa; risco de mostrar slots que não existem — exatamente o que o produto promete evitar |

**Recomendação:** cálculo a pedido, com cache de leitura de TTL curto e invalidação por evento (RN-047).
Materializar apenas um índice reduzido para a busca (existe ou não slot no dia), nunca os slots em si.
**Quando decidir:** antes do marco 1.

### AD-02 · Aplicação nativa ou web

**Recomendação:** web responsiva (PWA) para ambos os lados no MVP. O cliente não instala uma app para
reservar uma vez, e o profissional é bem servido por PWA com push. App nativa só quando o uso diário
estiver comprovado — provavelmente fase 2, primeiro para profissionais.
**Quando decidir:** antes do marco 0 (afeta a stack).

### AD-03 · Preço dos planos

**Questão:** €14,90–19,90/mês (Pro) é adequado ao mercado português?

**Como decidir:** entrevistas com 20 profissionais nas três verticais principais e análise do que já
pagam hoje (anúncios no Instagram, sistemas de agenda existentes). Testar "grátis para sempre com limite
de marcações/mês" contra "grátis limitado por funcionalidades".
**Quando decidir:** antes do marco 2 (lançamento comercial).

### AD-04 · Comissão de aquisição: percentagem ou taxa fixa

| Opção | A favor | Contra |
|---|---|---|
| % da reserva (10–15%) | Alinhada ao valor; escala com o ticket | Percebida como cara em serviços de valor alto |
| Taxa fixa por cliente novo (3–5 EUR) | Previsível; não penaliza serviços caros | Desproporcional em serviços baratos |
| Híbrido (% com teto) | Equilibra ambos | Mais difícil de explicar |

**Recomendação:** decidir só com dados reais de marcações incrementais (doc 10). Cobrar comissão antes de
provar valor de aquisição destrói confiança. **Quando decidir:** fase 3.

### AD-05 · Papel no RGPD quanto aos dados de clientes do profissional

**Questão:** Prihora é responsável conjunto ou subcontratante dos dados que o profissional guarda sobre os
seus próprios clientes?

**Impacto técnico:** determina se exportação e eliminação têm de separar "dados Prihora" de "dados do
profissional", e quem responde a um pedido de titular. **Requer parecer jurídico.**
**Quando decidir:** antes do marco 2, antes de existirem clientes reais na base.

### AD-06 · Estabelecimento como entidade de primeira classe no MVP

**Recomendação:** modelar as **tabelas** desde o início (custo baixo agora, migração cara depois) mas
implementar a **interface** de equipas só na fase 2. Evita simultaneamente o retrabalho de modelo de
dados e a complexidade prematura na UI. **Quando decidir:** antes do marco 1.

### AD-07 · Canal de notificação prioritário

O profissional português vive no WhatsApp, mas a API Business tem custo e aprovação de templates.

**Recomendação:** MVP com email + in-app + push (PWA); reavaliar na fase 2 pela taxa de resposta a
pedidos. Se o tempo mediano de resposta ficar acima de 4 h, o WhatsApp passa a prioritário — é um
problema de conversão, não de conveniência. **Quando decidir:** fase 2.

### AD-08 · Nível de verificação de profissionais

**Opções:** email/telefone verificados · verificação de identidade · comprovativo de atividade (NIF) ·
verificação manual por vídeo ou visita.

**Recomendação:** para o MVP, telefone verificado + revisão manual do perfil antes da primeira listagem.
Escala mal, mas com poucas centenas de profissionais é viável e evita o pior risco reputacional numa
plataforma que envia pessoas a moradas privadas. **Quando decidir:** antes do marco 3.

### AD-09 · Nome, domínio e marca

Confirmar disponibilidade de prihora.pt, registo de marca (INPI/EUIPO) e nomes de utilizador nas redes
sociais. **Quando decidir:** antes do marco 2.

---

## 11.2 Riscos

Escala: A = alto, M = médio, B = baixo.

### R-01 · O marketplace arranca sem densidade suficiente · Prob. A · Impacto A

Clientes procuram, encontram 2 resultados e não voltam. Um marketplace vazio queima a procura que custou
a conquistar.

**Mitigação:** gate de densidade por zona com feature flag (doc 08, marco 3); concentração geográfica;
lançar o SaaS antes do marketplace; nunca fazer marketing de procura numa zona abaixo do gate.

### R-02 · Profissionais não mantêm a agenda atualizada · Prob. A · Impacto A

É o risco existencial. Se a agenda não refletir a realidade, o marketplace mostra horários falsos e a
promessa central desaba.

**Mitigação:** o SaaS tem de ser genuinamente melhor do que o caderno, senão não é usado; RN-113 remove
quem não mantém; métrica de precisão dos slots com alerta; sincronização com Google Calendar na fase 2
para capturar compromissos externos; bloquear um horário tem de custar 2 toques.

### R-03 · Desintermediação · Prob. A · Impacto M

O cliente descobre no marketplace e depois marca por WhatsApp diretamente com o profissional.

**Mitigação:** aceitar que acontece e desenhar o modelo em torno disso — a comissão incide só na primeira
marcação (RN-095), pelo que a desintermediação posterior não é perda. O que retém é o valor do SaaS, não
o bloqueio do contacto. Esconder contactos irrita ambos os lados e não funciona.

### R-04 · Dupla marcação ou perda de marcações · Prob. M · Impacto A

Um único caso destrói a confiança de um profissional — e ele conta aos colegas.

**Mitigação:** restrição de exclusão na base de dados (não apenas validação na aplicação); testes de
concorrência no CI; alertas; log imutável de eventos para reconstituir qualquer caso em suporte.

### R-05 · Concorrência de players estabelecidos · Prob. M · Impacto M

**Mitigação:** foco no independente português, segmento mal servido pelas soluções orientadas a salões
médios e grandes; preço e simplicidade; profundidade local; velocidade de iteração. Não competir em
amplitude de funcionalidades.

### R-06 · Custo de aquisição de procura insustentável · Prob. M · Impacto A

**Mitigação:** SEO das páginas públicas desde o dia 1 (cada perfil é uma landing page indexável com
JSON-LD); os clientes que os profissionais trazem pelo link direto são aquisição gratuita e recorrente;
partilha nativa (QR, stories). Tráfego pago só depois de o funil orgânico converter.

### R-07 · Abuso e segurança física · Prob. B · Impacto A

O atendimento ao domicílio envolve pessoas a irem a moradas privadas, nos dois sentidos.

**Mitigação:** verificação de profissionais (AD-08); morada revelada só após confirmação (RN-142);
histórico visível; denúncia acessível; bloqueio de cliente; suporte com resposta rápida a incidentes;
termos claros quanto a responsabilidade.

### R-08 · Complexidade do motor de disponibilidade subestimada · Prob. A · Impacto M

Buffers, deslocações, múltiplos locais, equipas, fusos, mudanças de hora, recorrências. É onde os
sistemas de calendário costumam falhar.

**Mitigação:** construir primeiro, isolado, com testes de propriedade; nunca duplicar a lógica entre
marketplace e agenda; resistir a regras exóticas no MVP — limite diário, tempo de trajeto e horários
sazonais ficam para a fase 2 por decisão explícita.

### R-09 · Onboarding demasiado exigente · Prob. M · Impacto M

Nove passos é muito para quem gere o negócio pelo telemóvel entre atendimentos.

**Mitigação:** pré-preenchimento agressivo por categoria; apenas três passos obrigatórios; progresso
guardado e retomável; medir a queda por passo (EVT-018) e cortar sem cerimónia o que fizer perder gente.

### R-10 · Moderação e curadoria manuais não escalam · Prob. M · Impacto B

**Mitigação:** automatizar moderação de imagem desde cedo; filas priorizadas por risco; verificação
manual apenas antes da primeira listagem, não a cada alteração.

---

## 11.3 Pressupostos a validar antes de escalar

| # | Pressuposto | Como validar | Sinal de invalidação |
|---|---|---|---|
| 1 | O profissional independente adota uma agenda digital se for suficientemente simples | 20 profissionais em piloto no marco 1 | Retenção às 4 semanas < 40% |
| 2 | O link direto substitui o "manda DM" e converte | Medir marcações por link direto no marco 2 | < 3 marcações/semana por profissional ativo |
| 3 | O cliente prefere reservar online a mandar mensagem | Conversão perfil → marcação | < 10% |
| 4 | Existe procura de descoberta, não só de recorrência | Buscas por zona após abertura do marketplace | Buscas/semana estagnadas |
| 5 | O profissional aceita pagar por gestão | Conversão Free → Pro após 3 meses | < 8% |
| 6 | A disponibilidade real é percebida como diferencial | Entrevistas + conclusão de reserva vs. concorrentes | Clientes indiferentes a slots reais |

Os pressupostos **1 e 2 são existenciais**: se falharem, o produto muda de forma, não de funcionalidades.
Devem ser testados nos marcos 1 e 2, antes de qualquer investimento em marketplace.

---

## 11.4 O que este documento não cobre

Ficam por definir, deliberadamente, e devem ser tratados quando as decisões acima estiverem tomadas:

- Escolha concreta de stack e arquitetura de implantação.
- Design visual, identidade e sistema de componentes.
- Termos de utilização, política de privacidade e contrato profissional.
- Plano de aquisição e conteúdo (SEO, parcerias, embaixadores).
- Estrutura societária, fiscalidade e faturação.
- Plano de suporte ao cliente e SLAs de resposta.
