package com.acougue.tenant;

import com.acougue.config.JwtUtil;
import com.acougue.security.UsuarioAutenticado;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/*
 Precisa ser o PRIMEIRO filtro da aplicação — registrado com Ordered.
 HIGHEST_PRECEDENCE em MultiTenancyConfig, rodando antes até do Open
 Session In View do Spring. Motivo: o Hibernate resolve o tenant da sessão
 NO MOMENTO em que ela é aberta, e com OSIV isso acontece bem no início da
 cadeia de filtros — antes até da cadeia de autenticação do Spring Security
 (onde fica o JwtAuthFilter). Se o TenantContext só fosse setado ali dentro,
 toda sessão já teria sido aberta presa no schema "public" (default), e a
 troca de tenant simplesmente não teria efeito nenhum nas queries.

 Faz a mesma extração de JWT que o JwtAuthFilter (não autentica nada, só lê
 o tenant), porque os dois rodam em momentos diferentes da cadeia e com
 objetivos diferentes: este aqui só prepara o TenantContext; a autenticação
 de verdade continua sendo responsabilidade exclusiva do JwtAuthFilter.
 */
public class TenantResolvingFilter extends OncePerRequestFilter {

    public static final String HEADER_TENANT_CODIGO = "X-Tenant-Codigo";
    public static final String PARAM_TENANT_WEBHOOK = "tenant";

    // Schema garantidamente inexistente — nunca cai em public por engano
    // quando o código informado está errado (ver AuthController, que é
    // quem efetivamente barra o login com 401 antes de qualquer query rodar
    // contra este schema fantasma).
    private static final String SCHEMA_CODIGO_INVALIDO = "__codigo_invalido__";

    private final JwtUtil jwtUtil;
    private final TenantRepository tenantRepository;

    public TenantResolvingFilter(JwtUtil jwtUtil, TenantRepository tenantRepository) {
        this.jwtUtil = jwtUtil;
        this.tenantRepository = tenantRepository;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        try {
            TenantContext.set(resolverSchema(req));
            chain.doFilter(req, res);
        } finally {
            TenantContext.clear();
        }
    }

    private String resolverSchema(HttpServletRequest req) {
        String header = req.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            // Chave de integração (sfx_<código>_...): a empresa vem do código; o hash é conferido no IntegracaoAuthFilter
            java.util.Optional<String> codigoChave = com.acougue.modules.integracao.IntegracaoChaveService.codigoDaEmpresa(token);
            if (codigoChave.isPresent() && req.getRequestURI().substring(req.getContextPath().length())
                    .startsWith(com.acougue.modules.integracao.IntegracaoAuthFilter.PREFIXO_API)) {
                return tenantRepository.findByCodigo(codigoChave.get()).filter(Tenant::ativo)
                        .map(Tenant::schemaName).orElse(SCHEMA_CODIGO_INVALIDO);
            }
            if (jwtUtil.isValid(token)) {
                try {
                    UsuarioAutenticado usuario = jwtUtil.extractUsuarioAutenticado(token);
                    TenantContext.setSomenteLeitura(usuario.isSomenteLeitura());
                    return usuario.getTenantSchema();
                } catch (Exception ignored) {
                    // token antigo/inválido — JwtAuthFilter trata o 401 depois
                }
            }
        }

        // Sem token (ex: /auth/login): tenant vem do header, não do corpo —
        // o corpo da requisição não está disponível nesta altura da cadeia
        // sem consumir o InputStream, e o OSIV já abre sessão antes do
        // AuthController rodar.
        String codigo = req.getHeader(HEADER_TENANT_CODIGO);

        // Webhooks de adquirentes (Mercado Pago, Stone) não mandam header
        // customizado: a empresa vem no ?tenant=<código> da URL cadastrada no
        // painel de cada adquirente. Só nesses caminhos — getParameter() aqui
        // não consome o corpo JSON (só leria corpo form-urlencoded).
        if ((codigo == null || codigo.isBlank()) && ehWebhookPagamento(req)) {
            codigo = req.getParameter(PARAM_TENANT_WEBHOOK);
        }

        if (codigo != null && !codigo.isBlank()) {
            return tenantRepository.findByCodigo(codigo.trim())
                    .filter(Tenant::ativo)
                    .map(Tenant::schemaName)
                    .orElse(SCHEMA_CODIGO_INVALIDO);
        }

        // Nenhum código: endpoints que não envolvem tenant (healthcheck,
        // webhook sem ?tenant=) continuam resolvendo pro schema public. O
        // /auth/login em si EXIGE o código — quem barra isso com um 401
        // limpo é o AuthController, não este filtro.
        return "public";
    }

    private static boolean ehWebhookPagamento(HttpServletRequest req) {
        String caminho = req.getRequestURI().substring(req.getContextPath().length());
        return caminho.startsWith("/pagamento/webhook/") || caminho.equals("/pagamento/pix/webhook");
    }
}
