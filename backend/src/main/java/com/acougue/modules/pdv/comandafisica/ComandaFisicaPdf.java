package com.acougue.modules.pdv.comandafisica;

import com.acougue.entity.ComandaFisica;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.oned.Code128Writer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;

/**
 * PDF A4 com os cartões de comanda: número grande, código de barras Code 128 e o código por extenso.
 * As barras são retângulos vetoriais (nítidas em qualquer impressora, sem imagem nem AWT).
 */
public final class ComandaFisicaPdf {

    /**
     * CARTAO: 85,6 × 54 mm (tamanho de cartão de crédito), 2 × 5 por folha, com linha de corte.
     * ETIQUETA: 63,5 × 38,1 mm, 3 × 7 por folha, na grade da folha Pimaco A4256 / Avery L7160.
     */
    public enum Layout {
        CARTAO(85.6f, 54f, 2, 5, 19.4f, 13.5f, 85.6f, 54f, true),
        ETIQUETA(63.5f, 38.1f, 3, 7, 7.2f, 15.15f, 66.04f, 38.1f, false);

        final float largura, altura, margemEsq, margemTopo, passoX, passoY;
        final int colunas, linhas;
        final boolean linhaDeCorte;

        Layout(float largura, float altura, int colunas, int linhas, float margemEsq, float margemTopo,
               float passoX, float passoY, boolean linhaDeCorte) {
            this.largura = largura; this.altura = altura; this.colunas = colunas; this.linhas = linhas;
            this.margemEsq = margemEsq; this.margemTopo = margemTopo; this.passoX = passoX; this.passoY = passoY;
            this.linhaDeCorte = linhaDeCorte;
        }

        int porPagina() { return colunas * linhas; }
    }

    private static final float PT_POR_MM = 72f / 25.4f;
    /** Zona livre exigida pelo Code 128 de cada lado das barras, em módulos. */
    private static final int ZONA_LIVRE = 10;
    /** Módulo (barra mais fina) entre 0,25 e 0,5 mm: lido bem por leitor laser e por câmera. */
    private static final float MODULO_MIN_MM = 0.25f, MODULO_MAX_MM = 0.5f;

    private ComandaFisicaPdf() {}

    public static byte[] gerar(List<ComandaFisica> cartoes, Layout layout, String titulo) {
        PDType1Font negrito = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
        PDType1Font normal  = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        String cabecalho = cabecalho(titulo);

        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int inicio = 0; inicio < Math.max(cartoes.size(), 1); inicio += layout.porPagina()) {
                PDPage pagina = new PDPage(PDRectangle.A4);
                doc.addPage(pagina);
                float alturaPagina = pagina.getMediaBox().getHeight();
                try (PDPageContentStream cs = new PDPageContentStream(doc, pagina)) {
                    int fim = Math.min(inicio + layout.porPagina(), cartoes.size());
                    for (int i = inicio; i < fim; i++) {
                        int pos = i - inicio;
                        float x = mm(layout.margemEsq + (pos % layout.colunas) * layout.passoX);
                        float yTopo = alturaPagina - mm(layout.margemTopo + (pos / layout.colunas) * layout.passoY);
                        desenharCartao(cs, cartoes.get(i), layout, x, yTopo - mm(layout.altura), negrito, normal, cabecalho);
                    }
                }
            }
            doc.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("Não foi possível gerar o PDF das comandas.", e);
        }
    }

    /** (x, y) = canto inferior esquerdo do cartão, em pontos. */
    private static void desenharCartao(PDPageContentStream cs, ComandaFisica cartao, Layout layout, float x, float y,
                                       PDType1Font negrito, PDType1Font normal, String cabecalho) throws IOException {
        float w = mm(layout.largura), h = mm(layout.altura);
        boolean cartaoGrande = layout == Layout.CARTAO;

        if (layout.linhaDeCorte) {
            cs.setStrokingColor(0.7f, 0.7f, 0.7f);
            cs.setLineWidth(0.4f);
            cs.setLineDashPattern(new float[]{3, 3}, 0);
            cs.addRect(x, y, w, h);
            cs.stroke();
            cs.setLineDashPattern(new float[]{}, 0);
        }
        cs.setNonStrokingColor(0f, 0f, 0f);

        // Cabeçalho e número grande (o atendente lê o número de longe)
        float tamCab = cartaoGrande ? 9 : 7;
        float tamNum = cartaoGrande ? 30 : 20;
        float topo = y + h - mm(cartaoGrande ? 4 : 3);
        texto(cs, normal, tamCab, cabecalho, x, w, topo - tamCab);
        String numero = "Nº " + cartao.getId();
        texto(cs, negrito, tamNum, numero, x, w, topo - tamCab - mm(1.5f) - tamNum * 0.75f);

        // Código de barras
        String codigo = cartao.getCodigo();
        BitMatrix barras = new Code128Writer().encode(codigo, BarcodeFormat.CODE_128, 0, 0,
                Map.of(EncodeHintType.MARGIN, 0));
        int modulos = barras.getWidth();
        float larguraUtil = w - mm(4);
        float modulo = Math.max(mm(MODULO_MIN_MM),
                Math.min(mm(MODULO_MAX_MM), larguraUtil / (modulos + 2 * ZONA_LIVRE)));
        float larguraBarras = modulos * modulo;
        float alturaBarras = mm(cartaoGrande ? 14 : 10);
        float tamCodigo = cartaoGrande ? 9 : 7;
        float baseBarras = y + mm(cartaoGrande ? 4 : 2.5f) + tamCodigo + mm(1);
        float inicioBarras = x + (w - larguraBarras) / 2;

        int col = 0;
        while (col < modulos) {
            if (barras.get(col, 0)) {
                int fimBarra = col;
                while (fimBarra < modulos && barras.get(fimBarra, 0)) fimBarra++;
                cs.addRect(inicioBarras + col * modulo, baseBarras, (fimBarra - col) * modulo, alturaBarras);
                col = fimBarra;
            } else {
                col++;
            }
        }
        cs.fill();

        // Código por extenso (dá para digitar se o leitor falhar)
        texto(cs, normal, tamCodigo, codigo, x, w, y + mm(cartaoGrande ? 4 : 2.5f));
    }

    /** Título impresso no topo; só caracteres que a fonte padrão do PDF (WinAnsi) consegue desenhar. */
    static String cabecalho(String titulo) {
        String limpo = titulo == null ? "" : titulo.replaceAll("[^\\x20-\\x7E\\xA0-\\xFF]", "").trim();
        if (limpo.length() > 40) limpo = limpo.substring(0, 40).trim();
        return limpo.isEmpty() ? "COMANDA" : limpo.toUpperCase(java.util.Locale.ROOT);
    }

    /** Texto centralizado na largura do cartão; y = linha de base. */
    private static void texto(PDPageContentStream cs, PDType1Font fonte, float tamanho, String s,
                              float x, float largura, float y) throws IOException {
        float larguraTexto = fonte.getStringWidth(s) / 1000 * tamanho;
        cs.beginText();
        cs.setFont(fonte, tamanho);
        cs.newLineAtOffset(x + (largura - larguraTexto) / 2, y);
        cs.showText(s);
        cs.endText();
    }

    private static float mm(float v) {
        return v * PT_POR_MM;
    }
}
