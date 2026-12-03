package com.acougue.modules.funcionalidades;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThat;

class FuncionalidadesServiceTest {

    @Test
    void leTrueEFalseENomeDesconhecidoFicaDesligado() {
        MockEnvironment env = new MockEnvironment()
                .withProperty("funcionalidades.tef-sitef", "true")
                .withProperty("funcionalidades.outra-coisa", "false");
        FuncionalidadesService s = new FuncionalidadesService(env);

        assertThat(s.ligada("tef-sitef")).isTrue();
        assertThat(s.ligada("outra-coisa")).isFalse();
        assertThat(s.ligada("nao-existe")).isFalse();
        assertThat(s.todas()).containsEntry("tef-sitef", true).containsEntry("outra-coisa", false);
    }

    @Test
    void semArquivoTudoDesligado() {
        FuncionalidadesService s = new FuncionalidadesService(new MockEnvironment());
        assertThat(s.todas()).isEmpty();
        assertThat(s.ligada("tef-sitef")).isFalse();
    }
}
