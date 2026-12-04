-- Comandas físicas (cartões/etiquetas com código de barras Code 128).
--
-- Não mudam a abertura de comandas: a comanda continua nascendo no PDV pelo botão "Nova Comanda".
-- O cartão é só uma forma de identificar uma comanda já aberta: vincula-se o cartão à venda ABERTA e,
-- no balcão e no caixa, a leitura do código localiza essa venda.
--
-- O código impresso é "CMD" + id com 6 dígitos (ex.: CMD000042); o número do cartão é o próprio id.
-- Roda em cada schema de empresa (ver MigradorSchemasEmpresas): cada empresa tem a própria numeração.

CREATE TABLE IF NOT EXISTS comandas_fisicas_lotes (
    id         BIGSERIAL    PRIMARY KEY,
    descricao  VARCHAR(100),
    quantidade INTEGER      NOT NULL,
    criado_por BIGINT,
    criado_em  TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS comandas_fisicas (
    id        BIGSERIAL PRIMARY KEY,
    lote_id   BIGINT    NOT NULL REFERENCES comandas_fisicas_lotes (id),
    ativa     BOOLEAN   NOT NULL DEFAULT TRUE,
    criada_em TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comandas_fisicas_lote ON comandas_fisicas (lote_id);

-- Cartão usado pela venda. Fica gravado depois do pagamento (histórico); o cartão está "em uso" só
-- enquanto a venda está ABERTA. Por isso, fechar ou cancelar a venda já libera o cartão.
ALTER TABLE vendas ADD COLUMN IF NOT EXISTS comanda_fisica_id BIGINT REFERENCES comandas_fisicas (id);

-- Um cartão só pode estar em uma comanda aberta por vez (garantido pelo banco, mesmo com dois
-- caixas bipando o mesmo cartão ao mesmo tempo).
CREATE UNIQUE INDEX IF NOT EXISTS uk_vendas_comanda_fisica_aberta
    ON vendas (comanda_fisica_id) WHERE status = 'ABERTA' AND comanda_fisica_id IS NOT NULL;
