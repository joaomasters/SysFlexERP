package com.acougue.modules.pdv;

import com.acougue.entity.*;
import com.acougue.exception.BusinessException;
import com.acougue.exception.LimiteCreditoExcedidoException;
import com.acougue.exception.ValorDivergenteException;
import com.acougue.modules.balanca.EanBalancaParser;
import com.acougue.modules.balanca.dto.EanParseResult;
import com.acougue.modules.estoque.EstoqueService;
import com.acougue.modules.pagamento.TransacaoTerminalService;
import com.acougue.modules.pdv.dto.*;
import com.acougue.repository.*;
import com.acougue.security.AutorizacaoAdminService;
import com.acougue.security.auditoria.AuditoriaService;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.hibernate.Hibernate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class PdvService {

    /** Formas em que o cliente pode entregar mais que o devido e receber troco em dinheiro. */
    private static final java.util.Set<String> FORMAS_COM_TROCO = java.util.Set.of("DINHEIRO", "CHEQUE");


    private final VendaRepository          vendaRepo;
    private final ItensVendaRepository     itensRepo;
    private final PagamentoVendaRepository pagRepo;
    private final ProdutoRepository        produtoRepo;
    private final ClienteRepository        clienteRepo;
    private final CaixaRepository          caixaRepo;
    private final ContasAReceberRepository contasRepo;
    private final UsuarioRepository        usuarioRepo;
    private final EstoqueService estoqueService;
    private final EanBalancaParser         eanParser;
    private final CaixaService             caixaService;
    private final TransacaoTerminalService transacaoTerminalService;
    private final PixService               pixService;
    private final AutorizacaoAdminService  autorizacaoAdminService;
    private final AuditoriaService         auditoriaService;

    // ── Caixa ──────────────────────────────────────────────────

    @Transactional
    public Caixa abrirCaixa(Long operadorId, BigDecimal valorAbertura, ContagemCedulasDTO contagem) {
        if (valorAbertura == null || valorAbertura.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException("Valor de abertura não pode ser negativo.");
        }
        caixaRepo.findFirstByOperadorIdAndStatus(operadorId, "ABERTO")
                .ifPresent(c -> { throw new BusinessException("Operador já possui caixa aberto."); });
        Caixa caixa = caixaRepo.save(Caixa.builder()
                .operadorId(operadorId)
                .valorAbertura(valorAbertura)
                .status("ABERTO")
                .build());
        String cedulas = caixaService.registrarContagem(caixa.getId(), CaixaCedula.ABERTURA, valorAbertura, contagem);
        auditoriaService.registrar("PDV", "CRIAR", "Abertura de caixa #" + caixa.getId() + " — valor inicial "
                + brl(valorAbertura) + (cedulas != null ? " (" + cedulas + ")" : " (sem discriminar cédulas)"));
        return caixa;
    }

    @Transactional
    public Caixa fecharCaixa(Long caixaId, BigDecimal valorInformado, ContagemCedulasDTO contagem) {
        if (valorInformado == null || valorInformado.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException("Valor informado não pode ser negativo.");
        }

        Caixa caixa = caixaRepo.findById(caixaId)
                .orElseThrow(() -> new EntityNotFoundException("Caixa não encontrado: " + caixaId));
        if (!"ABERTO".equals(caixa.getStatus())) {
            throw new BusinessException("Caixa já está fechado.");
        }

        // Sem essa trava, uma comanda em andamento (ainda ABERTA) some do
        // sistema pra sempre: ao fechar o caixa, nada mais aponta pra ela —
        // a tela de PDV só lista comandas do caixa ABERTO do operador atual.
        List<Venda> abertas = vendaRepo.findByCaixaIdAndStatus(caixaId, "ABERTA");
        if (!abertas.isEmpty()) {
            throw new BusinessException(String.format(
                    "Existe(m) %d comanda(s) em aberto nesse caixa. Finalize ou cancele antes de fechar.",
                    abertas.size()));
        }

        // Registra, no momento do fechamento, o saldo que o sistema esperava
        // encontrar — sem isso valorCalculado ficava sempre nulo e não dava
        // pra auditar depois se sobrou/faltou dinheiro na gaveta.
        BigDecimal saldoEsperado = caixaService.calcularFechamento(caixaId).getSaldoEsperado();

        caixa.setValorFechamentoInformado(valorInformado);
        caixa.setValorCalculado(saldoEsperado);
        caixa.setDataFechamento(LocalDateTime.now());
        caixa.setStatus("FECHADO");
        Caixa salvo = caixaRepo.save(caixa);

        String cedulas = caixaService.registrarContagem(caixaId, CaixaCedula.FECHAMENTO, valorInformado, contagem);
        BigDecimal diferenca = valorInformado.subtract(saldoEsperado);
        String conferencia = diferenca.signum() == 0 ? "confere com o esperado"
                : (diferenca.signum() > 0 ? "sobra de " : "falta de ") + brl(diferenca.abs());
        auditoriaService.registrar("PDV", "EDITAR", "Fechamento de caixa #" + caixaId + " — contado " + brl(valorInformado)
                + ", esperado " + brl(saldoEsperado) + " (" + conferencia + ")"
                + (cedulas != null ? " — cédulas: " + cedulas : " — sem discriminar cédulas"));
        return salvo;
    }

    // ── Venda ──────────────────────────────────────────────────

    @Transactional
    public Venda abrirVenda(AbrirVendaDTO dto) {
        Caixa caixa = caixaRepo.findById(dto.getCaixaId())
                .orElseThrow(() -> new EntityNotFoundException("Caixa não encontrado: " + dto.getCaixaId()));
        if (!"ABERTO".equals(caixa.getStatus())) {
            throw new BusinessException("Caixa está fechado. Abra um caixa antes de vender.");
        }
        Cliente cliente = dto.getClienteId() != null
                ? clienteRepo.findById(dto.getClienteId()).orElse(null)
                : null;

        Venda venda = Venda.builder()
                .tipoVenda("PDV")
                .status("ABERTA")
                .caixa(caixa)
                .cliente(cliente)
                .operadorId(dto.getOperadorId())
                .subtotal(BigDecimal.ZERO)
                .desconto(BigDecimal.ZERO)
                .total(BigDecimal.ZERO)
                .troco(BigDecimal.ZERO)
                .build();
        return vendaRepo.save(venda);
    }

    /**
     * Decodifica o barcode e retorna ItemVendaDTO pronto para adicionar ao cupom.
     */
    public ItemVendaDTO processarBarcode(String ean13) {
        if (ean13.startsWith("2") && ean13.length() == 13) {
            return processarEanBalanca(ean13);
        }
        return processarEanPadrao(ean13);
    }

    @Transactional
    public Venda adicionarItem(Long vendaId, ItemVendaDTO dto) {
        Venda venda = travarVendaAberta(vendaId);
        Produto produto = produtoRepo.findById(dto.getProdutoId())
                .orElseThrow(() -> new EntityNotFoundException("Produto não encontrado: " + dto.getProdutoId()));

        // Valor e quantidade sempre calculados aqui: antes o total vinha da tela, e uma requisição
        // alterada vendia o produto por qualquer preço. Etiqueta de balança: relida no servidor.
        BigDecimal quantidade = dto.getQuantidade();
        BigDecimal total;
        if (ehEtiquetaBalanca(dto.getEan13Lido())) {
            ItemVendaDTO lido = processarEanBalanca(dto.getEan13Lido());
            if (!produto.getId().equals(lido.getProdutoId())) {
                throw new BusinessException("A etiqueta da balança é de outro produto.");
            }
            quantidade = lido.getQuantidade();
            total = lido.getTotalItem();
        } else {
            validarQuantidade(produto, quantidade);
            total = quantidade.multiply(produto.getPrecoVenda()).setScale(2, RoundingMode.HALF_UP);
        }

        ItensVenda item = ItensVenda.builder()
                .venda(venda)
                .produto(produto)
                .ean13Lido(dto.getEan13Lido())
                .quantidade(quantidade)
                .precoUnitario(produto.getPrecoVenda())
                .descontoItem(BigDecimal.ZERO)
                .totalItem(total)
                .custoItem(produto.getPrecoCusto())
                .tipoEntrada(dto.getTipoEntrada())
                .build();
        itensRepo.save(item);
        auditoriaService.registrar("PDV", "CRIAR", "Item incluído — Venda #" + venda.getId() + ": " + descreverItem(item));

        recalcularTotais(venda);
        return vendaRepo.save(venda);
    }

    /**
     * Exclui um item da comanda. Só com a credencial de um administrador (login + senha): quem
     * autorizou e o item removido (produto, quantidade e valor) ficam na auditoria, já que o item
     * deixa de existir na venda.
     */
    @Transactional
    public Venda removerItem(Long vendaId, Long itemId, AutorizacaoOperacaoDTO autorizacao) {
        Venda venda = travarVendaAberta(vendaId);
        // Só itens desta comanda (antes apagava pelo id qualquer item, até de outra venda)
        ItensVenda item = itemDaVenda(vendaId, itemId);
        Usuario administrador = autorizarAdministrador(venda, autorizacao);

        auditoriaService.registrar("PDV", "EXCLUIR", "Item excluído — Venda #" + venda.getId() + ": " + descreverItem(item)
                + " — autorizado por " + administrador.getNome() + " (login " + administrador.getLogin() + ")"
                + motivoParaAuditoria(autorizacao));
        itensRepo.delete(item);
        recalcularTotais(venda);
        return vendaRepo.save(venda);
    }

    /**
     * Troca a quantidade de um item da comanda (ex.: 1 → 2 unidades do mesmo produto).
     * O peso de etiqueta de balança não muda aqui: vem da etiqueta. Um desconto já dado continua,
     * desde que fique menor que o novo valor do item.
     */
    @Transactional
    public Venda alterarQuantidadeItem(Long vendaId, Long itemId, BigDecimal quantidade) {
        Venda venda = travarVendaAberta(vendaId);
        ItensVenda item = itemDaVenda(vendaId, itemId);
        if (ehEtiquetaBalanca(item.getEan13Lido())) {
            throw new BusinessException("O peso vem da etiqueta da balança. Para mudar, exclua o item e bipe outra etiqueta.");
        }
        validarQuantidade(item.getProduto(), quantidade);

        BigDecimal desconto = item.getDescontoItem() == null ? BigDecimal.ZERO : item.getDescontoItem();
        BigDecimal valorCheio = quantidade.multiply(item.getPrecoUnitario()).setScale(2, RoundingMode.HALF_UP);
        if (desconto.compareTo(valorCheio) >= 0) {
            throw new BusinessException(String.format(
                    "O desconto do item (R$ %.2f) ficaria maior que o novo valor. Tire o desconto antes.", desconto));
        }
        BigDecimal quantidadeAnterior = item.getQuantidade();
        item.setQuantidade(quantidade);
        item.setTotalItem(valorCheio.subtract(desconto));
        itensRepo.save(item);
        auditoriaService.registrar("PDV", "EDITAR", "Quantidade alterada — Venda #" + vendaId + ": "
                + item.getProduto().getNome() + " de " + qtd(quantidadeAnterior) + " para " + qtd(quantidade)
                + " (" + brl(item.getTotalItem()) + ")");

        recalcularTotais(venda);
        return vendaRepo.save(venda);
    }

    private ItensVenda itemDaVenda(Long vendaId, Long itemId) {
        return itensRepo.findById(itemId)
                .filter(i -> i.getVenda().getId().equals(vendaId))
                .orElseThrow(() -> new EntityNotFoundException("Item não encontrado nesta venda: " + itemId));
    }

    private static boolean ehEtiquetaBalanca(String ean13) {
        return ean13 != null && ean13.length() == 13 && ean13.startsWith("2");
    }

    /** Maior que zero, até 3 casas; produto em unidade (UN/CX) só aceita número inteiro. */
    private static void validarQuantidade(Produto produto, BigDecimal quantidade) {
        if (quantidade == null || quantidade.signum() <= 0) {
            throw new BusinessException("A quantidade deve ser maior que zero.");
        }
        if (quantidade.compareTo(new BigDecimal("9999")) > 0 || quantidade.stripTrailingZeros().scale() > 3) {
            throw new BusinessException("Quantidade inválida.");
        }
        String unidade = produto.getUnidadeMedida();
        if (("UN".equals(unidade) || "CX".equals(unidade)) && quantidade.stripTrailingZeros().scale() > 0) {
            throw new BusinessException("Este produto é vendido por unidade: use um número inteiro.");
        }
    }

    /**
     * Define o desconto (em reais) de um item da comanda, substituindo o anterior: zero remove.
     * O desconto reduz o total do item, então entra sozinho no subtotal, na comissão e nos
     * relatórios, que somam total_item.
     */
    @Transactional
    public Venda aplicarDescontoItem(Long vendaId, Long itemId, BigDecimal valor) {
        Venda venda = travarVendaAberta(vendaId);
        ItensVenda item = itensRepo.findById(itemId)
                .filter(i -> i.getVenda().getId().equals(vendaId))
                .orElseThrow(() -> new EntityNotFoundException("Item não encontrado nesta venda: " + itemId));

        BigDecimal anterior = item.getDescontoItem() == null ? BigDecimal.ZERO : item.getDescontoItem();
        BigDecimal valorCheio = item.getTotalItem().add(anterior);
        BigDecimal desconto = valor.setScale(2, RoundingMode.HALF_UP);

        if (desconto.signum() < 0) {
            throw new BusinessException("O desconto não pode ser negativo.");
        }
        if (desconto.compareTo(valorCheio) >= 0) {
            throw new BusinessException(String.format(
                    "O desconto deve ser menor que o valor do item (R$ %.2f).", valorCheio));
        }

        item.setDescontoItem(desconto);
        item.setTotalItem(valorCheio.subtract(desconto));
        itensRepo.save(item);

        recalcularTotais(venda);
        auditoriaService.registrar("PDV", "EDITAR", String.format(
                "Desconto no item — Venda #%d, %s: de R$ %.2f para R$ %.2f (valor do item R$ %.2f)",
                venda.getId(), item.getProduto().getNome(), anterior, desconto, valorCheio));
        return vendaRepo.save(venda);
    }

    /**
     * Refaz a conta da comanda aberta a partir dos itens. O PDV chama quando o total da tela não bate
     * com a soma dos itens, antes de abrir o pagamento. Sem divergência, só devolve a comanda.
     */
    @Transactional
    public Venda conferirTotal(Long vendaId) {
        Venda venda = travarVendaAberta(vendaId);
        corrigirTotalDivergente(venda);
        return venda;
    }

    // noRollbackFor: a venda não é finalizada, mas a correção do total e a auditoria dela ficam gravadas.
    // Nada mais foi gravado até ali: a conferência é o primeiro passo do fechamento.
    @Transactional(noRollbackFor = ValorDivergenteException.class)
    public Venda fecharVenda(FecharVendaDTO dto) {
        Venda venda = travarVendaAberta(dto.getVendaId());
        conferirValores(venda, dto.getTotalConferido());
        transferirComandaFisicaParaCaixaQueRecebe(venda, dto.getOperadorRecebimentoId());

        BigDecimal totalPago = dto.getPagamentos().stream()
                .map(PagamentoDTO::getValor)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        if (totalPago.compareTo(venda.getTotal()) < 0) {
            throw new BusinessException(String.format(
                    "Pagamento insuficiente. Venda: R$ %.2f | Pago: R$ %.2f",
                    venda.getTotal(), totalPago));
        }

        // Pagamento dividido (débito + crédito + voucher + dinheiro...): só dinheiro e cheque dão troco.
        // Cartão, voucher, PIX e fiado acima do total virariam troco tirado da gaveta.
        BigDecimal semTroco = dto.getPagamentos().stream()
                .filter(p -> !FORMAS_COM_TROCO.contains(p.getFormaPagamento()))
                .map(PagamentoDTO::getValor)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (semTroco.compareTo(venda.getTotal()) > 0) {
            throw new BusinessException(String.format(
                    "Cartão, voucher, PIX e fiado não dão troco: somam R$ %.2f numa venda de R$ %.2f. "
                            + "Ajuste o valor do último pagamento.", semTroco, venda.getTotal()));
        }

        // Fiado acima do limite de crédito do cliente: confere ANTES de gravar qualquer coisa
        // (pagamento, conta a receber, baixa de estoque). Sem autorização de administrador, aborta.
        BigDecimal valorFiado = dto.getPagamentos().stream()
                .filter(p -> "FIADO".equals(p.getFormaPagamento()))
                .map(PagamentoDTO::getValor)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (valorFiado.signum() > 0) {
            conferirLimiteCredito(venda, valorFiado, dto.getAutorizacaoLimite());
        }

        java.util.Set<String> pixUsados = new java.util.HashSet<>();
        for (PagamentoDTO pag : dto.getPagamentos()) {
            PagamentoVenda pagVenda = PagamentoVenda.builder()
                    .venda(venda)
                    .formaPagamento(pag.getFormaPagamento())
                    .valor(pag.getValor())
                    .nsu(pag.getNsu())
                    .autorizacao(pag.getAutorizacao())
                    .parcelas(pag.getParcelas())
                    .bandeira(pag.getBandeira())
                    .referenciaExterna(pag.getReferenciaExterna())
                    .chequeBanco(pag.getChequeBanco())
                    .chequeNumero(pag.getChequeNumero())
                    .chequeTitular(pag.getChequeTitular())
                    .build();

            // Cartão de maquininha integrada: o comprovante vem da transação
            // aprovada, nunca do que a tela mandou.
            if (pag.getTransacaoTerminalId() != null) {
                TransacaoTerminal t = transacaoTerminalService.validarParaPagamento(
                        pag.getTransacaoTerminalId(), venda.getId(), pag.getFormaPagamento(), pag.getValor());
                pagVenda.setTransacaoTerminalId(t.getId());
                pagVenda.setNsu(t.getNsu());
                pagVenda.setAutorizacao(t.getAutorizacao());
                pagVenda.setBandeira(t.getBandeira());
                pagVenda.setParcelas(t.getParcelas());
                pagVenda.setProvedor(t.getProvedor().name());
            } else if ("PIX".equals(pag.getFormaPagamento())) {
                // PIX do QR na tela (Mercado Pago): a cobrança tem de ser desta venda, paga e do mesmo valor
                if (!pixUsados.add(String.valueOf(pag.getReferenciaExterna()))) {
                    throw new BusinessException("O mesmo PIX foi lançado duas vezes nesta venda.");
                }
                pixService.validarParaPagamento(pag.getReferenciaExterna(), venda.getId(), pag.getValor());
            }
            pagRepo.save(pagVenda);

            if ("FIADO".equals(pag.getFormaPagamento())) {
                lancarContaAReceber(venda, pag.getValor());
            }
        }

        // Baixar estoque de cada item vendido
        List<ItensVenda> itens = itensRepo.findByVendaId(venda.getId());
        for (ItensVenda item : itens) {
            estoqueService.saida(item.getProduto(), item.getQuantidade(),
                    "SAIDA_VENDA", "VENDA#" + venda.getId(), venda.getOperadorId());
        }

        BigDecimal troco = totalPago.subtract(venda.getTotal()).max(BigDecimal.ZERO);
        venda.setTroco(troco);
        venda.setStatus("FECHADA");
        registrarComissao(venda);

        return vendaRepo.save(venda);
    }

    /**
     * Comanda com cartão físico pode ser aberta num caixa (balcão) e paga em outro: o cartão é lido no
     * caixa que recebe. O dinheiro entra na gaveta de quem recebeu, então a venda passa para o caixa
     * aberto dele — senão entraria no fechamento do caixa errado. Comanda sem cartão não muda: no fluxo
     * de sempre ela só é paga no próprio caixa. O vendedor (operadorId, comissão) continua o mesmo.
     */
    private void transferirComandaFisicaParaCaixaQueRecebe(Venda venda, Long operadorRecebimentoId) {
        if (venda.getComandaFisicaId() == null || operadorRecebimentoId == null) {
            return;
        }
        caixaRepo.findFirstByOperadorIdAndStatus(operadorRecebimentoId, "ABERTO")
                .filter(caixa -> venda.getCaixa() == null || !caixa.getId().equals(venda.getCaixa().getId()))
                .ifPresent(caixa -> {
                    Long origem = venda.getCaixa() == null ? null : venda.getCaixa().getId();
                    venda.setCaixa(caixa);
                    auditoriaService.registrar("PDV", "EDITAR", "Comanda #" + venda.getId() + " (cartão "
                            + venda.getComandaFisicaCodigo() + ") recebida no caixa #" + caixa.getId()
                            + (origem != null ? ", aberta no caixa #" + origem : ""));
                });
    }

    /**
     * Cancela a comanda. Só com a credencial de um administrador (login + senha). Os itens que
     * estavam na venda ficam registrados na auditoria, junto de quem autorizou e do motivo.
     */
    @Transactional
    public Venda cancelarVenda(Long vendaId, AutorizacaoOperacaoDTO autorizacao) {
        Venda venda = travarVendaAberta(vendaId);
        Usuario administrador = autorizarAdministrador(venda, autorizacao);

        String itens = venda.getItens().isEmpty() ? "sem itens"
                : venda.getItens().stream().map(this::descreverItem).collect(java.util.stream.Collectors.joining("; "));
        auditoriaService.registrar("PDV", "EXCLUIR", "Venda #" + venda.getId() + " cancelada — total "
                + brl(venda.getTotal()) + " — itens: " + itens
                + " — autorizado por " + administrador.getNome() + " (login " + administrador.getLogin() + ")"
                + motivoParaAuditoria(autorizacao));

        venda.setStatus("CANCELADA");
        if (autorizacao.getMotivo() != null && !autorizacao.getMotivo().isBlank()) {
            venda.setObservacao("Cancelada: " + autorizacao.getMotivo().trim());
        }
        return vendaRepo.save(venda);
    }

    /** Confere login e senha de um administrador; quem pede a autorização é o operador da venda. */
    private Usuario autorizarAdministrador(Venda venda, AutorizacaoOperacaoDTO autorizacao) {
        return autorizacaoAdminService.validar(venda.getOperadorId(), autorizacao.getLogin(), autorizacao.getSenha());
    }

    private static String motivoParaAuditoria(AutorizacaoOperacaoDTO autorizacao) {
        String m = autorizacao.getMotivo();
        return (m == null || m.isBlank()) ? "" : " — motivo: " + m.trim();
    }

    private static String brl(BigDecimal v) {
        return LimiteCreditoExcedidoException.brl(v == null ? BigDecimal.ZERO : v);
    }

    /** 1,500 → "1,5"; 2,0000 → "2" (sem zeros à direita). */
    private static String qtd(BigDecimal q) {
        return q.stripTrailingZeros().toPlainString().replace('.', ',');
    }

    /** "Contrafilé — 1,5 KG × R$ 40,00 = R$ 60,00" */
    private String descreverItem(ItensVenda i) {
        return i.getProduto().getNome() + " — " + qtd(i.getQuantidade()) + " " + i.getProduto().getUnidadeMedida()
                + " × " + brl(i.getPrecoUnitario()) + " = " + brl(i.getTotalItem());
    }

    /**
     * Lista todas as comandas (vendas com status ABERTA) de um caixa —
     * usado pela tela de PDV para mostrar as comandas abertas simultaneamente
     * e permitir alternar entre elas.
     */
    public List<Venda> listarVendasAbertas(Long caixaId) {
        return vendaRepo.findByCaixaIdAndStatus(caixaId, "ABERTA");
    }

    /**
     * Busca uma comanda específica em aberto — usado quando o operador clica
     * numa comanda da lista para retomar/continuar aquela venda.
     */
    public Venda buscarComanda(Long vendaId) {
        return buscarVendaAberta(vendaId);
    }

    // ── Privados ───────────────────────────────────────────────

    private ItemVendaDTO processarEanBalanca(String ean13) {
        // Layout: 2 + PLU(6) + valor(5) + DV. Compatibilidade: produtos cadastrados antes com
        // o PLU lido em 5 dígitos (ex.: 80 em vez de 800) continuam sendo encontrados.
        int codigoBalanca = Integer.parseInt(ean13.substring(1, 7));
        int codigoLegado  = Integer.parseInt(ean13.substring(1, 6));
        Produto produto = produtoRepo.findByCodigoBalanca(codigoBalanca)
                .or(() -> produtoRepo.findByCodigoBalanca(codigoLegado))
                .orElseThrow(() -> new EntityNotFoundException("Produto não cadastrado para PLU: " + codigoBalanca));

        EanParseResult result = eanParser.parse(ean13, produto.getPrecoVenda());

        BigDecimal total = result.getValorTotal() != null
                ? result.getValorTotal()
                : result.getPesoKg().multiply(produto.getPrecoVenda()).setScale(2, RoundingMode.HALF_UP);

        return ItemVendaDTO.builder()
                .produtoId(produto.getId())
                .nomeProduto(produto.getNome())
                .unidadeMedida(produto.getUnidadeMedida())
                .quantidade(result.getPesoKg())
                .precoUnitario(produto.getPrecoVenda())
                .totalItem(total)
                .tipoEntrada("BARCODE")
                .ean13Lido(ean13)
                .build();
    }

    private ItemVendaDTO processarEanPadrao(String ean13) {
        Produto produto = produtoRepo.findByEan13(ean13)
                .orElseThrow(() -> new EntityNotFoundException("Produto não encontrado: " + ean13));

        return ItemVendaDTO.builder()
                .produtoId(produto.getId())
                .nomeProduto(produto.getNome())
                .unidadeMedida(produto.getUnidadeMedida())
                .quantidade(BigDecimal.ONE)
                .precoUnitario(produto.getPrecoVenda())
                .totalItem(produto.getPrecoVenda())
                .tipoEntrada("BARCODE")
                .ean13Lido(ean13)
                .build();
    }

    /** Soma os itens gravados e atualiza subtotal e total. Exige a venda travada (travarVendaAberta). */
    private void recalcularTotais(Venda venda) {
        BigDecimal subtotal = itensRepo.findByVendaId(venda.getId()).stream()
                .map(ItensVenda::getTotalItem)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal desconto = venda.getDesconto() == null ? BigDecimal.ZERO : venda.getDesconto();
        venda.setSubtotal(subtotal);
        venda.setTotal(subtotal.subtract(desconto).setScale(2, RoundingMode.HALF_UP));
        // Carrega a lista ainda com a trava. Se ficasse para a montagem da resposta (depois do commit),
        // ela poderia trazer um item lançado em seguida por outra requisição, com o total antigo.
        Hibernate.initialize(venda.getItens());
    }

    /** Refaz a conta; se o total gravado estava errado, grava o certo e registra na auditoria. */
    private boolean corrigirTotalDivergente(Venda venda) {
        BigDecimal gravado = venda.getTotal();
        recalcularTotais(venda);
        if (gravado != null && gravado.compareTo(venda.getTotal()) == 0) {
            return false;
        }
        auditoriaService.registrar("PDV", "EDITAR", "Divergência de valores corrigida — Venda #" + venda.getId()
                + ": total estava " + brl(gravado) + ", soma dos itens " + brl(venda.getTotal()));
        vendaRepo.save(venda);
        return true;
    }

    /** Trava de segurança do fechamento: itens, total gravado e total visto pelo operador têm de bater. */
    private void conferirValores(Venda venda, BigDecimal totalConferido) {
        BigDecimal gravado = venda.getTotal();
        if (corrigirTotalDivergente(venda)) {
            throw new ValorDivergenteException("Venda não finalizada: o total estava " + brl(gravado)
                    + ", mas os itens somam " + brl(venda.getTotal())
                    + ". O valor foi corrigido, confira a comanda e o pagamento.");
        }
        if (totalConferido != null && totalConferido.compareTo(venda.getTotal()) != 0) {
            throw new ValorDivergenteException("Venda não finalizada: a tela mostrava " + brl(totalConferido)
                    + ", mas a comanda está em " + brl(venda.getTotal())
                    + ". Confira os itens e o pagamento.");
        }
    }

    /**
     * Grava na venda o percentual de comissão vigente do operador e o valor
     * calculado sobre o total (já com desconto). Snapshot: mudar o percentual
     * do funcionário depois não altera vendas já fechadas.
     */
    private void registrarComissao(Venda venda) {
        BigDecimal percentual = venda.getOperadorId() == null ? BigDecimal.ZERO
                : usuarioRepo.findById(venda.getOperadorId())
                .map(Usuario::getPercentualComissao)
                .orElse(BigDecimal.ZERO);
        venda.setPercentualComissao(percentual);
        venda.setValorComissao(venda.getTotal().multiply(percentual)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP));
    }

    /**
     * Trava de limite de crédito do fiado. O saldo em aberto do cliente (contas ABERTO/PARCIAL)
     * mais o fiado desta venda não pode passar do limite cadastrado — a não ser que um
     * administrador autorize, informando a própria credencial.
     *
     * Limite zerado/ausente = cliente sem limite cadastrado: não há valor a ultrapassar, então não
     * trava (é o caso dos clientes antigos, cadastrados antes da regra).
     *
     * O cliente é carregado com lock de escrita: duas vendas fiado simultâneas do mesmo cliente
     * esperam uma pela outra, em vez de ambas lerem o mesmo saldo e ambas passarem do limite.
     */
    private void conferirLimiteCredito(Venda venda, BigDecimal valorFiado, AutorizacaoLimiteDTO autorizacao) {
        if (venda.getCliente() == null) {
            throw new BusinessException("Pagamento FIADO exige cliente identificado na venda.");
        }
        Cliente cliente = clienteRepo.buscarParaAtualizar(venda.getCliente().getId())
                .orElseThrow(() -> new EntityNotFoundException("Cliente não encontrado: " + venda.getCliente().getId()));

        BigDecimal limite = cliente.getLimiteCredito() == null ? BigDecimal.ZERO : cliente.getLimiteCredito();
        if (limite.signum() <= 0) {
            return;
        }

        BigDecimal saldoAtual = contasRepo.saldoAberto(cliente.getId());
        BigDecimal saldoAposVenda = saldoAtual.add(valorFiado);
        if (saldoAposVenda.compareTo(limite) <= 0) {
            return;
        }
        BigDecimal excedente = saldoAposVenda.subtract(limite);

        if (autorizacao == null) {
            throw new LimiteCreditoExcedidoException(cliente.getNome(), limite, saldoAtual, valorFiado, excedente);
        }

        Usuario administrador = autorizacaoAdminService.validar(
                venda.getOperadorId(), autorizacao.getLogin(), autorizacao.getSenha());

        auditoriaService.registrar("PDV", "CRIAR", String.format(
                "Fiado acima do limite autorizado por %s (login %s) — Venda #%d, cliente %s: limite %s, "
                        + "saldo anterior %s, fiado desta venda %s, excedente %s",
                administrador.getNome(), administrador.getLogin(), venda.getId(), cliente.getNome(),
                LimiteCreditoExcedidoException.brl(limite), LimiteCreditoExcedidoException.brl(saldoAtual),
                LimiteCreditoExcedidoException.brl(valorFiado), LimiteCreditoExcedidoException.brl(excedente)));
    }

    private void lancarContaAReceber(Venda venda, BigDecimal valor) {
        if (venda.getCliente() == null) {
            throw new BusinessException("Pagamento FIADO exige cliente identificado na venda.");
        }
        ContasAReceber conta = ContasAReceber.builder()
                .cliente(venda.getCliente())
                .venda(venda)
                .descricao("Fiado — Venda #" + venda.getId())
                .valor(valor)
                .status("ABERTO")
                .build();
        contasRepo.save(conta);
    }

    /**
     * Venda aberta com lock de escrita, para toda operação que muda itens, total ou situação. Sem a
     * trava, dois itens lançados quase juntos (leitor rápido, internet lenta, dois caixas) não viam um
     * ao outro na soma, e o segundo gravava o total sem o primeiro.
     */
    private Venda travarVendaAberta(Long id) {
        return vendaRepo.buscarParaAtualizar(id)
                .filter(v -> "ABERTA".equals(v.getStatus()))
                .orElseThrow(() -> new EntityNotFoundException("Venda não encontrada ou já encerrada: " + id));
    }

    /** Só para leitura; para alterar a venda, use travarVendaAberta. */
    private Venda buscarVendaAberta(Long id) {
        return vendaRepo.findById(id)
                .filter(v -> "ABERTA".equals(v.getStatus()))
                .orElseThrow(() -> new EntityNotFoundException("Venda não encontrada ou já encerrada: " + id));
    }
}