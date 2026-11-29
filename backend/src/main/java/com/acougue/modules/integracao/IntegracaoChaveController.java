package com.acougue.modules.integracao;

import com.acougue.entity.Modulo;
import com.acougue.security.Acao;
import com.acougue.security.ExigirPermissao;
import com.acougue.tenant.TenantContext;
import com.acougue.tenant.TenantRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Chaves de API da empresa logada para sistemas de indicadores. Quem gerencia usuários gerencia as chaves. */
@RestController
@RequestMapping("/integracao/chaves")
@RequiredArgsConstructor
public class IntegracaoChaveController {

    private final IntegracaoChaveService service;
    private final TenantRepository tenants;

    public record NovaChave(String nome) {}

    @ExigirPermissao(modulo = Modulo.USUARIOS, acao = Acao.VER)
    @GetMapping
    public ResponseEntity<List<IntegracaoChaveService.Chave>> listar() {
        return ResponseEntity.ok(service.listar());
    }

    /** Devolve o segredo uma única vez: depois só o prefixo aparece. */
    @ExigirPermissao(modulo = Modulo.USUARIOS, acao = Acao.EDITAR)
    @PostMapping
    public ResponseEntity<IntegracaoChaveService.ChaveCriada> criar(@RequestBody NovaChave dto) {
        String schema = TenantContext.get();
        String codigo = tenants.listarTodos().stream().filter(t -> t.schemaName().equals(schema))
                .map(t -> t.codigo()).findFirst().orElseThrow();
        return ResponseEntity.ok(service.criar(dto.nome(), codigo));
    }

    @ExigirPermissao(modulo = Modulo.USUARIOS, acao = Acao.EDITAR)
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> revogar(@PathVariable Long id) {
        service.revogar(id);
        return ResponseEntity.noContent().build();
    }
}
