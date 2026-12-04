package com.acougue.modules.pdv.comandafisica;

import com.acougue.entity.ComandaFisica;
import com.acougue.entity.ComandaFisicaLote;
import com.acougue.entity.Venda;
import com.acougue.exception.BusinessException;
import com.acougue.repository.ComandaFisicaLoteRepository;
import com.acougue.repository.ComandaFisicaRepository;
import com.acougue.repository.VendaRepository;
import com.acougue.security.auditoria.AuditoriaService;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("ComandaFisicaService — cartões de comanda com código de barras")
class ComandaFisicaServiceTest {

    @Mock ComandaFisicaRepository     comandaRepo;
    @Mock ComandaFisicaLoteRepository loteRepo;
    @Mock VendaRepository             vendaRepo;
    @Mock AuditoriaService            auditoriaService;

    @InjectMocks ComandaFisicaService service;

    private final ComandaFisica cartao42 = ComandaFisica.builder().id(42L).loteId(1L).ativa(true).build();

    private Venda vendaAberta(Long id) {
        Venda v = Venda.builder().id(id).status("ABERTA").build();
        lenient().when(vendaRepo.buscarParaAtualizar(id)).thenReturn(Optional.of(v));
        return v;
    }

    // ── Código ─────────────────────────────────────────────────

    @Test
    @DisplayName("código: CMD + 6 dígitos, lido em maiúsculas ou minúsculas")
    void codigo() {
        assertThat(ComandaFisica.codigoDe(42L)).isEqualTo("CMD000042");
        assertThat(ComandaFisica.codigoDe(1234567L)).isEqualTo("CMD1234567");
        assertThat(ComandaFisica.idDoCodigo("CMD000042")).contains(42L);
        assertThat(ComandaFisica.idDoCodigo(" cmd000042 ")).contains(42L);
        assertThat(ComandaFisica.idDoCodigo("7891234567895")).isEmpty(); // EAN de produto
        assertThat(ComandaFisica.idDoCodigo("CMD000000")).isEmpty();
        assertThat(ComandaFisica.idDoCodigo("CMDABC")).isEmpty();
        assertThat(ComandaFisica.idDoCodigo(null)).isEmpty();
    }

    // ── Lote ───────────────────────────────────────────────────

    @Test
    @DisplayName("gerarLote: cria a quantidade pedida e devolve a faixa de códigos")
    void gerarLote() {
        when(loteRepo.save(any())).thenAnswer(i -> { ComandaFisicaLote l = i.getArgument(0); l.setId(7L); return l; });
        when(comandaRepo.saveAll(anyList())).thenAnswer(i -> {
            List<ComandaFisica> lista = new ArrayList<>(i.getArgument(0));
            for (int k = 0; k < lista.size(); k++) lista.get(k).setId(101L + k);
            return lista;
        });

        LoteComandaDTO lote = service.gerarLote(new GerarLoteDTO(3, " Balcão "), 5L);

        assertThat(lote.getId()).isEqualTo(7L);
        assertThat(lote.getQuantidade()).isEqualTo(3);
        assertThat(lote.getDescricao()).isEqualTo("Balcão");
        assertThat(lote.getPrimeiroCodigo()).isEqualTo("CMD000101");
        assertThat(lote.getUltimoCodigo()).isEqualTo("CMD000103");
        verify(auditoriaService).registrar(eq("PDV"), eq("CRIAR"), contains("CMD000101 a CMD000103"));
    }

    @Test
    @DisplayName("gerarLote: recusa quantidade fora de 1 a 500")
    void gerarLote_limites() {
        assertThatThrownBy(() -> service.gerarLote(new GerarLoteDTO(0, null), 5L)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.gerarLote(new GerarLoteDTO(501, null), 5L)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(loteRepo, comandaRepo);
    }

    // ── Leitura ────────────────────────────────────────────────

    @Test
    @DisplayName("ler: cartão em uso informa a comanda aberta que está com ele")
    void ler_emUso() {
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(cartao42));
        when(vendaRepo.findFirstByComandaFisicaIdAndStatus(42L, "ABERTA"))
                .thenReturn(Optional.of(Venda.builder().id(9L).build()));

        ComandaFisicaDTO dto = service.ler("CMD000042");

        assertThat(dto.getSituacao()).isEqualTo(ComandaFisicaDTO.Situacao.EM_USO);
        assertThat(dto.getVendaId()).isEqualTo(9L);
    }

    @Test
    @DisplayName("ler: cartão sem comanda aberta está livre (pago ou cancelado libera sozinho)")
    void ler_livre() {
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(cartao42));
        when(vendaRepo.findFirstByComandaFisicaIdAndStatus(42L, "ABERTA")).thenReturn(Optional.empty());

