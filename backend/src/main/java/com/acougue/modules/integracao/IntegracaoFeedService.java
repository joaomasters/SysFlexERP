package com.acougue.modules.integracao;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Tuple;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;

/**
 * Feed de alterações para sistemas de indicadores: "o que mudou depois do cursor N", com o estado ATUAL de
 * cada registro (dados = null quando foi excluído). Várias mudanças do mesmo registro na página viram uma só.
 * Tudo do schema da empresa da chave (o Hibernate resolve pelo TenantContext).
 */
@Service
public class IntegracaoFeedService {

    public static final int LIMITE_MAXIMO = 500;
    private static final ZoneId FUSO = ZoneId.of("America/Sao_Paulo");

    @PersistenceContext
    private EntityManager em;

    public record Mudanca(long seq, String entidade, long id, Object dados) {}

    public record Pagina(long cursor, boolean temMais, List<Mudanca> mudancas) {}

    public record Pagamento(String forma, BigDecimal valor) {}

    public record Venda(long id, String numero, String status, LocalDateTime dataVenda, BigDecimal total,
                        BigDecimal desconto, Long operadorId, String operadorNome, Long clienteId,
                        List<Pagamento> pagamentos) {}

    public record Cliente(long id, String nome, String documento, String telefone, String email, boolean ativo,
                          LocalDateTime criadoEm) {}

    public record Baixa(long id, LocalDateTime data, BigDecimal valor) {}

    public record ContaReceber(long id, Long clienteId, Long vendaId, String descricao, BigDecimal valor,
                               BigDecimal valorPago, LocalDate dataEmissao, LocalDate dataVencimento,
                               LocalDate dataPagamento, String status, List<Baixa> baixas) {}

    public record ContaPagar(long id, String descricao, String fornecedor, String categoria, BigDecimal valor,
                             BigDecimal valorPago, LocalDate dataEmissao, LocalDate dataVencimento,
                             LocalDate dataPagamento, String status, List<Baixa> baixas) {}

    @Transactional(readOnly = true)
    public Pagina mudancas(long depois, int limite) {
        int n = Math.max(1, Math.min(limite, LIMITE_MAXIMO));
        List<Tuple> linhas = tuplas(em.createNativeQuery(
                        "SELECT id, entidade, entidade_id FROM integracao_mudanca WHERE id > ? ORDER BY id LIMIT ?", Tuple.class)
                .setParameter(1, depois).setParameter(2, n).getResultList());
        if (linhas.isEmpty()) return new Pagina(depois, false, List.of());

        // a última mudança de cada registro na página
        Map<String, long[]> ultima = new LinkedHashMap<>();
        long cursor = depois;
        for (Tuple t : linhas) {
            long seq = num(t.get(0));
            long id = num(t.get(2));
            ultima.put(t.get(1) + ":" + id, new long[]{seq, id});
            cursor = Math.max(cursor, seq);
        }
        Map<String, Set<Long>> porEntidade = new HashMap<>();
        ultima.forEach((k, v) -> porEntidade.computeIfAbsent(entidade(k), x -> new TreeSet<>()).add(v[1]));
        Map<String, Map<Long, Object>> dados = new HashMap<>();
        porEntidade.forEach((entidade, ids) -> dados.put(entidade, carregar(entidade, ids)));

        List<Mudanca> r = new ArrayList<>();
        ultima.forEach((k, v) -> r.add(new Mudanca(v[0], entidade(k), v[1], dados.getOrDefault(entidade(k), Map.of()).get(v[1]))));
        r.sort(Comparator.comparingLong(Mudanca::seq));
        return new Pagina(cursor, linhas.size() == n, r);
    }

    /** Último cursor existente (para quem quer começar "de agora"). */
    @Transactional(readOnly = true)
    public long cursorAtual() {
        return num(em.createNativeQuery("SELECT COALESCE(MAX(id), 0) FROM integracao_mudanca").getSingleResult());
    }

    private static String entidade(String chave) {
        return chave.substring(0, chave.indexOf(':'));
    }

    private Map<Long, Object> carregar(String entidade, Set<Long> ids) {
        return switch (entidade) {
            case "venda" -> vendas(ids);
            case "cliente" -> clientes(ids);
            case "conta_receber" -> contasReceber(ids);
            case "conta_pagar" -> contasPagar(ids);
            default -> Map.of();
        };
    }

    @SuppressWarnings("unchecked")
    private static List<Tuple> tuplas(List<?> l) {
        return (List<Tuple>) l;
    }

    private List<Tuple> consulta(String sql, Collection<Long> ids) {
        return tuplas(em.createNativeQuery(sql, Tuple.class).setParameter("ids", ids).getResultList());
    }

