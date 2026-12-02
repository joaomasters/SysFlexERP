package com.sysflex.tef;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sysflex.tef.sitef.SimuladorCliSiTef;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;

/** A API local: origens, CORS/rede privada do Chrome e o ciclo de uma cobrança. */
class ServidorHttpTest {

    private static final String SYSFLEX = "https://sysflexerp.vercel.app";
    private static final ObjectMapper JSON = new ObjectMapper();

    @TempDir
    Path pasta;

    private MotorTef motor;
    private ServidorHttp servidor;
    private String base;
    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeEach
    void subir() throws Exception {
        Properties p = new Properties();
        p.setProperty("porta", "0");
        Config config = Config.de(p, pasta);
        motor = new MotorTef(new SimuladorCliSiTef(0), config, new Diario(pasta));
        motor.iniciar();
        servidor = new ServidorHttp(config, motor, "teste");
        base = "http://127.0.0.1:" + servidor.iniciar();
    }

    @AfterEach
    void parar() {
        servidor.parar();
        motor.parar();
    }

    private HttpResponse<String> chamar(String metodo, String caminho, String origem, String corpo, String... cabecalhos) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(base + caminho))
                .method(metodo, corpo == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(corpo))
                .header("Content-Type", "application/json");
        if (origem != null) b.header("Origin", origem);
        for (int i = 0; i < cabecalhos.length; i += 2) b.header(cabecalhos[i], cabecalhos[i + 1]);
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void outroSiteNaoUsaOAgente() throws Exception {
        HttpResponse<String> r = chamar("POST", "/transacoes", "https://site-qualquer.com",
                "{\"referencia\":\"X1\",\"tipo\":\"DEBITO\",\"valorCentavos\":100}");
        assertEquals(403, r.statusCode());
        assertNull(motor.consultar("X1"), "nada foi enviado ao pinpad");
    }

    @Test
    void preflightDoChromeLiberaRedePrivadaParaOSysflex() throws Exception {
        HttpResponse<String> r = chamar("OPTIONS", "/transacoes", SYSFLEX, null,
                "Access-Control-Request-Method", "POST",
                "Access-Control-Request-Private-Network", "true");
        assertEquals(204, r.statusCode());
        assertEquals(SYSFLEX, r.headers().firstValue("Access-Control-Allow-Origin").orElse(null));
        assertEquals("true", r.headers().firstValue("Access-Control-Allow-Private-Network").orElse(null));
    }

    @Test
    void statusInformaProtocoloEModo() throws Exception {
        JsonNode s = JSON.readTree(chamar("GET", "/status", SYSFLEX, null).body());
        assertEquals(2, s.path("protocolo").asInt());
        assertEquals("SIMULADO", s.path("modo").asText());
        assertEquals(1, s.path("pinpad").asInt());
    }

    @Test
    void cobrancaCompletaPelaApi() throws Exception {
        HttpResponse<String> criada = chamar("POST", "/transacoes", SYSFLEX,
                "{\"referencia\":\"SYSFLEX-TT-50\",\"tipo\":\"DEBITO\",\"valorCentavos\":2500,\"parcelas\":1,\"cupomFiscal\":\"50\"}");
        assertEquals(201, criada.statusCode());

        JsonNode t = null;
        for (int i = 0; i < 200; i++) {
            t = JSON.readTree(chamar("GET", "/transacoes/SYSFLEX-TT-50", SYSFLEX, null).body());
            if (t.path("estado").asText().equals("APROVADA")) break;
            Thread.sleep(20);
        }
        assertEquals("APROVADA", t.path("estado").asText());
        assertEquals("PENDENTE", t.path("confirmacao").asText());
        assertFalse(t.path("resultado").path("nsu").asText().isEmpty());

        JsonNode c = JSON.readTree(chamar("POST", "/transacoes/SYSFLEX-TT-50/confirmar", SYSFLEX, "{\"confirmar\":true}").body());
        assertEquals("CONFIRMADA", c.path("confirmacao").asText());
    }

    @Test
    void pedidosInvalidos() throws Exception {
        assertEquals(400, chamar("POST", "/transacoes", SYSFLEX, "{\"referencia\":\"a b\",\"tipo\":\"DEBITO\",\"valorCentavos\":1}").statusCode());
        assertEquals(400, chamar("POST", "/transacoes", SYSFLEX, "{\"referencia\":\"R1\",\"tipo\":\"PIX\",\"valorCentavos\":1}").statusCode());
        assertEquals(404, chamar("GET", "/transacoes/NAO-EXISTE", SYSFLEX, null).statusCode());
    }
}
