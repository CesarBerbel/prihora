# 03 — Módulos e funcionalidades

## 3.1 Mapa de aplicações

```text
┌───────────────────────────────────────────────────────────────────────┐
│                                PRIHORA                                │
├──────────────────┬──────────────────────┬─────────────────────────────┤
│  APP CLIENTE     │  PAINEL PROFISSIONAL │  BACKOFFICE                  │
│  (web pública)   │  (SaaS autenticado)  │  (interno)                   │
│                  │                      │                              │
│  • Descoberta    │  • Dashboard         │  • Utilizadores              │
│  • Busca         │  • Agenda            │  • Profissionais / KYC       │
│  • Perfil público│  • Serviços          │  • Estabelecimentos          │
│  • Reserva       │  • Disponibilidade   │  • Categorias e taxonomia    │
│  • As minhas     │  • Clientes          │  • Moderação                 │
│    marcações     │  • Portfólio         │  • Denúncias                 │
│  • Favoritos     │  • Perfil público    │  • Planos e assinaturas      │
│  • Avaliações    │  • Avaliações        │  • Métricas                  │
│                  │  • Relatórios        │  • Suporte e auditoria       │
│                  │  • Equipa (Business) │  • Feature flags             │
│                  │  • Definições        │                              │
└──────────────────┴──────────────────────┴─────────────────────────────┘
                              ▲
                              │  fonte única de verdade
                  ┌───────────┴──────────────┐
                  │  MOTOR DE DISPONIBILIDADE │
                  └───────────────────────────┘
```

**Regra arquitetural inegociável:** marketplace e agenda não são sistemas separados com sincronização.
A agenda é a fonte; o marketplace consulta o mesmo motor de disponibilidade. Ver [RN-020+](04-regras-de-negocio.md).

Legenda de fase: **M** = MVP · **2** = fase 2 · **3** = fase 3.

---

## 3.2 App Cliente

### M1. Descoberta e busca

| # | Funcionalidade | Fase |
|---|---|---|
| M1.1 | Home por intenção: o que procuras? / quando? / onde? | M |
| M1.2 | Navegação por categorias e subcategorias | M |
| M1.3 | Busca textual (serviço, nome do profissional, estabelecimento) | M |
| M1.4 | Geolocalização do dispositivo + morada/código postal/cidade | M |
| M1.5 | Filtros: preço, distância, avaliação, modalidade, disponibilidade (hoje/agora/faixa) | M |
| M1.6 | Ordenação: relevância, distância, preço, avaliação, mais cedo disponível | M |
| M1.7 | Resultados com 2–3 slots reais por cartão (reserva a partir da lista) | M |
| M1.8 | Estado vazio inteligente: alarga raio, sugere outra data, sugere serviços próximos | M |
| M1.9 | Vista de mapa | 2 |
| M1.10 | Secção "Disponível agora" perto de ti | 2 |
| M1.11 | Sugestões personalizadas por histórico | 3 |
| M1.12 | Destaques patrocinados (sempre rotulados) | 3 |

### M2. Perfil público do profissional

| # | Funcionalidade | Fase |
|---|---|---|
| M2.1 | URL própria prihora.pt/&lt;slug&gt;, indexável e partilhável | M |
| M2.2 | Cabeçalho: foto, nome, headline, especialidades, nota agregada, distância | M |
| M2.3 | Lista de serviços com preço, duração e modalidade | M |
| M2.4 | Portfólio em galeria, filtrável por serviço | M |
| M2.5 | Avaliações verificadas com filtros e resposta do profissional | M |
| M2.6 | Disponibilidade: próximos slots + calendário | M |
| M2.7 | Localização, mapa e instruções de chegada | M |
| M2.8 | Políticas: cancelamento, antecedência, atrasos | M |
| M2.9 | Redes sociais e partilha | M |
| M2.10 | CTA de reserva persistente | M |
| M2.11 | Metadados SEO + JSON-LD (LocalBusiness, Service, AggregateRating) | M |
| M2.12 | Personalização visual (capa, cor de marca) — Pro | 2 |
| M2.13 | Domínio próprio — Pro | 3 |

### M3. Reserva

| # | Funcionalidade | Fase |
|---|---|---|
| M3.1 | Fluxo serviço → data → hora → confirmação | M |
| M3.2 | Seleção de profissional em estabelecimento ("qualquer disponível" ou específico) | M |
| M3.3 | Validação atómica de disponibilidade na submissão | M |
| M3.4 | Reserva com confirmação automática | M |
| M3.5 | Reserva com aprovação do profissional (+ prazo visível) | M |
| M3.6 | Reserva de vários serviços na mesma sessão (encadeamento) | 2 |
| M3.7 | Login/registo por OTP (email ou SMS), sem password | M |
| M3.8 | Checkout como convidado (nome + telemóvel) no link direto | 2 |
| M3.9 | Notas do cliente para o profissional | M |
| M3.10 | Morada do cliente para atendimento ao domicílio + validação de raio | M |
| M3.11 | Lista de espera para slots ocupados | 3 |
| M3.12 | Pré-pagamento / sinal | 3 |