        assertThat(service.ler("CMD000042").getSituacao()).isEqualTo(ComandaFisicaDTO.Situacao.LIVRE);
    }

    @Test
    @DisplayName("ler: código inválido ou não cadastrado")
    void ler_invalido() {
        assertThatThrownBy(() -> service.ler("7891234567895")).isInstanceOf(BusinessException.class);
        when(comandaRepo.findById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.ler("CMD000099")).isInstanceOf(EntityNotFoundException.class);
    }

    // ── Vínculo ────────────────────────────────────────────────

    @Test
    @DisplayName("vincular: cartão livre vai para a comanda aberta")
    void vincular() {
        Venda venda = vendaAberta(1L);
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(cartao42));
        when(vendaRepo.findFirstByComandaFisicaIdAndStatus(42L, "ABERTA")).thenReturn(Optional.empty());
        when(vendaRepo.saveAndFlush(venda)).thenReturn(venda);

        Venda resultado = service.vincular(1L, "CMD000042");

        assertThat(resultado.getComandaFisicaId()).isEqualTo(42L);
        assertThat(resultado.getComandaFisicaCodigo()).isEqualTo("CMD000042");
        verify(auditoriaService).registrar(eq("PDV"), eq("EDITAR"), contains("CMD000042 vinculada à comanda #1"));
    }

    @Test
    @DisplayName("vincular: o mesmo cartão de novo na mesma comanda não faz nada")
    void vincular_repetido() {
        Venda venda = vendaAberta(1L);
        venda.setComandaFisicaId(42L);
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(cartao42));

        assertThat(service.vincular(1L, "CMD000042")).isSameAs(venda);
        verify(vendaRepo, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("vincular: cartão já em outra comanda aberta é recusado")
    void vincular_cartaoEmUso() {
        vendaAberta(1L);
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(cartao42));
        when(vendaRepo.findFirstByComandaFisicaIdAndStatus(42L, "ABERTA"))
                .thenReturn(Optional.of(Venda.builder().id(8L).build()));

        assertThatThrownBy(() -> service.vincular(1L, "CMD000042"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("comanda #8");
    }

    @Test
    @DisplayName("vincular: comanda que já tem outro cartão é recusada")
    void vincular_comandaComOutroCartao() {
        Venda venda = vendaAberta(1L);
        venda.setComandaFisicaId(7L);
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(cartao42));

        assertThatThrownBy(() -> service.vincular(1L, "CMD000042"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("CMD000007");
    }

    @Test
    @DisplayName("vincular: cartão inativo é recusado")
    void vincular_inativo() {
        vendaAberta(1L);
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(
                ComandaFisica.builder().id(42L).loteId(1L).ativa(false).build()));

        assertThatThrownBy(() -> service.vincular(1L, "CMD000042"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("inativo");
    }

    @Test
    @DisplayName("vincular: dois caixas ao mesmo tempo — o índice único do banco segura o segundo")
    void vincular_corrida() {
        Venda venda = vendaAberta(1L);
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(cartao42));
        when(vendaRepo.findFirstByComandaFisicaIdAndStatus(42L, "ABERTA")).thenReturn(Optional.empty());
        when(vendaRepo.saveAndFlush(venda)).thenThrow(new DataIntegrityViolationException("uk"));

        assertThatThrownBy(() -> service.vincular(1L, "CMD000042"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("acabou de ser usado");
    }

    @Test
    @DisplayName("vincular: venda já fechada não recebe cartão")
    void vincular_vendaFechada() {
        when(vendaRepo.buscarParaAtualizar(1L)).thenReturn(Optional.of(Venda.builder().id(1L).status("FECHADA").build()));

        assertThatThrownBy(() -> service.vincular(1L, "CMD000042")).isInstanceOf(EntityNotFoundException.class);
    }

    @Test
    @DisplayName("desvincular: solta o cartão e a comanda segue aberta")
    void desvincular() {
        Venda venda = vendaAberta(1L);
        venda.setComandaFisicaId(42L);
        when(vendaRepo.save(venda)).thenReturn(venda);

        Venda resultado = service.desvincular(1L);

        assertThat(resultado.getComandaFisicaId()).isNull();
        assertThat(resultado.getStatus()).isEqualTo("ABERTA");
    }

    @Test
    @DisplayName("inativar: recusado enquanto o cartão está numa comanda aberta")
    void inativar_emUso() {
        when(comandaRepo.findById(42L)).thenReturn(Optional.of(cartao42));
        when(vendaRepo.findFirstByComandaFisicaIdAndStatus(42L, "ABERTA"))
                .thenReturn(Optional.of(Venda.builder().id(9L).build()));

        assertThatThrownBy(() -> service.alterarAtiva(42L, false))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("comanda #9");
        verify(comandaRepo, never()).save(any());
    }
}
