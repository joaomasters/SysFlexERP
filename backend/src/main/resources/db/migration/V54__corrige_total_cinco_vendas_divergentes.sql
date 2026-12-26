-- Empresa 005: o total destas 5 vendas (25 e 26/12/2026) passa a ser a soma dos itens, como deveria ter
-- sido gravado no fechamento (bug dos itens lançados ao mesmo tempo, já corrigido no PDV).
--
-- A V53 mantinha o total cobrado e lançava a diferença como desconto. Aqui a decisão é outra: vale o
-- valor correto da venda e o desconto criado pela V53 sai. Funciona com ou sem a V53 aplicada antes.
--
-- Não altera pagamentos, troco, caixa, comissão nem estoque: os pagamentos seguem com o que foi
-- recebido, R$ 59,25 a menos que a soma dos novos totais.
--
-- Só altera a empresa 005, só estas 5 vendas, e só se o total ainda for o errado e os itens não
-- tiverem mudado. Nas outras empresas não faz nada. Cada ajuste vai para a auditoria.

WITH correcao (id, gravado, correto) AS (
    VALUES (12463::bigint, 71.50::numeric, 74.50::numeric),
           (12474, 17.50, 22.00),
           (12516, 14.50, 17.50),
           (12670, 52.28, 65.28),
           (12770, 39.74, 75.49)
), alvo AS (
    SELECT v.id, c.gravado, c.correto, ROUND(SUM(i.total_item), 2) AS soma
    FROM correcao c
    JOIN vendas v ON v.id = c.id
    JOIN itens_venda i ON i.venda_id = v.id
    WHERE current_schema() = (SELECT t.schema_name FROM public.tenants t WHERE t.codigo = '005')
      AND v.status = 'FECHADA'
      AND v.nfce_status IS NULL
      AND v.total = c.gravado
    GROUP BY v.id, c.gravado, c.correto, v.desconto
    -- sem a V53: soma - desconto = correto; com a V53: soma - desconto = gravado
    HAVING ROUND(SUM(i.total_item), 2) - COALESCE(v.desconto, 0) IN (c.correto, c.gravado)
       AND ROUND(SUM(i.total_item), 2) >= c.correto
), ajustadas AS (
    UPDATE vendas v
       SET subtotal = a.soma,
           desconto = a.soma - a.correto, -- volta ao desconto original da venda
           total    = a.correto
      FROM alvo a
     WHERE v.id = a.id
    RETURNING v.id, a.gravado, v.total, v.desconto
)
INSERT INTO log_auditoria (usuario_id, nome_usuario, perfil_usuario, modulo, acao, descricao, criado_em)
SELECT NULL, 'Ajuste automático (migration V54)', 'SISTEMA', 'PDV', 'EDITAR',
       'Venda #' || id || ': total corrigido de R$ ' || gravado || ' para R$ ' || total
           || ' (soma dos itens; desconto R$ ' || desconto || '). Pagamento recebido não foi alterado.',
       now() AT TIME ZONE 'America/Sao_Paulo'
FROM ajustadas;
