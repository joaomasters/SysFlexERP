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
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Comandas físicas: cartões com código de barras que identificam uma comanda já aberta no PDV.
 *
 * Não abre comanda: a venda continua nascendo pelo "Nova Comanda". Aqui só se gera e imprime os
 * cartões, vincula um cartão a uma venda ABERTA e, pela leitura do código, descobre qual venda está
 * com ele. O cartão volta a ficar livre sozinho quando a venda é paga (FECHADA) ou cancelada, porque
 * "em uso" é sempre "existe venda ABERTA apontando para ele".
 */
@Service
@RequiredArgsConstructor
public class ComandaFisicaService {

    public static final int MAX_POR_LOTE = 500;
    private static final String ABERTA = "ABERTA";

    private final ComandaFisicaRepository     comandaRepo;
    private final ComandaFisicaLoteRepository loteRepo;
    private final VendaRepository             vendaRepo;
    private final AuditoriaService            auditoriaService;

    // ── Lotes ──────────────────────────────────────────────────

    @Transactional
    public LoteComandaDTO gerarLote(GerarLoteDTO dto, Long usuarioId) {
        int quantidade = dto.getQuantidade() == null ? 0 : dto.getQuantidade();
        if (quantidade < 1 || quantidade > MAX_POR_LOTE) {
            throw new BusinessException("Informe de 1 a " + MAX_POR_LOTE + " comandas por lote.");
        }
        String descricao = dto.getDescricao() == null || dto.getDescricao().isBlank() ? null : dto.getDescricao().trim();
        ComandaFisicaLote lote = loteRepo.save(ComandaFisicaLote.builder()
                .descricao(descricao)
                .quantidade(quantidade)
                .criadoPor(usuarioId)
                .build());

        List<ComandaFisica> novas = new ArrayList<>(quantidade);
        for (int i = 0; i < quantidade; i++) {
            novas.add(ComandaFisica.builder().loteId(lote.getId()).ativa(true).build());
        }
        List<ComandaFisica> salvas = comandaRepo.saveAll(novas);

        LoteComandaDTO resultado = paraDto(lote, salvas);
        auditoriaService.registrar("PDV", "CRIAR", "Lote #" + lote.getId() + " de comandas físicas gerado — "
                + quantidade + " cartão(ões), " + resultado.getPrimeiroCodigo() + " a " + resultado.getUltimoCodigo()
                + (descricao != null ? " (" + descricao + ")" : ""));
        return resultado;
    }

