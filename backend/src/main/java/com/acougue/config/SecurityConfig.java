package com.acougue.config;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import com.acougue.security.LimitadorRequisicoes;
import com.acougue.modules.integracao.IntegracaoAuthFilter;
import com.acougue.modules.integracao.IntegracaoChaveService;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;
    private final IntegracaoChaveService chavesIntegracao;

    public SecurityConfig(JwtAuthFilter jwtAuthFilter, IntegracaoChaveService chavesIntegracao) {
        this.jwtAuthFilter = jwtAuthFilter;
        this.chavesIntegracao = chavesIntegracao;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(ex -> ex.authenticationEntryPoint(authenticationEntryPoint()))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/auth/login").permitAll()
                        .requestMatchers("/actuator/health").permitAll()        // healthcheck do Docker
                        .requestMatchers("/pagamento/pix/webhook").permitAll()  // MP não envia token
                        .requestMatchers("/pagamento/webhook/**").permitAll()   // adquirentes não enviam token (ver WebhookPagamentoController)
                        // API de indicadores: só a chave de integração da empresa, e a chave não entra em mais nada
                        .requestMatchers("/integracao/v1/**").hasAuthority(IntegracaoAuthFilter.PAPEL)
                        .anyRequest().hasAuthority("ROLE_USUARIO")
                )
                .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(new IntegracaoAuthFilter(chavesIntegracao), JwtAuthFilter.class)
                // Depois do JwtAuthFilter: já sabe quem é o usuário (ver LimitadorRequisicoes)
                .addFilterAfter(new LimitadorRequisicoes(limitePorUsuario, limitePorWebhook), JwtAuthFilter.class);
        return http.build();
    }

    /*
     Sem token, com token expirado ou inválido - 401
     Sem isso, o Spring Security trata a requisição anônima como "acesso negado" - 403
     em vez de "não autenticado" 401, e o front só sabe deslogar/redirecionar no 401
     */
    @Bean
    public AuthenticationEntryPoint authenticationEntryPoint() {
        return (request, response, authException) -> {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write("{\"message\":\"Sessão expirada ou inválida. Faça login novamente.\"}");
        };
    }

    /*
     Só os endereços do próprio SysFlex podem chamar a API pelo navegador
     (lista em seguranca.cors.origens / CORS_ORIGENS). Antes era "*": qualquer
     site aberto no navegador de um operador podia disparar chamadas à API.
     */
    @Value("${seguranca.limite.por-usuario-minuto:600}")
    private int limitePorUsuario;

    @Value("${seguranca.limite.webhook-minuto:300}")
    private int limitePorWebhook;

    @Value("${seguranca.cors.origens:}")
    private String origensPermitidas;

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        for (String origem : origensPermitidas.split(",")) {
            if (!origem.isBlank()) config.addAllowedOriginPattern(origem.trim());
        }
        config.addAllowedMethod("*");
        config.addAllowedHeader("*");
        // Sem isto o navegador esconde o cabeçalho do JS quando front e API têm origens diferentes
        config.addExposedHeader(JwtAuthFilter.CABECALHO_VERSAO_CACHE);
        config.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    /*
     Substitui o usuário fake em memória (InMemoryUserDetailsManager) que
     existia antes. Login agora é validado de verdade contra a tabela
     usuarios, com senha em BCrypt — ver AuthController.
     */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}