# Prihora — Especificação de Produto

Plataforma de descoberta, agendamento e gestão de serviços de beleza, estética e bem-estar.
Marketplace para clientes + SaaS de gestão para profissionais, ligados pela **mesma agenda**.

## Índice

| # | Documento | Conteúdo |
|---|---|---|
| 00 | [Visão-base do produto](docs/00-visao-base.md) | Descrição oficial da solução (documento de origem) |
| 01 | [Visão e estratégia](docs/01-visao-e-estrategia.md) | Problema, proposta de valor, diferencial, modelo de negócio, posicionamento |
| 02 | [Personas e jornadas](docs/02-personas-e-jornadas.md) | Personas, JTBD, jornadas ponta a ponta |
| 03 | [Módulos e funcionalidades](docs/03-modulos-e-funcionalidades.md) | Mapa funcional completo, por módulo e por fase |
| 04 | [Regras de negócio](docs/04-regras-de-negocio.md) | RN numeradas, motor de disponibilidade, lifecycle, políticas |
| 05 | [Modelo de dados](docs/05-modelo-de-dados.md) | Entidades, atributos, relações, enums, índices |
| 06 | [Fluxos e telas](docs/06-fluxos-e-telas.md) | Diagramas de fluxo, inventário de ecrãs, wireframes textuais |
| 07 | [User stories e critérios de aceite](docs/07-user-stories.md) | Backlog em formato história + Gherkin |
| 08 | [Roadmap e backlog priorizado](docs/08-roadmap-e-backlog.md) | MVP, épicos, sequenciamento, estimativas relativas |
| 09 | [Requisitos não-funcionais e RGPD](docs/09-nao-funcionais-e-rgpd.md) | Performance, segurança, privacidade, retenção, consentimento |
| 10 | [Métricas e KPIs](docs/10-metricas-e-kpis.md) | North star, funis, instrumentação, eventos |
| 11 | [Decisões em aberto e riscos](docs/11-decisoes-e-riscos.md) | ADRs pendentes, riscos, mitigações |
| 12 | [Motor de disponibilidade](docs/12-motor-de-disponibilidade.md) | Especificação técnica: algoritmo, fusos, cache, reserva atómica, testes |
| 13 | [Onboarding do profissional](docs/13-onboarding.md) | Os 9 passos, catálogo pré-preenchido, ativação pós-registo, anti-padrões |

## Implementação

**Todo o MVP** — marcos 0 a 3 do [roadmap](docs/08-roadmap-e-backlog.md), incluindo o
backoffice — está implementado neste repositório. As fases 2 e 3 estão bloqueadas em
decisões por tomar (AD-03, AD-04) e integrações externas.

Ver **[IMPLEMENTACAO.md](IMPLEMENTACAO.md)** para como correr, decisões fechadas,
cobertura face à especificação e dívida conhecida.

```bash
docker compose up -d db && cp .env.example .env
npm install && npm run db:migrate && npm run db:seed && npm run dev
```

## Convenções

- **RN-xxx** — regra de negócio (doc 04)
- **US-xxx** — user story (doc 07)
- **E-xxx** — épico (doc 08)
- **EVT-xxx** — evento de analytics (doc 10)
- Mercado inicial: **Portugal**. Moeda: **EUR**. Fuso: **Europe/Lisbon**. Idiomas: PT-PT (base), EN (fase 2).
