package com.sysflex.tef.sitef;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * Imita o CliSiTef no modo interativo, com os mesmos comandos e campos, para testar o agente e o PDV sem
 * SiTef nem pinpad. Não cobra nada. Regras pelo valor (centavos finais):
 * <ul>
 *   <li>,05: negada pelo autorizador ("saldo insuficiente");</li>
 *   <li>,07: o CliSiTef faz uma pergunta sim/não ao operador;</li>
 *   <li>demais: aprovada.</li>
 * </ul>
 * Crédito pergunta a forma de pagamento (à vista ou parcelado) e o número de parcelas; a função 110 abre o
 * menu administrativo (cancelamento e reimpressão).
 */
public final class SimuladorCliSiTef implements CliSiTef {

    /** O passo é montado na hora em que sai: o comprovante já leva as parcelas e o valor respondidos antes. */
    private record Etapa(Supplier<Passo> passo, Consumer<String> aoResponder) {
        Etapa(Passo fixo, Consumer<String> aoResponder) {
            this(() -> fixo, aoResponder);
        }
    }

    private static final AtomicLong NSU = new AtomicLong(100_000);

    private final long atrasoCartaoMs;
    private final Deque<Etapa> fila = new ArrayDeque<>();
    private final List<String> finalizacoes = Collections.synchronizedList(new ArrayList<>());
    private Consumer<String> aguardando;
    private int retornoFinal;
    private String valor = "0,00";
    private int parcelas = 1;

    /** @param atrasoCartaoMs espera a cada "verificar interrupção" (simula o cliente com o cartão) */
    public SimuladorCliSiTef(long atrasoCartaoMs) {
        this.atrasoCartaoMs = atrasoCartaoMs;
    }

    /** "CONFIRMA cupom" ou "DESFAZ cupom", na ordem: para os testes. */
    public List<String> finalizacoes() {
        return List.copyOf(finalizacoes);
    }

    @Override
    public int configurar(String ip, String loja, String terminal, String parametrosAdicionais) {
        return 0;
    }

    @Override
    public synchronized int iniciar(int funcao, String valor, String cupomFiscal, String dataFiscal, String horario,
                                    String operador, String parametrosAdicionais) {
        fila.clear();
        aguardando = null;
        retornoFinal = 0;
        parcelas = 1;
        this.valor = valor;
        switch (funcao) {
            case 2 -> cartao(false);
            case 3 -> credito();
            case 110 -> administrativo();
            default -> { return -3; } // modalidade inválida
        }
        return CONTINUA;
    }

    @Override
    public synchronized Passo continuar(int continua, String resposta) {
        if (continua == -1) {
            fila.clear();
            aguardando = null;
            return Passo.fim(-2); // operação cancelada pelo operador
        }
        if (aguardando != null) {
            Consumer<String> a = aguardando;
            aguardando = null;
            a.accept(resposta == null ? "" : resposta);
        }
        Etapa e = fila.poll();
        if (e == null) return Passo.fim(retornoFinal);
        Passo passo = e.passo().get();
        if (passo.comando() == 23 && atrasoCartaoMs > 0) {
            try {
                Thread.sleep(atrasoCartaoMs);
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
            }
        }
        aguardando = e.aoResponder();
        return passo;
    }

    @Override
    public void finalizar(boolean confirma, String cupomFiscal, String dataFiscal, String horario, String parametrosAdicionais) {
        finalizacoes.add((confirma ? "CONFIRMA " : "DESFAZ ") + cupomFiscal);
    }

    @Override
    public int pinpadPresente() {
        return 1;
    }

    // ── Roteiros ────────────────────────────────────────────────────────────

    private void credito() {
        passo(4, 0, "Forma de pagamento");
        pergunta(21, 0, 1, 1, "1:A Vista;2:Parcelado pelo Estabelecimento;3:Parcelado pela Administradora;", r -> {
            if (r.equals("2") || r.equals("3")) {
                fila.addFirst(new Etapa(new Passo(CONTINUA, 30, 505, 1, 2, "Numero de parcelas"), n -> {
                    try {
                        parcelas = Integer.parseInt(n.trim());
                    } catch (NumberFormatException ex) {
                        parcelas = 1;
                    }
                }));
            }
        });
        cartao(true);
    }

