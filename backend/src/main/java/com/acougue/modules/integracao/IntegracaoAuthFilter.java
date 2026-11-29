package com.acougue.modules.integracao;

import com.acougue.tenant.TenantContext;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * Autentica a API de integração (/integracao/v1/**) pela chave sfx_... A empresa já foi escolhida pelo
 * TenantResolvingFilter a partir do código embutido na chave; aqui só se confere o hash no schema dela.
 * Fora de /integracao/v1/ a chave é ignorada (não vale como login).
 */
public class IntegracaoAuthFilter extends OncePerRequestFilter {

    public static final String PREFIXO_API = "/integracao/v1/";
    public static final String PAPEL = "ROLE_INTEGRACAO";

    private final IntegracaoChaveService chaves;

    public IntegracaoAuthFilter(IntegracaoChaveService chaves) {
        this.chaves = chaves;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String caminho = req.getRequestURI().substring(req.getContextPath().length());
        String header = req.getHeader("Authorization");
        if (caminho.startsWith(PREFIXO_API) && header != null && header.startsWith("Bearer sfx_")) {
            chaves.autenticar(header.substring(7), TenantContext.get()).ifPresent(p ->
                    SecurityContextHolder.getContext().setAuthentication(
                            new UsernamePasswordAuthenticationToken(p, null, List.of(new SimpleGrantedAuthority(PAPEL)))));
        }
        chain.doFilter(req, res);
    }
}
