package com.sysflex.tef;

import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Properties;

/**
 * Configuração do agente, lida de {@code agente-tef.properties} na pasta de dados
 * ({@code %ProgramData%\SysFlexTEF}, ou {@code SYSFLEX_TEF_DIR}). Os códigos do SiTef ficam só nesse
 * arquivo, no computador do caixa: nunca no SysFlex nem no repositório.
 */
public record Config(
        Path pastaDados,
        int porta,
        Modo modo,
        String sitefIp,
        String sitefLoja,
        String sitefTerminal,
        Path sitefPasta,
        String sitefDll,
        String sitefParametrosAdicionais,
        String cnpjLoja,
        String cnpjSoftwareHouse,
        String operador,
        List<String> origensPermitidas,
        int tempoRespostaSegundos) {

    public enum Modo { SIMULADO, SITEF }

    public static final String ARQUIVO = "agente-tef.properties";
    public static final int PORTA_PADRAO = 17580;
    /** CNPJ da JGP Tecnologia, a software house do SysFlex, informado ao SiTef em todo caixa (ParmsClient). */
    public static final String CNPJ_SOFTWARE_HOUSE_PADRAO = "57142219000142";
    public static final List<String> ORIGENS_PADRAO = List.of(
            "https://sysflexerp.vercel.app",
            "https://sysflexerpdev.vercel.app",
            "http://localhost:5173",
            "http://127.0.0.1:5173");

    public static Path pastaPadrao() {
        String env = System.getenv("SYSFLEX_TEF_DIR");
        if (env != null && !env.isBlank()) return Path.of(env);
        String programData = System.getenv("ProgramData");
        return Path.of(programData != null ? programData : System.getProperty("user.home"), "SysFlexTEF");
    }

    public static Config carregar(Path pasta) throws IOException {
        Properties p = new Properties();
        Path arquivo = pasta.resolve(ARQUIVO);
        if (Files.exists(arquivo)) {
            try (Reader r = Files.newBufferedReader(arquivo, StandardCharsets.UTF_8)) {
                p.load(r);
            }
        }
        return de(p, pasta);
    }

    static Config de(Properties p, Path pasta) {
        String origens = p.getProperty("origens", "").trim();
        List<String> lista = origens.isEmpty() ? ORIGENS_PADRAO
                : Arrays.stream(origens.split(",")).map(String::trim).filter(s -> !s.isEmpty())
                        .map(s -> s.replaceAll("/+$", "")).toList();
        Modo modo = Modo.valueOf(p.getProperty("modo", "SIMULADO").trim().toUpperCase(Locale.ROOT));
        String pastaSitef = p.getProperty("sitef.pasta", "").trim();
        return new Config(
                pasta,
                Integer.parseInt(p.getProperty("porta", String.valueOf(PORTA_PADRAO)).trim()),
                modo,
                p.getProperty("sitef.ip", "").trim(),
                p.getProperty("sitef.loja", "").trim(),
                p.getProperty("sitef.terminal", "").trim(),
                pastaSitef.isEmpty() ? pasta.resolve("clisitef") : Path.of(pastaSitef),
                p.getProperty("sitef.dll", "CliSiTef64I").trim(),
                p.getProperty("sitef.parametros-adicionais", "").trim(),
                somenteDigitos(p.getProperty("cnpj.loja", "")),
                somenteDigitos(p.getProperty("cnpj.software-house", CNPJ_SOFTWARE_HOUSE_PADRAO)),
                p.getProperty("operador", "CAIXA").trim(),
                lista,
                Integer.parseInt(p.getProperty("tempo-resposta-segundos", "180").trim()));
    }

    /** Valida o que o modo SITEF exige antes de carregar a DLL. */
    public void validarSitef() {
        if (modo != Modo.SITEF) return;
        if (sitefIp.isEmpty()) throw new IllegalStateException("Defina sitef.ip em " + ARQUIVO);
        if (!sitefLoja.matches("[0-9A-Za-z]{1,8}")) throw new IllegalStateException("sitef.loja deve ter até 8 caracteres");
        if (!sitefTerminal.matches("[0-9A-Za-z]{1,8}")) throw new IllegalStateException("sitef.terminal deve ter até 8 caracteres");
        if (!cnpjLoja.matches("\\d{14}")) throw new IllegalStateException("Defina cnpj.loja (14 dígitos) em " + ARQUIVO);
        if (!cnpjSoftwareHouse.matches("\\d{14}")) throw new IllegalStateException("cnpj.software-house deve ter 14 dígitos");
        if (!sitefParametrosAdicionais.isEmpty() && !sitefParametrosAdicionais.matches("(\\[[^\\[\\]]+\\])+"))
            throw new IllegalStateException("sitef.parametros-adicionais deve estar no formato [Nome=valor][Outro=valor]");
    }

    public boolean origemPermitida(String origem) {
        return origem != null && origensPermitidas.contains(origem.replaceAll("/+$", ""));
    }

    private static String somenteDigitos(String s) {
        return s == null ? "" : s.replaceAll("\\D", "");
    }
}