    private void cartao(boolean credito) {
        passo(3, 0, "Insira, aproxime ou passe o cartao");
        for (int i = 0; i < 6; i++) passo(23, 0, "");
        passo(13, 0, "");
        if (valor.endsWith(",07")) {
            pergunta(20, 0, 1, 1, "Cartao emitido no exterior. Confirma a transacao?", r -> {
                if (!r.equals("0")) {
                    fila.clear();
                    retornoFinal = -2;
                }
            });
        }
        passo(3, 0, credito ? "Aguarde, processando credito..." : "Digite a senha no pinpad");
        for (int i = 0; i < 4; i++) passo(23, 0, "");
        if (valor.endsWith(",05")) {
            passo(3, 0, "Transacao negada - saldo insuficiente");
            retornoFinal = 51;
            return;
        }
        dadosAprovados(credito ? "MASTERCARD" : "VISA ELECTRON", credito ? "CREDITO" : "DEBITO");
    }

    private void administrativo() {
        passo(4, 0, "Menu administrativo");
        pergunta(21, 0, 1, 1, "1:Cancelamento de transacao;2:Reimpressao do ultimo comprovante;", r -> {
            if (r.equals("1")) {
                List<Etapa> cancelamento = new ArrayList<>();
                cancelamento.add(new Etapa(new Passo(CONTINUA, 30, 516, 1, 12, "Informe o NSU da transacao original"), x -> {}));
                cancelamento.add(new Etapa(new Passo(CONTINUA, 34, 0, 1, 12, "Valor da transacao original"), v -> valor = v));
                for (int i = cancelamento.size() - 1; i >= 0; i--) fila.addFirst(cancelamento.get(i));
                fila.addLast(new Etapa(new Passo(CONTINUA, 3, 0, 0, 0, "Insira ou passe o cartao"), null));
                for (int i = 0; i < 3; i++) fila.addLast(new Etapa(new Passo(CONTINUA, 23, 0, 0, 0, ""), null));
                List<Etapa> dados = new ArrayList<>();
                adicionarDados(dados, "MASTERCARD", "CANCELAMENTO");
                fila.addAll(dados);
            } else {
                List<Etapa> dados = new ArrayList<>();
                adicionarDados(dados, "VISA ELECTRON", "REIMPRESSAO");
                fila.addAll(dados);
            }
        });
    }

    private void dadosAprovados(String bandeira, String operacao) {
        List<Etapa> dados = new ArrayList<>();
        adicionarDados(dados, bandeira, operacao);
        fila.addAll(dados);
    }

    private void adicionarDados(List<Etapa> destino, String bandeira, String operacao) {
        long nsu = NSU.incrementAndGet();
        String nsuSitef = String.format("%06d", nsu);
        String nsuHost = String.format("%09d", nsu * 7);
        String autorizacao = String.format("A%05d", nsu % 100_000);
        destino.add(dado(131, "00125"));
        destino.add(dado(132, bandeira.startsWith("VISA") ? "00001" : "00002"));
        destino.add(dado(156, bandeira));
        destino.add(dado(133, nsuSitef));
        destino.add(dado(134, nsuHost));
        destino.add(dado(135, autorizacao));
        destino.add(new Etapa(() -> new Passo(CONTINUA, 0, 121, 0, 0,
                comprovante("VIA CLIENTE", bandeira, operacao, nsuHost, autorizacao)), null));
        destino.add(new Etapa(() -> new Passo(CONTINUA, 0, 122, 0, 0,
                comprovante("VIA ESTABELECIMENTO", bandeira, operacao, nsuHost, autorizacao)), null));
        destino.add(new Etapa(new Passo(CONTINUA, 3, 0, 0, 0, "Transacao aprovada"), null));
    }

    private String comprovante(String via, String bandeira, String operacao, String nsu, String autorizacao) {
        return String.join("\n",
                "       *** SIMULADO - SEM VALOR ***",
                "            " + via,
                bandeira + " - " + operacao,
                "VALOR: R$ " + valor + (parcelas > 1 ? "  EM " + parcelas + "X" : ""),
                "DOC: " + nsu + "  AUT: " + autorizacao,
                "SysFlex Agente TEF (simulador)");
    }

    private void passo(int comando, int tipoCampo, String texto) {
        fila.addLast(new Etapa(new Passo(CONTINUA, comando, tipoCampo, 0, 0, texto), null));
    }

    private void pergunta(int comando, int tipoCampo, int min, int max, String texto, Consumer<String> aoResponder) {
        fila.addLast(new Etapa(new Passo(CONTINUA, comando, tipoCampo, min, max, texto), aoResponder));
    }

    private static Etapa dado(int tipoCampo, String valor) {
        return new Etapa(new Passo(CONTINUA, 0, tipoCampo, 0, 0, valor), null);
    }
}
