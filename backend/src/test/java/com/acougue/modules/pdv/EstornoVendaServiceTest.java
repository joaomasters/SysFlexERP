package com.acougue.modules.pdv;

import com.acougue.entity.*;
import com.acougue.exception.BusinessException;
import com.acougue.modules.estoque.EstoqueService;
import com.acougue.modules.pdv.dto.AutorizacaoOperacaoDTO;
import com.acougue.repository.*;
import com.acougue.security.AutorizacaoAdminService;
import com.acougue.security.ContextoUsuario;
import com.acougue.security.UsuarioAutenticado;
import com.acougue.security.auditoria.AuditoriaService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@DisplayName("Cancelar venda já fechada")
class EstornoVendaServiceTest {

    private final VendaRepository vendaRepo = mock(VendaRepository.class);
    private final ItensVendaRepository itensRepo = mock(ItensVendaRepository.class);
    private final PagamentoVendaRepository pagRepo = mock(PagamentoVendaRepository.class);
    private final ContasAReceberRepository contasRepo = mock(ContasAReceberRepository.class);
    private final DocumentoFiscalRepository documentoRepo = mock(DocumentoFiscalRepository.class);
    private final EstoqueService estoque = mock(EstoqueService.class);
    private final AutorizacaoAdminService admin = mock(AutorizacaoAdminService.class);
    private final AuditoriaService auditoria = mock(AuditoriaService.class);
    private final EstornoVendaService service = new EstornoVendaService(vendaRepo, itensRepo, pagRepo, contasRepo,
            documentoRepo, estoque, admin, auditoria);

    private MockedStatic<ContextoUsuario> contexto;
    private Venda venda;
    private final Produto picanha = Produto.builder().id(7L).nome("Picanha").precoCusto(new BigDecimal("60.00")).build();
    private final AutorizacaoOperacaoDTO ok = new AutorizacaoOperacaoDTO(null, "senha", "Venda lançada por engano");

    @BeforeEach
    void setUp() {
        UsuarioAutenticado u = mock(UsuarioAutenticado.class);
        when(u.getUsuarioId()).thenReturn(3L);
        contexto = mockStatic(ContextoUsuario.class);
        contexto.when(ContextoUsuario::atual).thenReturn(u);

        venda = new Venda();
        venda.setId(10L);
        venda.setStatus("FECHADA");
        venda.setTotal(new BigDecimal("40000.00"));
        when(vendaRepo.findById(10L)).thenReturn(Optional.of(venda));
        when(vendaRepo.save(any())).thenAnswer(i -> i.getArgument(0));
        ItensVenda item = new ItensVenda();
        item.setProduto(picanha);
        item.setQuantidade(new BigDecimal("2.500"));
        when(itensRepo.findByVendaId(10L)).thenReturn(List.of(item));
        PagamentoVenda pag = new PagamentoVenda();
        pag.setFormaPagamento("DINHEIRO");
        pag.setValor(new BigDecimal("40000.00"));
        when(pagRepo.findByVendaId(10L)).thenReturn(List.of(pag));
        when(contasRepo.findByVendaId(10L)).thenReturn(List.of());
        when(documentoRepo.findFirstByVendaIdAndModeloAndStatusIn(eq(10L), any(), any())).thenReturn(Optional.empty());
        Usuario adm = new Usuario();
        adm.setNome("Admin");
        adm.setLogin("admin");
        when(admin.validar(eq(3L), any(), eq("senha"))).thenReturn(adm);
    }

    @AfterEach
    void tearDown() {
        contexto.close();
    }

    @Test
    @DisplayName("devolve o estoque, cancela a venda e audita quem autorizou e o motivo")
    void estorna() {
        Venda r = service.estornar(10L, ok);

        assertThat(r.getStatus()).isEqualTo("CANCELADA");
        verify(estoque).entrada(picanha, new BigDecimal("2.500"), new BigDecimal("60.00"),
                "ENTRADA_ESTORNO_VENDA", "ESTORNO-VENDA#10", 3L);
        verify(auditoria).registrar(eq("PDV"), eq("ESTORNO_VENDA"),
                argThat(d -> d.contains("#10") && d.contains("Admin") && d.contains("Venda lançada por engano")));
    }

    @Test
    @DisplayName("fiado em aberto é cancelado junto")
    void cancelaFiado() {
        ContasAReceber c = new ContasAReceber();
        c.setStatus("ABERTO");
        c.setValorPago(BigDecimal.ZERO);
        when(contasRepo.findByVendaId(10L)).thenReturn(List.of(c));

        service.estornar(10L, ok);

        assertThat(c.getStatus()).isEqualTo("CANCELADO");
    }

    @Test
    @DisplayName("não cancela: NFC-e autorizada, fiado já pago, motivo curto, venda aberta; nada muda")
    void bloqueios() {
        DocumentoFiscal nota = DocumentoFiscal.builder().serie((short) 4).numero(5).status("AUTORIZADA").build();
        when(documentoRepo.findFirstByVendaIdAndModeloAndStatusIn(eq(10L), any(), any())).thenReturn(Optional.of(nota));
        assertThatThrownBy(() -> service.estornar(10L, ok)).isInstanceOf(BusinessException.class).hasMessageContaining("SEFAZ");
        when(documentoRepo.findFirstByVendaIdAndModeloAndStatusIn(eq(10L), any(), any())).thenReturn(Optional.empty());

        ContasAReceber pago = new ContasAReceber();
        pago.setStatus("PARCIAL");
        pago.setValorPago(BigDecimal.TEN);
        when(contasRepo.findByVendaId(10L)).thenReturn(List.of(pago));
        assertThatThrownBy(() -> service.estornar(10L, ok)).hasMessageContaining("fiado");
        when(contasRepo.findByVendaId(10L)).thenReturn(List.of());

        assertThatThrownBy(() -> service.estornar(10L, new AutorizacaoOperacaoDTO(null, "senha", "erro")))
                .hasMessageContaining("motivo");

        venda.setStatus("ABERTA");
        assertThatThrownBy(() -> service.estornar(10L, ok)).hasMessageContaining("aberta");

        verify(estoque, never()).entrada(any(), any(), any(), any(), any(), any());
        verify(admin, never()).validar(any(), any(), any());
        assertThat(venda.getStatus()).isEqualTo("ABERTA");
    }
}
