-- Cancelamento de venda já fechada: o estoque volta como ENTRADA_ESTORNO_VENDA (o histórico da saída fica).
ALTER TABLE movimentacao_estoque DROP CONSTRAINT IF EXISTS movimentacao_estoque_tipo_movimentacao_check;
ALTER TABLE movimentacao_estoque ADD CONSTRAINT movimentacao_estoque_tipo_movimentacao_check
    CHECK (tipo_movimentacao IN (
        'ENTRADA_COMPRA','ENTRADA_DESOSSA','SAIDA_VENDA',
        'SAIDA_DESOSSA','SAIDA_DESCARTE','SAIDA_QUEBRA',
        'SAIDA_MOAGEM','AJUSTE_POSITIVO','AJUSTE_NEGATIVO',
        'SAIDA_NF','ENTRADA_ESTORNO_NF','SAIDA_ESTORNO_RECEBIMENTO',
        'ENTRADA_PRODUCAO','SAIDA_ESTORNO_PRODUCAO','SAIDA_CONSUMO_PRODUCAO','ENTRADA_ESTORNO_CONSUMO',
        'SAIDA_EXPEDICAO',
        'ENTRADA_ESTORNO_VENDA'
    ));
