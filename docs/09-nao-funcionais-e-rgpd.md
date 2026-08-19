# 09 — Requisitos não-funcionais, segurança e RGPD

> Aviso: este documento estabelece requisitos de produto e engenharia. Não substitui aconselhamento
> jurídico. Decisões com impacto legal (papel de responsável/subcontratante, termos, política de
> privacidade, contrato de tratamento com profissionais) devem ser revistas por um jurista antes do lançamento.

---

## 9.1 Desempenho

| Área | Alvo (p95) | Notas |
|---|---|---|
| Disponibilidade de um profissional, 1 dia | < 150 ms | RN-048 |
| Disponibilidade de um profissional, 30 dias | < 400 ms | calendário do perfil |
| Busca no marketplace (50 prof. x 7 dias) | < 800 ms | RN-048 |
| Perfil público (LCP em 4G) | < 2,5 s | crítico para SEO e conversão |
| Criação de marcação (transação completa) | < 500 ms | inclui revalidação atómica |
| Agenda do dia (painel) | < 300 ms | |
| Upload de imagem de portfólio (2 MB) | < 4 s | com compressão no cliente |

**Dimensionamento inicial:** 5.000 profissionais ativos, 200.000 clientes registados, 50.000 marcações/mês,
com picos às segundas de manhã e ao final da tarde.

## 9.2 Disponibilidade e fiabilidade

- Objetivo: **99,5%** mensal no MVP; 99,9% após o marco 3.
- O perfil público e a leitura de disponibilidade degradam-se com elegância: se o motor falhar, o perfil
  continua a servir conteúdo estático com aviso e contacto alternativo.
- Backups diários, retenção 30 dias, **restauro testado trimestralmente** (um backup nunca testado não é backup).
- RPO <= 1 hora, RTO <= 4 horas.

## 9.3 Correção — invariantes que não podem falhar

Testes que devem existir antes de qualquer funcionalidade nova:

| Invariante | Verificação |
|---|---|
| Nunca duas marcações bloqueantes sobrepostas do mesmo profissional | Restrição de exclusão na BD + teste de concorrência com N reservas simultâneas no mesmo slot |
| Todo slot oferecido respeita RN-040 | Testes de propriedade com geração aleatória de horários, buffers e bloqueios |
| Nenhum pedido fica preso em requested | Job de expiração + alerta se existir algum com prazo no passado |
| Nenhuma marcação fica presa em confirmed após o fim | Job de auto-conclusão (RN-087) + alerta |
| Toda transição de estado gera evento | Teste de integração por transição |
| Mudanças de hora não alteram marcações | Testes nas datas de transição de horário de verão em Europe/Lisbon |
| A marcação é criada com o preço que o cliente viu | Snapshot verificado no teste de reserva |

## 9.4 Segurança

| Área | Requisito |
|---|---|
| Transporte | TLS 1.2+ obrigatório, HSTS |
| Autenticação | OTP com limitação de taxa por identificador e por IP; códigos com CSPRNG; nunca em logs |
| Sessões | Tokens rotativos, expiração de 30 dias, revogação por dispositivo, invalidação ao mudar credenciais |
| Autorização | Verificada em cada pedido, no servidor, por recurso — nunca por ocultação na interface |
| Isolamento de dados | Todo acesso filtra por professional_id derivado da sessão, nunca de parâmetro do pedido |
| Passwords (contas pro) | Argon2id, mínimo 10 caracteres, verificação contra listas de senhas comprometidas |
| Uploads | Validação por magic bytes, limite de tamanho, remoção de EXIF (inclui GPS), servidos de domínio separado |
| Segredos | Em gestor de segredos, nunca no repositório; rotação documentada |
| Dependências | Análise automática de vulnerabilidades no CI |
| Impersonação de suporte | Exige justificação escrita, é sempre registada e o utilizador é informado |
| Registos | Sem dados pessoais em logs; correlação por identificadores opacos |
| Limitação de taxa | Por IP e por conta em OTP, busca, criação de marcação e upload |

**Ameaças específicas deste produto**

| Ameaça | Mitigação |
|---|---|
| Raspagem de disponibilidade e catálogo | Limitação de taxa, granularidade reduzida em acesso anónimo, deteção de padrões |
| Reservas falsas para bloquear a agenda de um concorrente | RN-074, verificação de contacto, deteção de padrões, bloqueio de cliente |
| Avaliações falsas | RN-100 — a verificação é estrutural (exige atendimento concluído), não heurística |
| Falso profissional a recolher contactos | Verificação antes da listagem, moderação, denúncia |
| Exposição da morada de clientes | RN-142: morada completa apenas após confirmação |
| Fotos de portfólio roubadas | Denúncia, moderação e registo de origem |

