package com.sysflex.tef;

import com.sysflex.tef.Transacao.Confirmacao;
import com.sysflex.tef.Transacao.Estado;
import com.sysflex.tef.Transacao.Tipo;
import com.sysflex.tef.sitef.SimuladorCliSiTef;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;
import java.util.Properties;
import java.util.function.Predicate;

import static org.junit.jupiter.api.Assertions.*;

/** O laço do CliSiTef de ponta a ponta, contra o simulador (mesmos comandos e campos do CliSiTef). */
class MotorTefTest {

    @TempDir
    Path pasta;

    private SimuladorCliSiTef cli;
    private MotorTef motor;

    @BeforeEach
    void subir() throws Exception {
        cli = new SimuladorCliSiTef(0);
        motor = new MotorTef(cli, Config.de(new Properties(), pasta), new Diario(pasta));
        motor.iniciar();
    }

    @AfterEach
    void parar() {
        motor.parar();
    }

    private Transacao esperar(String ref, Predicate<Transacao> condicao) throws InterruptedException {
        for (int i = 0; i < 200; i++) {
            Transacao t = motor.consultar(ref);
            if (condicao.test(t)) return t;
            Thread.sleep(20);
        }
        fail("Tempo esgotado; estado: " + motor.consultar(ref).estado);
        return null;
    }

    private Transacao fim(String ref) throws InterruptedException {
        return esperar(ref, t -> t.estado.finalizado());
    }

    @Test
    void debitoAprovadoTrazNsuAutorizacaoBandeiraEComprovantesEEsperaConfirmacao() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-1", Tipo.DEBITO, 4590, 1, "77"));
        Transacao t = fim("SYSFLEX-TT-1");

        assertEquals(Estado.APROVADA, t.estado);
        assertEquals(Confirmacao.PENDENTE, t.confirmacao);
        assertEquals("VISA ELECTRON", t.resultado.bandeira);
        assertNotNull(t.resultado.nsu);
        assertNotNull(t.resultado.autorizacao);
        assertTrue(t.resultado.comprovanteCliente.contains("45,90"));
        assertNotNull(t.resultado.comprovanteLoja);
        assertEquals(1, new Diario(pasta).pendentes().size(), "aprovada fica no diário até confirmar");

