package com.acougue.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "vendas", indexes = {
    @Index(name = "idx_vendas_data_status", columnList = "data_venda, status")
})
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class Venda {

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "numero_cupom", length = 20)
    private String numeroCupom;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "cliente_id")
    private Cliente cliente;

    @Column(name = "tipo_venda", nullable = false, length = 20)
    private String tipoVenda; 

    @Builder.Default
    private String status = "ABERTA"; 

    @Column(precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal subtotal = BigDecimal.ZERO;

    @Column(precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal desconto = BigDecimal.ZERO;

    @Column(nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal total = BigDecimal.ZERO;

    @Column(precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal troco = BigDecimal.ZERO;

    @Column(name = "data_venda")
    @CreationTimestamp
    private LocalDateTime dataVenda;

    @Column(name = "operador_id")
    private Long operadorId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "caixa_id")
    private Caixa caixa;

    @Column(name = "nfce_chave", length = 44)
    private String nfceChave;

    @Column(name = "nfce_status", length = 20)
    private String nfceStatus;

    @Column(columnDefinition = "TEXT")
    private String observacao;

    // Cartão de comanda física vinculado (opcional). Continua gravado após o pagamento, como histórico;
    // o cartão fica em uso só enquanto a venda está ABERTA.
    @Column(name = "comanda_fisica_id")
    private Long comandaFisicaId;

    /** Código impresso no cartão vinculado (ex.: CMD000042), ou null. Vai no JSON para o PDV. */
    public String getComandaFisicaCodigo() {
        return ComandaFisica.codigoDe(comandaFisicaId);
    }

    // Snapshot da comissão do operador no fechamento (NULL em vendas anteriores ao módulo).
    // Fora do JSON: só o módulo Comissões expõe esses valores, via DTO e com permissão própria.
    @JsonIgnore
    @Column(name = "percentual_comissao", precision = 5, scale = 2)
    private BigDecimal percentualComissao;

    @JsonIgnore
    @Column(name = "valor_comissao", precision = 12, scale = 2)
    private BigDecimal valorComissao;

    // Ordem de lançamento: sem isso, um item editado podia mudar de posição na lista do PDV
    @OneToMany(mappedBy = "venda", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id ASC")
    @Builder.Default
    private List<ItensVenda> itens = new ArrayList<>();

    @OneToMany(mappedBy = "venda", cascade = CascadeType.ALL)
    @Builder.Default
    private List<PagamentoVenda> pagamentos = new ArrayList<>();
}
