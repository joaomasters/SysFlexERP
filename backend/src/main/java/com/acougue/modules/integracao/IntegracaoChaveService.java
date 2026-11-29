package com.acougue.modules.integracao;

import com.acougue.exception.BusinessException;
import com.acougue.security.ContextoUsuario;
import com.acougue.security.auditoria.AuditoriaService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Tuple;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Chaves de API de leitura para sistemas de indicadores. Formato: sfx_&lt;código da empresa&gt;_&lt;segredo&gt;.
 * O código diz em qual schema procurar; só o hash SHA-256 é guardado; a chave aparece uma única vez.
 */
@Service
@RequiredArgsConstructor
public class IntegracaoChaveService {

    static final Pattern FORMATO = Pattern.compile("^sfx_([A-Za-z0-9]{1,20})_([A-Za-z0-9_-]{40,60})$");
    private static final SecureRandom RANDOM = new SecureRandom();

    @PersistenceContext
    private EntityManager em;
    private final AuditoriaService auditoria;

    public record Chave(Long id, String nome, String prefixo, OffsetDateTime criadaEm, OffsetDateTime ultimoUso,
                        OffsetDateTime revogadaEm) {}

    public record ChaveCriada(Chave chave, String segredo) {}

    /** Código da empresa embutido na chave, para o filtro de tenant achar o schema; vazio se não é chave. */
    public static Optional<String> codigoDaEmpresa(String token) {
        Matcher m = token == null ? null : FORMATO.matcher(token);
        return m != null && m.matches() ? Optional.of(m.group(1)) : Optional.empty();
    }

    static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional(readOnly = true)
    public List<Chave> listar() {
        return em.createNativeQuery("SELECT id, nome, prefixo, criada_em, ultimo_uso, revogada_em FROM integracao_chave ORDER BY id DESC", Tuple.class)
                .getResultList().stream().map(o -> chave((Tuple) o)).toList();
    }

    @Transactional
    public ChaveCriada criar(String nome, String codigoEmpresa) {
        String n = nome == null ? "" : nome.trim();
        if (n.length() < 3 || n.length() > 80) throw new BusinessException("Dê um nome à chave (3 a 80 letras), ex.: SysAnalytics.");
        byte[] b = new byte[32];
        RANDOM.nextBytes(b);
        String segredo = "sfx_" + codigoEmpresa + "_" + Base64.getUrlEncoder().withoutPadding().encodeToString(b);
        String prefixo = segredo.substring(0, Math.min(segredo.length(), 4 + codigoEmpresa.length() + 1 + 6));
        Long id = ((Number) em.createNativeQuery("INSERT INTO integracao_chave (nome, prefixo, hash, criada_por) VALUES (?, ?, ?, ?) RETURNING id")
                .setParameter(1, n).setParameter(2, prefixo).setParameter(3, hash(segredo))
                .setParameter(4, ContextoUsuario.atual().getUsuarioId()).getSingleResult()).longValue();
        auditoria.registrar("USUARIOS", "CHAVE_INTEGRACAO", "Chave de integração criada: \"" + n + "\" (" + prefixo + "…)");
        Chave c = listar().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
        return new ChaveCriada(c, segredo);
    }

    @Transactional
    public void revogar(Long id) {
        int n = em.createNativeQuery("UPDATE integracao_chave SET revogada_em = now() WHERE id = ? AND revogada_em IS NULL")
                .setParameter(1, id).executeUpdate();
        if (n == 0) throw new BusinessException("Chave não encontrada ou já revogada.");
        auditoria.registrar("USUARIOS", "CHAVE_INTEGRACAO", "Chave de integração #" + id + " revogada");
    }

    /** Chave válida (não revogada) do schema atual; marca o último uso. */
    @Transactional
    public Optional<IntegracaoPrincipal> autenticar(String token, String schema) {
        if (codigoDaEmpresa(token).isEmpty()) return Optional.empty();
        List<?> r = em.createNativeQuery("UPDATE integracao_chave SET ultimo_uso = now() WHERE hash = ? AND revogada_em IS NULL RETURNING id, nome", Tuple.class)
                .setParameter(1, hash(token)).getResultList();
        if (r.isEmpty()) return Optional.empty();
        Tuple t = (Tuple) r.get(0);
        return Optional.of(new IntegracaoPrincipal(((Number) t.get(0)).longValue(), (String) t.get(1), schema));
    }

    private static Chave chave(Tuple t) {
        return new Chave(((Number) t.get(0)).longValue(), (String) t.get(1), (String) t.get(2),
                data(t.get(3)), data(t.get(4)), data(t.get(5)));
    }

    private static OffsetDateTime data(Object o) {
        if (o == null) return null;
        if (o instanceof OffsetDateTime d) return d;
        if (o instanceof java.time.Instant i) return i.atOffset(java.time.ZoneOffset.UTC);
        if (o instanceof java.sql.Timestamp ts) return ts.toInstant().atOffset(java.time.ZoneOffset.UTC);
        return OffsetDateTime.parse(o.toString());
    }
}
