package com.sysflex.tef;

/** Textos dos códigos de retorno do CliSiTef, para o operador entender o que houve. */
final class Mensagens {

    private Mensagens() {}

    static String configuracao(int codigo) {
        return switch (codigo) {
            case 1 -> "endereço IP do SiTef inválido ou não resolvido (1)";
            case 2 -> "código da loja inválido (2)";
            case 3 -> "código do terminal inválido (3)";
            case 6 -> "erro na inicialização da rede (6)";
            case 7 -> "falta de memória (7)";
            case 8 -> "CliSiTef não encontrado ou com problemas (8)";
            case 9 -> "configuração de servidores SiTef excedida (9)";
            case 10 -> "erro de acesso à pasta do CliSiTef (10)";
            case 11 -> "dados inválidos enviados ao CliSiTef (11)";
            case 12 -> "modo seguro não ativo (12)";
            case 13 -> "caminho da DLL inválido (13)";
            default -> "código " + codigo;
        };
    }

    static String retorno(int codigo) {
        return switch (codigo) {
            case -1 -> "CliSiTef não inicializado. Reinicie o agente TEF.";
            case -2 -> "Operação cancelada pelo operador.";
            case -3 -> "Função inválida para o CliSiTef.";
            case -4 -> "Falta de memória no computador do caixa.";
            case -5 -> "Sem comunicação com o SiTef. Verifique a internet do caixa.";
            case -6 -> "Operação cancelada pelo cliente no pinpad.";
            case -40 -> "Transação negada pelo SiTef.";
            case -43 -> "Problema no pinpad. Verifique o cabo USB e tente de novo.";
            case -100 -> "Erro interno do CliSiTef.";
            default -> "Erro do CliSiTef (código " + codigo + ").";
        };
    }
}
