package com.sysflex.tef.sitef;

import com.sun.jna.Library;
import com.sun.jna.Native;
import com.sun.jna.ptr.IntByReference;
import com.sun.jna.ptr.ShortByReference;

import java.nio.charset.Charset;
import java.nio.file.Path;
import java.util.Arrays;

/**
 * CliSiTef de verdade (CliSiTef64I.dll do kit da Fiserv/Software Express), chamado via JNA.
 * A DLL, o CliSiTef.ini e as demais bibliotecas do kit ficam na pasta {@code sitef.pasta}; o agente é
 * iniciado com essa pasta como diretório de trabalho, que é onde o CliSiTef procura o .ini.
 *
 * <p>Textos vão e voltam em Windows-1252, a codificação do CliSiTef no Windows.
 */
public final class CliSiTefNativo implements CliSiTef {

    static final Charset CP1252 = Charset.forName("windows-1252");
    private static final int TAMANHO_BUFFER = 20_000;

    /** Assinaturas do manual do CliSiTef (modo interativo). No Windows, "long" do C tem 32 bits. */
    interface Dll extends Library {
        int ConfiguraIntSiTefInterativo(byte[] ip, byte[] loja, byte[] terminal, short reservado);

        int ConfiguraIntSiTefInterativoEx(byte[] ip, byte[] loja, byte[] terminal, short reservado, byte[] parametros);

        int IniciaFuncaoSiTefInterativo(int funcao, byte[] valor, byte[] cupomFiscal, byte[] dataFiscal,
                                        byte[] horario, byte[] operador, byte[] parametros);

        int ContinuaFuncaoSiTefInterativo(IntByReference comando, IntByReference tipoCampo,
                                          ShortByReference tamanhoMinimo, ShortByReference tamanhoMaximo,
                                          byte[] buffer, int tamanhoBuffer, int continua);

        void FinalizaFuncaoSiTefInterativo(short confirma, byte[] cupomFiscal, byte[] dataFiscal,
                                           byte[] horario, byte[] parametros);

        int VerificaPresencaPinPad();
    }

    private final Dll dll;
    private final byte[] buffer = new byte[TAMANHO_BUFFER];

    public CliSiTefNativo(Path pasta, String nomeDll) {
        System.setProperty("jna.library.path", pasta.toAbsolutePath().toString());
        this.dll = Native.load(nomeDll, Dll.class);
    }

    @Override
    public int configurar(String ip, String loja, String terminal, String parametrosAdicionais) {
        if (parametrosAdicionais != null && !parametrosAdicionais.isEmpty()) {
            try {
                return dll.ConfiguraIntSiTefInterativoEx(c(ip), c(loja), c(terminal), (short) 0, c(parametrosAdicionais));
            } catch (UnsatisfiedLinkError versaoAntiga) {
                // CliSiTef sem a versão Ex: segue sem os parâmetros adicionais
            }
        }
        return dll.ConfiguraIntSiTefInterativo(c(ip), c(loja), c(terminal), (short) 0);
    }

    @Override
    public int iniciar(int funcao, String valor, String cupomFiscal, String dataFiscal, String horario,
                       String operador, String parametrosAdicionais) {
        return dll.IniciaFuncaoSiTefInterativo(funcao, c(valor), c(cupomFiscal), c(dataFiscal), c(horario),
                c(operador), c(parametrosAdicionais));
    }

    @Override
    public Passo continuar(int continua, String resposta) {
        Arrays.fill(buffer, (byte) 0);
        byte[] r = (resposta == null ? "" : resposta).getBytes(CP1252);
        System.arraycopy(r, 0, buffer, 0, Math.min(r.length, buffer.length - 1));
        IntByReference comando = new IntByReference();
        IntByReference tipoCampo = new IntByReference();
        ShortByReference min = new ShortByReference();
        ShortByReference max = new ShortByReference();
        int ret = dll.ContinuaFuncaoSiTefInterativo(comando, tipoCampo, min, max, buffer, buffer.length, continua);
        return new Passo(ret, comando.getValue(), tipoCampo.getValue(), min.getValue(), max.getValue(), texto(buffer));
    }

    @Override
    public void finalizar(boolean confirma, String cupomFiscal, String dataFiscal, String horario, String parametrosAdicionais) {
        dll.FinalizaFuncaoSiTefInterativo((short) (confirma ? 1 : 0), c(cupomFiscal), c(dataFiscal), c(horario),
                c(parametrosAdicionais));
    }

    @Override
    public int pinpadPresente() {
        return dll.VerificaPresencaPinPad();
    }

    /** String C terminada em zero. */
    static byte[] c(String s) {
        byte[] b = (s == null ? "" : s).getBytes(CP1252);
        return Arrays.copyOf(b, b.length + 1);
    }

    static String texto(byte[] b) {
        int fim = 0;
        while (fim < b.length && b[fim] != 0) fim++;
        return new String(b, 0, fim, CP1252);
    }
}
