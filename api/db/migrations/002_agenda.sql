-- Fase 2: agenda, profissionais, salas, procedimentos e bloqueios
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Quem aparece como coluna na agenda (Jacqueline, biomédicas...)
ALTER TABLE usuarios ADD COLUMN atende boolean NOT NULL DEFAULT false;
ALTER TABLE usuarios ADD COLUMN cor text NOT NULL DEFAULT '#7a5c58';
UPDATE usuarios SET atende = true WHERE perfil IN ('ADMIN', 'PROFISSIONAL');

-- dia_semana: 0 = domingo ... 6 = sábado. Dia sem linha = fechado.
CREATE TABLE horarios_funcionamento (
  dia_semana  smallint PRIMARY KEY CHECK (dia_semana BETWEEN 0 AND 6),
  abre        time NOT NULL,
  fecha       time NOT NULL CHECK (fecha > abre)
);
INSERT INTO horarios_funcionamento (dia_semana, abre, fecha) VALUES
  (1, '09:00', '19:00'), (2, '09:00', '19:00'), (3, '09:00', '19:00'),
  (4, '09:00', '19:00'), (5, '09:00', '19:00'), (6, '09:00', '13:00');

CREATE TABLE salas (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome       text NOT NULL,
  ativo      boolean NOT NULL DEFAULT true,
  criado_em  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO salas (nome) VALUES ('Sala 1');

-- Catálogo de procedimentos (preço e pacotes serão usados na fase 3)
CREATE TABLE procedimentos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome         text NOT NULL,
  duracao_min  integer NOT NULL DEFAULT 60 CHECK (duracao_min BETWEEN 5 AND 600),
  preco        numeric(10,2),
  ativo        boolean NOT NULL DEFAULT true,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
INSERT INTO procedimentos (nome, duracao_min) VALUES
  ('Avaliação', 30), ('Toxina botulínica', 45), ('Preenchimento', 60),
  ('Limpeza de pele', 60), ('Peeling', 45), ('Bioestimulador', 60);

-- Feriados, folgas, cursos: fecha a agenda toda ou de uma profissional/sala
CREATE TABLE bloqueios (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inicio           timestamptz NOT NULL,
  fim              timestamptz NOT NULL CHECK (fim > inicio),
  profissional_id  uuid REFERENCES usuarios(id),
  sala_id          uuid REFERENCES salas(id),
  motivo           text NOT NULL,
  criado_por       uuid REFERENCES usuarios(id),
  criado_em        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bloqueios_periodo_idx ON bloqueios USING gist (tstzrange(inicio, fim));

CREATE TYPE status_agendamento AS ENUM ('AGENDADO', 'CONFIRMADO', 'CHEGOU', 'ATENDIDO', 'FALTOU', 'CANCELADO');
CREATE TYPE origem_agendamento AS ENUM ('INTERNO', 'SITE', 'WHATSAPP');

CREATE TABLE agendamentos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id       uuid NOT NULL REFERENCES clientes(id),
  profissional_id  uuid NOT NULL REFERENCES usuarios(id),
  sala_id          uuid REFERENCES salas(id),
  procedimento_id  uuid REFERENCES procedimentos(id),
  titulo           text,
  inicio           timestamptz NOT NULL,
  fim              timestamptz NOT NULL CHECK (fim > inicio),
  status           status_agendamento NOT NULL DEFAULT 'AGENDADO',
  origem           origem_agendamento NOT NULL DEFAULT 'INTERNO',
  observacoes      text,
  motivo_cancelamento text,
  criado_por       uuid REFERENCES usuarios(id),
  criado_em        timestamptz NOT NULL DEFAULT now(),
  atualizado_em    timestamptz NOT NULL DEFAULT now(),
  -- O banco impede encaixe duplo da mesma profissional ou da mesma sala
  CONSTRAINT sem_conflito_profissional EXCLUDE USING gist
    (profissional_id WITH =, tstzrange(inicio, fim) WITH &&)
    WHERE (status NOT IN ('CANCELADO', 'FALTOU')),
  CONSTRAINT sem_conflito_sala EXCLUDE USING gist
    (sala_id WITH =, tstzrange(inicio, fim) WITH &&)
    WHERE (status NOT IN ('CANCELADO', 'FALTOU') AND sala_id IS NOT NULL)
);
CREATE INDEX agendamentos_periodo_idx ON agendamentos (inicio);
CREATE INDEX agendamentos_cliente_idx ON agendamentos (cliente_id, inicio DESC);
