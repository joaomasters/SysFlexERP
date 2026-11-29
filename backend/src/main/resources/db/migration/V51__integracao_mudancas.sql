-- Integração com sistemas de indicadores (SysAnalytics): registro de alterações e chaves de API.
--
-- integracao_mudanca é um diário só de inserção: cada venda encerrada, cliente, conta a receber ou a pagar que
-- muda ganha uma linha (gatilho na mesma transação, então nada se perde e nada aparece antes do commit).
-- O consumidor lê "o que mudou depois do id N" e busca o estado atual de cada registro; o id serve de cursor.
-- Roda em cada schema de empresa (ver MigradorSchemasEmpresas): cada empresa tem o próprio diário.

CREATE TABLE IF NOT EXISTS integracao_mudanca (
    id          BIGSERIAL   PRIMARY KEY,
    entidade    VARCHAR(30) NOT NULL,
    entidade_id BIGINT      NOT NULL,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Chave de API de leitura por empresa. Só o hash SHA-256 fica no banco; a chave aparece uma vez, ao ser criada.
CREATE TABLE IF NOT EXISTS integracao_chave (
    id          BIGSERIAL    PRIMARY KEY,
    nome        VARCHAR(80)  NOT NULL,
    prefixo     VARCHAR(20)  NOT NULL,
    hash        CHAR(64)     NOT NULL UNIQUE,
    criada_por  BIGINT,
    criada_em   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    ultimo_uso  TIMESTAMPTZ,
    revogada_em TIMESTAMPTZ
);

-- Gatilho genérico: TG_ARGV[0] = entidade registrada, TG_ARGV[1] = coluna com o id dela
-- (ex.: pagamento de conta registra a CONTA). O schema vem da própria tabela, não do search_path.
CREATE OR REPLACE FUNCTION integracao_registrar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    linha jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
    id_entidade bigint := (linha ->> TG_ARGV[1])::bigint;
BEGIN
    IF id_entidade IS NOT NULL THEN
        EXECUTE format('INSERT INTO %I.integracao_mudanca (entidade, entidade_id) VALUES ($1, $2)', TG_TABLE_SCHEMA)
            USING TG_ARGV[0], id_entidade;
    END IF;
    RETURN NULL;
END
$$;

-- Venda: só quando sai de ABERTA (fechada ou cancelada); itens entrando na comanda não geram ruído.
DROP TRIGGER IF EXISTS trg_integracao_vendas ON vendas;
CREATE TRIGGER trg_integracao_vendas AFTER INSERT OR UPDATE ON vendas
    FOR EACH ROW WHEN (NEW.status <> 'ABERTA') EXECUTE FUNCTION integracao_registrar('venda', 'id');

DROP TRIGGER IF EXISTS trg_integracao_clientes ON clientes;
CREATE TRIGGER trg_integracao_clientes AFTER INSERT OR UPDATE ON clientes
    FOR EACH ROW EXECUTE FUNCTION integracao_registrar('cliente', 'id');

DROP TRIGGER IF EXISTS trg_integracao_receber ON contas_a_receber;
CREATE TRIGGER trg_integracao_receber AFTER INSERT OR UPDATE OR DELETE ON contas_a_receber
    FOR EACH ROW EXECUTE FUNCTION integracao_registrar('conta_receber', 'id');

DROP TRIGGER IF EXISTS trg_integracao_receber_pag ON contas_a_receber_pagamento;
CREATE TRIGGER trg_integracao_receber_pag AFTER INSERT OR UPDATE OR DELETE ON contas_a_receber_pagamento
    FOR EACH ROW EXECUTE FUNCTION integracao_registrar('conta_receber', 'conta_id');

DROP TRIGGER IF EXISTS trg_integracao_pagar ON contas_pagar;
CREATE TRIGGER trg_integracao_pagar AFTER INSERT OR UPDATE OR DELETE ON contas_pagar
    FOR EACH ROW EXECUTE FUNCTION integracao_registrar('conta_pagar', 'id');

DROP TRIGGER IF EXISTS trg_integracao_pagar_pag ON contas_pagar_pagamento;
CREATE TRIGGER trg_integracao_pagar_pag AFTER INSERT OR UPDATE OR DELETE ON contas_pagar_pagamento
    FOR EACH ROW EXECUTE FUNCTION integracao_registrar('conta_pagar', 'conta_id');

-- Carga inicial: o histórico que já existe entra no diário, na ordem em que o consumidor precisa
-- (clientes antes das vendas e contas que apontam para eles).
INSERT INTO integracao_mudanca (entidade, entidade_id) SELECT 'cliente', id FROM clientes ORDER BY id;
INSERT INTO integracao_mudanca (entidade, entidade_id) SELECT 'venda', id FROM vendas WHERE status <> 'ABERTA' ORDER BY id;
INSERT INTO integracao_mudanca (entidade, entidade_id) SELECT 'conta_receber', id FROM contas_a_receber ORDER BY id;
INSERT INTO integracao_mudanca (entidade, entidade_id) SELECT 'conta_pagar', id FROM contas_pagar ORDER BY id;
