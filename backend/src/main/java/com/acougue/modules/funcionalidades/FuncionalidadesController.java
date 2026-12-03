package com.acougue.modules.funcionalidades;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** O frontend consulta quais funcionalidades estão ligadas (funcionalidades.yml). */
@RestController
@RequestMapping("/funcionalidades")
public class FuncionalidadesController {

    private final FuncionalidadesService service;

    public FuncionalidadesController(FuncionalidadesService service) {
        this.service = service;
    }

    @GetMapping
    public Map<String, Boolean> listar() {
        return service.todas();
    }
}
