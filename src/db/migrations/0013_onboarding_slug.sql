-- O fluxo de onboarding vive em /onboarding: o nome nao pode ser tomado como slug de
-- perfil (RN-007).
INSERT INTO reserved_slugs (slug, reason) VALUES ('onboarding', 'produto')
ON CONFLICT (slug) DO NOTHING;
