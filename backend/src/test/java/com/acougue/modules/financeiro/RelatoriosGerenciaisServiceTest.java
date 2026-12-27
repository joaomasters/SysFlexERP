package com.acougue.modules.financeiro;

import com.acougue.entity.PagamentoVenda;
import com.acougue.entity.Produto;
import com.acougue.entity.Venda;
import com.acougue.modules.financeiro.dto.RelatoriosGerenciaisDTO.*;
import com.acougue.repository.ItensVendaRepository;
import com.acougue.repository.PagamentoVendaRepository;
import com.acougue.repository.ProdutoRepository;
import com.acougue.repository.VendaRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@DisplayName("Relatórios gerenciais")
class RelatoriosGerenciaisServiceTest {

    private final VendaRepository vendaRepo = mock(VendaRepository.class);
    private final ItensVendaRepository itensRepo = mock(ItensVendaRepository.class);
    private final PagamentoVendaRepository pagamentoRepo = mock(PagamentoVendaRepository.class);
    private final ProdutoRepository produtoRepo = mock(ProdutoRepository.class);
    private final RelatoriosGerenciaisService service =
            new RelatoriosGerenciaisService(vendaRepo, itensRepo, pagamentoRepo, produtoRepo);

    private final LocalDateTime inicio = LocalDateTime.of(2026, 12, 1, 0, 0);
    private final LocalDateTime fim = LocalDateTime.of(2026, 12, 31, 23, 59);

    private static BigDecimal bd(String v) { return new BigDecimal(v); }

    private static Venda venda(long id, String status, String total, String desconto, String troco, LocalDateTime quando) {
        return Venda.builder().id(id).status(status).total(bd(total)).desconto(bd(desconto)).troco(bd(troco))
                .dataVenda(quando).build();
    }

    private static PagamentoVenda pag(Venda v, String forma, String valor, String bandeira, Integer parcelas) {
        PagamentoVenda p = new PagamentoVenda();
        p.setVenda(v);
        p.setFormaPagamento(forma);
        p.setValor(bd(valor));
        p.setBandeira(bandeira);
        p.setParcelas(parcelas);
        return p;
    }

    @Test
    @DisplayName("formas de pagamento: desconta o troco do dinheiro e separa bandeiras e parcelas")
    void formasPagamento() {
        Venda v1 = venda(1, "FECHADA", "80", "0", "20", inicio.plusHours(10)); // pagou 100 em dinheiro
        Venda v2 = venda(2, "FECHADA", "120", "0", "0", inicio.plusHours(11));
        Venda v3 = venda(3, "FECHADA", "100", "0", "0", inicio.plusHours(12));
        when(pagamentoRepo.pagamentosDasFechadas(inicio, fim)).thenReturn(List.of(
                pag(v1, "DINHEIRO", "100", null, null),
                pag(v2, "CREDITO", "120", "visa", 3),
                pag(v3, "PIX", "60", null, null),
                pag(v3, "DEBITO", "40", "Master", null)));

        FormasPagamento r = service.formasPagamento(inicio, fim);

        assertThat(r.totalRecebido()).isEqualByComparingTo("300");
        assertThat(r.trocoDevolvido()).isEqualByComparingTo("20");
        assertThat(r.vendas()).isEqualTo(3);
        assertThat(r.formas().get(0).formaPagamento()).isEqualTo("CREDITO");
        assertThat(r.formas()).filteredOn(f -> f.formaPagamento().equals("DINHEIRO"))
                .singleElement().satisfies(f -> assertThat(f.valor()).isEqualByComparingTo("80"));
        // PIX + cartões = 220 de 300
        assertThat(r.percentualDigital()).isEqualByComparingTo("73.33");
        assertThat(r.bandeiras()).extracting(Bandeira::bandeira).containsExactly("VISA", "MASTER");
        assertThat(r.parcelamentos()).singleElement().satisfies(p -> {
            assertThat(p.parcelas()).isEqualTo(3);
            assertThat(p.valor()).isEqualByComparingTo("120");
        });
    }

