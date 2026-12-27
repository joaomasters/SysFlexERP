package com.acougue.modules.financeiro.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** Respostas dos relatórios gerenciais (RelatoriosGerenciaisService). */
public final class RelatoriosGerenciaisDTO {

    private RelatoriosGerenciaisDTO() {}

    // ── Formas de pagamento ────────────────────────────────────

    /**
     * Recebido = soma dos pagamentos menos o troco devolvido em dinheiro.
     * percentualDigital = PIX + cartões sobre o recebido.
     */
    public record FormasPagamento(BigDecimal totalRecebido, BigDecimal trocoDevolvido, long vendas,
                                  BigDecimal percentualDigital, BigDecimal totalFiado,
                                  List<Forma> formas, List<Bandeira> bandeiras, List<Parcelamento> parcelamentos) {}

    public record Forma(String formaPagamento, long pagamentos, long vendas, BigDecimal valor,
                        BigDecimal participacao, BigDecimal ticketMedio) {}

    public record Bandeira(String bandeira, long pagamentos, BigDecimal valor, BigDecimal participacao) {}

    public record Parcelamento(int parcelas, long pagamentos, BigDecimal valor) {}

    // ── Produtos parados ───────────────────────────────────────

    public record ProdutosParados(int dias, long produtosComEstoque, long parados, BigDecimal valorParado,
                                  BigDecimal valorEstoque, BigDecimal percentualParado, long nuncaVendidos,
                                  List<ProdutoParado> produtos) {}

    /** diasSemVenda nulo = nunca vendido. */
    public record ProdutoParado(Long produtoId, String nome, String tipoProduto, String unidadeMedida,
                                BigDecimal estoque, BigDecimal precoCusto, BigDecimal valorParado,
                                LocalDateTime ultimaVenda, Long diasSemVenda) {}

    // ── Clientes ───────────────────────────────────────────────

    public record Clientes(long clientesAtendidos, long clientesNovos, long vendasIdentificadas, long vendasTotal,
                           BigDecimal percentualIdentificadas, BigDecimal faturamentoIdentificado,
                           BigDecimal ticketMedioIdentificado, BigDecimal ticketMedioGeral,
                           BigDecimal frequenciaMedia, List<ClienteRanking> ranking, List<ClienteSumido> sumidos) {}

    public record ClienteRanking(Long clienteId, String nome, long compras, BigDecimal total, BigDecimal ticketMedio,
                                 BigDecimal participacao, LocalDateTime ultimaCompra, boolean novo) {}

    public record ClienteSumido(Long clienteId, String nome, long comprasHistorico, BigDecimal totalHistorico,
                                LocalDateTime ultimaCompra, long diasSemComprar) {}

    // ── Descontos e cancelamentos ──────────────────────────────

    public record DescontosCancelamentos(BigDecimal faturamentoBruto, BigDecimal descontoVendas,
                                         BigDecimal descontoItens, BigDecimal descontoTotal,
                                         BigDecimal percentualDesconto, long vendasComDesconto, long vendasFechadas,
                                         long canceladas, BigDecimal valorCancelado, BigDecimal percentualCanceladas,
                                         List<DiaDescontos> porDia, List<ProdutoDesconto> produtos,
                                         List<VendaCancelada> cancelamentos) {}

    public record DiaDescontos(LocalDate data, BigDecimal desconto, long canceladas, BigDecimal valorCancelado) {}

    public record ProdutoDesconto(Long produtoId, String nome, long vezes, BigDecimal desconto) {}

    public record VendaCancelada(Long vendaId, LocalDateTime data, BigDecimal total, String motivo) {}

    // ── Comparativo mensal ─────────────────────────────────────

    /**
     * Meses do mais antigo ao mais recente. projecaoMesAtual só quando o último mês é o corrente
     * (faturamento até hoje ÷ dias corridos × dias do mês).
     */
    public record ComparativoMensal(List<Mes> meses, BigDecimal mediaMensal, BigDecimal projecaoMesAtual,
                                    BigDecimal crescimentoPeriodo) {}

    /** variacoes em %: nulas quando não há base (mês anterior ou mesmo mês do ano passado sem venda). */
    public record Mes(int ano, int mes, long vendas, BigDecimal faturamento, BigDecimal ticketMedio,
                      BigDecimal custo, BigDecimal margem, BigDecimal percentualMargem,
                      BigDecimal variacaoMesAnterior, BigDecimal variacaoAnoAnterior, boolean parcial) {}
}
