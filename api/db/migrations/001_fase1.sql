-- Fase 1: usuários, parceiros, clientes, anamnese, fotos, termos e auditoria
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE perfil_usuario AS ENUM ('ADMIN', 'PROFISSIONAL', 'VENDEDORA', 'PARCEIRO');
CREATE TYPE origem_cliente AS ENUM ('INSTAGRAM', 'GOOGLE', 'SITE', 'INDICACAO', 'PARCEIRO', 'CAMPANHA', 'OUTRO');
CREATE TYPE tipo_foto AS ENUM ('ANTES', 'DEPOIS', 'OUTRA');

-- Salões de beleza e outros parceiros que indicam clientes
CREATE TABLE parceiros (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text NOT NULL,
  responsavel   text,
  telefone      text,
  email         text,
  comissao_pct  numeric(5,2) NOT NULL DEFAULT 0,
  observacoes   text,
  ativo         boolean NOT NULL DEFAULT true,
  criado_em     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usuarios (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text NOT NULL,
  email         text NOT NULL UNIQUE,
  senha_hash    text NOT NULL,
  perfil        perfil_usuario NOT NULL,
  parceiro_id   uuid REFERENCES parceiros(id),
  -- Biomédicas de campanha: acesso vale só até esta data/hora
  acesso_ate    timestamptz,
  ativo         boolean NOT NULL DEFAULT true,
  ultimo_login  timestamptz,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT parceiro_obrigatorio CHECK (perfil <> 'PARCEIRO' OR parceiro_id IS NOT NULL)
);

CREATE TABLE clientes (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome                 text NOT NULL,
  cpf                  text UNIQUE,
  data_nascimento      date,
  telefone             text,
  whatsapp             text,
  email                text,
  instagram            text,
  cep                  text,
  endereco             text,
  cidade               text,
  profissao            text,
  origem               origem_cliente NOT NULL DEFAULT 'OUTRO',
  parceiro_id          uuid REFERENCES parceiros(id),
  vendedora_id         uuid REFERENCES usuarios(id),
  observacoes          text,
  aceita_marketing     boolean NOT NULL DEFAULT false,
  consentimento_lgpd_em timestamptz,
  ativo                boolean NOT NULL DEFAULT true,
  criado_por           uuid REFERENCES usuarios(id),
  criado_em            timestamptz NOT NULL DEFAULT now(),
  atualizado_em        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clientes_nome_idx ON clientes (lower(nome));
CREATE INDEX clientes_parceiro_idx ON clientes (parceiro_id);

-- Cada preenchimento gera uma nova versão; nada é sobrescrito
CREATE TABLE anamneses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id  uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  respostas   jsonb NOT NULL,
  criado_por  uuid REFERENCES usuarios(id),
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX anamneses_cliente_idx ON anamneses (cliente_id, criado_em DESC);

-- Fotos ficam criptografadas em disco (AES-256-GCM); aqui só os metadados
CREATE TABLE fotos (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id    uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  tipo          tipo_foto NOT NULL DEFAULT 'OUTRA',
  procedimento  text,
  regiao        text,
  descricao     text,
  data_foto     date NOT NULL DEFAULT current_date,
  arquivo       text NOT NULL,
  mime          text NOT NULL,
  tamanho       integer NOT NULL,
  criado_por    uuid REFERENCES usuarios(id),
  criado_em     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fotos_cliente_idx ON fotos (cliente_id, data_foto DESC);

CREATE TABLE termos_modelo (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo      text NOT NULL,
  conteudo    text NOT NULL,
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now()
);

-- Guarda uma cópia do texto exato que a cliente assinou
CREATE TABLE termos_assinados (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id       uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  modelo_id        uuid REFERENCES termos_modelo(id),
  titulo           text NOT NULL,
  conteudo         text NOT NULL,
  procedimento     text,
  assinatura_png   text NOT NULL,
  ip               text,
  registrado_por   uuid REFERENCES usuarios(id),
  assinado_em      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX termos_cliente_idx ON termos_assinados (cliente_id, assinado_em DESC);

-- Registro de quem acessou ou alterou o quê (LGPD)
CREATE TABLE auditoria (
  id           bigserial PRIMARY KEY,
  usuario_id   uuid REFERENCES usuarios(id),
  acao         text NOT NULL,
  entidade     text,
  entidade_id  text,
  detalhes     jsonb,
  ip           text,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auditoria_data_idx ON auditoria (criado_em DESC);
CREATE INDEX auditoria_entidade_idx ON auditoria (entidade, entidade_id);
