-- Perfil publico e link direto (E-06, doc 03, M2 e P7).

-- P7.1: redes sociais no cabecalho e no JSON-LD (`sameAs`).
ALTER TABLE professionals ADD COLUMN social_links jsonb NOT NULL DEFAULT '{}';

-- RN-006: o slug e imutavel nos primeiros 30 dias apos a publicacao e alteravel no
-- maximo 2 vezes por ano. O antigo redireciona 301 durante 12 meses.
--
-- O historico e a fonte de verdade das duas contas: quantas alteracoes houve no ultimo
-- ano, e que slugs antigos ainda redirecionam. Uma coluna de contador dessincronizava-se
-- na primeira correcao manual em suporte.
CREATE TABLE professional_slug_history (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  slug            citext NOT NULL UNIQUE,
  replaced_by     citext NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  -- Fim do redirecionamento. Passada esta data o slug volta a poder ser atribuido.
  expires_at      timestamptz NOT NULL
);

CREATE INDEX professional_slug_history_professional_idx
  ON professional_slug_history (professional_id, created_at DESC);

-- RN-007: slugs reservados. Em tabela e nao em codigo para que o suporte possa
-- acrescentar um nome sem esperar por um deploy.
CREATE TABLE reserved_slugs (
  slug   citext PRIMARY KEY,
  reason text
);

INSERT INTO reserved_slugs (slug, reason) VALUES
  ('admin', 'sistema'), ('api', 'sistema'), ('app', 'sistema'), ('pro', 'sistema'),
  ('painel', 'sistema'), ('entrar', 'sistema'), ('sair', 'sistema'), ('conta', 'sistema'),
  ('ajuda', 'institucional'), ('sobre', 'institucional'), ('blog', 'institucional'),
  ('precos', 'institucional'), ('termos', 'institucional'), ('privacidade', 'institucional'),
  ('contactos', 'institucional'), ('marketplace', 'produto'), ('procurar', 'produto'),
  ('categorias', 'produto'), ('reservar', 'produto'), ('marcar', 'produto'),
  ('prihora', 'marca'), ('www', 'sistema'), ('static', 'sistema'), ('assets', 'sistema');
