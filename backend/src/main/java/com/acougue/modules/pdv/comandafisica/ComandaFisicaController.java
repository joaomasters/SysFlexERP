package com.acougue.modules.pdv.comandafisica;

import com.acougue.entity.Modulo;
import com.acougue.entity.Venda;
import com.acougue.security.Acao;
import com.acougue.security.ContextoUsuario;
import com.acougue.security.ExigirPermissao;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Comandas físicas (cartões com código de barras). Gerar lote e inativar cartão mexem no cadastro:
 * EDITAR no PDV (ADMIN e GESTOR por padrão). Ler o código e vincular/desvincular são operações de
 * balcão e caixa: VER e CRIAR no PDV, como lançar item.
 */
@RestController
@RequestMapping("/pdv")
@RequiredArgsConstructor
public class ComandaFisicaController {

    private final ComandaFisicaService service;

    // ── Lotes e impressão ──────────────────────────────────────

    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.EDITAR, auditoriaPropria = true)
    @PostMapping("/comandas-fisicas/lotes")
    public ResponseEntity<LoteComandaDTO> gerarLote(@RequestBody @Valid GerarLoteDTO dto) {
        return ResponseEntity.ok(service.gerarLote(dto, ContextoUsuario.atual().getUsuarioId()));
    }

    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.VER)
    @GetMapping("/comandas-fisicas/lotes")
    public ResponseEntity<List<LoteComandaDTO>> listarLotes() {
        return ResponseEntity.ok(service.listarLotes());
    }

    /** PDF A4 do lote: layout CARTAO (85,6 × 54 mm) ou ETIQUETA (Pimaco A4256). */
    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.VER)
    @GetMapping(value = "/comandas-fisicas/lotes/{id}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> pdfDoLote(
            @PathVariable Long id,
            @RequestParam(defaultValue = "CARTAO") ComandaFisicaPdf.Layout layout,
            @RequestParam(required = false) String titulo) {
        byte[] pdf = ComandaFisicaPdf.gerar(service.cartoesDoLote(id), layout, titulo);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDisposition(ContentDisposition.inline()
                .filename("comandas-lote-" + id + ".pdf").build());
        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    // ── Cartões ────────────────────────────────────────────────

    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.VER)
    @GetMapping("/comandas-fisicas")
    public ResponseEntity<List<ComandaFisicaDTO>> listar(@RequestParam(required = false) Long loteId) {
        return ResponseEntity.ok(service.listar(loteId));
    }

    /** Leitura do código no balcão/caixa: diz se o cartão está livre ou em qual comanda está. */
    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.VER)
    @GetMapping("/comandas-fisicas/codigo/{codigo}")
    public ResponseEntity<ComandaFisicaDTO> ler(@PathVariable String codigo) {
        return ResponseEntity.ok(service.ler(codigo));
    }

    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.EDITAR, auditoriaPropria = true)
    @PutMapping("/comandas-fisicas/{id}/ativa")
    public ResponseEntity<ComandaFisicaDTO> alterarAtiva(@PathVariable Long id, @RequestParam boolean ativa) {
        return ResponseEntity.ok(service.alterarAtiva(id, ativa));
    }

    // ── Vínculo com a comanda aberta ───────────────────────────

    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.CRIAR, auditoriaPropria = true)
    @PostMapping("/vendas/{vendaId}/comanda-fisica")
    public ResponseEntity<Venda> vincular(@PathVariable Long vendaId, @RequestBody @Valid VincularComandaFisicaDTO dto) {
        return ResponseEntity.ok(service.vincular(vendaId, dto.getCodigo()));
    }

    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.CRIAR, auditoriaPropria = true)
    @PostMapping("/vendas/{vendaId}/comanda-fisica/desvincular")
    public ResponseEntity<Venda> desvincular(@PathVariable Long vendaId) {
        return ResponseEntity.ok(service.desvincular(vendaId));
    }
}