        motor.confirmar("SYSFLEX-TT-1", true);
        assertEquals(Confirmacao.CONFIRMADA, t.confirmacao);
        assertEquals(List.of("CONFIRMA 77"), cli.finalizacoes());
        assertTrue(new Diario(pasta).pendentes().isEmpty());
    }

    @Test
    void creditoParceladoRespondeSozinhoAFormaDePagamentoEAsParcelas() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-2", Tipo.CREDITO, 30000, 3, "78"));
        Transacao t = fim("SYSFLEX-TT-2");
        assertEquals(Estado.APROVADA, t.estado);
        assertTrue(t.resultado.comprovanteCliente.contains("EM 3X"), t.resultado.comprovanteCliente);
    }

    @Test
    void creditoAVistaNaoPedeParcelas() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-3", Tipo.CREDITO, 1000, 1, "79"));
        Transacao t = fim("SYSFLEX-TT-3");
        assertEquals(Estado.APROVADA, t.estado);
        assertFalse(t.resultado.comprovanteCliente.matches("(?s).*EM \\d+X.*"), t.resultado.comprovanteCliente);
    }

    @Test
    void negadaPeloAutorizadorMostraOMotivo() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-4", Tipo.DEBITO, 1005, 1, "80"));
        Transacao t = fim("SYSFLEX-TT-4");
        assertEquals(Estado.NEGADA, t.estado);
        assertTrue(t.mensagem.contains("saldo insuficiente"), t.mensagem);
        assertNull(t.confirmacao);
        assertTrue(cli.finalizacoes().isEmpty(), "negada não é confirmada nem desfeita");
    }

    @Test
    void perguntaDoSitefVaiParaOCaixaEARespostaSegue() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-5", Tipo.DEBITO, 1007, 1, "81"));
        Transacao t = esperar("SYSFLEX-TT-5", x -> x.estado == Estado.AGUARDANDO_RESPOSTA);
        assertEquals(Transacao.TipoPergunta.SIM_NAO, t.pergunta.tipo());
        assertThrows(MotorTef.Conflito.class, () -> motor.responder("SYSFLEX-TT-5", t.pergunta.id() + 99, "0"),
                "resposta de pergunta antiga é recusada");
        motor.responder("SYSFLEX-TT-5", t.pergunta.id(), "0");
        assertEquals(Estado.APROVADA, fim("SYSFLEX-TT-5").estado);
    }

    @Test
    void cancelarDuranteAPerguntaInterrompe() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-6", Tipo.DEBITO, 1007, 1, "82"));
        esperar("SYSFLEX-TT-6", x -> x.estado == Estado.AGUARDANDO_RESPOSTA);
        motor.cancelar("SYSFLEX-TT-6");
        assertEquals(Estado.CANCELADA, fim("SYSFLEX-TT-6").estado);
    }

    @Test
    void mesmaReferenciaNaoCobraDuasVezesEOutraEsperaAPrimeiraTerminar() throws Exception {
        Transacao a = motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-7", Tipo.DEBITO, 1007, 1, "83"));
        assertSame(a, motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-7", Tipo.DEBITO, 1007, 1, "83")));
        esperar("SYSFLEX-TT-7", x -> x.estado == Estado.AGUARDANDO_RESPOSTA);
        assertThrows(MotorTef.Conflito.class,
                () -> motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-8", Tipo.DEBITO, 500, 1, "84")));
        motor.cancelar("SYSFLEX-TT-7");
        fim("SYSFLEX-TT-7");
    }

    @Test
    void aprovadaNaoConfirmadaEDesfeitaAntesDaProxima() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-9", Tipo.DEBITO, 1000, 1, "85"));
        Transacao primeira = fim("SYSFLEX-TT-9");
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-10", Tipo.DEBITO, 2000, 1, "86"));
        fim("SYSFLEX-TT-10");
        assertEquals(Confirmacao.DESFEITA, primeira.confirmacao);
        assertEquals("DESFAZ 85", cli.finalizacoes().get(0));
    }

    @Test
    void aoReabrirOAgenteDesfazAsQueFicaramSemConfirmacao() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-11", Tipo.DEBITO, 1000, 1, "87"));
        fim("SYSFLEX-TT-11");
        motor.parar();

        SimuladorCliSiTef outro = new SimuladorCliSiTef(0);
        MotorTef reaberto = new MotorTef(outro, Config.de(new Properties(), pasta), new Diario(pasta));
        reaberto.iniciar();
        assertEquals(List.of("DESFAZ 87"), outro.finalizacoes());
        assertTrue(new Diario(pasta).pendentes().isEmpty());
        reaberto.parar();
    }

    @Test
    void desfazerQuandoOSysflexNaoRegistrou() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-TT-12", Tipo.CREDITO, 1000, 1, "88"));
        fim("SYSFLEX-TT-12");
        Transacao t = motor.confirmar("SYSFLEX-TT-12", false);
        assertEquals(Confirmacao.DESFEITA, t.confirmacao);
        motor.confirmar("SYSFLEX-TT-12", true); // depois de desfeita, não confirma mais
        assertEquals(List.of("DESFAZ 88"), cli.finalizacoes());
    }

    @Test
    void menuAdministrativoVaiInteiroParaOCaixaEConfirmaSozinho() throws Exception {
        motor.iniciar(new MotorTef.Pedido("SYSFLEX-ADM-1", Tipo.ADMINISTRATIVO, 0, 1, ""));
        Transacao t = esperar("SYSFLEX-ADM-1", x -> x.estado == Estado.AGUARDANDO_RESPOSTA);
        assertEquals(Transacao.TipoPergunta.MENU, t.pergunta.tipo());
        assertEquals("Menu administrativo", t.pergunta.texto());
        motor.responder("SYSFLEX-ADM-1", t.pergunta.id(), "2"); // reimpressão
        Transacao f = fim("SYSFLEX-ADM-1");
        assertEquals(Estado.APROVADA, f.estado);
        assertEquals(Confirmacao.CONFIRMADA, f.confirmacao);
        assertNotNull(f.resultado.comprovanteLoja);
    }

    @Test
    void valorVaiComVirgulaDecimalEMenuViraOpcoes() {
        assertEquals("45,90", MotorTef.valorSitef(4590));
        assertEquals("0,05", MotorTef.valorSitef(5));
        assertEquals(List.of(new Transacao.Opcao("1", "A Vista"), new Transacao.Opcao("2", "Parcelado")),
                MotorTef.opcoesDoMenu("1:A Vista;2:Parcelado;"));
    }
}
