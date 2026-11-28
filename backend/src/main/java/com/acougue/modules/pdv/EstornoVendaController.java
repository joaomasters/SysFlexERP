package com.acougue.modules.pdv;

import com.acougue.entity.Modulo;
import com.acougue.entity.Venda;
import com.acougue.modules.pdv.dto.AutorizacaoOperacaoDTO;
import com.acougue.security.Acao;
import com.acougue.security.ExigirPermissao;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** Cancelar venda já fechada (lançada por engano): senha de administrador + motivo; auditado no service. */
@RestController
@RequestMapping("/pdv/vendas")
@RequiredArgsConstructor
public class EstornoVendaController {

    private final EstornoVendaService service;

    @ExigirPermissao(modulo = Modulo.PDV, acao = Acao.CRIAR, auditoriaPropria = true)
    @PostMapping("/{id}/estornar")
    public ResponseEntity<Venda> estornar(@PathVariable Long id, @RequestBody @Valid AutorizacaoOperacaoDTO autorizacao) {
        return ResponseEntity.ok(service.estornar(id, autorizacao));
    }
}
