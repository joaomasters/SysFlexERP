import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle, XCircle, Loader2, AlertTriangle, RefreshCw, CreditCard, Keyboard, Printer } from 'lucide-react'
import { api } from '@/shared/api/axios'
import { formatBRL } from '@/shared/utils/mask'
import { CurrencyInput } from '@/shared/components/ui'
import type { PagamentoDTO } from '@/types/venda'
import { ROTULO_PROVEDOR, type TerminalPagamento, type TransacaoTerminal } from '@/types/pagamento'
import {
  ESTADOS_FINAIS, ErroAgente, cancelarTef, confirmarTef, consultarTef, imprimirComprovante, iniciarTef,
  responderTef, statusAgente, type TransacaoTef,
} from '@/modules/pagamento/agenteTef'
import InteracaoTef from '@/modules/pagamento/components/InteracaoTef'
import { useFuncionalidade } from '@/shared/hooks/useFuncionalidade'

/*
 Pagamento com cartão no PDV (tema escuro do console de operação).

 Fluxo, conforme o modo do terminal escolhido:
  - API_NUVEM:    backend envia para a maquininha (Mercado Pago Point / Stone Connect / Veloce Smart TEF);
                  aqui só fazemos polling da transação até sair de PENDENTE.
  - AGENTE_LOCAL: o navegador chama o agente TEF do computador (contrato em
                  docs/MAQUININHAS.md) e repassa a resposta ao backend. Com o SysFlex Agente TEF
                  (SiTef/pinpad), o painel mostra as mensagens e perguntas do SiTef e só confirma a
                  transação no SiTef depois que o SysFlex registrou o pagamento.
  - MANUAL:       operador passa na maquininha e confirma, digitando NSU/autorização.
  - Sem terminal cadastrado: registro manual "livre" (comportamento antigo).

 Pagamentos de terminal vão com transacaoTerminalId — o backend confere no
 fechamento da venda que a transação foi mesmo APROVADA.
*/

type Metodo = 'DEBITO' | 'CREDITO' | 'PIX' | 'VOUCHER'
type Estado = 'idle' | 'enviando' | 'aguardando' | 'tef' | 'confirmar_manual' | 'negado' | 'erro_agente'

const SEM_TERMINAL = 0
const STORAGE_TERMINAL = 'sysflex_pdv_terminal_id'
const INTERVALO_POLLING_MS = 2500
const TIMEOUT_AGENTE_MS = 120_000
const INTERVALO_TEF_MS = 500

interface Props {
  metodo: Metodo
  valor: number
  /** O que falta pagar: cartão, voucher e PIX não dão troco, então não passam disso */
  maximo: number
  setValor: (v: number) => void
  vendaId?: number
  onAprovado: (pagamento: PagamentoDTO) => void
  /** true enquanto há cobrança em andamento — o modal trava troca de método e cancelamento */
  onOcupado: (ocupado: boolean) => void
}

function lerTerminalSalvo(): number | null {
  try {
    const v = localStorage.getItem(STORAGE_TERMINAL)
    return v ? Number(v) : null
  } catch {
    return null
  }
}

function salvarTerminal(id: number) {
  try { localStorage.setItem(STORAGE_TERMINAL, String(id)) } catch { /* modo privado etc. */ }
}