    @Transactional(readOnly = true)
    public List<LoteComandaDTO> listarLotes() {
        return loteRepo.findAllByOrderByIdDesc().stream()
                .map(l -> paraDto(l, comandaRepo.findByLoteIdOrderByIdAsc(l.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public ComandaFisicaLote buscarLote(Long loteId) {
        return loteRepo.findById(loteId)
                .orElseThrow(() -> new EntityNotFoundException("Lote de comandas não encontrado: " + loteId));
    }

    /** Cartões de um lote, na ordem dos números (para o PDF). */
    @Transactional(readOnly = true)
    public List<ComandaFisica> cartoesDoLote(Long loteId) {
        buscarLote(loteId);
        return comandaRepo.findByLoteIdOrderByIdAsc(loteId);
    }

    private static LoteComandaDTO paraDto(ComandaFisicaLote lote, List<ComandaFisica> cartoes) {
        return LoteComandaDTO.builder()
                .id(lote.getId())
                .descricao(lote.getDescricao())
                .quantidade(lote.getQuantidade())
                .primeiroCodigo(cartoes.isEmpty() ? null : cartoes.get(0).getCodigo())
                .ultimoCodigo(cartoes.isEmpty() ? null : cartoes.get(cartoes.size() - 1).getCodigo())
                .criadoEm(lote.getCriadoEm())
                .build();
    }

    // ── Cartões ────────────────────────────────────────────────

    /** Todos os cartões (ou os de um lote), com a situação de cada um agora. */
    @Transactional(readOnly = true)
    public List<ComandaFisicaDTO> listar(Long loteId) {
        Map<Long, Long> emUso = new HashMap<>();
        for (Object[] linha : vendaRepo.cartoesEmUso()) {
            emUso.put((Long) linha[0], (Long) linha[1]);
        }
        List<ComandaFisica> cartoes = loteId != null
                ? comandaRepo.findByLoteIdOrderByIdAsc(loteId)
                : comandaRepo.findAllByOrderByIdAsc();
        return cartoes.stream().map(c -> ComandaFisicaDTO.de(c, emUso.get(c.getId()))).toList();
    }

    /** Leitura do código: qual cartão é e, se em uso, qual comanda está com ele. */
    @Transactional(readOnly = true)
    public ComandaFisicaDTO ler(String codigo) {
        ComandaFisica cartao = cartaoPorCodigo(codigo);
        return ComandaFisicaDTO.de(cartao, vendaComCartao(cartao.getId()));
    }

    /** Cartão perdido/danificado sai de circulação (ou volta). Não pode sair enquanto está numa comanda. */
    @Transactional
    public ComandaFisicaDTO alterarAtiva(Long id, boolean ativa) {
        ComandaFisica cartao = comandaRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Comanda física não encontrada: " + id));
        Long vendaId = vendaComCartao(id);
        if (!ativa && vendaId != null) {
            throw new BusinessException("O cartão " + cartao.getCodigo() + " está na comanda #" + vendaId
                    + ". Finalize a comanda ou desvincule o cartão antes de inativar.");
        }
        if (!Boolean.valueOf(ativa).equals(cartao.getAtiva())) {
            cartao.setAtiva(ativa);
            comandaRepo.save(cartao);
            auditoriaService.registrar("PDV", "EDITAR", "Comanda física " + cartao.getCodigo()
                    + (ativa ? " reativada" : " inativada"));
        }
        return ComandaFisicaDTO.de(cartao, vendaId);
    }

    // ── Vínculo com a comanda aberta ───────────────────────────

    /**
     * Prende o cartão à comanda (venda ABERTA) já existente. Repetir o mesmo cartão na mesma comanda
     * não faz nada; outro cartão na mesma comanda, ou o mesmo cartão em outra comanda aberta, é recusado.
     */
    @Transactional
    public Venda vincular(Long vendaId, String codigo) {
        Venda venda = vendaAberta(vendaId);
        ComandaFisica cartao = cartaoPorCodigo(codigo);

        if (cartao.getId().equals(venda.getComandaFisicaId())) {
            return venda;
        }
        if (venda.getComandaFisicaId() != null) {
            throw new BusinessException("A comanda #" + venda.getId() + " já está com o cartão "
                    + venda.getComandaFisicaCodigo() + ". Desvincule-o antes de usar outro.");
        }
        if (!Boolean.TRUE.equals(cartao.getAtiva())) {
            throw new BusinessException("O cartão " + cartao.getCodigo() + " está inativo.");
        }
        Long outra = vendaComCartao(cartao.getId());
        if (outra != null) {
            throw new BusinessException(cartaoEmUso(cartao, outra));
        }

        venda.setComandaFisicaId(cartao.getId());
        Venda salva;
        try {
            salva = vendaRepo.saveAndFlush(venda);
        } catch (DataIntegrityViolationException e) {
            // Outro caixa vinculou o mesmo cartão no mesmo instante: o índice único do banco segurou
            throw new BusinessException("O cartão " + cartao.getCodigo() + " acabou de ser usado em outra comanda aberta.");
        }
        auditoriaService.registrar("PDV", "EDITAR", "Comanda física " + cartao.getCodigo()
                + " vinculada à comanda #" + venda.getId());
        return salva;
    }

    /** Solta o cartão da comanda (ex.: bipou o cartão errado). A comanda continua aberta como estava. */
    @Transactional
    public Venda desvincular(Long vendaId) {
        Venda venda = vendaAberta(vendaId);
        String codigo = venda.getComandaFisicaCodigo();
        if (codigo == null) {
            return venda;
        }
        venda.setComandaFisicaId(null);
        Venda salva = vendaRepo.save(venda);
        auditoriaService.registrar("PDV", "EDITAR", "Comanda física " + codigo
                + " desvinculada da comanda #" + venda.getId());
        return salva;
    }

    // ── Privados ───────────────────────────────────────────────

    private ComandaFisica cartaoPorCodigo(String codigo) {
        Long id = ComandaFisica.idDoCodigo(codigo)
                .orElseThrow(() -> new BusinessException("Código de comanda inválido: " + codigo));
        return comandaRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Comanda física não cadastrada: "
                        + ComandaFisica.codigoDe(id)));
    }

    private Long vendaComCartao(Long cartaoId) {
        return vendaRepo.findFirstByComandaFisicaIdAndStatus(cartaoId, ABERTA).map(Venda::getId).orElse(null);
    }

    private Venda vendaAberta(Long vendaId) {
        return vendaRepo.buscarParaAtualizar(vendaId)
                .filter(v -> ABERTA.equals(v.getStatus()))
                .orElseThrow(() -> new EntityNotFoundException("Venda não encontrada ou já encerrada: " + vendaId));
    }

    private static String cartaoEmUso(ComandaFisica cartao, Long vendaId) {
        return "O cartão " + cartao.getCodigo() + " já está na comanda #" + vendaId + ".";
    }
}
