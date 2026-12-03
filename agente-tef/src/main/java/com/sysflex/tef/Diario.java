package com.sysflex.tef;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;

/**
 * Transações aprovadas que ainda esperam a confirmação do PDV, gravadas em disco: se o agente fechar antes
 * da confirmação, na próxima abertura elas são desfeitas no SiTef (o cliente não fica cobrado sem a venda).
 */
public final class Diario {

    public record Pendente(String referencia, String cupomFiscal, String dataFiscal, String horario) {}

    private static final ObjectMapper JSON = new ObjectMapper();

    private final Path arquivo;
    private final List<Pendente> pendentes = new ArrayList<>();

    public Diario(Path pasta) {
        this.arquivo = pasta == null ? null : pasta.resolve("pendentes.json");
        if (arquivo != null && Files.exists(arquivo)) {
            try {
                pendentes.addAll(JSON.readValue(arquivo.toFile(), new TypeReference<List<Pendente>>() {}));
            } catch (IOException e) {
                throw new UncheckedIOException("Não foi possível ler " + arquivo, e);
            }
        }
    }

    public synchronized List<Pendente> pendentes() {
        return List.copyOf(pendentes);
    }

    public synchronized void adicionar(Pendente p) {
        pendentes.removeIf(x -> x.referencia().equals(p.referencia()));
        pendentes.add(p);
        gravar();
    }

    public synchronized void remover(String referencia) {
        if (pendentes.removeIf(x -> x.referencia().equals(referencia))) gravar();
    }

    private void gravar() {
        if (arquivo == null) return;
        try {
            Files.createDirectories(arquivo.getParent());
            Path tmp = arquivo.resolveSibling("pendentes.json.tmp");
            JSON.writeValue(tmp.toFile(), pendentes);
            Files.move(tmp, arquivo, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            throw new UncheckedIOException("Não foi possível gravar " + arquivo, e);
        }
    }
}