### M4. Área do cliente

| # | Funcionalidade | Fase |
|---|---|---|
| M4.1 | Marcações: próximas, passadas, canceladas | M |
| M4.2 | Detalhe da marcação com política e ações | M |
| M4.3 | Cancelar dentro da política | M |
| M4.4 | Remarcar (cancela + recria de forma atómica) | M |
| M4.5 | Favoritos | M |
| M4.6 | "Agendar novamente" / repetir serviço | M |
| M4.7 | Avaliar atendimento concluído | M |
| M4.8 | Adicionar ao calendário (.ics) | M |
| M4.9 | Perfil, consentimentos e exportação/eliminação de dados (RGPD) | M |
| M4.10 | Preferências de notificação por canal | M |

---

## 3.3 Painel Profissional (SaaS)

### P1. Dashboard

| # | Funcionalidade | Fase |
|---|---|---|
| P1.1 | Hoje: nº de atendimentos, faturação prevista, novos clientes, vagas livres | M |
| P1.2 | Próximo atendimento em destaque + ações rápidas | M |
| P1.3 | Semana: atendimentos, faturação, novos clientes, taxa de ocupação | M |
| P1.4 | Repartição por origem (marketplace / link direto / manual) | M |
| P1.5 | Pendentes de ação: pedidos por aprovar, avaliações por responder | M |
| P1.6 | Comparação com período anterior | 2 |
| P1.7 | Sugestões acionáveis ("tens 3 vagas amanhã — ativa Disponível agora") | 2 |

### P2. Agenda

| # | Funcionalidade | Fase |
|---|---|---|
| P2.1 | Vistas dia / semana / mês | M |
| P2.2 | Cartão: cliente, serviço, hora, duração, valor, origem, estado, notas | M |
| P2.3 | Criar marcação manual (cliente existente ou novo, em linha) | M |
| P2.4 | Editar, remarcar (arrastar/largar), cancelar | M |
| P2.5 | Alterar estado: confirmar, em atendimento, concluído, não compareceu | M |
| P2.6 | Bloquear horário (pontual ou recorrente) | M |
| P2.7 | Aprovar/recusar pedidos | M |
| P2.8 | Vista por profissional (estabelecimento) | M |
| P2.9 | Filtros por estado, serviço, profissional | M |
| P2.10 | Sincronização com Google/Apple Calendar (leitura e escrita) | 2 |
| P2.11 | Exportação .ics / feed subscrito | 2 |
| P2.12 | Encaixe sugerido / otimização de buracos | 3 |

### P3. Serviços

| # | Funcionalidade | Fase |
|---|---|---|
| P3.1 | CRUD: nome, categoria, descrição, duração, preço, modalidade | M |
| P3.2 | Tipo de preço: fixo, "desde", sob consulta | M |
| P3.3 | Buffers antes/depois por serviço | M |
| P3.4 | Ativar/desativar, ordenar, destacar | M |
| P3.5 | Catálogo sugerido por categoria no onboarding | M |
| P3.6 | Variantes (tamanho, comprimento, complexidade) | 2 |
| P3.7 | Pacotes e sessões múltiplas | 3 |
| P3.8 | Preço dinâmico por faixa horária | 3 |

### P4. Disponibilidade

| # | Funcionalidade | Fase |
|---|---|---|
| P4.1 | Horário de trabalho semanal (múltiplos intervalos por dia) | M |
| P4.2 | Horários distintos por local | M |
| P4.3 | Férias e ausências (intervalo de datas) | M |
| P4.4 | Bloqueios pontuais e recorrentes | M |
| P4.5 | Antecedência mínima e janela máxima de marcação | M |
| P4.6 | Granularidade da grelha de slots (15/30/60 min) | M |
| P4.7 | Limite diário de atendimentos | 2 |
| P4.8 | "Disponível agora" (janela temporária de destaque) | M |
| P4.9 | Regras de deslocação: raio, concelhos, taxa, tempo de trajeto | M |
| P4.10 | Horários sazonais e exceções por data | 2 |

### P5. Clientes

| # | Funcionalidade | Fase |
|---|---|---|
| P5.1 | Lista com pesquisa e ordenação | M |
| P5.2 | Ficha: contactos, histórico, totais, último/próximo, gasto acumulado | M |
| P5.3 | Notas privadas do profissional | M |
| P5.4 | Contadores de cancelamentos e no-shows | M |
| P5.5 | Criação e importação (CSV, contactos) | M |
| P5.6 | Fusão de duplicados e ligação a conta Prihora | 2 |
| P5.7 | Etiquetas e segmentos | 2 |
| P5.8 | Campanhas e reativação de inativos | 3 |

### P6. Portfólio

