-- Catalogo pre-preenchido do onboarding (doc 13, §13.5 e §13.6).
--
-- "Pre-preencher em vez de perguntar" e a alavanca mais forte de todo o doc 13: reduz o
-- passo mais pesado de ~4 minutos para ~40 segundos. Os precos sao indicativos de
-- mercado em Portugal e destinam-se a ser CALIBRADOS POR ZONA antes do lancamento — um
-- preco predefinido desajustado e pior do que nenhum, porque ancora mal.
--
-- Por isso vive em tabela e nao em codigo: calibrar precos nao pode exigir um deploy.

-- §13.6: horario predefinido da categoria, aplicado no passo 5.
ALTER TABLE categories
  ADD COLUMN default_schedule jsonb NOT NULL DEFAULT '{}';

CREATE TABLE catalog_services (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id       uuid NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  name              text NOT NULL,
  duration_min      int NOT NULL CHECK (duration_min BETWEEN 5 AND 480 AND duration_min % 5 = 0),
  price_cents       int NOT NULL CHECK (price_cents >= 0),
  price_type        price_type NOT NULL DEFAULT 'fixed',
  -- Buffers herdam da categoria e nao sao perguntados no onboarding: pedir "tempo de
  -- limpeza entre clientes" durante o registo perde gente (doc 13, §13.4).
  buffer_after_min  int NOT NULL DEFAULT 0 CHECK (buffer_after_min BETWEEN 0 AND 120),
  -- Os marcados com ● no doc chegam pre-selecionados.
  preselected       boolean NOT NULL DEFAULT false,
  sort_order        int NOT NULL DEFAULT 0,
  active            boolean NOT NULL DEFAULT true,
  UNIQUE (category_id, name)
);

CREATE INDEX catalog_services_category_idx ON catalog_services (category_id, sort_order);

-- As oito categorias de topo, com o horario predefinido de §13.6.
-- Segunda fechada e o padrao do setor em Portugal: quem trabalha a segunda liga o dia
-- num toque, o que e menos trabalho do que desliga-lo.
INSERT INTO categories (slug, name, sort_order, synonyms, default_schedule) VALUES
  ('unhas', 'Unhas', 1, ARRAY['manicure', 'pedicure', 'gel', 'verniz', 'nail art'],
   '{"weekdays": [2,3,4,5,6], "start": "10:00", "end": "19:00", "saturdayEnd": "17:00", "lunch": ["13:00","14:00"]}'),
  ('cabelo', 'Cabelo', 2, ARRAY['cabeleireiro', 'corte', 'coloracao', 'madeixas', 'brushing'],
   '{"weekdays": [2,3,4,5,6], "start": "09:30", "end": "19:00", "saturdayEnd": "18:00", "lunch": ["13:00","14:00"]}'),
  ('barba', 'Barba', 3, ARRAY['barbeiro', 'barbearia', 'corte masculino'],
   '{"weekdays": [2,3,4,5,6], "start": "09:00", "end": "19:00", "saturdayEnd": "18:00", "lunch": ["13:00","14:00"]}'),
  ('tatuagem', 'Tatuagem', 4, ARRAY['tattoo', 'piercing', 'tatuador'],
   '{"weekdays": [2,3,4,5,6], "start": "12:00", "end": "20:00"}'),
  ('massagem', 'Massagem', 5, ARRAY['massagista', 'relaxamento', 'drenagem'],
   '{"weekdays": [1,2,3,4,5,6], "start": "10:00", "end": "20:00", "saturdayEnd": "14:00", "lunch": ["13:00","14:00"]}'),
  ('estetica', 'Estetica', 6, ARRAY['limpeza de pele', 'depilacao', 'esteticista'],
   '{"weekdays": [1,2,3,4,5,6], "start": "10:00", "end": "19:00", "saturdayEnd": "14:00", "lunch": ["13:00","14:00"]}'),
  ('maquilhagem', 'Maquilhagem', 7, ARRAY['make up', 'maquilhador', 'noiva'],
   '{"weekdays": [2,3,4,5,6], "start": "09:00", "end": "19:00"}'),
  ('sobrancelhas', 'Sobrancelhas e pestanas', 8,
   ARRAY['design de sobrancelhas', 'henna', 'extensao de pestanas', 'lifting'],
   '{"weekdays": [2,3,4,5,6], "start": "10:00", "end": "19:00", "lunch": ["13:00","14:00"]}')
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      sort_order = EXCLUDED.sort_order,
      synonyms = EXCLUDED.synonyms,
      default_schedule = EXCLUDED.default_schedule;