    @Test
    @DisplayName("produtos parados: só ativos com estoque e sem venda dentro da janela")
    void produtosParados() {
        LocalDate hoje = LocalDate.of(2026, 12, 26);
        Produto vendeuOntem = produto(1L, "Picanha", "10", "50");
        Produto parado = produto(2L, "Cupim", "5", "30");
        Produto nunca = produto(3L, "Carvão", "2", "10");
        Produto semEstoque = produto(4L, "Alcatra", "0", "40");
        when(produtoRepo.findByAtivoTrue()).thenReturn(List.of(vendeuOntem, parado, nunca, semEstoque));
        when(itensRepo.ultimaVendaPorProduto()).thenReturn(List.of(
                new Object[]{1L, hoje.minusDays(1).atTime(10, 0)},
                new Object[]{2L, hoje.minusDays(45).atTime(10, 0)},
                new Object[]{4L, hoje.minusDays(90).atTime(10, 0)}));

        ProdutosParados r = service.produtosParados(30, hoje);

        assertThat(r.produtosComEstoque()).isEqualTo(3);
        assertThat(r.produtos()).extracting(ProdutoParado::nome).containsExactly("Cupim", "Carvão");
        assertThat(r.produtos().get(0).diasSemVenda()).isEqualTo(45);
        assertThat(r.produtos().get(1).diasSemVenda()).isNull();
        assertThat(r.nuncaVendidos()).isEqualTo(1);
        assertThat(r.valorParado()).isEqualByComparingTo("170");   // 150 + 20
        assertThat(r.valorEstoque()).isEqualByComparingTo("670");  // 500 + 150 + 20
        assertThat(r.percentualParado()).isEqualByComparingTo("25.37");
    }

    @Test
    @DisplayName("clientes: ranking, novos e quem parou de comprar")
    void clientes() {
        LocalDate hoje = LocalDate.of(2026, 12, 26);
        when(vendaRepo.comprasPorCliente(eq(inicio), eq(fim))).thenReturn(List.<Object[]>of(
                new Object[]{1L, "Ana", 3L, bd("300"), inicio.plusDays(1), inicio.plusDays(20)},
                new Object[]{2L, "Bruno", 1L, bd("100"), inicio.plusDays(5), inicio.plusDays(5)}));
        when(vendaRepo.comprasPorCliente(eq(LocalDateTime.of(2000, 1, 1, 0, 0)), any())).thenReturn(List.<Object[]>of(
                new Object[]{1L, "Ana", 10L, bd("900"), inicio.minusMonths(6), inicio.plusDays(20)},
                new Object[]{2L, "Bruno", 1L, bd("100"), inicio.plusDays(5), inicio.plusDays(5)},
                new Object[]{3L, "Carla", 8L, bd("2000"), inicio.minusMonths(8), inicio.minusDays(40)}));
        when(vendaRepo.findByPeriodo(inicio, fim)).thenReturn(List.of(
                venda(1, "FECHADA", "300", "0", "0", inicio), venda(2, "FECHADA", "100", "0", "0", inicio),
                venda(3, "FECHADA", "100", "0", "0", inicio), venda(4, "FECHADA", "100", "0", "0", inicio),
                venda(5, "FECHADA", "200", "0", "0", inicio), venda(6, "CANCELADA", "50", "0", "0", inicio)));

        Clientes r = service.clientes(inicio, fim, hoje);

        assertThat(r.clientesAtendidos()).isEqualTo(2);
        assertThat(r.clientesNovos()).isEqualTo(1);
        assertThat(r.vendasTotal()).isEqualTo(5);
        assertThat(r.percentualIdentificadas()).isEqualByComparingTo("80");
        assertThat(r.ticketMedioIdentificado()).isEqualByComparingTo("100");
        assertThat(r.ticketMedioGeral()).isEqualByComparingTo("160");
        assertThat(r.ranking()).extracting(ClienteRanking::nome).containsExactly("Ana", "Bruno");
        assertThat(r.ranking().get(1).novo()).isTrue();
        assertThat(r.sumidos()).singleElement().satisfies(s -> {
            assertThat(s.nome()).isEqualTo("Carla");
            assertThat(s.diasSemComprar()).isEqualTo(65);
        });
    }

