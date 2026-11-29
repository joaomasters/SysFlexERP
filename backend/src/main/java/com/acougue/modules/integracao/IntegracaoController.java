package com.acougue.modules.integracao;

import com.acougue.repository.ConfiguracaoFiscalRepository;
import com.acougue.tenant.Tenant;
import com.acougue.tenant.TenantContext;
import com.acougue.tenant.TenantRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * API de leitura para sistemas de indicadores (SysAnalytics). Só a chave sfx_... da empresa entra aqui
 * (ROLE_INTEGRACAO, ver SecurityConfig) e ela não entra em mais nada.
 */
@RestController
@RequestMapping("/integracao/v1")
@RequiredArgsConstructor
public class IntegracaoController {

    private final IntegracaoFeedService feed;
    private final TenantRepository tenants;
    private final ConfiguracaoFiscalRepository configFiscal;

    public record Empresa(String codigo, String nome, String cnpj, long cursorAtual) {}

    /** Quem é a empresa da chave (o consumidor confere antes de gravar) e o cursor de agora. */
    @GetMapping("/empresa")
    public ResponseEntity<Empresa> empresa() {
        String schema = TenantContext.get();
        Tenant t = tenants.listarTodos().stream().filter(x -> x.schemaName().equals(schema)).findFirst().orElseThrow();
        String cnpj = configFiscal.findAll().stream().map(c -> c.getCnpj()).filter(c -> c != null && !c.isBlank())
                .findFirst().orElse(null);
        return ResponseEntity.ok(new Empresa(t.codigo(), t.nome(), cnpj, feed.cursorAtual()));
    }

    /** Alterações depois do cursor, em ordem; repita com o cursor devolvido enquanto temMais. */
    @GetMapping("/mudancas")
    public ResponseEntity<IntegracaoFeedService.Pagina> mudancas(@RequestParam(defaultValue = "0") long depois,
                                                                 @RequestParam(defaultValue = "200") int limite) {
        return ResponseEntity.ok(feed.mudancas(depois, limite));
    }
}
