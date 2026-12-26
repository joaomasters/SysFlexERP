package com.acougue.modules.pdv.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FecharVendaDTO {

    @NotNull
    private Long vendaId;

    @NotEmpty
    @Valid
    private List<PagamentoDTO> pagamentos;

    /**
     * Total que o operador viu na tela ao receber. Se não for o da comanda no servidor, a venda não é
     * finalizada (409 VALOR_DIVERGENTE). Opcional: telas antigas ainda abertas não enviam.
     */
    private BigDecimal totalConferido;

    /**
     * Só enviada quando o fiado passa do limite de crédito do cliente (o servidor responde 409 e o
     * PDV reenvia o fechamento com a credencial de um administrador). Ignorada se não houver excesso.
     */
    @Valid
    private AutorizacaoLimiteDTO autorizacaoLimite;

    /**
     * Quem está recebendo o pagamento: preenchido pelo controller com o usuário logado, nunca vindo
     * da tela. Usado só para comanda com cartão físico paga em outro caixa (ver PdvService.fecharVenda).
     */
    @JsonIgnore
    private Long operadorRecebimentoId;
}