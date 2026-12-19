-- Fase 3: pacotes, sessões e retornos

INSERT INTO procedimentos (nome, duracao_min)
SELECT v.nome, v.dur FROM (VALUES
  ('Tratamento capilar', 45), ('Vasinhos (escleroterapia)', 45), ('Microagulhamento', 60)
) AS v(nome, dur)
WHERE NOT EXISTS (SELECT 1 FROM procedimentos p WHERE lower(p.nome) = lower(v.nome));

-- O que a clínica vende (catálogo)
CREATE TABLE pacotes_modelo (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome             text NOT NULL,
  procedimento_id  uuid NOT NULL REFERENCES procedimentos(id),
  sessoes          integer NOT NULL CHECK (sessoes BETWEEN 1 AND 100),
  -- Intervalo recomendado entre sessões (gera a lista de retornos)
  intervalo_dias   integer NOT NULL DEFAULT 30 CHECK (intervalo_dias BETWEEN 1 AND 730),
  -- Prazo para usar o pacote a partir da compra (vazio = sem prazo)
  validade_dias    integer CHECK (validade_dias BETWEEN 1 AND 1825),
  preco            numeric(10,2),
  descricao        text,
  ativo            boolean NOT NULL DEFAULT true,
  criado_em        timestamptz NOT NULL DEFAULT now()
);

-- Valores iniciais ESTIMADOS: ajuste em Pacotes > Modelos
INSERT INTO pacotes_modelo (nome, procedimento_id, sessoes, intervalo_dias, validade_dias, descricao)
SELECT m.nome, p.id, m.sessoes, m.intervalo, m.validade, m.descricao
FROM (VALUES
  ('Tratamento Capilar', 'Tratamento capilar', 10, 7, 180, 'Sessões semanais'),
  ('Vasinhos', 'Vasinhos (escleroterapia)', 4, 21, 180, 'Uma sessão a cada 3 semanas'),
  ('Botox a cada 6 meses', 'Toxina botulínica', 2, 180, 395, 'Duas aplicações no ano, uma a cada 6 meses'),
  ('Microagulhamento', 'Microagulhamento', 4, 30, 180, 'Uma sessão por mês')
) AS m(nome, proc, sessoes, intervalo, validade, descricao)
JOIN procedimentos p ON lower(p.nome) = lower(m.proc);

CREATE TYPE status_pacote AS ENUM ('ATIVO', 'CANCELADO');

-- Pacote vendido para uma cliente (cópia das condições do dia da venda)
CREATE TABLE pacotes_cliente (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id       uuid NOT NULL REFERENCES clientes(id),
  modelo_id        uuid REFERENCES pacotes_modelo(id),
  nome             text NOT NULL,
  procedimento_id  uuid NOT NULL REFERENCES procedimentos(id),
  sessoes_total    integer NOT NULL CHECK (sessoes_total BETWEEN 1 AND 100),
  intervalo_dias   integer NOT NULL,
  data_compra      date NOT NULL DEFAULT current_date,
  validade         date,
  preco_total      numeric(10,2),
  vendedora_id     uuid REFERENCES usuarios(id),
  status           status_pacote NOT NULL DEFAULT 'ATIVO',
  motivo_cancelamento text,
  observacoes      text,
  criado_por       uuid REFERENCES usuarios(id),
  criado_em        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pacotes_cliente_idx ON pacotes_cliente (cliente_id);

ALTER TABLE agendamentos ADD COLUMN pacote_id uuid REFERENCES pacotes_cliente(id);

-- Sessão realizada: de um pacote ou avulsa. Ao marcar o agendamento como
-- "Atendido", a sessão é criada sozinha; ao desfazer, ela é removida.
CREATE TABLE sessoes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id       uuid NOT NULL REFERENCES clientes(id),
  pacote_id        uuid REFERENCES pacotes_cliente(id),
  procedimento_id  uuid REFERENCES procedimentos(id),
  agendamento_id   uuid UNIQUE REFERENCES agendamentos(id) ON DELETE SET NULL,
  profissional_id  uuid REFERENCES usuarios(id),
  realizada_em     timestamptz NOT NULL,
  -- Rastreabilidade de produto (ex.: toxina: marca, lote, unidades)
  produto          text,
  lote             text,
  quantidade       text,
  regiao           text,
  observacoes      text,
  criado_por       uuid REFERENCES usuarios(id),
  criado_em        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessoes_pacote_idx ON sessoes (pacote_id, realizada_em);
CREATE INDEX sessoes_cliente_idx ON sessoes (cliente_id, realizada_em DESC);
