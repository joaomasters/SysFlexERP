package com.sysflex.tef;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.List;

/** Estado de uma transação TEF, como o PDV enxerga em GET /transacoes/{referencia}. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public final class Transacao {

    public enum Tipo { DEBITO, CREDITO, ADMINISTRATIVO }

    public enum Estado {
        /** O CliSiTef está trabalhando (lendo o cartão, falando com o SiTef...). */
        EM_ANDAMENTO,
        /** O CliSiTef fez uma pergunta ao operador: ver {@link #pergunta}. */
        AGUARDANDO_RESPOSTA,
        APROVADA,
        NEGADA,
        CANCELADA,
        ERRO;

        public boolean finalizado() {
            return this == APROVADA || this == NEGADA || this == CANCELADA || this == ERRO;
        }
    }

    /** Confirmação no SiTef de uma transação aprovada: só depois que o SysFlex registrou o pagamento. */
    public enum Confirmacao { PENDENTE, CONFIRMADA, DESFEITA }

    public enum TipoPergunta { MENU, SIM_NAO, CAMPO, TECLA }

    public record Opcao(String codigo, String texto) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Pergunta(long id, TipoPergunta tipo, String texto, List<Opcao> opcoes,
                           Integer tamanhoMinimo, Integer tamanhoMaximo, Boolean mascarado, Boolean valorMonetario) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public static final class Resultado {
        public String nsu;
        public String nsuSitef;
        public String autorizacao;
        public String bandeira;
        public String codigoBandeira;
        public String rede;
        public String comprovanteCliente;
        public String comprovanteLoja;
        public Integer codigoRetorno;
    }

    public final String referencia;
    public final Tipo tipo;
    public final long valorCentavos;
    public final int parcelas;
    public final String cupomFiscal;
    public final String dataFiscal;
    public final String horario;
    @JsonIgnore
    public final Instant criadaEm = Instant.now();

    public volatile Estado estado = Estado.EM_ANDAMENTO;
    public volatile Confirmacao confirmacao;
    public volatile String titulo;
    public volatile String mensagemOperador;
    public volatile String mensagemCliente;
    public volatile Pergunta pergunta;
    /** Motivo da recusa ou do erro, para o PDV mostrar. */
    public volatile String mensagem;
    public final Resultado resultado = new Resultado();

    Transacao(String referencia, Tipo tipo, long valorCentavos, int parcelas, String cupomFiscal,
              String dataFiscal, String horario) {
        this.referencia = referencia;
        this.tipo = tipo;
        this.valorCentavos = valorCentavos;
        this.parcelas = parcelas;
        this.cupomFiscal = cupomFiscal;
        this.dataFiscal = dataFiscal;
        this.horario = horario;
    }
}
