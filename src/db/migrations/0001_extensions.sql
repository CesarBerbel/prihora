-- Extensoes exigidas pelo modelo de dados (doc 05).
--   citext     : email e slug unicos sem sensibilidade a maiusculas
--   btree_gist : permite `professional_id WITH =` na restricao de exclusao
--   postgis    : geografia das localizacoes e raio de deslocacao (RN-140)
--   pgcrypto   : gen_random_uuid e digest para os codigos OTP

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
