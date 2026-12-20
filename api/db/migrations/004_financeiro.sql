-- Fase 4: vendas, pagamentos e comissões

-- Comissão padrão da vendedora (pode ser ajustada venda a venda)
ALTER TABLE usuarios ADD COLUMN comissao_pct numeric(5,2) NOT NULL DEFAULT 15 CHECK (comissao_pct BETWEEN 0 AND 100);

CREATE TYPE forma_pagamento AS ENUM ('PIX', 'DINHEIRO', 'CREDITO', 'DEBITO');
CREATE TYPE status_venda AS ENUM ('ATIVA', 'CANCELADA');

-- Uma venda = o que a cliente comprou (pacote ou procedimento avulso).
-- As porcentagens de comissão ficam gravadas na venda: mudar o padrão depois não altera o passado.
CREATE TABLE vendas (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id       uuid NOT NULL REFERENCES clientes(id),
  data             date NOT NULL,
  descricao        text NOT NULL,
  pacote_id        uuid UNIQUE REFERENCES pacotes_cliente(id),
  procedimento_id  uuid REFERENCES procedimentos(id),
  agendamento_id   uuid REFERENCES agendamentos(id),
  valor_bruto      numeric(10,2) NOT NULL CHECK (valor_bruto >= 0),
  desconto         numeric(10,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  valor_total      numeric(10,2) GENERATED ALWAYS AS (valor_bruto - desconto) STORED,
  vendedora_id     uuid REFERENCES usuarios(id),
  vendedora_pct    numeric(5,2) NOT NULL DEFAULT 0 CHECK (vendedora_pct BETWEEN 0 AND 100),
  parceiro_id      uuid REFERENCES parceiros(id),
  parceiro_pct     numeric(5,2) NOT NULL DEFAULT 0 CHECK (parceiro_pct BETWEEN 0 AND 100),
  status           status_venda NOT NULL DEFAULT 'ATIVA',
  motivo_cancelamento text,
  observacoes      text,
  criado_por       uuid REFERENCES usuarios(id),
  criado_em        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT desconto_ate_valor CHECK (desconto <= valor_bruto)
);
CREATE INDEX vendas_data_idx ON vendas (data);
CREATE INDEX vendas_cliente_idx ON vendas (cliente_id);
CREATE UNIQUE INDEX vendas_agendamento_ativa_idx ON vendas (agendamento_id) WHERE agendamento_id IS NOT NULL AND status = 'ATIVA';

-- Cada recebimento (permite sinal + restante, ou dividir entre Pix e cartão)
CREATE TABLE pagamentos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_id     uuid NOT NULL REFERENCES vendas(id),
  forma        forma_pagamento NOT NULL,
  valor        numeric(10,2) NOT NULL CHECK (valor > 0),
  parcelas     smallint NOT NULL DEFAULT 1 CHECK (parcelas BETWEEN 1 AND 24),
  recebido_em  timestamptz NOT NULL DEFAULT now(),
  observacoes  text,
  criado_por   uuid REFERENCES usuarios(id),
  criado_em    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT parcelas_so_credito CHECK (forma = 'CREDITO' OR parcelas = 1)
);
CREATE INDEX pagamentos_recebido_idx ON pagamentos (recebido_em);
CREATE INDEX pagamentos_venda_idx ON pagamentos (venda_id);

-- Registro de comissões pagas (para a vendedora ou para o salão)
CREATE TABLE comissoes_pagas (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id    uuid REFERENCES usuarios(id),
  parceiro_id   uuid REFERENCES parceiros(id),
  referencia_de date NOT NULL,
  referencia_ate date NOT NULL,
  valor         numeric(10,2) NOT NULL CHECK (valor > 0),
  pago_em       date NOT NULL,
  observacoes   text,
  criado_por    uuid REFERENCES usuarios(id),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT um_beneficiario CHECK ((usuario_id IS NULL) <> (parceiro_id IS NULL)),
  CONSTRAINT periodo_valido CHECK (referencia_ate >= referencia_de)
);

-- Pacotes já vendidos com preço viram vendas (comissões com os padrões atuais)
INSERT INTO vendas (cliente_id, data, descricao, pacote_id, procedimento_id, valor_bruto,
                    vendedora_id, vendedora_pct, parceiro_id, parceiro_pct, criado_por)
SELECT pc.cliente_id, pc.data_compra, 'Pacote ' || pc.nome, pc.id, pc.procedimento_id, pc.preco_total,
       pc.vendedora_id, CASE WHEN pc.vendedora_id IS NULL THEN 0 ELSE 15 END,
       c.parceiro_id, coalesce(p.comissao_pct, 0), pc.criado_por
FROM pacotes_cliente pc
JOIN clientes c ON c.id = pc.cliente_id
LEFT JOIN parceiros p ON p.id = c.parceiro_id
WHERE pc.preco_total > 0 AND pc.status = 'ATIVO';
