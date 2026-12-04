package com.acougue.modules.pdv.comandafisica;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class VincularComandaFisicaDTO {

    /** Código lido do cartão (ex.: CMD000042). */
    @NotBlank
    @Size(max = 20)
    private String codigo;
}