    private Map<Long, Object> vendas(Set<Long> ids) {
        Map<Long, List<Pagamento>> pags = new HashMap<>();
        for (Tuple t : consulta("SELECT venda_id, forma_pagamento, valor FROM pagamentos_venda WHERE venda_id IN (:ids) ORDER BY id", ids)) {
            pags.computeIfAbsent(num(t.get(0)), k -> new ArrayList<>()).add(new Pagamento((String) t.get(1), dec(t.get(2))));
        }
        Map<Long, Object> r = new HashMap<>();
        for (Tuple t : consulta("SELECT v.id, v.numero_cupom, v.status, v.data_venda, v.total, v.desconto, v.operador_id, u.nome, v.cliente_id"
                + " FROM vendas v LEFT JOIN usuarios u ON u.id = v.operador_id WHERE v.id IN (:ids)", ids)) {
            long id = num(t.get(0));
            r.put(id, new Venda(id, t.get(1) == null ? null : t.get(1).toString(), (String) t.get(2), dataHora(t.get(3)),
                    dec(t.get(4)), dec(t.get(5)), numOuNulo(t.get(6)), (String) t.get(7), numOuNulo(t.get(8)),
                    pags.getOrDefault(id, List.of())));
        }
        return r;
    }

    private Map<Long, Object> clientes(Set<Long> ids) {
        Map<Long, Object> r = new HashMap<>();
        for (Tuple t : consulta("SELECT id, nome, cpf_cnpj, telefone, email, ativo, created_at FROM clientes WHERE id IN (:ids)", ids)) {
            long id = num(t.get(0));
            r.put(id, new Cliente(id, (String) t.get(1), (String) t.get(2), (String) t.get(3), (String) t.get(4),
                    !Boolean.FALSE.equals(t.get(5)), dataHora(t.get(6))));
        }
        return r;
    }

    /** Só pagamento de verdade: TRANSFERENCIA é a dívida indo para uma fatura, não dinheiro entrando. */
    private Map<Long, List<Baixa>> baixas(String tabela, Set<Long> ids) {
        Map<Long, List<Baixa>> r = new HashMap<>();
        for (Tuple t : consulta("SELECT conta_id, id, data_pagamento, valor FROM " + tabela
                + " WHERE conta_id IN (:ids) AND origem IN ('PAGAMENTO', 'MIGRACAO') AND valor > 0 ORDER BY id", ids)) {
            r.computeIfAbsent(num(t.get(0)), k -> new ArrayList<>()).add(new Baixa(num(t.get(1)), dataHora(t.get(2)), dec(t.get(3))));
        }
        return r;
    }

    private Map<Long, Object> contasReceber(Set<Long> ids) {
        Map<Long, List<Baixa>> baixas = baixas("contas_a_receber_pagamento", ids);
        Map<Long, Object> r = new HashMap<>();
        for (Tuple t : consulta("SELECT id, cliente_id, venda_id, descricao, valor, valor_pago, data_emissao, data_vencimento,"
                + " data_pagamento, status, created_at FROM contas_a_receber WHERE id IN (:ids)", ids)) {
            long id = num(t.get(0));
            LocalDate emissao = data(t.get(6));
            if (emissao == null && t.get(10) != null) emissao = dataHora(t.get(10)).toLocalDate();
            r.put(id, new ContaReceber(id, numOuNulo(t.get(1)), numOuNulo(t.get(2)), (String) t.get(3), dec(t.get(4)),
                    dec(t.get(5)), emissao, data(t.get(7)), data(t.get(8)), (String) t.get(9), baixas.getOrDefault(id, List.of())));
        }
        return r;
    }

    private Map<Long, Object> contasPagar(Set<Long> ids) {
        Map<Long, List<Baixa>> baixas = baixas("contas_pagar_pagamento", ids);
        Map<Long, Object> r = new HashMap<>();
        for (Tuple t : consulta("SELECT id, descricao, fornecedor, categoria, valor, valor_pago, created_at, data_vencimento,"
                + " data_pagamento, status FROM contas_pagar WHERE id IN (:ids)", ids)) {
            long id = num(t.get(0));
            LocalDateTime criada = dataHora(t.get(6));
            r.put(id, new ContaPagar(id, (String) t.get(1), (String) t.get(2), (String) t.get(3), dec(t.get(4)), dec(t.get(5)),
                    criada == null ? null : criada.toLocalDate(), data(t.get(7)), data(t.get(8)), (String) t.get(9),
                    baixas.getOrDefault(id, List.of())));
        }
        return r;
    }

    private static long num(Object o) {
        return ((Number) o).longValue();
    }

    private static Long numOuNulo(Object o) {
        return o == null ? null : ((Number) o).longValue();
    }

    private static BigDecimal dec(Object o) {
        return o == null ? BigDecimal.ZERO : o instanceof BigDecimal b ? b : new BigDecimal(o.toString());
    }

    static LocalDate data(Object o) {
        if (o == null) return null;
        if (o instanceof LocalDate d) return d;
        if (o instanceof java.sql.Date d) return d.toLocalDate();
        return LocalDate.parse(o.toString().substring(0, 10));
    }

    static LocalDateTime dataHora(Object o) {
        if (o == null) return null;
        if (o instanceof LocalDateTime d) return d;
        if (o instanceof java.sql.Timestamp ts) return ts.toLocalDateTime();
        if (o instanceof java.time.OffsetDateTime d) return d.atZoneSameInstant(FUSO).toLocalDateTime();
        if (o instanceof java.time.Instant i) return LocalDateTime.ofInstant(i, FUSO);
        if (o instanceof LocalDate d) return d.atStartOfDay();
        return LocalDateTime.parse(o.toString().replace(' ', 'T'));
    }
}
