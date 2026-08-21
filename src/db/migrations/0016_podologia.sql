-- Podologia: nona categoria do catalogo de onboarding.
--
-- NAO consta de §13.5 nem da tabela de §13.6, que listam oito categorias. E uma adicao
-- deliberada ao catalogo, e nao a implementacao de um requisito escrito — fica aqui
-- registado para que ninguem leia a divergencia entre o documento e a base como um erro.
--
-- Ao contrario das outras oito, a podologia e uma profissao de saude regulamentada em
-- Portugal. Isso muda duas coisas, e ambas estao refletidas nos valores abaixo:
--
--   1. O horario e de consultorio, nao de salao. Abre a segunda-feira (como a massagem
--      e a estetica em §13.6) e fecha ao sabado a tarde.
--   2. Os intervalos entre atendimentos sao maiores do que os do resto do catalogo. Nao
--      e folga: e o tempo de desinfecao e esterilizacao entre doentes. Um buffer curto
--      aqui nao atrasa a agenda — cria uma agenda que nao pode ser cumprida em seguranca.
--
-- Os precos sao indicativos de mercado em Portugal, com a mesma ressalva de 0012: sao
-- para CALIBRAR POR ZONA antes do lancamento, e por isso vivem em tabela e nao em codigo.

INSERT INTO categories (slug, name, sort_order, synonyms, default_schedule) VALUES
  ('podologia', 'Podologia', 9,
   ARRAY['podologista', 'pes', 'quiropodia', 'unha encravada', 'calos', 'pe diabetico'],
   '{"weekdays": [1,2,3,4,5,6], "start": "09:00", "end": "19:00", "saturdayEnd": "13:00", "lunch": ["13:00","14:00"]}')
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      sort_order = EXCLUDED.sort_order,
      synonyms = EXCLUDED.synonyms,
      default_schedule = EXCLUDED.default_schedule;

-- Cinco pre-selecionados, como nas restantes categorias: quem so confirma conclui o
-- passo sem escrever nada. A consulta vem primeiro porque e por ela que quase todos os
-- doentes entram.
INSERT INTO catalog_services (category_id, name, duration_min, price_cents, price_type, buffer_after_min, preselected, sort_order)
SELECT c.id, v.name, v.duration_min, v.price_cents, v.price_type::price_type, v.buffer_after_min, v.preselected, v.sort_order
  FROM (VALUES
    ('podologia', 'Consulta de podologia', 45, 3500, 'fixed', 15, true, 1),
    ('podologia', 'Quiropodia — tratamento geral', 45, 3000, 'fixed', 15, true, 2),
    ('podologia', 'Unha encravada — tratamento conservador', 30, 3500, 'fixed', 15, true, 3),
    ('podologia', 'Onicomicose — tratamento', 45, 3500, 'fixed', 15, true, 4),
    ('podologia', 'Pe diabetico — avaliacao e tratamento', 60, 4000, 'fixed', 20, true, 5),
    -- A cirurgia ungueal e a excecao de preco desta categoria, pela mesma razao que a
    -- tatuagem e a de §13.5: o valor final depende do que se encontra. Anunciar um preco
    -- fixo que depois muda e pior do que anunciar "desde".
    ('podologia', 'Cirurgia ungueal (onicocriptose)', 60, 9000, 'from', 30, false, 6),
    ('podologia', 'Estudo da pisada (biomecanica)', 60, 5000, 'fixed', 15, false, 7),
    ('podologia', 'Reconstrucao de unha', 30, 2500, 'fixed', 15, false, 8),
    ('podologia', 'Verrugas plantares — sessao', 30, 3000, 'fixed', 20, false, 9)
  ) AS v (category_slug, name, duration_min, price_cents, price_type, buffer_after_min, preselected, sort_order)
  JOIN categories c ON c.slug = v.category_slug
ON CONFLICT (category_id, name) DO NOTHING;