INSERT INTO catalog_services (category_id, name, duration_min, price_cents, price_type, buffer_after_min, preselected, sort_order)
SELECT c.id, v.name, v.duration_min, v.price_cents, v.price_type::price_type, v.buffer_after_min, v.preselected, v.sort_order
  FROM (VALUES
    -- Unhas
    ('unhas', 'Manicure', 30, 1500, 'fixed', 5, true, 1),
    ('unhas', 'Manicure com verniz gel', 60, 2500, 'fixed', 10, true, 2),
    ('unhas', 'Unhas de gel — aplicacao', 90, 3500, 'fixed', 10, true, 3),
    ('unhas', 'Manutencao de gel', 75, 2800, 'fixed', 10, true, 4),
    ('unhas', 'Pedicure', 45, 2000, 'fixed', 10, true, 5),
    ('unhas', 'Pedicure com verniz gel', 60, 2800, 'fixed', 10, false, 6),
    ('unhas', 'Remocao de gel', 30, 1000, 'fixed', 5, false, 7),
    ('unhas', 'Nail art (por unha)', 15, 500, 'fixed', 0, false, 8),
    -- Cabelo
    ('cabelo', 'Corte', 45, 1800, 'fixed', 10, true, 1),
    ('cabelo', 'Corte e brushing', 60, 2800, 'fixed', 10, true, 2),
    ('cabelo', 'Brushing', 30, 1500, 'fixed', 5, true, 3),
    ('cabelo', 'Coloracao de raiz', 90, 3500, 'fixed', 15, true, 4),
    ('cabelo', 'Madeixas', 150, 6000, 'fixed', 15, true, 5),
    ('cabelo', 'Tratamento capilar', 45, 2500, 'fixed', 10, false, 6),
    ('cabelo', 'Penteado', 60, 3500, 'fixed', 10, false, 7),
    ('cabelo', 'Corte crianca', 30, 1200, 'fixed', 5, false, 8),
    -- Barba
    ('barba', 'Corte de cabelo', 30, 1200, 'fixed', 5, true, 1),
    ('barba', 'Corte e barba', 45, 1800, 'fixed', 5, true, 2),
    ('barba', 'Barba', 20, 800, 'fixed', 5, true, 3),
    ('barba', 'Corte a maquina', 20, 1000, 'fixed', 5, true, 4),
    ('barba', 'Corte crianca', 30, 1000, 'fixed', 5, false, 5),
    ('barba', 'Barba com toalha quente', 30, 1200, 'fixed', 5, false, 6),
    -- Tatuagem: aqui o preco predefinido e "desde", nao fixo — depende do tamanho e da
    -- complexidade. E a excecao assumida em §13.5.
    ('tatuagem', 'Consulta e orcamento', 30, 0, 'fixed', 10, true, 1),
    ('tatuagem', 'Tatuagem pequena', 60, 5000, 'from', 20, true, 2),
    ('tatuagem', 'Sessao (1 hora)', 60, 7000, 'from', 20, true, 3),
    ('tatuagem', 'Sessao (meio dia)', 240, 25000, 'from', 30, true, 4),
    ('tatuagem', 'Sessao (dia inteiro)', 420, 40000, 'from', 30, false, 5),
    ('tatuagem', 'Retoque', 45, 0, 'fixed', 20, false, 6),
    -- Massagem
    ('massagem', 'Massagem de relaxamento', 60, 4000, 'fixed', 15, true, 1),
    ('massagem', 'Massagem terapeutica', 60, 4500, 'fixed', 15, true, 2),
    ('massagem', 'Drenagem linfatica', 60, 4500, 'fixed', 15, true, 3),
    ('massagem', 'Massagem desportiva', 60, 5000, 'fixed', 15, true, 4),
    ('massagem', 'Massagem de costas', 30, 2500, 'fixed', 10, false, 5),
    ('massagem', 'Massagem com pedras quentes', 75, 5500, 'fixed', 20, false, 6),
    -- Estetica
    ('estetica', 'Limpeza de pele', 60, 4000, 'fixed', 15, true, 1),
    ('estetica', 'Depilacao — perna completa', 45, 1800, 'fixed', 10, true, 2),
    ('estetica', 'Depilacao — axilas', 15, 600, 'fixed', 5, true, 3),
    ('estetica', 'Depilacao — buco', 10, 500, 'fixed', 5, true, 4),
    ('estetica', 'Depilacao — virilha', 30, 1200, 'fixed', 10, true, 5),
    ('estetica', 'Peeling quimico', 60, 5500, 'fixed', 15, false, 6),
    ('estetica', 'Radiofrequencia facial', 45, 4500, 'fixed', 15, false, 7),
    -- Maquilhagem
    ('maquilhagem', 'Maquilhagem social', 60, 4000, 'fixed', 15, true, 1),
    ('maquilhagem', 'Maquilhagem de noiva', 90, 12000, 'fixed', 30, true, 2),
    ('maquilhagem', 'Maquilhagem de dia', 45, 3000, 'fixed', 15, true, 3),
    ('maquilhagem', 'Prova de noiva', 60, 5000, 'fixed', 15, false, 4),
    ('maquilhagem', 'Aula de automaquilhagem', 90, 6000, 'fixed', 15, false, 5),
    -- Sobrancelhas e pestanas
    ('sobrancelhas', 'Design de sobrancelhas', 30, 1200, 'fixed', 5, true, 1),
    ('sobrancelhas', 'Sobrancelhas com henna', 45, 2000, 'fixed', 10, true, 2),
    ('sobrancelhas', 'Laminacao de sobrancelhas', 60, 3500, 'fixed', 10, true, 3),
    ('sobrancelhas', 'Extensao de pestanas — classica', 120, 4500, 'fixed', 15, true, 4),
    ('sobrancelhas', 'Manutencao de pestanas', 75, 3000, 'fixed', 15, true, 5),
    ('sobrancelhas', 'Extensao de pestanas — volume russo', 150, 6000, 'fixed', 15, false, 6),
    ('sobrancelhas', 'Lifting de pestanas', 60, 3500, 'fixed', 10, false, 7)
  ) AS v (category_slug, name, duration_min, price_cents, price_type, buffer_after_min, preselected, sort_order)
  JOIN categories c ON c.slug = v.category_slug
ON CONFLICT (category_id, name) DO NOTHING;
