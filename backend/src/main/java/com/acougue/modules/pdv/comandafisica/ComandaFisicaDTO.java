package com.acougue.modules.pdv.comandafisica;

import com.acougue.entity.ComandaFisica;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/** Cartão de comanda e a situação dele agora. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ComandaFisicaDTO {

    public enum Situacao { LIVRE, EM_USO, INATIVA }

    private Long id;
    /** Código do código de barras (ex.: CMD000042). */
    private String codigo;
    private Long loteId;
    private boolean ativa;
    private Situacao situacao;
    /** Comanda (venda ABERTA) que está com o cartão; null se livre. */
    private Long vendaId;
    private LocalDateTime criadaEm;

    static ComandaFisicaDTO de(ComandaFisica c, Long vendaId) {
        Situacao s = vendaId != null ? Situacao.EM_USO
                : Boolean.TRUE.equals(c.getAtiva()) ? Situacao.LIVRE : Situacao.INATIVA;
        return ComandaFisicaDTO.builder()
                .id(c.getId())
                .codigo(c.getCodigo())
                .loteId(c.getLoteId())
                .ativa(Boolean.TRUE.equals(c.getAtiva()))
                .situacao(s)
                .vendaId(vendaId)
                .criadaEm(c.getCriadaEm())
                .build();
    }
}
