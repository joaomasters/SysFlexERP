package com.sysflex.tef;

import com.sysflex.tef.sitef.CliSiTef;
import com.sysflex.tef.sitef.CliSiTefNativo;
import com.sysflex.tef.sitef.SimuladorCliSiTef;

import java.io.IOException;
import java.io.InputStream;
import java.net.BindException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.logging.FileHandler;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.logging.SimpleFormatter;

/**
 * SysFlex Agente TEF: roda no computador do caixa e liga o PDV (navegador) ao CliSiTef e ao pinpad.
 * Uso: {@code SysFlexTEF.exe [--pasta C:\ProgramData\SysFlexTEF]}.
 */
public final class Main {

    public static final String VERSAO = "1.0.0";
    private static final Logger log = Logger.getLogger("com.sysflex.tef");

    public static void main(String[] args) throws Exception {
        Path pasta = Config.pastaPadrao();
        for (int i = 0; i < args.length - 1; i++) {
            if (args[i].equals("--pasta")) pasta = Path.of(args[i + 1]);
        }
        Files.createDirectories(pasta);
        configurarLog(pasta);
        criarConfigExemplo(pasta);

        Config config = Config.carregar(pasta);
        config.validarSitef();
        log.info("SysFlex Agente TEF " + VERSAO + " | modo " + config.modo() + " | pasta " + pasta);

        CliSiTef cli = config.modo() == Config.Modo.SITEF
                ? new CliSiTefNativo(config.sitefPasta(), config.sitefDll())
                : new SimuladorCliSiTef(400);
        MotorTef motor = new MotorTef(cli, config, new Diario(pasta));
        motor.iniciar();

        ServidorHttp servidor = new ServidorHttp(config, motor, VERSAO);
        try {
            int porta = servidor.iniciar();
            log.info("Ouvindo em http://127.0.0.1:" + porta);
        } catch (BindException e) {
            log.severe("A porta " + config.porta() + " já está em uso: o agente já está aberto neste computador?");
            System.exit(2);
        }
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            servidor.parar();
            motor.parar();
        }));
    }

    private static void configurarLog(Path pasta) throws IOException {
        Path logs = pasta.resolve("logs");
        Files.createDirectories(logs);
        System.setProperty("java.util.logging.SimpleFormatter.format", "%1$tF %1$tT %4$s %3$s - %5$s%6$s%n");
        FileHandler arquivo = new FileHandler(logs.resolve("agente-tef-%g.log").toString(), 5_000_000, 5, true);
        arquivo.setFormatter(new SimpleFormatter());
        arquivo.setEncoding("UTF-8");
        log.addHandler(arquivo);
        log.setLevel(Level.INFO);
    }

    /** Primeira execução: deixa o arquivo de configuração comentado, em modo SIMULADO. */
    private static void criarConfigExemplo(Path pasta) throws IOException {
        Path arquivo = pasta.resolve(Config.ARQUIVO);
        if (Files.exists(arquivo)) return;
        try (InputStream in = Main.class.getResourceAsStream("/agente-tef.exemplo.properties")) {
            if (in != null) Files.copy(in, arquivo);
        }
    }
}
