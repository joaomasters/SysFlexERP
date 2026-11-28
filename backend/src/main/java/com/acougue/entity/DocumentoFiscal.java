package com.acougue.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Uma NFC-e (modelo 65) ou NF-e (modelo 55): emitida, tentada, cancelada ou inutilizada (ver V36). */
@Entity
@Table(name = "documento_fiscal")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class DocumentoFiscal {

    public static final short MODELO_NFE = 55;
    public static final short MODELO_NFCE = 65;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Short modelo;

    @Column(nullable = false)
    private Short serie;

    @Column(nullable = false)
    private Integer numero;

    @Column(nullable = false, length = 12)
    private String ambiente;

    @Builder.Default
    @Column(nullable = false, length = 15)
    private String status = "PENDENTE";

    @Column(length = 44)
    private String chave;

    @Column(length = 20)
    private String protocolo;

    @Column(columnDefinition = "TEXT")
    private String mensagem;

    @Builder.Default
    @Column(name = "valor_total", nullable = false, precision = 12, scale = 2)
    private BigDecimal valorTotal = BigDecimal.ZERO;

    @Column(name = "venda_id")
    private Long vendaId;

    /** Situação da venda da nota (ABERTA, FECHADA, CANCELADA), só leitura: a tela sabe se ainda dá para cancelar a venda. */
    @org.hibernate.annotations.Formula("(select v.status from vendas v where v.id = venda_id)")
    private String vendaStatus;

    @Column(name = "nota_fiscal_saida_id")
    private Long notaFiscalSaidaId;

    @Column(name = "destinatario_documento", length = 14)
    private String destinatarioDocumento;

    @Column(name = "destinatario_nome", length = 150)
    private String destinatarioNome;

    @JsonIgnore // grande; baixado à parte quando for preciso
    @Column(columnDefinition = "TEXT")
    private String xml;

    /** Para a tela saber se dá para baixar o XML, sem mandar o XML na lista. */
    @JsonProperty("temXml")
    public boolean temXml() {
        return xml != null;
    }

    /** Conteúdo do QR Code do DANFE NFC-e e o site de consulta pela chave (vêm da autorização). */
    @Column(name = "url_qrcode", columnDefinition = "TEXT")
    private String urlQrcode;

    @Column(name = "url_consulta", length = 200)
    private String urlConsulta;

    @Column(length = 30)
    private String provedor;

    @Column(name = "id_externo", length = 100)
    private String idExterno;

    @Column(name = "usuario_id")
    private Long usuarioId;

    @Column(name = "emitida_em")
    private LocalDateTime emitidaEm;

    @Column(name = "cancelada_em")
    private LocalDateTime canceladaEm;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    void criar() {
        createdAt = updatedAt = LocalDateTime.now();
    }

    @PreUpdate
    void atualizar() {
        updatedAt = LocalDateTime.now();
    }
}
