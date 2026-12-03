package com.acougue.modules.funcionalidades;

import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

import java.util.Collections;
import java.util.Map;
import java.util.TreeMap;

/**
 * Liga/desliga de funcionalidades, lido de {@code funcionalidades.yml} (true = ligada, false = desligada).
 * Cada uma pode ser trocada por variável de ambiente, como indicado no arquivo.
 */
@Service
public class FuncionalidadesService {

    private final Map<String, Boolean> funcionalidades;

    public FuncionalidadesService(Environment env) {
        Map<String, Boolean> lidas = Binder.get(env)
                .bind("funcionalidades", Bindable.mapOf(String.class, Boolean.class))
                .orElse(Map.of());
        this.funcionalidades = Collections.unmodifiableMap(new TreeMap<>(lidas));
    }

    public Map<String, Boolean> todas() {
        return funcionalidades;
    }

    /** Funcionalidade que não está no arquivo conta como desligada. */
    public boolean ligada(String nome) {
        return Boolean.TRUE.equals(funcionalidades.get(nome));
    }
}
