package com.acougue.modules.pdv.comandafisica;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GerarLoteDTO {

    @NotNull
    @Min(value = 1, message = "Gere ao menos 1 comanda.")
    @Max(value = ComandaFisicaService.MAX_POR_LOTE, message = "No máximo " + ComandaFisicaService.MAX_POR_LOTE + " comandas por lote.")
    private Integer quantidade;

    @Size(max = 100)
    private String descricao;
}
