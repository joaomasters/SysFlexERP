package com.acougue.modules.pdv.comandafisica;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/** Lote gerado, com a faixa de códigos (ex.: CMD000001 a CMD000050). */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LoteComandaDTO {
    private Long id;
    private String descricao;
    private Integer quantidade;
    private String primeiroCodigo;
    private String ultimoCodigo;
    private LocalDateTime criadoEm;
}
