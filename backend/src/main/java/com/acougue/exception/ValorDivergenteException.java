package com.acougue.exception;

/**
 * O total da venda não bate com a soma dos itens (ou com o total que o operador viu na tela). A venda
 * não é finalizada: o PDV recebe HTTP 409 com o código VALOR_DIVERGENTE, avisa o operador e recarrega
 * a comanda com o valor certo.
 */
public class ValorDivergenteException extends BusinessException {

    public static final String CODIGO = "VALOR_DIVERGENTE";

    public ValorDivergenteException(String mensagem) {
        super(mensagem);
    }
}
