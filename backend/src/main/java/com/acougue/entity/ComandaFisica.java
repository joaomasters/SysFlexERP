package com.acougue.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Cartão (ou etiqueta) físico de comanda, com código de barras Code 128.
 * O código é derivado do id: {@code CMD} + 6 dígitos (ex.: CMD000042). O prefixo em letras nunca
 * coincide com EAN de produto nem com etiqueta de balança, que são só números.
 * Se o cartão está em uso ou livre, quem diz é a venda ABERTA que aponta para ele (vendas.comanda_fisica_id).
 */
@Entity
@Table(name = "comandas_fisicas")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class ComandaFisica {

    public static final String PREFIXO = "CMD";
    private static final Pattern FORMATO = Pattern.compile("^" + PREFIXO + "(\\d{1,12})$");

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "lote_id", nullable = false)
    private Long loteId;

    /** Cartão perdido ou danificado: inativo não pode mais ser vinculado. */
    @Builder.Default
    @Column(nullable = false)
    private Boolean ativa = Boolean.TRUE;

    @Column(name = "criada_em", nullable = false, updatable = false)
    @CreationTimestamp
    private LocalDateTime criadaEm;

    public String getCodigo() {
        return codigoDe(id);
    }

    public static String codigoDe(Long id) {
        return id == null ? null : String.format("%s%06d", PREFIXO, id);
    }

    /** "CMD000042" (maiúsculas ou minúsculas, com espaços nas pontas) → 42. Outro formato → vazio. */
    public static Optional<Long> idDoCodigo(String codigo) {
        if (codigo == null) return Optional.empty();
        Matcher m = FORMATO.matcher(codigo.trim().toUpperCase(Locale.ROOT));
        if (!m.matches()) return Optional.empty();
        long id = Long.parseLong(m.group(1));
        return id > 0 ? Optional.of(id) : Optional.empty();
    }
}
