package com.sysflex.tef;

import com.sysflex.tef.Transacao.Confirmacao;
import com.sysflex.tef.Transacao.Estado;
import com.sysflex.tef.Transacao.Opcao;
import com.sysflex.tef.Transacao.Pergunta;
import com.sysflex.tef.Transacao.TipoPergunta;
import com.sysflex.tef.sitef.CliSiTef;
import com.sysflex.tef.sitef.CliSiTef.Passo;

import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Conduz as transações no CliSiTef, uma de cada vez e sempre na mesma thread (o CliSiTef não é thread-safe).
 * O PDV acompanha pelo estado da {@link Transacao}, responde às perguntas e, quando a venda registrou o
 * cartão aprovado, pede a confirmação. Transação aprovada e não confirmada é desfeita antes da próxima
 * (ou ao reabrir o agente): assim o cliente nunca é cobrado por um cartão que o SysFlex não registrou.
 */
public final class MotorTef {

    private static final Logger log = Logger.getLogger(MotorTef.class.getName());

    // Funções do CliSiTef
    static final int FUNCAO_DEBITO = 2;
    static final int FUNCAO_CREDITO = 3;
    static final int FUNCAO_ADMINISTRATIVA = 110;

    // Campos (TipoCampo) devolvidos com o comando 0
    static final int CAMPO_REDE = 131;
    static final int CAMPO_CODIGO_BANDEIRA = 132;
    static final int CAMPO_NSU_SITEF = 133;
    static final int CAMPO_NSU_HOST = 134;
    static final int CAMPO_AUTORIZACAO = 135;
    static final int CAMPO_NOME_BANDEIRA = 156;
    static final int CAMPO_VIA_CLIENTE = 121;
    static final int CAMPO_VIA_LOJA = 122;
    /** Campo que o CliSiTef pede para saber o número de parcelas. */
    static final int CAMPO_PARCELAS = 505;

    private static final int MAXIMO_GUARDADAS = 50;
    private static final DateTimeFormatter DATA = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final DateTimeFormatter HORA = DateTimeFormatter.ofPattern("HHmmss");

    public record Pedido(String referencia, Transacao.Tipo tipo, long valorCentavos, int parcelas, String cupomFiscal) {}

    /** Resposta do operador: um valor, ou o pedido de interromper. */
    private record Resposta(long perguntaId, String valor, boolean interromper) {}

