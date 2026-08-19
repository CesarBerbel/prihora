# 01 — Visão e estratégia

## 1.1 Declaração de visão

> Tornar a agenda do profissional de beleza o motor de aquisição do seu próprio negócio.

Prihora existe para eliminar a fricção entre **querer um serviço** e **ter um horário confirmado**,
usando como matéria-prima a única informação que hoje ninguém digitaliza de forma confiável no setor:
a disponibilidade real.

## 1.2 O insight central

Marketplaces de beleza tradicionais falham por um motivo estrutural: o catálogo é **estático** e a
disponibilidade é **declarada**, não observada. O cliente reserva, o profissional descobre que já tinha
compromisso, o agendamento cai, a confiança evapora.

Prihora inverte a causalidade:

| Abordagem tradicional | Prihora |
|---|---|
| Marketplace primeiro, agenda depois (opcional) | Agenda primeiro, marketplace é consequência |
| Disponibilidade declarada pelo profissional | Disponibilidade **derivada** da agenda operacional |
| Profissional mantém o perfil por obrigação | Profissional mantém a agenda por **necessidade própria** |
| Dados desatualizam quando o profissional relaxa | Dados desatualizam só se o negócio parar |

O SaaS não é um brinde para atrair oferta. É o mecanismo que mantém o marketplace verdadeiro.

## 1.3 Proposta de valor por lado

### Cliente

| Dor | Como Prihora resolve |
|---|---|
| Não sei quem faz o serviço que quero perto de mim | Busca por serviço + geolocalização + categoria |
| Não sei quanto custa sem perguntar | Preço e duração publicados por serviço |
| Não sei se tem vaga | Slots reais, calculados no momento da consulta |
| Não sei se é bom | Avaliações **verificadas** (só quem concluiu atendimento avalia) |
| Preciso negociar por mensagem | Reserva em 3 toques, confirmação automática ou aprovação |
| Esqueço o compromisso | Lembretes automáticos |
| Quero repetir o que já fiz | Favoritos + "agendar novamente" com o mesmo serviço |

### Profissional

| Dor | Como Prihora resolve |
|---|---|
| Agenda espalhada entre papel, calendário e WhatsApp | Agenda única, com origem de cada marcação |
| Responder preço/disponibilidade 30x por dia | Perfil público responde por ele, 24/7 |
| Buraco na agenda quando alguém cancela | "Disponível agora" reexpõe o slot ao marketplace |
| Não sei de onde vêm os meus clientes | Atribuição de origem por marcação |
| Instagram não converte em marcação | Link direto de reserva para bio, stories, QR code |
| Não conheço os números do meu negócio | Dashboard de ocupação, faturação prevista e recorrência |
| Ferramentas de gestão custam caro | Plano gratuito funcional; paga-se por crescimento |

## 1.4 Posicionamento

**Para** profissionais independentes e microestúdios de beleza, estética e bem-estar em Portugal,
**que** gerem o negócio por WhatsApp e Instagram e perdem tempo e clientes nisso,
**Prihora é** uma plataforma de agenda e presença digital
**que** transforma a gestão diária em um canal automático de novos clientes,
**diferente de** agendas isoladas (que não trazem clientes) e de marketplaces genéricos
(que não conhecem a disponibilidade real),
**porque** o marketplace é alimentado pela mesma agenda que o profissional já usa para trabalhar.

## 1.5 Estratégia de entrada (cold start)

O problema clássico dos dois lados. A sequência recomendada:

**Fase A — Oferta primeiro, sem prometer procura.**
Vender o SaaS como ferramenta de agenda + página pública ("substitui o teu linktree e o teu caderno").
A adoção não depende de existir procura na plataforma. O profissional traz os próprios clientes pelo
link direto. Valor entregue no dia 1.

**Fase B — Densidade geográfica.**
Concentrar aquisição em 1–2 cidades (ex.: Lisboa e Porto) e em 2–3 verticais visuais (unhas, cabelo,
barba). Marketplace só abre publicamente quando houver massa crítica local — sugestão de gate:
**≥ 40 profissionais ativos com agenda mantida** e **≥ 60% dos slots da semana modelados** por área.

**Fase C — Procura.**
Ativar SEO das páginas públicas (cada perfil é uma landing page indexável), tráfego pago local e o
efeito de rede dos clientes que já reservaram pelo link direto e passam a explorar o marketplace.

**Fase D — Monetização de aquisição.**
Só quando o marketplace comprovadamente gera marcações incrementais.

## 1.6 Modelo de negócio

### Princípio orientador

> Cobra-se por **gestão** (assinatura) e por **aquisição incremental** (comissão). Nunca se cobra
> comissão sobre um cliente que o profissional já tinha.

Isto exige a atribuição de origem (ver [RN-070+](04-regras-de-negocio.md)) como fundamento técnico
do modelo comercial — não como métrica acessória.

### Planos

| | **Free** | **Pro** | **Business** |
|---|---|---|---|
| Alvo | Profissional a começar | Independente estabelecido | Estúdio 2–5 profissionais |
| Profissionais | 1 | 1 | 2–5 (por lugar) |
| Agenda e bloqueios | ✅ | ✅ | ✅ |
| Serviços | até 5 | ilimitados | ilimitados |
| Perfil público + link de reserva | ✅ | ✅ | ✅ |
| Listagem no marketplace | ✅ | ✅ | ✅ |
| Portfólio | até 10 itens | ilimitado | ilimitado |
| Base de clientes | ✅ básica | ✅ com notas, tags e histórico | ✅ partilhada na equipa |
| Lembretes automáticos | email | email + (SMS/WhatsApp fase 2) | idem Pro |
| Relatórios | resumo do dia | completos + exportação | consolidados por equipa |
| Personalização do perfil | limitada | cores, capa, domínio próprio | idem + marca do estúdio |
| Permissões e papéis | — | — | ✅ |
| "Disponível agora" | 2×/semana | ilimitado | ilimitado |
| Preço indicativo | €0 | €14,90–19,90/mês | €12,90/profissional/mês |

> Preços indicativos, a validar com pesquisa de disposição a pagar. Ver [decisão AD-03](11-decisoes-e-riscos.md).

### Comissão de aquisição (fase 3)

- Marcação com origem `direct_link` ou `manual` → **0%**.
- Marcação com origem `marketplace`, **primeira vez** daquele cliente com aquele profissional →
  **comissão de aquisição** (sugestão: 10–15% do valor do serviço, ou taxa fixa por novo cliente).
- Marcações seguintes do mesmo cliente → **0%** (o cliente passou a ser do profissional).

Esta regra é o que torna o modelo defensável: o profissional não é penalizado por usar a ferramenta.

### Receitas futuras possíveis

Destaque patrocinado (sempre rotulado), gift cards, no-show protection com pré-pagamento,
marketplace de produtos/formação, dados agregados de mercado (anonimizados).

## 1.7 Métrica de sucesso (north star)

> **Marcações concluídas por profissional ativo por semana.**

Captura simultaneamente adoção do SaaS (a agenda é mantida), qualidade do marketplace (as reservas
acontecem) e valor real entregue (o atendimento ocorreu). Detalhe em [10 — Métricas](10-metricas-e-kpis.md).

## 1.8 Não-objetivos (explícitos)

- Não é um ERP de salão (stock, folha de pagamento, contabilidade).
- Não é uma rede social de beleza.
- Não é um app de descontos ou leilão de horários — o preço é do profissional.
- Não intermedeia o pagamento no MVP; o pagamento acontece presencialmente.
- Não atende grandes redes/franquias na v1.