## 9.5 RGPD

### Papéis

Decisão a formalizar juridicamente, com impacto direto na arquitetura (ver AD-05 no doc 11):

- **Prihora** é responsável pelo tratamento dos dados de conta, utilização da plataforma e marketplace.
- Para os dados que o profissional acrescenta sobre os seus próprios clientes (notas privadas, ficha,
  histórico importado), a posição provável é **responsabilidade conjunta** ou Prihora como
  **subcontratante** do profissional. Exige contrato de tratamento nos termos do serviço profissional e
  capacidade técnica de separar estes dados nas operações de exportação e eliminação.

### Bases de licitude

| Tratamento | Base |
|---|---|
| Conta e autenticação | Execução de contrato |
| Gestão de marcações | Execução de contrato |
| Notificações transacionais | Execução de contrato |
| Conservação de marcações concluídas | Obrigação legal (contabilística) / interesse legítimo do profissional |
| Geolocalização precisa para busca | Consentimento |
| Marketing e newsletters | Consentimento, com opt-out em cada mensagem |
| Analytics de produto | Consentimento, com recusa possível sem perda de funcionalidade |
| Prevenção de fraude e abuso | Interesse legítimo, documentado em avaliação de impacto |

### Direitos dos titulares

| Direito | Implementação | Prazo |
|---|---|---|
| Acesso e portabilidade | Exportação self-service (JSON + PDF legível) | 30 dias, alvo interno 72 h |
| Retificação | Edição direta no perfil | Imediato |
| Apagamento | Eliminação de conta com anonimização (RN-011) | 30 dias |
| Oposição / limitação | Painel de consentimentos por finalidade | Imediato |
| Decisão automatizada | O ranking não produz efeitos jurídicos; critérios documentados e contestáveis | — |

### O que acontece ao eliminar uma conta

```text
Cliente elimina a conta
  |
  +-- identificacao                -> anonimizada (nome -> "Cliente removido", email/telefone -> null)
  +-- marcacoes concluidas         -> conservadas pseudonimizadas (contabilidade do profissional)
  +-- marcacoes futuras            -> canceladas, profissional notificado
  +-- avaliacoes publicadas        -> conservadas, autor anonimizado
  +-- favoritos, notas, consentimentos -> eliminados
  +-- registos de auditoria        -> conservados com identificador opaco
  +-- backups                      -> purgados no ciclo seguinte (max. 30 dias), comunicado ao titular
```

### Privacidade desde a conceção

- Morada completa do cliente só após confirmação (RN-142).
- Telefone do cliente visível ao profissional apenas em marcações confirmadas.
- Notas privadas do profissional nunca expostas ao cliente nem indexadas.
- Localização precisa do cliente nunca persistida — usada em memória para calcular distância.
- EXIF removido de todas as imagens no upload (evita divulgar a morada do estúdio ou da cliente).
- Eventos de analytics agregados após 24 meses.

### Subcontratantes

Registo público e atualizado: alojamento, email transacional, SMS, mapas/geocodificação, CDN, analytics,
pagamentos. Todos com contrato de subcontratação e, quando aplicável, garantias adequadas para
transferências fora do EEE.

## 9.6 Acessibilidade

- Alvo **WCAG 2.1 AA** nas superfícies públicas e em todo o fluxo de reserva.
- Contraste mínimo 4,5:1; alvos de toque >= 44x44 px.
- Navegação completa por teclado no seletor de data e hora — o componente mais propenso a falhar.
- Erros anunciados a leitores de ecrã e associados aos campos.
- Nunca comunicar informação apenas por cor (estados de marcação precisam de rótulo textual).

## 9.7 Internacionalização

- Base PT-PT; estrutura preparada para EN e ES desde o início (nenhuma string fixa no código).
- Fuso horário por profissional; nunca assumir o fuso do servidor.
- Formatos de data, hora, moeda e número por locale.
- Telefones em E.164 com validação por país; moradas com estrutura flexível por país.

## 9.8 Observabilidade

- Rastreio distribuído, com o cálculo de disponibilidade instrumentado em separado (é o caminho crítico).
- Alertas obrigatórios: erros na criação de marcação; `SLOT_TAKEN` acima do normal (indica cache
  desatualizada); pedidos expirados por responder; jobs em atraso; latência do motor de disponibilidade.
- Painel operacional: marcações/hora, taxa de confirmação, tempo mediano de aprovação, buscas sem
  resultados por zona.
