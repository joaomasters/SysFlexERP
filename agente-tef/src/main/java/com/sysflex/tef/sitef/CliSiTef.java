package com.sysflex.tef.sitef;

/**
 * As funções do CliSiTef no modo interativo, na forma que o motor usa. Há duas implementações:
 * {@link CliSiTefNativo} (a DLL da Fiserv, via JNA) e {@link SimuladorCliSiTef} (para testar sem SiTef).
 *
 * <p>Fluxo: {@code configurar} uma vez; por transação, {@code iniciar} e depois {@code continuar} enquanto o
 * retorno for {@link #CONTINUA}; quando a transação de pagamento termina aprovada, {@code finalizar} confirma
 * (ou desfaz) depois que a venda foi registrada.
 */
public interface CliSiTef {

    /** Retorno que pede mais uma chamada a continuar. */
    int CONTINUA = 10000;

    /** Um passo de ContinuaFuncaoSiTefInterativo: o que o CliSiTef pede ou informa agora. */
    record Passo(int retorno, int comando, int tipoCampo, int tamanhoMinimo, int tamanhoMaximo, String buffer) {
        public static Passo fim(int retorno) {
            return new Passo(retorno, 0, 0, 0, 0, "");
        }
    }

    int configurar(String ip, String loja, String terminal, String parametrosAdicionais);

    int iniciar(int funcao, String valor, String cupomFiscal, String dataFiscal, String horario,
                String operador, String parametrosAdicionais);

    /**
     * @param continua 0 = seguir, 1 = voltar ao passo anterior, -1 = interromper
     * @param resposta o que o operador respondeu ao passo anterior (vai no buffer)
     */
    Passo continuar(int continua, String resposta);

    void finalizar(boolean confirma, String cupomFiscal, String dataFiscal, String horario, String parametrosAdicionais);

    /** 1 = pinpad presente, 0 = ausente, negativo = não foi possível verificar. */
    int pinpadPresente();
}