    @Test
    @DisplayName("descontos e cancelamentos: soma descontos de venda e de item e lista os cancelamentos")
    void descontosCancelamentos() {
        LocalDateTime dia1 = inicio.plusHours(10);
        LocalDateTime dia2 = inicio.plusDays(1).plusHours(10);
        Venda cancelada = venda(3, "CANCELADA", "40", "0", "0", dia2);
        cancelada.setObservacao("Cancelada: cliente desistiu");
        when(vendaRepo.findByPeriodo(inicio, fim)).thenReturn(List.of(
                venda(1, "FECHADA", "90", "10", "0", dia1),
                venda(2, "FECHADA", "100", "0", "0", dia2),
                cancelada));
        when(itensRepo.itensComDesconto(inicio, fim)).thenReturn(List.<Object[]>of(
                new Object[]{7L, "Picanha", dia2, bd("5.0000")},
                new Object[]{7L, "Picanha", dia2, bd("5.0000")}));

        DescontosCancelamentos r = service.descontosCancelamentos(inicio, fim);

        assertThat(r.descontoTotal()).isEqualByComparingTo("20");
        assertThat(r.faturamentoBruto()).isEqualByComparingTo("210");
        assertThat(r.vendasComDesconto()).isEqualTo(1);
        assertThat(r.canceladas()).isEqualTo(1);
        assertThat(r.valorCancelado()).isEqualByComparingTo("40");
        assertThat(r.percentualCanceladas()).isEqualByComparingTo("33.33");
        assertThat(r.porDia()).hasSize(2);
        assertThat(r.porDia().get(1).desconto()).isEqualByComparingTo("10");
        assertThat(r.produtos()).singleElement().satisfies(p -> assertThat(p.vezes()).isEqualTo(2));
        assertThat(r.cancelamentos()).singleElement().satisfies(c -> assertThat(c.motivo()).isEqualTo("cliente desistiu"));
    }

    @Test
    @DisplayName("comparativo mensal: variações, média dos meses completos e projeção do mês atual")
    void comparativoMensal() {
        LocalDate hoje = LocalDate.of(2026, 12, 10);
        when(vendaRepo.totaisPorMes(any(), any())).thenReturn(List.<Object[]>of(
                new Object[]{2025, 12, 50L, bd("5000")},
                new Object[]{2026, 10, 100L, bd("10000")},
                new Object[]{2026, 11, 110L, bd("12000")},
                new Object[]{2026, 12, 40L, bd("4000")}));
        when(itensRepo.custoPorMes(any(), any())).thenReturn(List.<Object[]>of(
                new Object[]{2026, 11, bd("9000")}));

        ComparativoMensal r = service.comparativoMensal(3, hoje);

        assertThat(r.meses()).extracting(Mes::mes).containsExactly(10, 11, 12);
        Mes nov = r.meses().get(1);
        assertThat(nov.variacaoMesAnterior()).isEqualByComparingTo("20.0");
        assertThat(nov.percentualMargem()).isEqualByComparingTo("25");
        assertThat(nov.ticketMedio()).isEqualByComparingTo("109.09");
        Mes dez = r.meses().get(2);
        assertThat(dez.parcial()).isTrue();
        assertThat(dez.variacaoAnoAnterior()).isEqualByComparingTo("-20.0");
        assertThat(r.mediaMensal()).isEqualByComparingTo("11000");
        assertThat(r.crescimentoPeriodo()).isEqualByComparingTo("20.0");
        assertThat(r.projecaoMesAtual()).isEqualByComparingTo("12400"); // 4000 / 10 dias × 31
    }

    @Test
    @DisplayName("comparativo mensal: meses antes da primeira venda ficam de fora da lista e da média")
    void comparativoIgnoraMesesAntesDoInicio() {
        when(vendaRepo.totaisPorMes(any(), any())).thenReturn(List.<Object[]>of(
                new Object[]{2026, 11, 10L, bd("1000")},
                new Object[]{2026, 12, 5L, bd("500")}));
        when(itensRepo.custoPorMes(any(), any())).thenReturn(List.of());

        ComparativoMensal r = service.comparativoMensal(12, LocalDate.of(2026, 12, 10));

        assertThat(r.meses()).extracting(Mes::mes).containsExactly(11, 12);
        assertThat(r.mediaMensal()).isEqualByComparingTo("1000");
    }

    private static Produto produto(Long id, String nome, String estoque, String custo) {
        Produto p = new Produto();
        p.setId(id);
        p.setNome(nome);
        p.setEstoqueAtual(bd(estoque));
        p.setPrecoCusto(bd(custo));
        p.setAtivo(true);
        return p;
    }
}