    private final CliSiTef cli;
    private final Config config;
    private final Diario diario;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "clisitef");
        t.setDaemon(true);
        return t;
    });
    private final Map<String, Transacao> transacoes = new LinkedHashMap<>();
    private final AtomicLong sequenciaPergunta = new AtomicLong();
    private final SynchronousQueue<Resposta> respostas = new SynchronousQueue<>();
    private volatile Transacao atual;
    private volatile boolean interromper;

    public MotorTef(CliSiTef cli, Config config, Diario diario) {
        this.cli = cli;
        this.config = config;
        this.diario = diario;
    }

    /** Configura o CliSiTef e desfaz o que ficou aprovado sem confirmação da última vez que o agente rodou. */
    public void iniciar() throws Exception {
        executor.submit(() -> {
            int r = cli.configurar(config.sitefIp(), config.sitefLoja(), config.sitefTerminal(), parametrosConfiguracao());
            if (r != 0) throw new IllegalStateException("CliSiTef recusou a configuração: " + Mensagens.configuracao(r));
            for (Diario.Pendente p : diario.pendentes()) {
                log.warning("Desfazendo transação aprovada e não confirmada: " + p.referencia());
                cli.finalizar(false, p.cupomFiscal(), p.dataFiscal(), p.horario(), "");
                diario.remover(p.referencia());
            }
            return null;
        }).get(60, TimeUnit.SECONDS);
    }

    /**
     * Parâmetros do ConfiguraIntSiTefInterativoEx: os CNPJs da loja e da software house (ParmsClient) e o
     * que o provedor do SiTef (ex.: GéRun) mandar acrescentar, em {@code sitef.parametros-adicionais}.
     */
    String parametrosConfiguracao() {
        String parms = config.cnpjLoja().isEmpty() || config.cnpjSoftwareHouse().isEmpty() ? ""
                : "[ParmsClient=1=" + config.cnpjLoja() + ";2=" + config.cnpjSoftwareHouse() + "]";
        return parms + config.sitefParametrosAdicionais();
    }

    public Integer pinpadPresente() {
        if (atual != null && !atual.estado.finalizado()) return null; // não interrompe a transação
        try {
            return executor.submit(cli::pinpadPresente).get(10, TimeUnit.SECONDS);
        } catch (Exception e) {
            return null;
        }
    }

    public boolean ocupado() {
        Transacao t = atual;
        return t != null && !t.estado.finalizado();
    }

    public synchronized Transacao consultar(String referencia) {
        return transacoes.get(referencia);
    }

    /**
     * Começa uma transação. A mesma referência devolve a transação já existente (o PDV pode repetir o pedido
     * sem cobrar duas vezes).
     */
    public synchronized Transacao iniciar(Pedido p) {
        Transacao existente = transacoes.get(p.referencia());
        if (existente != null) return existente;
        if (ocupado()) throw new Conflito("Há outra transação em andamento no pinpad (" + atual.referencia + ").");
        if (p.tipo() != Transacao.Tipo.ADMINISTRATIVO && p.valorCentavos() <= 0) throw new IllegalArgumentException("Valor inválido");

        LocalDateTime agora = LocalDateTime.now();
        String cupom = p.cupomFiscal() == null || p.cupomFiscal().isBlank()
                ? p.referencia().replaceAll("\\D", "") : p.cupomFiscal().replaceAll("\\D", "");
        if (cupom.isEmpty()) cupom = agora.format(HORA);
        Transacao t = new Transacao(p.referencia(), p.tipo(), p.valorCentavos(), Math.max(1, p.parcelas()),
                cupom, agora.format(DATA), agora.format(HORA));
        guardar(t);
        atual = t;
        interromper = false;
        executor.submit(() -> executar(t));
        return t;
    }

    public void responder(String referencia, long perguntaId, String valor) {
        Transacao t = consultar(referencia);
        if (t == null) throw new NaoEncontrada();
        Pergunta q = t.pergunta;
        if (q == null || q.id() != perguntaId) throw new Conflito("Essa pergunta já foi respondida.");
        if (!entregar(new Resposta(perguntaId, valor == null ? "" : valor, false), 2000)) {
            throw new Conflito("O CliSiTef não está esperando resposta agora.");
        }
    }

    /** Pede para interromper: vale na próxima vez que o CliSiTef consultar, ou já, se ele estiver numa pergunta. */
    public void cancelar(String referencia) {
        Transacao t = consultar(referencia);
        if (t == null) throw new NaoEncontrada();
        if (t.estado.finalizado()) return;
        interromper = true;
        if (t.pergunta != null) entregar(new Resposta(-1, "", true), 500);
    }

    private boolean entregar(Resposta r, long esperaMs) {
        try {
            return respostas.offer(r, esperaMs, TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    /** Confirma (o SysFlex registrou o pagamento) ou desfaz (não registrou) uma transação aprovada. */
    public Transacao confirmar(String referencia, boolean confirma) throws Exception {
        Transacao t = consultar(referencia);
        if (t == null) throw new NaoEncontrada();
        if (t.estado != Estado.APROVADA || t.confirmacao != Confirmacao.PENDENTE) return t;
        executor.submit(() -> {
            if (t.confirmacao != Confirmacao.PENDENTE) return null;
            cli.finalizar(confirma, t.cupomFiscal, t.dataFiscal, t.horario, "");
            t.confirmacao = confirma ? Confirmacao.CONFIRMADA : Confirmacao.DESFEITA;
            diario.remover(t.referencia);
            log.info((confirma ? "Confirmada " : "Desfeita ") + t.referencia);
            return null;
        }).get(60, TimeUnit.SECONDS);
        return t;
    }

    public void parar() {
        executor.shutdownNow();
    }

    // ── Laço do CliSiTef (thread "clisitef") ──────────────────────────────────

    private void executar(Transacao t) {
        try {
            desfazerNaoConfirmadas(t);
            int funcao = switch (t.tipo) {
                case DEBITO -> FUNCAO_DEBITO;
                case CREDITO -> FUNCAO_CREDITO;
                case ADMINISTRATIVO -> FUNCAO_ADMINISTRATIVA;
            };
            String valor = t.tipo == Transacao.Tipo.ADMINISTRATIVO ? "" : valorSitef(t.valorCentavos);
            int ret = cli.iniciar(funcao, valor, t.cupomFiscal, t.dataFiscal, t.horario, config.operador(), "");
            if (ret != CliSiTef.CONTINUA) {
                concluir(t, ret);
                return;
            }
            int continua = 0;
            String resposta = "";
            while (true) {
                Passo p = cli.continuar(continua, resposta);
                continua = 0;
                resposta = "";
                if (p.retorno() != CliSiTef.CONTINUA) {
                    concluir(t, p.retorno());
                    return;
                }
                Resposta r = tratar(t, p);
                if (r != null) {
                    if (r.interromper()) continua = -1;
                    else resposta = r.valor();
                }
            }
        } catch (Throwable e) {
            log.log(Level.SEVERE, "Falha na transação " + t.referencia, e);
            t.pergunta = null;
            t.mensagem = "Falha no agente TEF: " + e.getMessage();
            t.estado = Estado.ERRO;
        }
    }

    /** Uma transação aprovada que o PDV não confirmou (fechou o navegador, caiu a luz...) é desfeita. */
    private void desfazerNaoConfirmadas(Transacao nova) {
        List<Transacao> pendentes;
        synchronized (this) {
            pendentes = transacoes.values().stream()
                    .filter(x -> x != nova && x.estado == Estado.APROVADA && x.confirmacao == Confirmacao.PENDENTE)
                    .toList();
        }
        for (Transacao x : pendentes) {
            log.warning("Desfazendo " + x.referencia + ": aprovada e não confirmada pelo PDV");
            cli.finalizar(false, x.cupomFiscal, x.dataFiscal, x.horario, "");
            x.confirmacao = Confirmacao.DESFEITA;
            diario.remover(x.referencia);
        }
    }

    /** Trata um comando do CliSiTef; devolve a resposta quando o comando pede uma. */
    private Resposta tratar(Transacao t, Passo p) throws InterruptedException {
        String b = p.buffer() == null ? "" : p.buffer().trim();
        switch (p.comando()) {
            case 0 -> armazenar(t, p.tipoCampo(), p.buffer());
            case 1 -> t.mensagemOperador = b;
            case 2 -> t.mensagemCliente = b;
            case 3 -> { t.mensagemOperador = b; t.mensagemCliente = b; }
            case 4 -> t.titulo = b;
            case 11 -> t.mensagemOperador = null;
            case 12 -> t.mensagemCliente = null;
            case 13 -> { t.mensagemOperador = null; t.mensagemCliente = null; }
            case 14 -> t.titulo = null;
            case 15 -> t.titulo = b;
            case 16 -> t.titulo = null;
            case 20 -> {
                return perguntar(t, new Pergunta(0, TipoPergunta.SIM_NAO, b,
                        List.of(new Opcao("0", "Sim"), new Opcao("1", "Não")), null, null, null, null));
            }
            case 21, 42 -> {
                List<Opcao> opcoes = opcoesDoMenu(b);
                String auto = escolhaAutomatica(t, opcoes);
                if (auto != null) return new Resposta(0, auto, false);
                return perguntar(t, new Pergunta(0, TipoPergunta.MENU, t.titulo != null ? t.titulo : "Escolha uma opção",
                        opcoes, null, null, null, null));
            }
            case 22 -> {
                return perguntar(t, new Pergunta(0, TipoPergunta.TECLA, b, List.of(new Opcao("", "OK")), null, null, null, null));
            }
            case 23 -> {
                Thread.sleep(80); // o CliSiTef chama em laço enquanto espera o cartão
                return interromper ? new Resposta(0, "", true) : null;
            }
            case 29, 30, 31, 32, 33, 34, 35, 38, 41 -> {
                if (p.tipoCampo() == CAMPO_PARCELAS && t.tipo == Transacao.Tipo.CREDITO) {
                    return new Resposta(0, String.valueOf(t.parcelas), false);
                }
                boolean monetario = p.comando() == 34;
                return perguntar(t, new Pergunta(0, TipoPergunta.CAMPO, b.isEmpty() ? "Informe o valor" : b, null,
                        p.tamanhoMinimo(), p.tamanhoMaximo(), p.comando() == 41 ? Boolean.TRUE : null,
                        monetario ? Boolean.TRUE : null));
            }
            default -> log.fine("Comando " + p.comando() + " ignorado (campo " + p.tipoCampo() + ")");
        }
        return null;
    }

    private Resposta perguntar(Transacao t, Pergunta modelo) throws InterruptedException {
        if (interromper) return new Resposta(0, "", true);
        long id = sequenciaPergunta.incrementAndGet();
        t.pergunta = new Pergunta(id, modelo.tipo(), modelo.texto(), modelo.opcoes(), modelo.tamanhoMinimo(),
                modelo.tamanhoMaximo(), modelo.mascarado(), modelo.valorMonetario());
        t.estado = Estado.AGUARDANDO_RESPOSTA;
        try {
            long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(config.tempoRespostaSegundos());
            while (true) {
                long resta = limite - System.nanoTime();
                Resposta r = resta > 0 ? respostas.poll(resta, TimeUnit.NANOSECONDS) : null;
                if (r == null) {
                    t.mensagem = "Sem resposta do caixa: transação interrompida";
                    return new Resposta(id, "", true);
                }
                if (r.interromper() || r.perguntaId() == id) return r;
            }
        } finally {
            t.pergunta = null;
            if (!t.estado.finalizado()) t.estado = Estado.EM_ANDAMENTO;
        }
    }

    private void armazenar(Transacao t, int campo, String valor) {
        String v = valor == null ? "" : valor.trim();
        switch (campo) {
            case CAMPO_NSU_HOST -> t.resultado.nsu = v;
            case CAMPO_NSU_SITEF -> t.resultado.nsuSitef = v;
            case CAMPO_AUTORIZACAO -> t.resultado.autorizacao = v;
            case CAMPO_NOME_BANDEIRA -> t.resultado.bandeira = v;
            case CAMPO_CODIGO_BANDEIRA -> t.resultado.codigoBandeira = v;
            case CAMPO_REDE -> t.resultado.rede = v;
            case CAMPO_VIA_CLIENTE -> t.resultado.comprovanteCliente = valor;
            case CAMPO_VIA_LOJA -> t.resultado.comprovanteLoja = valor;
            default -> { /* os demais campos não são usados pelo SysFlex */ }
        }
    }

    private void concluir(Transacao t, int retorno) {
        t.pergunta = null;
        t.resultado.codigoRetorno = retorno;
        if (retorno == 0) {
            if (t.resultado.nsu == null || t.resultado.nsu.isEmpty()) t.resultado.nsu = t.resultado.nsuSitef;
            if (t.tipo == Transacao.Tipo.ADMINISTRATIVO) {
                // cancelamento/reimpressão não têm venda a registrar: confirma na hora
                cli.finalizar(true, t.cupomFiscal, t.dataFiscal, t.horario, "");
                t.confirmacao = Confirmacao.CONFIRMADA;
            } else {
                t.confirmacao = Confirmacao.PENDENTE;
                diario.adicionar(new Diario.Pendente(t.referencia, t.cupomFiscal, t.dataFiscal, t.horario));
            }
            t.estado = Estado.APROVADA;
        } else if (retorno == -2 || retorno == -6 || interromper) {
            t.mensagem = t.mensagem != null ? t.mensagem : "Operação cancelada";
            t.estado = Estado.CANCELADA;
        } else if (retorno > 0) {
            t.mensagem = t.mensagemOperador != null && !t.mensagemOperador.isBlank()
                    ? t.mensagemOperador : "Transação negada (código " + retorno + ")";
            t.estado = Estado.NEGADA;
        } else {
            t.mensagem = Mensagens.retorno(retorno);
            t.estado = Estado.ERRO;
        }
        log.info(t.referencia + " → " + t.estado + " (retorno " + retorno + ")");
    }

    private synchronized void guardar(Transacao t) {
        transacoes.put(t.referencia, t);
        if (transacoes.size() > MAXIMO_GUARDADAS) {
            var it = transacoes.entrySet().iterator();
            while (transacoes.size() > MAXIMO_GUARDADAS && it.hasNext()) {
                Transacao velha = it.next().getValue();
                if (velha.estado.finalizado() && velha.confirmacao != Confirmacao.PENDENTE) it.remove();
                else break;
            }
        }
    }

    /** "1:A Vista;2:Parcelado;" → opções. */
    static List<Opcao> opcoesDoMenu(String buffer) {
        List<Opcao> opcoes = new ArrayList<>();
        for (String item : buffer.split(";")) {
            int dp = item.indexOf(':');
            if (dp <= 0) continue;
            opcoes.add(new Opcao(item.substring(0, dp).trim(), item.substring(dp + 1).trim()));
        }
        return opcoes;
    }

    /** Responde sozinho o que o PDV já informou: à vista ou parcelado pela loja, conforme as parcelas pedidas. */
    static String escolhaAutomatica(Transacao t, List<Opcao> opcoes) {
        if (t.tipo == Transacao.Tipo.ADMINISTRATIVO) return null;
        String procurado = t.parcelas > 1 ? "estabelecimento" : "a vista";
        String alternativo = t.parcelas > 1 ? "loja" : "avista";
        for (Opcao o : opcoes) {
            String n = normalizar(o.texto());
            if (n.contains(procurado) || n.contains(alternativo)) return o.codigo();
        }
        return null;
    }

    static String normalizar(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }

    /** O CliSiTef recebe o valor com vírgula decimal: 4590 centavos → "45,90". */
    static String valorSitef(long centavos) {
        return String.format(Locale.ROOT, "%d,%02d", centavos / 100, centavos % 100);
    }

    public static final class Conflito extends RuntimeException {
        public Conflito(String m) {
            super(m);
        }
    }

    public static final class NaoEncontrada extends RuntimeException {
        public NaoEncontrada() {
            super("Transação não encontrada no agente");
        }
    }
}