| # | Funcionalidade | Fase |
|---|---|---|
| P6.1 | Upload com compressão e recorte | M |
| P6.2 | Metadados: título, descrição, serviço, categoria, data | M |
| P6.3 | Ordenação e destaque de capa | M |
| P6.4 | Moderação automática + revisão manual | M |
| P6.5 | Importação do Instagram | 3 |
| P6.6 | Antes/depois e vídeo curto | 3 |

### P7. Perfil público (gestão)

| # | Funcionalidade | Fase |
|---|---|---|
| P7.1 | Edição de bio, headline, especialidades, redes | M |
| P7.2 | Gestão do slug com verificação de disponibilidade | M |
| P7.3 | Pré-visualização como cliente | M |
| P7.4 | Indicador de completude do perfil com sugestões | M |
| P7.5 | Kit de partilha: QR code, imagem para stories, link curto | M |
| P7.6 | Visibilidade: listado no marketplace / apenas link direto | M |

### P8. Avaliações

| # | Funcionalidade | Fase |
|---|---|---|
| P8.1 | Lista com notas por critério e média | M |
| P8.2 | Resposta pública (uma por avaliação) | M |
| P8.3 | Contestar/denunciar avaliação | M |
| P8.4 | Convite manual de avaliação | 2 |

### P9. Relatórios

| # | Funcionalidade | Fase |
|---|---|---|
| P9.1 | Faturação prevista vs. realizada por período | M |
| P9.2 | Atendimentos por serviço e por profissional | M |
| P9.3 | Taxa de ocupação | M |
| P9.4 | Origem dos clientes e novos vs. recorrentes | M |
| P9.5 | Taxa de cancelamento e no-show | M |
| P9.6 | Exportação CSV/PDF — Pro | 2 |
| P9.7 | Serviços mais rentáveis por hora de trabalho | 2 |

### P10. Equipa e estabelecimento (Business)

| # | Funcionalidade | Fase |
|---|---|---|
| P10.1 | Criar estabelecimento e convidar profissionais | M |
| P10.2 | Papéis: owner, manager, professional, receptionist | M |
| P10.3 | Serviços do estabelecimento + quem os executa (preço/duração por profissional) | M |
| P10.4 | Agenda consolidada da equipa | M |
| P10.5 | Múltiplos locais | 2 |
| P10.6 | Atribuição automática em "qualquer profissional disponível" | M |
| P10.7 | Relatórios consolidados e por profissional | M |
| P10.8 | Comissões internas | 3 |

### P11. Definições

| # | Funcionalidade | Fase |
|---|---|---|
| P11.1 | Modo de marcação: automático ou aprovação (global e por serviço) | M |
| P11.2 | Política de cancelamento e remarcação | M |
| P11.3 | Preferências de notificação | M |
| P11.4 | Dados fiscais e faturação da assinatura | 2 |
| P11.5 | Assinatura e plano | 2 |
| P11.6 | Conta: password, sessões, eliminação | M |

---

## 3.4 Backoffice

| # | Funcionalidade | Fase |
|---|---|---|
| B1 | Utilizadores: pesquisa, detalhe, suspender, impersonar (auditado) | M |
| B2 | Profissionais: verificação, estado, destaque manual | M |
| B3 | Estabelecimentos | M |
| B4 | Taxonomia: categorias, subcategorias, serviços canónicos, sinónimos de busca | M |
| B5 | Moderação: fila de portfólio, perfis, avaliações | M |
| B6 | Denúncias: fila, triagem, resolução | M |
| B7 | Métricas: procura sem oferta, buscas sem resultado, cobertura geográfica | M |
| B8 | Suporte: linha do tempo do utilizador, histórico de marcações | M |
| B9 | Auditoria: quem fez o quê, quando | M |
| B10 | Feature flags e configuração do ranking | M |
| B11 | Planos, assinaturas e cobrança | 2 |
| B12 | Comunicações em massa e anúncios in-app | 2 |
| B13 | Comissões e faturas de aquisição | 3 |

---

## 3.5 Serviços transversais

| # | Serviço | Descrição | Fase |
|---|---|---|---|
| S1 | Motor de disponibilidade | Cálculo de slots; fonte única para agenda e marketplace | M |
| S2 | Motor de ranking | Ordenação dos resultados do marketplace | M |
| S3 | Notificações | Email + in-app no MVP; SMS/WhatsApp/push na fase 2 | M |
| S4 | Geolocalização | Geocodificação, distância, raio de deslocação | M |
| S5 | Media | Upload, compressão, variantes, CDN, moderação | M |
| S6 | Atribuição | Origem e primeiro contacto cliente↔profissional | M |
| S7 | Analytics | Eventos de produto | M |
| S8 | Autenticação | OTP, sessões, papéis e permissões | M |
| S9 | Agendador (jobs) | Lembretes, expiração de pedidos, auto-conclusão, convites de avaliação | M |
| S10 | Pagamentos | Assinaturas (fase 2), comissões (fase 3) | 2 |
| S11 | Busca | Índice de texto + geoespacial + filtros | M |
