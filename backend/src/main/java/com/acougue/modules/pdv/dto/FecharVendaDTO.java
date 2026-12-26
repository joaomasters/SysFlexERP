package com.acougue.modules.pdv.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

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
     * Só enviada quando o fiado passa do limite de crédito do cliente (o servidor responde 409 e o
     * PDV reenvia o fechamento com a credencial de um administrador). Ignorada se não houver excesso.
     */
    @Valid
    private AutorizacaoLimiteDTO autorizacaoLimite;

    /**
     * Total que o caixa estava vendo ao finalizar. Se o total da venda no servidor for outro, o
     * fechamento é recusado para conferir os itens. Opcional (quem não manda não é conferido).
     */
    private java.math.BigDecimal totalConferido;

    /**
     * Quem está recebendo o pagamento: preenchido pelo controller com o usuário logado, nunca vindo
     * da tela. Usado só para comanda com cartão físico paga em outro caixa (ver PdvService.fecharVenda).
     */
    @JsonIgnore
    private Long operadorRecebimentoId;
}