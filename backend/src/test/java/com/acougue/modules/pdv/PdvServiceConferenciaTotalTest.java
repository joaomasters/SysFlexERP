package com.acougue.modules.pdv;

import com.acougue.entity.*;
import com.acougue.exception.ValorDivergenteException;
import com.acougue.modules.balanca.EanBalancaParser;
import com.acougue.modules.estoque.EstoqueService;
import com.acougue.modules.pagamento.TransacaoTerminalService;
import com.acougue.modules.pdv.dto.FecharVendaDTO;
import com.acougue.modules.pdv.dto.PagamentoDTO;
import com.acougue.repository.*;
import com.acougue.security.AutorizacaoAdminService;
import com.acougue.security.auditoria.AuditoriaService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** O total da venda tem de ser a soma dos itens. Caso real: itens 12 + 3 + 3 com total de R$ 15,00. */
@ExtendWith(MockitoExtension.class)
@DisplayName("PdvService — conferência do total com os itens")
class PdvServiceConferenciaTotalTest {

    @Mock VendaRepository            vendaRepo;
    @Mock ItensVendaRepository       itensRepo;
    @Mock PagamentoVendaRepository   pagRepo;
    @Mock ProdutoRepository          produtoRepo;
    @Mock ClienteRepository          clienteRepo;
    @Mock CaixaRepository            caixaRepo;
    @Mock ContasAReceberRepository   contasRepo;
    @Mock UsuarioRepository          usuarioRepo;
    @Mock EstoqueService             estoqueService;
    @Mock EanBalancaParser           eanParser;
    @Mock CaixaService               caixaService;
    @Mock TransacaoTerminalService   transacaoTerminalService;
    @Mock AutorizacaoAdminService    autorizacaoAdminService;
    @Mock AuditoriaService           auditoriaService;

    @InjectMocks PdvService service;

    private Venda venda;

    @BeforeEach
    void setUp() {
        venda = Venda.builder().id(1L).status("ABERTA").desconto(BigDecimal.ZERO).build();
        when(vendaRepo.buscarParaAtualizar(1L)).thenReturn(Optional.of(venda));
        when(itensRepo.findByVendaId(1L)).thenReturn(List.of(item("12.00"), item("3.00"), item("3.00")));
        lenient().when(vendaRepo.save(any())).thenAnswer(i -> i.getArgument(0));
    }

    private ItensVenda item(String total) {
        return ItensVenda.builder().venda(venda).quantidade(BigDecimal.ONE).totalItem(new BigDecimal(total)).build();
    }

    private void totalGravado(String total) {
        venda.setSubtotal(new BigDecimal(total));
        venda.setTotal(new BigDecimal(total));
    }

    private FecharVendaDTO pagar(String valor, String totalConferido) {
        PagamentoDTO pag = new PagamentoDTO();
        pag.setFormaPagamento("DINHEIRO");
        pag.setValor(new BigDecimal(valor));
        FecharVendaDTO dto = new FecharVendaDTO();
        dto.setVendaId(1L);
        dto.setPagamentos(List.of(pag));
        dto.setTotalConferido(totalConferido == null ? null : new BigDecimal(totalConferido));
        return dto;
    }

    private void nadaFoiFechado() {
        assertThat(venda.getStatus()).isEqualTo("ABERTA");
        verify(pagRepo, never()).save(any());
        verifyNoInteractions(estoqueService);
    }

    @Test
    @DisplayName("total gravado diferente dos itens: não finaliza, corrige o total e audita")
    void totalGravadoDivergente() {
        totalGravado("15.00");

        assertThatThrownBy(() -> service.fecharVenda(pagar("20.00", "15.00")))
                .isInstanceOf(ValorDivergenteException.class)
                .hasMessageContaining("R$ 15,00")
                .hasMessageContaining("R$ 18,00");

        nadaFoiFechado();
        assertThat(venda.getTotal()).isEqualByComparingTo("18.00");
        verify(vendaRepo).save(venda);
        verify(auditoriaService).registrar(eq("PDV"), eq("EDITAR"), contains("Divergência"));
    }

    @Test
    @DisplayName("tela com total diferente do servidor: não finaliza (o troco mostrado estaria errado)")
    void totalDaTelaDivergente() {
        totalGravado("18.00");

        assertThatThrownBy(() -> service.fecharVenda(pagar("20.00", "15.00")))
                .isInstanceOf(ValorDivergenteException.class)
                .hasMessageContaining("tela");

        nadaFoiFechado();
    }

    @Test
    @DisplayName("valores conferem: finaliza normalmente")
    void valoresConferem() {
        totalGravado("18.00");

        Venda fechada = service.fecharVenda(pagar("20.00", "18"));

        assertThat(fechada.getStatus()).isEqualTo("FECHADA");
        assertThat(fechada.getTroco()).isEqualByComparingTo("2.00");
    }

    @Test
    @DisplayName("tela antiga, sem o total conferido: finaliza se os itens batem")
    void semTotalConferido() {
        totalGravado("18.00");

        assertThat(service.fecharVenda(pagar("18.00", null)).getStatus()).isEqualTo("FECHADA");
    }

    @Test
    @DisplayName("conferirTotal: corrige a comanda divergente e a mantém aberta")
    void conferirTotalCorrige() {
        totalGravado("15.00");

        Venda conferida = service.conferirTotal(1L);

        assertThat(conferida.getTotal()).isEqualByComparingTo("18.00");
        assertThat(conferida.getSubtotal()).isEqualByComparingTo("18.00");
        assertThat(conferida.getStatus()).isEqualTo("ABERTA");
    }
}
