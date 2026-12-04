package com.acougue.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

/** Lote de cartões de comanda gerado de uma vez (para imprimir junto). */
@Entity
@Table(name = "comandas_fisicas_lotes")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class ComandaFisicaLote {

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(length = 100)
    private String descricao;

    @Column(nullable = false)
    private Integer quantidade;

    @Column(name = "criado_por")
    private Long criadoPor;

    @Column(name = "criado_em", nullable = false, updatable = false)
    @CreationTimestamp
    private LocalDateTime criadoEm;
}
