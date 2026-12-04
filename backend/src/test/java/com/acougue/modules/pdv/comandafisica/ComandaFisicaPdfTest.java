package com.acougue.modules.pdv.comandafisica;

import com.acougue.entity.ComandaFisica;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.stream.LongStream;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("ComandaFisicaPdf — folha de cartões")
class ComandaFisicaPdfTest {

    private static List<ComandaFisica> cartoes(int n) {
        return LongStream.rangeClosed(1, n)
                .mapToObj(id -> ComandaFisica.builder().id(id).loteId(1L).ativa(true).build())
                .toList();
    }

    @Test
    @DisplayName("cartão: 10 por folha, com número e código por extenso")
    void cartao() throws Exception {
        byte[] pdf = ComandaFisicaPdf.gerar(cartoes(11), ComandaFisicaPdf.Layout.CARTAO, "Açougue Bom Corte");

        try (PDDocument doc = Loader.loadPDF(pdf)) {
            assertThat(doc.getNumberOfPages()).isEqualTo(2);
            String texto = new PDFTextStripper().getText(doc);
            assertThat(texto).contains("CMD000001", "CMD000011", "Nº 11", "AÇOUGUE BOM CORTE");
        }
    }

    @Test
    @DisplayName("etiqueta: 21 por folha (Pimaco A4256)")
    void etiqueta() throws Exception {
        byte[] pdf = ComandaFisicaPdf.gerar(cartoes(22), ComandaFisicaPdf.Layout.ETIQUETA, null);

        try (PDDocument doc = Loader.loadPDF(pdf)) {
            assertThat(doc.getNumberOfPages()).isEqualTo(2);
            assertThat(new PDFTextStripper().getText(doc)).contains("COMANDA", "CMD000022");
        }
    }

    @Test
    @DisplayName("título com caractere fora da fonte do PDF não quebra a geração")
    void tituloComEmoji() {
        assertThat(ComandaFisicaPdf.cabecalho("Churrascaria 🔥")).isEqualTo("CHURRASCARIA");
        assertThat(ComandaFisicaPdf.cabecalho("  ")).isEqualTo("COMANDA");
    }
}
