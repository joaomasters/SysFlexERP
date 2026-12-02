package com.sysflex.tef;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * API local do agente, só em 127.0.0.1 (protocolo 2, descrito em docs/MAQUININHAS.md):
 * <pre>
 * GET  /status
 * POST /transacoes                          {referencia, tipo, valorCentavos, parcelas, cupomFiscal}
 * GET  /transacoes/{referencia}
 * POST /transacoes/{referencia}/resposta    {perguntaId, valor}
 * POST /transacoes/{referencia}/cancelar
 * POST /transacoes/{referencia}/confirmar   {confirmar: true|false}
 * </pre>
 * Só atende páginas das origens permitidas (o SysFlex): outro site aberto no navegador do caixa não
 * consegue disparar cobranças no pinpad.
 */
public final class ServidorHttp {

    private static final Logger log = Logger.getLogger(ServidorHttp.class.getName());
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern ROTA = Pattern.compile("^/transacoes/([A-Za-z0-9_.-]{1,80})(?:/(resposta|cancelar|confirmar))?$");
    private static final int LIMITE_CORPO = 16 * 1024;

    private final Config config;
    private final MotorTef motor;
    private final String versao;
    private HttpServer servidor;

    public ServidorHttp(Config config, MotorTef motor, String versao) {
        this.config = config;
        this.motor = motor;
        this.versao = versao;
    }

    public int iniciar() throws IOException {
        servidor = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), config.porta()), 16);
        servidor.createContext("/", this::atender);
        servidor.setExecutor(Executors.newFixedThreadPool(4));
        servidor.start();
        return servidor.getAddress().getPort();
    }

    public void parar() {
        if (servidor != null) servidor.stop(0);
    }

    private void atender(HttpExchange ex) throws IOException {
        try {
            String origem = ex.getRequestHeaders().getFirst("Origin");
            if (origem != null && !config.origemPermitida(origem)) {
                log.warning("Origem recusada: " + origem);
                responder(ex, 403, Map.of("erro", "Origem não autorizada no agente TEF: " + origem));
                return;
            }
            cors(ex, origem);
            String metodo = ex.getRequestMethod();
            if (metodo.equals("OPTIONS")) {
                ex.sendResponseHeaders(204, -1);
                return;
            }
            String caminho = ex.getRequestURI().getPath();
            if (caminho.equals("/status") && metodo.equals("GET")) {
                responder(ex, 200, status());
                return;
            }
            if (caminho.equals("/transacoes") && metodo.equals("POST")) {
                JsonNode c = corpo(ex);
                String referencia = texto(c, "referencia");
                if (!referencia.matches("[A-Za-z0-9_.-]{1,80}")) throw new IllegalArgumentException("Referência inválida");
                Transacao t = motor.iniciar(new MotorTef.Pedido(
                        referencia,
                        Transacao.Tipo.valueOf(texto(c, "tipo")),
                        c.path("valorCentavos").asLong(0),
                        c.path("parcelas").asInt(1),
                        c.path("cupomFiscal").asText("")));
                responder(ex, 201, t);
                return;
            }
            Matcher m = ROTA.matcher(caminho);
            if (m.matches()) {
                String ref = m.group(1);
                String acao = m.group(2);
                if (acao == null && metodo.equals("GET")) {
                    Transacao t = motor.consultar(ref);
                    if (t == null) throw new MotorTef.NaoEncontrada();
                    responder(ex, 200, t);
                    return;
                }
                if (acao != null && metodo.equals("POST")) {
                    switch (acao) {
                        case "resposta" -> {
                            JsonNode c = corpo(ex);
                            motor.responder(ref, c.path("perguntaId").asLong(-1), c.path("valor").asText(""));
                        }
                        case "cancelar" -> motor.cancelar(ref);
                        default -> {
                            JsonNode c = corpo(ex);
                            if (!c.has("confirmar")) throw new IllegalArgumentException("Informe confirmar: true ou false");
                            motor.confirmar(ref, c.path("confirmar").asBoolean());
                        }
                    }
                    responder(ex, 200, motor.consultar(ref));
                    return;
                }
            }
            responder(ex, 404, Map.of("erro", "Rota inexistente"));
        } catch (MotorTef.NaoEncontrada e) {
            responder(ex, 404, Map.of("erro", e.getMessage()));
        } catch (MotorTef.Conflito e) {
            responder(ex, 409, Map.of("erro", e.getMessage()));
        } catch (IllegalArgumentException | NullPointerException e) {
            responder(ex, 400, Map.of("erro", e.getMessage() == null ? "Requisição inválida" : e.getMessage()));
        } catch (Exception e) {
            log.log(Level.SEVERE, "Erro no agente", e);
            responder(ex, 500, Map.of("erro", "Erro no agente TEF: " + e.getMessage()));
        } finally {
            ex.close();
        }
    }

    private Map<String, Object> status() {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("agente", "SysFlex Agente TEF");
        s.put("protocolo", 2);
        s.put("versao", versao);
        s.put("modo", config.modo().name());
        s.put("ocupado", motor.ocupado());
        s.put("pinpad", motor.pinpadPresente());
        return s;
    }

    /** CORS para o SysFlex, incluindo o pedido de acesso à rede local que o Chrome faz (site público → 127.0.0.1). */
    private static void cors(HttpExchange ex, String origem) {
        if (origem == null) return;
        Headers h = ex.getResponseHeaders();
        h.set("Access-Control-Allow-Origin", origem);
        h.set("Vary", "Origin");
        h.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        h.set("Access-Control-Allow-Headers", "Content-Type");
        h.set("Access-Control-Max-Age", "600");
        if ("true".equalsIgnoreCase(ex.getRequestHeaders().getFirst("Access-Control-Request-Private-Network"))) {
            h.set("Access-Control-Allow-Private-Network", "true");
        }
    }

    private static JsonNode corpo(HttpExchange ex) throws IOException {
        try (InputStream in = ex.getRequestBody()) {
            byte[] b = in.readNBytes(LIMITE_CORPO + 1);
            if (b.length > LIMITE_CORPO) throw new IllegalArgumentException("Corpo grande demais");
            return b.length == 0 ? JSON.createObjectNode() : JSON.readTree(b);
        }
    }

    private static String texto(JsonNode c, String campo) {
        String v = c.path(campo).asText("");
        if (v.isBlank()) throw new IllegalArgumentException("Informe " + campo);
        return v;
    }

    private static void responder(HttpExchange ex, int status, Object corpo) throws IOException {
        byte[] b = JSON.writeValueAsBytes(corpo);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.sendResponseHeaders(status, b.length);
        try (OutputStream out = ex.getResponseBody()) {
            out.write(b);
        }
    }
}
