package com.sysflex.tef;

import com.sysflex.tef.sitef.SimuladorCliSiTef;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;

/** Configuração para o SiTef hospedado por um provedor (ex.: GéRun). */
class ConfigTest {

    @TempDir
    Path pasta;

    private static Properties sitef() {
        Properties p = new Properties();
        p.setProperty("modo", "SITEF");
        p.setProperty("sitef.ip", "sitef.exemplo.com.br:4096;10.0.0.2");
        p.setProperty("sitef.loja", "00000000");
        p.setProperty("sitef.terminal", "AB000001");
        p.setProperty("cnpj.loja", "11.222.333/0001-81");
        return p;
    }

    @Test
    void cnpjDaSoftwareHouseVemPreenchidoComOCnpjDaJgp() {
        Config c = Config.de(sitef(), pasta);
        assertEquals("57142219000142", c.cnpjSoftwareHouse());
        assertEquals("11222333000181", c.cnpjLoja());
        assertDoesNotThrow(c::validarSitef);
    }

    @Test
    void parametrosAdicionaisDoProvedorVaoJuntoComOParmsClient() {
        Properties p = sitef();
        p.setProperty("sitef.parametros-adicionais", "[ParametroA=1][ParametroB=xyz]");
        Config c = Config.de(p, pasta);
        assertDoesNotThrow(c::validarSitef);
        MotorTef motor = new MotorTef(new SimuladorCliSiTef(0), c, new Diario(pasta));
        try {
            assertEquals("[ParmsClient=1=11222333000181;2=57142219000142][ParametroA=1][ParametroB=xyz]",
                    motor.parametrosConfiguracao());
        } finally {
            motor.parar();
        }
    }

    @Test
    void recusaConfiguracaoIncompletaOuMalFormada() {
        Properties semCnpj = sitef();
        semCnpj.remove("cnpj.loja");
        assertThrows(IllegalStateException.class, () -> Config.de(semCnpj, pasta).validarSitef());

        Properties malFormado = sitef();
        malFormado.setProperty("sitef.parametros-adicionais", "ParametroA=1");
        assertThrows(IllegalStateException.class, () -> Config.de(malFormado, pasta).validarSitef());
    }
}
