package com.acougue.modules.financeiro;

import com.acougue.entity.PagamentoVenda;
import com.acougue.entity.Produto;
import com.acougue.entity.Venda;
import com.acougue.modules.financeiro.dto.RelatoriosGerenciaisDTO.*;
import com.acougue.repository.ItensVendaRepository;
import com.acougue.repository.PagamentoVendaRepository;
import com.acougue.repository.ProdutoRepository;
import com.acougue.repository.VendaRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Relatórios gerenciais da tela Relatórios: formas de pagamento, produtos parados, clientes,
 * descontos e cancelamentos e comparativo mensal. Só vendas FECHADAS entram nos números de venda.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class RelatoriosGerenciaisService {

    private static final BigDecimal CEM = BigDecimal.valueOf(100);
    private static final Set<String> DIGITAIS = Set.of("PIX", "CREDITO", "DEBITO", "CARTAO_CREDITO", "CARTAO_DEBITO");
    private static final Set<String> CARTOES = Set.of("CREDITO", "DEBITO", "CARTAO_CREDITO", "CARTAO_DEBITO");
    /** Início do histórico para "última compra" e "última venda": antes do sistema existir. */
    private static final LocalDateTime INICIO_HISTORICO = LocalDateTime.of(2000, 1, 1, 0, 0);
    private static final int LIMITE_LISTA = 50;

    private final VendaRepository vendaRepo;
    private final ItensVendaRepository itensRepo;
    private final PagamentoVendaRepository pagamentoRepo;
    private final ProdutoRepository produtoRepo;

    // ── Formas de pagamento ────────────────────────────────────

    public FormasPagamento formasPagamento(LocalDateTime inicio, LocalDateTime fim) {
        List<PagamentoVenda> pagamentos = pagamentoRepo.pagamentosDasFechadas(inicio, fim);

        // O troco sai da gaveta: o dinheiro que ficou é o pago em dinheiro menos o troco da venda
        Map<Long, Venda> vendas = new LinkedHashMap<>();
        pagamentos.forEach(p -> vendas.putIfAbsent(p.getVenda().getId(), p.getVenda()));
        BigDecimal troco = vendas.values().stream().map(v -> nz(v.getTroco())).reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, List<PagamentoVenda>> porForma = pagamentos.stream()
                .collect(Collectors.groupingBy(p -> p.getFormaPagamento() == null ? "OUTROS" : p.getFormaPagamento()));
        Map<String, BigDecimal> valores = new HashMap<>();
        porForma.forEach((forma, lista) -> {
            BigDecimal valor = somaPag(lista);
            valores.put(forma, "DINHEIRO".equals(forma) ? valor.subtract(troco).max(BigDecimal.ZERO) : valor);
        });
        BigDecimal recebido = valores.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);

        List<Forma> formas = porForma.entrySet().stream().map(e -> {
            long nVendas = e.getValue().stream().map(p -> p.getVenda().getId()).distinct().count();
            BigDecimal valor = valores.get(e.getKey());
            return new Forma(e.getKey(), e.getValue().size(), nVendas, valor, percentual(valor, recebido), media(valor, nVendas));
        }).sorted(Comparator.comparing(Forma::valor).reversed()).toList();

        List<PagamentoVenda> cartoes = pagamentos.stream().filter(p -> CARTOES.contains(p.getFormaPagamento())).toList();
        BigDecimal totalCartoes = somaPag(cartoes);
        List<Bandeira> bandeiras = cartoes.stream()
                .collect(Collectors.groupingBy(p -> p.getBandeira() == null || p.getBandeira().isBlank()
                        ? "Não informada" : p.getBandeira().trim().toUpperCase()))
                .entrySet().stream()
                .map(e -> new Bandeira(e.getKey(), e.getValue().size(), somaPag(e.getValue()),
                        percentual(somaPag(e.getValue()), totalCartoes)))
                .sorted(Comparator.comparing(Bandeira::valor).reversed()).toList();

        List<Parcelamento> parcelamentos = pagamentos.stream()
                .filter(p -> CARTOES.contains(p.getFormaPagamento()) && p.getFormaPagamento().contains("CREDITO"))
                .collect(Collectors.groupingBy(p -> p.getParcelas() == null || p.getParcelas() < 1 ? 1 : p.getParcelas()))
                .entrySet().stream()
                .map(e -> new Parcelamento(e.getKey(), e.getValue().size(), somaPag(e.getValue())))
                .sorted(Comparator.comparingInt(Parcelamento::parcelas)).toList();

        BigDecimal digital = valores.entrySet().stream().filter(e -> DIGITAIS.contains(e.getKey()))
                .map(Map.Entry::getValue).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new FormasPagamento(recebido, troco, vendas.size(), percentual(digital, recebido),
                valores.getOrDefault("FIADO", BigDecimal.ZERO), formas, bandeiras, parcelamentos);
    }

    // ── Produtos parados ───────────────────────────────────────

    /** Produtos ativos com estoque que não venderam nada nos últimos {@code dias} dias. */
    public ProdutosParados produtosParados(int dias, LocalDate hoje) {
        int janela = Math.max(1, Math.min(dias, 365));
        LocalDateTime corte = hoje.minusDays(janela - 1L).atStartOfDay();

        Map<Long, LocalDateTime> ultimaVenda = new HashMap<>();
        for (Object[] l : itensRepo.ultimaVendaPorProduto()) {
            if (l[1] != null) ultimaVenda.put((Long) l[0], (LocalDateTime) l[1]);
        }
        List<Produto> comEstoque = produtoRepo.findByAtivoTrue().stream()
                .filter(p -> nz(p.getEstoqueAtual()).signum() > 0).toList();
        BigDecimal valorEstoque = comEstoque.stream().map(this::valorEmEstoque).reduce(BigDecimal.ZERO, BigDecimal::add);

        List<ProdutoParado> parados = comEstoque.stream()
                .filter(p -> { LocalDateTime u = ultimaVenda.get(p.getId()); return u == null || u.isBefore(corte); })
                .map(p -> {
                    LocalDateTime u = ultimaVenda.get(p.getId());
                    Long semVenda = u == null ? null : ChronoUnit.DAYS.between(u.toLocalDate(), hoje);
                    return new ProdutoParado(p.getId(), p.getNome(), p.getTipoProduto(), p.getUnidadeMedida(),
                            p.getEstoqueAtual(), p.getPrecoCusto(), valorEmEstoque(p), u, semVenda);
                })
                .sorted(Comparator.comparing(ProdutoParado::valorParado).reversed())
                .toList();
        BigDecimal valorParado = parados.stream().map(ProdutoParado::valorParado).reduce(BigDecimal.ZERO, BigDecimal::add);
        long nunca = parados.stream().filter(p -> p.diasSemVenda() == null).count();
        return new ProdutosParados(janela, comEstoque.size(), parados.size(), valorParado, valorEstoque,
                percentual(valorParado, valorEstoque), nunca, parados);
    }

    // ── Clientes ───────────────────────────────────────────────

    public Clientes clientes(LocalDateTime inicio, LocalDateTime fim, LocalDate hoje) {
        List<Object[]> periodo = vendaRepo.comprasPorCliente(inicio, fim);
        Map<Long, Object[]> historico = vendaRepo.comprasPorCliente(INICIO_HISTORICO, hoje.atTime(LocalTime.MAX)).stream()
                .collect(Collectors.toMap(l -> (Long) l[0], Function.identity(), (a, b) -> a));
        List<Venda> fechadas = vendaRepo.findByPeriodo(inicio, fim).stream()
                .filter(v -> "FECHADA".equals(v.getStatus())).toList();

        long identificadas = periodo.stream().mapToLong(l -> num(l[2])).sum();
        BigDecimal fatIdentificado = periodo.stream().map(l -> dec(l[3])).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal fatGeral = fechadas.stream().map(v -> nz(v.getTotal())).reduce(BigDecimal.ZERO, BigDecimal::add);

        List<ClienteRanking> ranking = periodo.stream().map(l -> {
            Object[] h = historico.get((Long) l[0]);
            boolean novo = h != null && !((LocalDateTime) h[4]).isBefore(inicio);
            BigDecimal total = dec(l[3]);
            return new ClienteRanking((Long) l[0], (String) l[1], num(l[2]), total, media(total, num(l[2])),
                    percentual(total, fatIdentificado), (LocalDateTime) l[5], novo);
        }).sorted(Comparator.comparing(ClienteRanking::total).reversed()).toList();

        // Quem comprava e não voltou no período: os de maior histórico primeiro
        Set<Long> noPeriodo = ranking.stream().map(ClienteRanking::clienteId).collect(Collectors.toSet());
        List<ClienteSumido> sumidos = historico.values().stream()
                .filter(h -> !noPeriodo.contains((Long) h[0]) && ((LocalDateTime) h[5]).isBefore(inicio))
                .map(h -> new ClienteSumido((Long) h[0], (String) h[1], num(h[2]), dec(h[3]), (LocalDateTime) h[5],
                        ChronoUnit.DAYS.between(((LocalDateTime) h[5]).toLocalDate(), hoje)))
                .sorted(Comparator.comparing(ClienteSumido::totalHistorico).reversed())
                .limit(LIMITE_LISTA).toList();

        long novos = ranking.stream().filter(ClienteRanking::novo).count();
        BigDecimal frequencia = ranking.isEmpty() ? BigDecimal.ZERO
                : BigDecimal.valueOf(identificadas).divide(BigDecimal.valueOf(ranking.size()), 1, RoundingMode.HALF_UP);
        return new Clientes(ranking.size(), novos, identificadas, fechadas.size(),
                percentual(BigDecimal.valueOf(identificadas), BigDecimal.valueOf(fechadas.size())),
                fatIdentificado, media(fatIdentificado, identificadas), media(fatGeral, fechadas.size()),
                frequencia, ranking.stream().limit(LIMITE_LISTA).toList(), sumidos);
    }

    // ── Descontos e cancelamentos ──────────────────────────────

    public DescontosCancelamentos descontosCancelamentos(LocalDateTime inicio, LocalDateTime fim) {
        List<Venda> todas = vendaRepo.findByPeriodo(inicio, fim).stream().filter(v -> v.getDataVenda() != null).toList();
        List<Venda> fechadas = todas.stream().filter(v -> "FECHADA".equals(v.getStatus())).toList();
        List<Venda> canceladas = todas.stream().filter(v -> "CANCELADA".equals(v.getStatus())).toList();
        List<Object[]> itens = itensRepo.itensComDesconto(inicio, fim);

        BigDecimal descVendas = fechadas.stream().map(v -> nz(v.getDesconto())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal descItens = itens.stream().map(l -> dec(l[3])).reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal descTotal = descVendas.add(descItens);
        BigDecimal liquido = fechadas.stream().map(v -> nz(v.getTotal())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal bruto = liquido.add(descTotal);
        long comDesconto = fechadas.stream().filter(v -> nz(v.getDesconto()).signum() > 0).count();

        // Série diária: todos os dias do período com movimento
        TreeMap<LocalDate, BigDecimal[]> dias = new TreeMap<>();
        Function<LocalDate, BigDecimal[]> dia = d -> dias.computeIfAbsent(d, k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO});
        fechadas.forEach(v -> { BigDecimal[] a = dia.apply(v.getDataVenda().toLocalDate()); a[0] = a[0].add(nz(v.getDesconto())); });
        itens.forEach(l -> { BigDecimal[] a = dia.apply(((LocalDateTime) l[2]).toLocalDate()); a[0] = a[0].add(dec(l[3])); });
        canceladas.forEach(v -> {
            BigDecimal[] a = dia.apply(v.getDataVenda().toLocalDate());
            a[1] = a[1].add(BigDecimal.ONE);
            a[2] = a[2].add(nz(v.getTotal()));
        });
        List<DiaDescontos> porDia = dias.entrySet().stream()
                .map(e -> new DiaDescontos(e.getKey(), e.getValue()[0].setScale(2, RoundingMode.HALF_UP),
                        e.getValue()[1].longValue(), e.getValue()[2]))
                .toList();

        List<ProdutoDesconto> produtos = itens.stream()
                .collect(Collectors.groupingBy(l -> (Long) l[0]))
                .values().stream()
                .map(ls -> new ProdutoDesconto((Long) ls.get(0)[0], (String) ls.get(0)[1], ls.size(),
                        ls.stream().map(l -> dec(l[3])).reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP)))
                .sorted(Comparator.comparing(ProdutoDesconto::desconto).reversed())
                .limit(LIMITE_LISTA).toList();

        List<VendaCancelada> cancelamentos = canceladas.stream()
                .sorted(Comparator.comparing(Venda::getDataVenda).reversed())
                .limit(LIMITE_LISTA)
                .map(v -> new VendaCancelada(v.getId(), v.getDataVenda(), v.getTotal(), motivo(v.getObservacao())))
                .toList();

        BigDecimal valorCancelado = canceladas.stream().map(v -> nz(v.getTotal())).reduce(BigDecimal.ZERO, BigDecimal::add);
        long finalizadas = fechadas.size() + canceladas.size();
        return new DescontosCancelamentos(bruto, descVendas, descItens, descTotal, percentual(descTotal, bruto),
                comDesconto, fechadas.size(), canceladas.size(), valorCancelado,
                percentual(BigDecimal.valueOf(canceladas.size()), BigDecimal.valueOf(finalizadas)),
                porDia, produtos, cancelamentos);
    }

    // ── Comparativo mensal ─────────────────────────────────────

    /** Últimos {@code meses} meses até o mês de {@code hoje}, com variação mês a mês e ano a ano. */
    public ComparativoMensal comparativoMensal(int meses, LocalDate hoje) {
        int n = Math.max(2, Math.min(meses, 24));
        YearMonth atual = YearMonth.from(hoje);
        YearMonth primeiro = atual.minusMonths(n - 1L);
        // 12 meses a mais para a comparação com o mesmo mês do ano anterior
        LocalDateTime de = primeiro.minusMonths(12).atDay(1).atStartOfDay();
        LocalDateTime ate = atual.atEndOfMonth().atTime(LocalTime.MAX);

        Map<YearMonth, Object[]> vendas = new HashMap<>();
        for (Object[] l : vendaRepo.totaisPorMes(de, ate)) vendas.put(YearMonth.of((int) num(l[0]), (int) num(l[1])), l);
        Map<YearMonth, BigDecimal> custos = new HashMap<>();
        for (Object[] l : itensRepo.custoPorMes(de, ate)) custos.put(YearMonth.of((int) num(l[0]), (int) num(l[1])), dec(l[2]));
        Function<YearMonth, BigDecimal> faturamento = ym -> vendas.containsKey(ym) ? dec(vendas.get(ym)[3]) : BigDecimal.ZERO;

        List<Mes> lista = new ArrayList<>();
        for (YearMonth ym = primeiro; !ym.isAfter(atual); ym = ym.plusMonths(1)) {
            long qtd = vendas.containsKey(ym) ? num(vendas.get(ym)[2]) : 0;
            BigDecimal fat = faturamento.apply(ym);
            BigDecimal custo = custos.getOrDefault(ym, BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
            BigDecimal margem = fat.subtract(custo);
            lista.add(new Mes(ym.getYear(), ym.getMonthValue(), qtd, fat, media(fat, qtd), custo, margem,
                    percentual(margem, fat), variacao(fat, faturamento.apply(ym.minusMonths(1))),
                    variacao(fat, faturamento.apply(ym.minusYears(1))), ym.equals(atual)));
        }

        // Meses antes da primeira venda (loja ainda não usava o sistema) não entram: puxariam a média para baixo
        while (lista.size() > 1 && lista.get(0).vendas() == 0) lista.remove(0);

        // Média e crescimento só com meses completos (o mês corrente ainda está em andamento)
        List<Mes> completos = lista.stream().filter(m -> !m.parcial()).toList();
        BigDecimal mediaMensal = completos.isEmpty() ? BigDecimal.ZERO
                : completos.stream().map(Mes::faturamento).reduce(BigDecimal.ZERO, BigDecimal::add)
                        .divide(BigDecimal.valueOf(completos.size()), 2, RoundingMode.HALF_UP);
        BigDecimal crescimento = completos.size() < 2 ? null
                : variacao(completos.get(completos.size() - 1).faturamento(), completos.get(0).faturamento());
        BigDecimal projecao = faturamento.apply(atual)
                .multiply(BigDecimal.valueOf(atual.lengthOfMonth()))
                .divide(BigDecimal.valueOf(hoje.getDayOfMonth()), 2, RoundingMode.HALF_UP);
        return new ComparativoMensal(lista, mediaMensal, projecao, crescimento);
    }

    // ── auxiliares ─────────────────────────────────────────────

    private BigDecimal valorEmEstoque(Produto p) {
        return nz(p.getEstoqueAtual()).multiply(nz(p.getPrecoCusto())).setScale(2, RoundingMode.HALF_UP);
    }

    /** O cancelamento grava "Cancelada: motivo" na observação da venda. */
    static String motivo(String observacao) {
        if (observacao == null || observacao.isBlank()) return null;
        String o = observacao.trim();
        return o.startsWith("Cancelada:") ? o.substring("Cancelada:".length()).trim() : o;
    }

    private static BigDecimal somaPag(List<PagamentoVenda> lista) {
        return lista.stream().map(p -> nz(p.getValor())).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal variacao(BigDecimal atual, BigDecimal antes) {
        if (antes == null || antes.signum() == 0) return null;
        return atual.subtract(antes).multiply(CEM).divide(antes.abs(), 1, RoundingMode.HALF_UP);
    }

    private static BigDecimal media(BigDecimal total, long n) {
        return n == 0 ? BigDecimal.ZERO : total.divide(BigDecimal.valueOf(n), 2, RoundingMode.HALF_UP);
    }

    private static BigDecimal percentual(BigDecimal parte, BigDecimal total) {
        return total.signum() == 0 ? BigDecimal.ZERO : parte.multiply(CEM).divide(total, 2, RoundingMode.HALF_UP);
    }

    private static BigDecimal nz(BigDecimal b) {
        return b == null ? BigDecimal.ZERO : b;
    }

    private static long num(Object o) {
        return o == null ? 0 : ((Number) o).longValue();
    }

    private static BigDecimal dec(Object o) {
        return o == null ? BigDecimal.ZERO : o instanceof BigDecimal b ? b : new BigDecimal(o.toString());
    }
}