export default function PainelCartao({ metodo, valor, maximo, setValor, vendaId, onAprovado, onOcupado }: Props) {
  const [estado, setEstado]       = useState<Estado>('idle')
  const [mensagem, setMensagem]   = useState('')
  const [parcelas, setParcelas]   = useState(1)
  const [transacao, setTransacao] = useState<TransacaoTerminal | null>(null)
  const [terminalId, setTerminalId] = useState<number | null>(null)
  const [nsu, setNsu]             = useState('')
  const [autorizacao, setAutorizacao] = useState('')
  // Pagamento dividido: o último cartão aprovado fica à vista enquanto o painel já espera o próximo
  const [ultimoAprovado, setUltimoAprovado] = useState('')
  // Pinpad SiTef (funcionalidades.yml → tef-sitef). Desligada: agente local no contrato simples, como antes
  const tefSitef = useFuncionalidade('tef-sitef')
  // SiTef: estado da transação no agente e comprovantes do último cartão aprovado
  const [tef, setTef] = useState<TransacaoTef | null>(null)
  const [tefEnviando, setTefEnviando] = useState(false)
  const [comprovante, setComprovante] = useState<{ cliente?: string; loja?: string } | null>(null)
  const tefLoopRef = useRef<{ parar: boolean } | null>(null)
  const acimaDoMaximo = valor > maximo + 0.009
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // Transações já repassadas como pagamento: o polling pode ver APROVADA mais
  // de uma vez (requisições sobrepostas) e não pode lançar o cartão em dobro.
  const repassadasRef = useRef<Set<number>>(new Set())

  const { data: terminais = [], isLoading } = useQuery<TerminalPagamento[]>({
    queryKey: ['pdv-terminais'],
    queryFn: () => api.get('/pagamento/terminais/disponiveis', { silent: true } as never).then(r => r.data),
    staleTime: 60_000,
  })

  const compativeis = terminais.filter(t => ({
    PIX: t.aceitaPix, DEBITO: t.aceitaDebito, CREDITO: t.aceitaCredito, VOUCHER: t.aceitaVoucher,
  })[metodo])
  const terminal = compativeis.find(t => t.id === terminalId) ?? null
  const maxParcelas = terminal ? terminal.maxParcelas : 12
  const ocupado = estado === 'enviando' || estado === 'aguardando' || estado === 'tef' || estado === 'confirmar_manual' || estado === 'erro_agente'

  // Escolha inicial: o último terminal usado NESTE computador, senão o primeiro compatível.
  useEffect(() => {
    if (isLoading) return
    if (terminalId !== null && (terminalId === SEM_TERMINAL || compativeis.some(t => t.id === terminalId))) return
    const salvo = lerTerminalSalvo()
    const escolhido = compativeis.find(t => t.id === salvo) ?? compativeis[0]
    setTerminalId(escolhido ? escolhido.id : SEM_TERMINAL)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, metodo, terminais])

  useEffect(() => { onOcupado(ocupado) }, [ocupado, onOcupado])
  useEffect(() => { if (parcelas > maxParcelas) setParcelas(maxParcelas) }, [maxParcelas, parcelas])
  // Ao desmontar (troca de método, venda paga): para o polling e destrava o modal
  useEffect(() => () => { pararPolling(); onOcupado(false) }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  function pararPolling() {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
    if (tefLoopRef.current) {
      tefLoopRef.current.parar = true
      tefLoopRef.current = null
    }
  }

  function reiniciar() {
    pararPolling()
    setEstado('idle')
    setMensagem('')
    setTransacao(null)
    setNsu('')
    setAutorizacao('')
  }

  /** Aplica o estado de uma transação vinda do backend. */
  function aplicar(t: TransacaoTerminal) {
    setTransacao(t)
    switch (t.status) {
      case 'APROVADA':
        pararPolling()
        if (repassadasRef.current.has(t.id)) break
        repassadasRef.current.add(t.id)
        prontoParaOProximo([`${formatBRL(t.valor)} aprovado${t.parcelas > 1 ? ` em ${t.parcelas}x` : ''}`,
          t.bandeira, t.nsu && `NSU ${t.nsu}`, t.autorizacao && `Aut. ${t.autorizacao}`].filter(Boolean).join(' · '))
        onAprovado({
          formaPagamento: t.tipo,
          valor: t.valor,
          parcelas: t.parcelas,
          transacaoTerminalId: t.id,
          nsu: t.nsu ?? undefined,
          autorizacao: t.autorizacao ?? undefined,
          bandeira: t.bandeira ?? undefined,
        })
        break
      case 'NEGADA':
      case 'CANCELADA':
      case 'ERRO':
        pararPolling()
        setEstado('negado')
        setMensagem(t.mensagem ?? 'Transação não aprovada')
        break
      default:
        if (t.mensagem) setMensagem(t.mensagem)
    }
  }

  async function iniciar() {
    const valorCentavos = Math.round(valor * 100) / 100
    if (!valorCentavos || acimaDoMaximo) return
    setUltimoAprovado('')
    setComprovante(null)
    setTef(null)

    // Sem maquininha cadastrada: registro manual livre (sem transação no backend)
    if (terminalId === SEM_TERMINAL || !terminal) {
      setEstado('confirmar_manual')
      setMensagem('Passe o cartão na maquininha e confirme abaixo.')
      return
    }
    if (!vendaId) {
      setEstado('negado')
      setMensagem('Abra a venda antes de cobrar no cartão.')
      return
    }

    salvarTerminal(terminal.id)
    setEstado('enviando')
    setMensagem('Enviando para a maquininha...')
    try {
      const { data: t } = await api.post<TransacaoTerminal>('/pagamento/transacoes', {
        terminalId: terminal.id, vendaId, tipo: metodo, parcelas: metodo === 'CREDITO' ? parcelas : 1,
        valor: valorCentavos,
      })
      setTransacao(t)
      if (t.status !== 'PENDENTE') { aplicar(t); return }

      if (t.modoIntegracao === 'API_NUVEM') {
        setEstado('aguardando')
        setMensagem(metodo === 'PIX'
          ? `Aguardando o cliente pagar o PIX na maquininha ${t.terminalNome}...`
          : metodo === 'VOUCHER'
            ? `Aguardando o cartão de vale na maquininha ${t.terminalNome}...`
            : `Aguardando cartão na maquininha ${t.terminalNome}...`)
        pollRef.current = setInterval(async () => {
          try {
            const { data } = await api.get<TransacaoTerminal>(`/pagamento/transacoes/${t.id}`, { silent: true } as never)
            aplicar(data)
          } catch { /* falha momentânea: tenta no próximo ciclo */ }
        }, INTERVALO_POLLING_MS)
      } else if (t.modoIntegracao === 'AGENTE_LOCAL') {
        setEstado('aguardando')
        setMensagem('Aguardando cartão na maquininha...')
        await cobrarNoAgente(t)
      } else {
        setEstado('confirmar_manual')
        setMensagem(`Digite ${formatBRL(t.valor)} na maquininha ${t.terminalNome} e confirme abaixo.`)
      }
    } catch (e: unknown) {
      setEstado('negado')
      setMensagem(mensagemDeErro(e, 'Não foi possível iniciar a cobrança'))
    }
  }

  /** Agente local: o SysFlex Agente TEF (SiTef) se ele responder no /status, senão o contrato simples. */
  async function cobrarNoAgente(t: TransacaoTerminal) {
    // Funcionalidade desligada: comportamento de antes, só o contrato simples
    if (!tefSitef) { await cobrarNoAgenteSimples(t); return }
    try {
      if (await statusAgente(t.agenteUrl ?? '')) { await cobrarNoSitef(t); return }
    } catch (e: unknown) {
      if (!(e instanceof ErroAgente && e.status)) {
        setEstado('erro_agente')
        setMensagem(`Agente TEF não respondeu em ${t.agenteUrl}. Verifique se ele está instalado e aberto neste computador.`)
        return
      }
      // respondeu, mas não é o SysFlex Agente TEF: segue no contrato simples
    }
    await cobrarNoAgenteSimples(t)
  }

  // ── SysFlex Agente TEF (CliSiTef + pinpad) ────────────────────────────────

  const referenciaTef = (t: TransacaoTerminal) => `SYSFLEX-TT-${t.id}`

  async function cobrarNoSitef(t: TransacaoTerminal) {
    const url = t.agenteUrl ?? ''
    if (t.tipo !== 'DEBITO' && t.tipo !== 'CREDITO') {
      setEstado('negado')
      setMensagem('O agente TEF cobra só débito e crédito.')
      return
    }
    setEstado('tef')
    setMensagem('')
    try {
      // a mesma referência devolve a transação que já está no pinpad (ex.: "Tentar de novo")
      setTef(await iniciarTef(url, {
        referencia: referenciaTef(t), tipo: t.tipo, valorCentavos: Math.round(t.valor * 100),
        parcelas: t.parcelas, cupomFiscal: String(t.vendaId),
      }))
    } catch (e: unknown) {
      setEstado('erro_agente')
      setMensagem(e instanceof Error ? e.message : 'Falha ao chamar o agente TEF')
      return
    }
    await acompanharTef(t)
  }

  async function acompanharTef(t: TransacaoTerminal) {
    const url = t.agenteUrl ?? ''
    if (tefLoopRef.current) tefLoopRef.current.parar = true
    const loop = { parar: false }
    tefLoopRef.current = loop
    let falhas = 0
    while (!loop.parar) {
      await new Promise(r => setTimeout(r, INTERVALO_TEF_MS))
      if (loop.parar) return
      let x: TransacaoTef
      try {
        x = await consultarTef(url, referenciaTef(t))
        falhas = 0
      } catch {
        if (++falhas < 10) continue
        tefLoopRef.current = null
        setEstado('erro_agente')
        setMensagem('O agente TEF parou de responder durante a cobrança.')
        return
      }
      if (loop.parar) return
      setTef(x)
      if (ESTADOS_FINAIS.includes(x.estado)) {
        tefLoopRef.current = null
        await concluirTef(t, x)
        return
      }
    }
  }

  /**
   * Fim da transação no SiTef. Aprovada: registra no SysFlex, confirma no SiTef e só então lança o
   * pagamento na venda. Se o SysFlex não registrar, desfaz no SiTef: o cliente não fica cobrado sem a venda.
   */
  async function concluirTef(t: TransacaoTerminal, x: TransacaoTef) {
    const url = t.agenteUrl ?? ''
    const bruta = JSON.stringify({ referencia: x.referencia, estado: x.estado, mensagem: x.mensagem, resultado: x.resultado })
    const respostaBruta = bruta.length <= 20000 ? bruta
      : JSON.stringify({ referencia: x.referencia, estado: x.estado, resultado: { ...x.resultado, comprovanteCliente: undefined, comprovanteLoja: undefined } })

    if (x.estado !== 'APROVADA') {
      await registrarResultado(t.id, { aprovada: false, mensagem: x.mensagem ?? 'Transação não aprovada', respostaBruta })
      return
    }
    let registrada: TransacaoTerminal
    try {
      registrada = (await api.post<TransacaoTerminal>(`/pagamento/transacoes/${t.id}/resultado`, {
        aprovada: true, nsu: x.resultado.nsu ?? null, autorizacao: x.resultado.autorizacao ?? null,
        bandeira: x.resultado.bandeira?.slice(0, 30) ?? null, respostaBruta,
      })).data
    } catch (e: unknown) {
      await confirmarTef(url, x.referencia, false).catch(() => undefined)
      setEstado('negado')
      setMensagem(`${mensagemDeErro(e, 'O SysFlex não registrou o pagamento')}. A transação foi desfeita no SiTef: cobre de novo.`)
      return
    }
    if (registrada.status !== 'APROVADA') {
      await confirmarTef(url, x.referencia, false).catch(() => undefined)
      aplicar(registrada)
      return
    }
    try {
      await confirmarTef(url, x.referencia, true)
    } catch (e: unknown) {
      setEstado('negado')
      setMensagem(`O SiTef não confirmou o pagamento (${e instanceof Error ? e.message : 'sem resposta'}). `
        + 'Ele será desfeito no SiTef: cobre de novo.')
      return
    }
    setComprovante({ cliente: x.resultado.comprovanteCliente, loja: x.resultado.comprovanteLoja })
    aplicar(registrada)
  }

  async function responderSitef(perguntaId: number, valor: string) {
    if (!transacao) return
    setTefEnviando(true)
    try {
      setTef(await responderTef(transacao.agenteUrl ?? '', referenciaTef(transacao), perguntaId, valor))
    } catch { /* pergunta já respondida ou expirada: o acompanhamento mostra o estado atual */ }
    finally { setTefEnviando(false) }
  }

  async function cancelarSitef() {
    if (!transacao) return
    try {
      setTef(await cancelarTef(transacao.agenteUrl ?? '', referenciaTef(transacao)))
    } catch { /* o acompanhamento mostra o estado atual */ }
  }

  /** Contrato simples (agentes de terceiros): POST {agenteUrl}/transaction — ver docs/MAQUININHAS.md */
  async function cobrarNoAgenteSimples(t: TransacaoTerminal) {
    let resposta: Record<string, unknown>
    try {
      const resp = await fetch(`${t.agenteUrl}/transaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: Math.round(t.valor * 100),
          type: t.tipo === 'DEBITO' ? 'DEBIT' : 'CREDIT',
          installments: t.parcelas,
          reference: `SYSFLEX-TT-${t.id}`,
        }),
        signal: AbortSignal.timeout(TIMEOUT_AGENTE_MS),
      })
      if (!resp.ok) throw new Error(`Agente respondeu HTTP ${resp.status}`)
      resposta = await resp.json()
    } catch (e: unknown) {
      setEstado('erro_agente')
      setMensagem(e instanceof Error && e.name !== 'TypeError'
        ? e.message
        : `Agente TEF não respondeu em ${t.agenteUrl}. Verifique se ele está instalado e aberto neste computador.`)
      return
    }

    const aprovada = resposta.status === 'APPROVED' || resposta.approved === true
    await registrarResultado(t.id, {
      aprovada,
      nsu: texto(resposta.nsu),
      autorizacao: texto(resposta.authorizationCode),
      bandeira: texto(resposta.brand),
      mensagem: texto(resposta.message),
      respostaBruta: JSON.stringify(resposta),
    })
  }

  async function registrarResultado(id: number, corpo: Record<string, unknown>) {
    try {
      const { data } = await api.post<TransacaoTerminal>(`/pagamento/transacoes/${id}/resultado`, corpo)
      aplicar(data)
    } catch (e: unknown) {
      setMensagem(mensagemDeErro(e, 'Falha ao registrar o resultado'))
    }
  }

  function confirmarManual(aprovada: boolean) {
    if (transacao) {
      registrarResultado(transacao.id, { aprovada, nsu, autorizacao, mensagem: aprovada ? null : 'Não aprovado (informado pelo operador)' })
      return
    }
    // Registro livre, sem terminal cadastrado
    if (!aprovada) { reiniciar(); return }
    const v = Math.round(valor * 100) / 100
    onAprovado({
      formaPagamento: metodo, valor: v,
      parcelas: metodo === 'CREDITO' ? parcelas : 1,
      nsu: nsu || undefined, autorizacao: autorizacao || undefined,
    })
    prontoParaOProximo([`${formatBRL(v)} registrado manualmente`, nsu && `NSU ${nsu}`].filter(Boolean).join(' · '))
  }

  /** Cartão aprovado: volta ao início para o próximo pagamento (o modal já traz o valor que falta). */
  function prontoParaOProximo(resumo: string) {
    pararPolling()
    setEstado('idle')
    setMensagem('')
    setTransacao(null)
    setNsu('')
    setAutorizacao('')
    setUltimoAprovado(resumo)
  }

  async function cancelar() {
    if (!transacao) { reiniciar(); return }
    try {
      const { data } = await api.post<TransacaoTerminal>(`/pagamento/transacoes/${transacao.id}/cancelar`)
      if (data.status === 'APROVADA') { aplicar(data); return }
      reiniciar()
    } catch {
      // Ex.: o cliente pagou no último segundo — reconsulta para mostrar o estado real
      try {
        const { data } = await api.get<TransacaoTerminal>(`/pagamento/transacoes/${transacao.id}`, { silent: true } as never)
        aplicar(data)
      } catch { /* mantém a tela como está */ }
    }
  }

  // ── Venda manual (outra maquininha, sem integração) ───────────────────────
  const bloqueado = estado !== 'idle' && estado !== 'negado'
  const manual = terminalId === SEM_TERMINAL
  // PIX na maquininha não tem "manual": o QR na tela (Mercado Pago) é a outra opção
  const permiteManual = metodo !== 'PIX'

  function alternarManual() {
    if (bloqueado || !permiteManual) return
    if (!manual) { setTerminalId(SEM_TERMINAL); return }
    const salvo = lerTerminalSalvo()
    const volta = compativeis.find(t => t.id === salvo) ?? compativeis[0]
    if (volta) setTerminalId(volta.id)
  }

  // Botão principal: Enviar para maquininha / Registrar venda manual / Tentar novamente; na confirmação manual, Aprovado
  function acaoPrincipal() {
    if (estado === 'confirmar_manual') { confirmarManual(true); return }
    if ((estado !== 'idle' && estado !== 'negado') || !valor || acimaDoMaximo) return
    reiniciar()
    iniciar()
  }

  // F7 = Venda manual, F8 = botão principal (F1–F6 são do ModalPagamento)
  const alternarRef = useRef(alternarManual)
  alternarRef.current = alternarManual
  const principalRef = useRef(acaoPrincipal)
  principalRef.current = acaoPrincipal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F7') { e.preventDefault(); alternarRef.current() }
      if (e.key === 'F8') { e.preventDefault(); principalRef.current() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-3">
      {/* Seleção de maquininha */}
      {!isLoading && (
        <div className="flex gap-2">
          {compativeis.length > 0 ? (
            <select
              value={terminalId ?? SEM_TERMINAL}
              onChange={e => setTerminalId(Number(e.target.value))}
              disabled={bloqueado}
              className={`flex-1 min-w-0 bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm ${manual ? 'text-gray-500' : ''}`}
            >
              {manual && <option value={SEM_TERMINAL} disabled>Escolha a maquininha integrada…</option>}
              {compativeis.map(t => (
                <option key={t.id} value={t.id}>{t.nome} · {ROTULO_PROVEDOR[t.provedor]}</option>
              ))}
            </select>
          ) : (
            <p className="flex-1 text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
              Nenhuma maquininha integrada para este pagamento.
            </p>
          )}
          {permiteManual && (
            <button
              type="button"
              onClick={alternarManual}
              disabled={bloqueado || (manual && compativeis.length === 0)}
              aria-pressed={manual}
              title="Cobrar em outra maquininha e digitar o comprovante (F7)"
              className={`shrink-0 px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-colors
                          disabled:opacity-60 disabled:cursor-not-allowed ${manual
                            ? 'bg-warning-600 hover:bg-warning-500 text-white'
                            : 'bg-gray-100 hover:bg-gray-200 border border-gray-300 text-gray-700'}`}
            >
              <Keyboard size={14} /> Venda manual <span className="text-xs font-normal opacity-70">[F7]</span>
            </button>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <CurrencyInput
          value={valor}
          onChange={setValor}
          disabled={bloqueado}
          className="flex-1 [&_input]:text-lg [&_input]:font-bold"
        />
        {metodo === 'CREDITO' && (
          <select
            value={parcelas}
            onChange={e => setParcelas(parseInt(e.target.value))}
            disabled={bloqueado}
            className="bg-gray-100 border border-gray-300 rounded-lg px-3 text-sm"
          >
            {Array.from({ length: maxParcelas }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}x</option>)}
          </select>
        )}
      </div>

      {(estado === 'idle' || estado === 'negado') && (
        <>
          {estado === 'idle' && ultimoAprovado && (
            <p className="text-xs text-success-700 flex items-center gap-1.5">
              <CheckCircle size={14} className="shrink-0" /> {ultimoAprovado}
              {comprovante && (comprovante.cliente || comprovante.loja) && (
                <button
                  type="button"
                  onClick={() => imprimirComprovante(comprovante.cliente, comprovante.loja)}
                  className="ml-auto shrink-0 flex items-center gap-1 text-primary-600 hover:underline"
                >
                  <Printer size={13} /> Imprimir comprovante
                </button>
              )}
            </p>
          )}
          {acimaDoMaximo && (
            <p className="text-xs text-danger-600">
              {metodo === 'PIX' ? 'PIX' : metodo === 'VOUCHER' ? 'Voucher' : 'Cartão'} não dá troco: o máximo é {formatBRL(maximo)}.
            </p>
          )}
          {estado === 'negado' && (
            <div className="bg-danger-50 border border-danger-700 rounded-xl p-3 flex items-start gap-2">
              <XCircle size={18} className="text-danger-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-danger-600 font-medium text-sm">Não aprovado</p>
                <p className="text-xs text-gray-500">{mensagem}</p>
              </div>
            </div>
          )}
          <button
            onClick={acaoPrincipal}
            disabled={!valor || acimaDoMaximo}
            className="w-full py-3 bg-blue-600 hover:bg-blue-500 rounded-xl font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-white"
          >
            {estado === 'negado' ? <><RefreshCw size={16} /> Tentar novamente</> : <><CreditCard size={16} /> {terminal ? 'Enviar para maquininha' : 'Registrar venda manual'}</>}
            <span className="text-xs font-normal opacity-70">[F8]</span>
          </button>
        </>
      )}

      {(estado === 'enviando' || estado === 'aguardando') && (
        <div className="bg-info-50 border border-info-300 rounded-xl p-4 text-center space-y-2">
          <Loader2 size={32} className="mx-auto text-primary-600 animate-spin" />
          <p className="text-sm font-medium text-primary-600">{mensagem}</p>
          <p className="text-xs text-gray-500">
            {formatBRL(valor)}{metodo === 'CREDITO' && parcelas > 1 ? ` em ${parcelas}x` : ''}
          </p>
          {estado === 'aguardando' && transacao?.modoIntegracao === 'API_NUVEM' && (
            <button onClick={cancelar} className="text-xs text-gray-500 hover:text-danger-600">
              Cancelar cobrança
            </button>
          )}
        </div>
      )}

      {estado === 'tef' && (
        <InteracaoTef
          transacao={tef}
          aguardando={`Enviando ${formatBRL(valor)} para o pinpad...`}
          enviando={tefEnviando}
          onResponder={responderSitef}
          onCancelar={cancelarSitef}
        />
      )}

      {estado === 'confirmar_manual' && (
        <div className="bg-gray-100 border border-gray-200 rounded-xl p-4 space-y-3">
          <p className="text-sm text-gray-600">{mensagem}</p>
          <div className="grid grid-cols-2 gap-2">
            <input
              placeholder="NSU / DOC"
              value={nsu}
              onChange={e => setNsu(e.target.value)}
              maxLength={50}
              className="bg-card border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            />
            <input
              placeholder="Autorização"
              value={autorizacao}
              onChange={e => setAutorizacao(e.target.value)}
              maxLength={50}
              className="bg-card border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => confirmarManual(false)}
              className="flex-1 py-2.5 rounded-lg bg-gray-200 hover:bg-gray-300 text-sm font-medium"
            >
              Não aprovou
            </button>
            <button
              onClick={() => confirmarManual(true)}
              className="flex-1 py-2.5 rounded-lg bg-success-600 hover:bg-success-500 text-sm font-bold text-white"
            >
              Aprovado <span className="text-xs font-normal opacity-70">[F8]</span>
            </button>
          </div>
        </div>
      )}

      {estado === 'erro_agente' && (
        <div className="bg-warning-100 border border-warning-700 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} className="text-warning-700 shrink-0" />
            <p className="text-warning-700 font-medium text-sm">Agente da maquininha não respondeu</p>
          </div>
          <p className="text-xs text-gray-500">{mensagem}</p>
          <div className="flex flex-wrap gap-3 pt-1 text-xs">
            <button onClick={() => transacao && cobrarNoAgente(transacao)} className="text-primary-600 hover:text-primary-600 flex items-center gap-1">
              <RefreshCw size={12} /> Tentar de novo
            </button>
            <button
              onClick={() => {
                setEstado('confirmar_manual')
                setMensagem('Se o cartão foi aprovado na maquininha, informe o comprovante.')
              }}
              className="text-gray-600 hover:text-gray-900"
            >
              Concluir manualmente
            </button>
            <button onClick={cancelar} className="text-gray-500 hover:text-danger-600">Cancelar</button>
          </div>
        </div>
      )}
    </div>
  )
}

function texto(v: unknown): string | null {
  return v === undefined || v === null || v === '' ? null : String(v)
}

function mensagemDeErro(e: unknown, padrao: string): string {
  const resp = (e as { response?: { data?: { message?: string } } })?.response
  return resp?.data?.message ?? (e instanceof Error ? e.message : padrao)
}
