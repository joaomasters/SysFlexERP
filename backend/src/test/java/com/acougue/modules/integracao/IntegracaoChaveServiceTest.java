package com.acougue.modules.integracao;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("Chave de integração (sfx_<empresa>_<segredo>)")
class IntegracaoChaveServiceTest {

    private static final String SEGREDO = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ"; // 43 = 32 bytes em base64url

    @Test
    @DisplayName("o código da empresa sai da própria chave; qualquer outra coisa não é chave")
    void codigoDaEmpresa() {
        assertThat(IntegracaoChaveService.codigoDaEmpresa("sfx_001_" + SEGREDO)).contains("001");
        assertThat(IntegracaoChaveService.codigoDaEmpresa("sfx_002_" + SEGREDO)).contains("002");
        assertThat(IntegracaoChaveService.codigoDaEmpresa("eyJhbGciOiJIUzI1NiJ9.x.y")).isEmpty();      // JWT
        assertThat(IntegracaoChaveService.codigoDaEmpresa("sfx_001_curta")).isEmpty();
        assertThat(IntegracaoChaveService.codigoDaEmpresa("sfx_../x_" + SEGREDO)).isEmpty();          // nada de injetar
        assertThat(IntegracaoChaveService.codigoDaEmpresa(null)).isEmpty();
    }

    @Test
    @DisplayName("só o hash SHA-256 é guardado: igual para a mesma chave, diferente entre chaves")
    void hash() {
        String a = IntegracaoChaveService.hash("sfx_001_" + SEGREDO);
        assertThat(a).hasSize(64).matches("[0-9a-f]+").doesNotContain(SEGREDO);
        assertThat(IntegracaoChaveService.hash("sfx_001_" + SEGREDO)).isEqualTo(a);
        assertThat(IntegracaoChaveService.hash("sfx_002_" + SEGREDO)).isNotEqualTo(a);
    }
}
