-- Empresa 005: 5 vendas fechadas em 25 e 26/12/2026 com o total menor que a soma dos itens (bug
-- corrigido no hotfix de 26/12: dois itens lançados ao mesmo tempo, com a internet lenta, gravavam o
-- total sem um deles). Diferença total: R$ 59,25. Nenhuma tem NFC-e.
--
-- O cliente pagou o total gravado: pagamentos, caixa, financeiro e estoque estão certos. O que fica
-- inconsistente é a venda (itens somam mais que o total). A diferença passa a ser desconto:
-- subtotal = soma dos itens, desconto = subtotal - total, total cobrado mantido. Cada ajuste vai para
-- a auditoria da empresa.
--
-- Roda em todos os schemas (ver MigradorSchemasEmpresas), mas só altera o schema da empresa 005, só
-- essas 5 vendas, e só se ainda estiverem divergentes. Nas outras empresas não faz nada.
-- Versão 53 (a develop já usa a 52); out-of-order está ligado.

WITH alvo AS (
    SELECT v.id, v.total, ROUND(SUM(i.total_item), 2) AS soma, COALESCE(v.desconto, 0) AS desconto_antigo
    FROM vendas v
    JOIN itens_venda i ON i.venda_id = v.id
    WHERE current_schema() = (SELECT t.schema_name FROM public.tenants t WHERE t.codigo = '005')
      AND v.id IN (12463, 12474, 12516, 12670, 12770)
      AND v.status = 'FECHADA'
      AND v.nfce_status IS NULL
    GROUP BY v.id, v.total, v.desconto
    HAVING ROUND(SUM(i.total_item), 2) - COALESCE(v.desconto, 0) > v.total
), ajustadas AS (
    UPDATE vendas v
       SET subtotal = a.soma,
           desconto = a.soma - a.total
      FROM alvo a
     WHERE v.id = a.id
    RETURNING v.id, a.soma, a.desconto_antigo, v.desconto, v.total
)
INSERT INTO log_auditoria (usuario_id, nome_usuario, perfil_usuario, modulo, acao, descricao, criado_em)
SELECT NULL, 'Ajuste automático (migration V53)', 'SISTEMA', 'PDV', 'EDITAR',
       'Venda #' || id || ': total divergente da soma dos itens (itens lançados ao mesmo tempo). '
           || 'Itens R$ ' || soma || '; desconto ' || desconto_antigo || ' -> ' || desconto
           || '; total cobrado R$ ' || total || ' mantido.',
       now() AT TIME ZONE 'America/Sao_Paulo'
FROM ajustadas;
