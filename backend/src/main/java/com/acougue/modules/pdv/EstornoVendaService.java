package com.acougue.modules.pdv;

import com.acougue.entity.*;
import com.acougue.exception.BusinessException;
import com.acougue.modules.estoque.EstoqueService;
import com.acougue.modules.pdv.dto.AutorizacaoOperacaoDTO;
import com.acougue.repository.*;
import com.acougue.security.AutorizacaoAdminService;
import com.acougue.security.ContextoUsuario;
import com.acougue.security.auditoria.AuditoriaService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Cancela uma venda JÁ FECHADA (lançada por engano): devolve o estoque, cancela o fiado ainda não pago e
 * marca a venda como CANCELADA — com isso ela sai do fechamento do caixa e do faturamento do mês.
 * Exige a senha de um administrador e um motivo, e fica na auditoria. Venda com NFC-e válida (ou em
 * dúvida) não é cancelada aqui: a nota teria de ser cancelada na SEFAZ antes.
 */
@Service
@RequiredArgsConstructor
public class EstornoVendaService {

    /** NFC-e que existe (ou pode existir) na SEFAZ: impede cancelar só a venda. */
    static final Set<String> NOTA_VALIDA = Set.of("AUTORIZADA", "PENDENTE", "DESCONHECIDO", "CONTINGENCIA");
    static final int MOTIVO_MINIMO = 10;

    private final VendaRepository vendaRepo;
    private final ItensVendaRepository itensRepo;
    private final PagamentoVendaRepository pagRepo;
    private final ContasAReceberRepository contasRepo;
    private final DocumentoFiscalRepository documentoRepo;
    private final EstoqueService estoqueService;
    private final AutorizacaoAdminService autorizacaoAdmin;
    private final AuditoriaService auditoria;

    @Transactional
    public Venda estornar(Long vendaId, AutorizacaoOperacaoDTO autorizacao) {
        Venda venda = vendaRepo.findById(vendaId)
                .orElseThrow(() -> new BusinessException("Venda #" + vendaId + " não encontrada."));
        if ("CANCELADA".equals(venda.getStatus())) throw new BusinessException("A venda #" + vendaId + " já está cancelada.");
        if (!"FECHADA".equals(venda.getStatus())) {
            throw new BusinessException("A venda #" + vendaId + " ainda está aberta: cancele pelo PDV (F9).");
        }
        String motivo = autorizacao.getMotivo() == null ? "" : autorizacao.getMotivo().trim();
        if (motivo.length() < MOTIVO_MINIMO) {
            throw new BusinessException("Informe o motivo do cancelamento (pelo menos " + MOTIVO_MINIMO + " letras).");
        }
        documentoRepo.findFirstByVendaIdAndModeloAndStatusIn(vendaId, DocumentoFiscal.MODELO_NFCE, NOTA_VALIDA)
                .ifPresent(d -> {
                    throw new BusinessException("A venda #" + vendaId + " tem NFC-e " + d.getSerie() + "/" + d.getNumero()
                            + " " + d.getStatus().toLowerCase() + ": a nota precisa ser cancelada na SEFAZ antes da venda.");
                });

        List<ContasAReceber> fiado = contasRepo.findByVendaId(vendaId);
        for (ContasAReceber c : fiado) {
            boolean pago = c.getValorPago() != null && c.getValorPago().signum() > 0;
            if (pago || !"ABERTO".equals(c.getStatus())) {
                throw new BusinessException("O fiado da venda #" + vendaId + " já foi pago ou agrupado (situação "
                        + c.getStatus() + "): estorne o recebimento no financeiro antes.");
            }
        }

        Long usuarioId = ContextoUsuario.atual().getUsuarioId();
        Usuario admin = autorizacaoAdmin.validar(usuarioId, autorizacao.getLogin(), autorizacao.getSenha());

        fiado.forEach(c -> {
            c.setStatus("CANCELADO");
            contasRepo.save(c);
        });
        List<ItensVenda> itens = itensRepo.findByVendaId(vendaId);
        for (ItensVenda i : itens) {
            Produto p = i.getProduto();
            BigDecimal custo = p.getPrecoCusto() != null ? p.getPrecoCusto() : BigDecimal.ZERO;
            estoqueService.entrada(p, i.getQuantidade(), custo, "ENTRADA_ESTORNO_VENDA", "ESTORNO-VENDA#" + vendaId, usuarioId);
        }

        List<PagamentoVenda> pagamentos = pagRepo.findByVendaId(vendaId);
        boolean eletronico = pagamentos.stream().anyMatch(p -> p.getTransacaoTerminalId() != null
                || ("PIX".equals(p.getFormaPagamento()) && p.getReferenciaExterna() != null));
        String formas = pagamentos.stream().map(p -> p.getFormaPagamento() + " " + brl(p.getValor()))
                .collect(Collectors.joining(", "));

        venda.setStatus("CANCELADA");
        venda.setObservacao("Cancelada após o fechamento: " + motivo);
        auditoria.registrar("PDV", "ESTORNO_VENDA", "Venda fechada #" + vendaId + " cancelada — total " + brl(venda.getTotal())
                + " (" + (formas.isEmpty() ? "sem pagamento" : formas) + "), " + itens.size() + " item(ns) devolvidos ao estoque"
                + (fiado.isEmpty() ? "" : ", fiado cancelado")
                + (eletronico ? " — ATENÇÃO: cartão/PIX integrado precisa ser estornado na maquininha/banco" : "")
                + " — autorizado por " + admin.getNome() + " (login " + admin.getLogin() + ") — motivo: " + motivo);
        return vendaRepo.save(venda);
    }

    private static String brl(BigDecimal v) {
        return String.format(new java.util.Locale("pt", "BR"), "R$ %,.2f", v == null ? BigDecimal.ZERO : v);
    }
}
