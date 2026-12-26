import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  X, Banknote, CreditCard, Smartphone, BookOpen, FileCheck, Ticket,
  CheckCircle, Loader2, Trash2, Copy, Printer, ReceiptText,
} from 'lucide-react'
import { api } from '@/shared/api/axios'
import toast from 'react-hot-toast'
import type { PagamentoDTO } from '@/types/venda'
import type { TerminalPagamento } from '@/types/pagamento'
import { formatBRL } from '@/shared/utils/mask'
import { CurrencyInput } from '@/shared/components/ui'
import PainelCartao from './PainelCartao'

// ─── tipos internos ──────────────────────────────────────────────────────────
type Metodo  = 'DINHEIRO' | 'DEBITO' | 'CREDITO' | 'VOUCHER' | 'PIX' | 'CHEQUE' | 'FIADO'
type PixStatus   = 'idle' | 'gerando' | 'aguardando' | 'aprovado' | 'erro'
/** Como a venda é finalizada: cupom não fiscal (impressora) ou NFC-e autorizada na SEFAZ. */
export type ModalidadeVenda = 'NAO_FISCAL' | 'FISCAL'

interface Props {
  totalVenda: number
  vendaId?:   number
  onConfirmar: (pagamentos: PagamentoDTO[], modalidade: ModalidadeVenda) => void
  onCancelar:  () => void
  /** Outra janela por cima (ex.: "CPF na nota?"): os atalhos deste modal ficam desligados */
  pausado?:    boolean
  /** Emissão de NFC-e ligada na configuração fiscal: sem ela, o botão NFC-e fica desabilitado. */
  nfceHabilitada?: boolean
  /** Configuração fiscal em "toda venda" (modo TODAS): o não fiscal fica desabilitado. */
  nfceObrigatoria?: boolean
}

// Tema escuro proposital — este modal faz parte do console de operação do
// PDV (ver nota em PDVPage.tsx). Os campos de valor usam o mesmo
// CurrencyInput (máscara "caixa eletrônico") do resto do sistema, só que
// com a variante `dark`.
const brl = formatBRL
// Atalhos de "valor recebido" no dinheiro: as notas acima do que falta pagar
const NOTAS = [5, 10, 20, 50, 100, 200]

// ─── metadados dos métodos ────────────────────────────────────────────────────
// F1 a F6 na ordem antiga; o Voucher (vale-alimentação/refeição) veio depois e ficou com o F9,
// porque F7 é a "Venda manual" do PainelCartao e F8 o botão de confirmar
const METODOS: { value: Metodo; label: string; icon: React.ElementType; cor: string; atalho: string }[] = [
  { value: 'DINHEIRO', label: 'Dinheiro',  icon: Banknote,    cor: 'bg-success-600', atalho: 'F1' },
  { value: 'DEBITO',   label: 'Débito',    icon: CreditCard,  cor: 'bg-blue-600',    atalho: 'F2' },
  { value: 'CREDITO',  label: 'Crédito',   icon: CreditCard,  cor: 'bg-violet-600',  atalho: 'F3' },
  { value: 'VOUCHER',  label: 'Voucher',   icon: Ticket,      cor: 'bg-rose-600',    atalho: 'F9' },
  { value: 'PIX',      label: 'PIX',       icon: Smartphone,  cor: 'bg-teal-600',    atalho: 'F4' },
  { value: 'CHEQUE',   label: 'Cheque',    icon: FileCheck,   cor: 'bg-warning-600',   atalho: 'F5' },
  { value: 'FIADO',    label: 'Fiado',     icon: BookOpen,    cor: 'bg-orange-600',  atalho: 'F6' },
]

export default function ModalPagamento({
  totalVenda, vendaId, onConfirmar, onCancelar, pausado = false, nfceHabilitada = false, nfceObrigatoria = false,
}: Props) {
  const pausadoRef = useRef(pausado)
  pausadoRef.current = pausado
  const [pagamentos,  setPagamentos]  = useState<PagamentoDTO[]>([])
  const [metodo,      setMetodo]      = useState<Metodo>('DINHEIRO')

  // ── Dinheiro / Cheque / Fiado ─────────────────────────────────────────────
  const [valor,       setValor]       = useState(0)
  const [chequeBanco, setChequeBanco] = useState('')
  const [chequeNum,   setChequeNum]   = useState('')
  const [chequeTit,   setChequeTit]   = useState('')

  // ── Cartão (Débito / Crédito) — estado vive no PainelCartao ───────────────
  const [cartaoOcupado, setCartaoOcupado] = useState(false)
  // Pagamento de maquininha já aprovado que o operador pediu para remover
  const [confirmandoRemocao, setConfirmandoRemocao] = useState<number | null>(null)

  // ── PIX ───────────────────────────────────────────────────────────────────
  const [pixSt,       setPixSt]       = useState<PixStatus>('idle')
  const [pixQr,       setPixQr]       = useState('')           // pix copia-e-cola
  const [pixImg,      setPixImg]      = useState('')           // base64
  const [pixMpId,     setPixMpId]     = useState('')
  const pixPollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // Maquininha que aceita PIX (Veloce): o QR aparece nela e o dinheiro cai na adquirente.
  // Mesma consulta do PainelCartao, então vem do cache.
  const { data: terminais = [] } = useQuery<TerminalPagamento[]>({
    queryKey: ['pdv-terminais'],
    queryFn: () => api.get('/pagamento/terminais/disponiveis', { silent: true } as never).then(r => r.data),
    staleTime: 60_000,
  })
  const temPixMaquininha = terminais.some(t => t.aceitaPix)
  const [pixNaTela, setPixNaTela] = useState(false)
  const pixNaMaquininha = temPixMaquininha && !pixNaTela

  const totalPago = pagamentos.reduce((s: number, p: PagamentoDTO) => s + p.valor, 0)
  const restante  = Math.max(0, totalVenda - totalPago)
  const troco     = totalPago > totalVenda ? totalPago - totalVenda : 0
  const pago      = totalPago >= totalVenda - 0.009
  // Pagamento dividido: só dinheiro e cheque podem passar do que falta (o excesso vira troco)
  const semTroco  = metodo !== 'DINHEIRO' && metodo !== 'CHEQUE'
  const acimaDoRestante = semTroco && valor > restante + 0.009

  // A cada pagamento lançado (ou total corrigido pela conferência), o valor já vem com o que falta
  useEffect(() => {
    setValor(restante > 0 ? Math.round(restante * 100) / 100 : 0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalPago, totalVenda])

  // F1–F6 e F9 escolhem o método, como clicar no botão (inclusive travado com cobrança em andamento)
  const escolherRef = useRef<(tecla: string) => void>(() => undefined)
  escolherRef.current = (tecla: string) => {
    const m = METODOS.find(x => x.atalho === tecla)
    if (m && (!cartaoOcupado || m.value === metodo)) setMetodo(m.value)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pausadoRef.current) return
      if (!METODOS.some(m => m.atalho === e.key)) return
      e.preventDefault()  // F1 (ajuda) e F5 (recarregar) do navegador não podem disparar aqui
      escolherRef.current(e.key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Preenche valor com o restante quando muda de método
  useEffect(() => {
    setValor(restante > 0 ? restante : 0)
    setPixSt('idle')
    stopPixPoll()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metodo])

  // ── helpers gerais ─────────────────────────────────────────────────────────
  function addPagamento(forma: Metodo, v: number, extra?: Partial<PagamentoDTO>) {
    if (v <= 0) return
    const novoPag: PagamentoDTO = { formaPagamento: forma, valor: v, ...extra }
    setPagamentos((prev: PagamentoDTO[]) => [...prev, novoPag])
  }

  function removePagamento(i: number) {
    // Cartão aprovado em maquininha integrada: o dinheiro já foi cobrado do
    // cliente — remover daqui não estorna. Pede confirmação explícita.
    if (pagamentos[i]?.transacaoTerminalId && confirmandoRemocao !== i) {
      setConfirmandoRemocao(i)
      return
    }
    setConfirmandoRemocao(null)
    setPagamentos((prev: PagamentoDTO[]) => prev.filter((_: PagamentoDTO, idx: number) => idx !== i))
  }

  // ── Dinheiro / Fiado ──────────────────────────────────────────────────────
  function confirmarDinheiro() {
    if (!valor) return
    if (acimaDoRestante) { toast.error(`Fiado não dá troco: o máximo é ${brl(restante)}.`); return }
    addPagamento(metodo, valor)
  }

  // ── Cheque ────────────────────────────────────────────────────────────────
  function confirmarCheque() {
    if (!valor || !chequeBanco || !chequeNum) {
      toast.error('Preencha banco e número do cheque')
      return
    }
    addPagamento('CHEQUE', valor, {
      chequeBanco,
      chequeNumero: chequeNum,
      chequeTitular: chequeTit,
    })
    setChequeBanco('')
    setChequeNum('')
    setChequeTit('')
  }

  // ── Cartão ────────────────────────────────────────────────────────────────
  function cartaoAprovado(p: PagamentoDTO) {
    setPagamentos((prev: PagamentoDTO[]) => [...prev, p])
  }

  // ── PIX ───────────────────────────────────────────────────────────────────
  const stopPixPoll = useCallback(() => {
    if (pixPollRef.current) {
      clearInterval(pixPollRef.current)
      pixPollRef.current = null
    }
  }, [])

  useEffect(() => () => stopPixPoll(), [stopPixPoll])

  async function gerarPix() {
    const v = valor
    if (!v) return
    if (acimaDoRestante) { toast.error(`PIX não dá troco: o máximo é ${brl(restante)}.`); return }

    setPixSt('gerando')
    setPixQr('')
    setPixImg('')

    try {
      const { data } = await api.post('/pagamento/pix/criar', {
        valor:   v,
        vendaId: vendaId ?? null,
      })
      setPixQr(data.qrCode)
      setPixImg(data.qrCodeBase64)
      setPixMpId(data.mpPaymentId)
      setPixSt('aguardando')

      // Polling a cada 3s
      pixPollRef.current = setInterval(async () => {
        try {
          const { data: st } = await api.get(`/pagamento/pix/status/${data.mpPaymentId}`)
          if (st.status === 'APROVADO') {
            stopPixPoll()
            setPixSt('aprovado')
            addPagamento('PIX', v, { referenciaExterna: String(data.mpPaymentId) })
            toast.success('PIX confirmado! ✓')
          } else if (st.status === 'EXPIRADO') {
            stopPixPoll()
            setPixSt('erro')
            toast.error('PIX expirado. Gere um novo.')
          }
        } catch { /* ignora erros de polling */ }
      }, 3000)

    } catch (e: unknown) {
      setPixSt('erro')
      const msg = e instanceof Error ? e.message : 'Erro ao gerar PIX'
      toast.error(msg)
    }
  }

  function copiarPix() {
    if (!pixQr) return
    navigator.clipboard.writeText(pixQr).then(() => toast.success('Copiado!'))
  }

  // ── Confirmar venda ────────────────────────────────────────────────────────
  // Duas modalidades lado a lado: impressora (não fiscal) e NFC-e. Apertar F10/F11 duas vezes,
  // ou um e depois o outro, não pode fechar a venda duas vezes.
  const naoFiscalLiberado = !nfceObrigatoria
  const fiscalLiberado = nfceHabilitada
  const finalizandoRef = useRef(false)
  function confirmarVenda(modalidade: ModalidadeVenda) {
    if (!pago || finalizandoRef.current) return
    if (modalidade === 'NAO_FISCAL' && !naoFiscalLiberado) {
      toast.error('Esta loja emite NFC-e em toda venda: finalize pela NFC-e (F11).')
      return
    }
    if (modalidade === 'FISCAL' && !fiscalLiberado) {
      toast.error('A emissão de NFC-e está desligada. Ligue em Fiscal → Emissão de Notas.')
      return
    }
    finalizandoRef.current = true
    stopPixPoll()
    onConfirmar(pagamentos, modalidade)
    setTimeout(() => { finalizandoRef.current = false }, 3000)
  }

  // F8 = botão de confirmar da forma de pagamento (✓ do dinheiro/fiado, cheque, Gerar QR);
  // no cartão e no PIX na maquininha, o próprio PainelCartao trata o F8.
  // F10 = Finalizar não fiscal (impressora); F11 = Finalizar com NFC-e;
  // Esc = Cancelar (travado durante cobrança na maquininha).
  const atalhoRodapeRef = useRef<(e: KeyboardEvent) => void>(() => undefined)
  atalhoRodapeRef.current = (e: KeyboardEvent) => {
    if (e.key === 'F10') {
      e.preventDefault()
      confirmarVenda('NAO_FISCAL')
    } else if (e.key === 'F11') {
      e.preventDefault()  // F11 do navegador (tela cheia) não pode disparar aqui
      confirmarVenda('FISCAL')
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (!cartaoOcupado) onCancelar()
    } else if (e.key === 'F8' && !pago) {
      if (metodo === 'DINHEIRO' || metodo === 'FIADO') { e.preventDefault(); confirmarDinheiro() }
      else if (metodo === 'CHEQUE') { e.preventDefault(); confirmarCheque() }
      else if (metodo === 'PIX' && !pixNaMaquininha && (pixSt === 'idle' || pixSt === 'erro') && valor) {
        e.preventDefault(); gerarPix()
      }
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (!pausadoRef.current) atalhoRodapeRef.current(e) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ════════════════════════════════════════════════════════════════════════════
  //  RENDER
  // ════════════════════════════════════════════════════════════════════════════
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-2xl w-full max-w-lg shadow-2xl text-gray-900 flex flex-col max-h-[95vh]">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
          <h2 className="text-lg font-bold">Pagamento</h2>
          <button
            onClick={onCancelar}
            disabled={cartaoOcupado}
            title={cartaoOcupado ? 'Finalize ou cancele a cobrança no cartão primeiro' : undefined}
            className="p-1 hover:text-danger-600 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-4 space-y-4">

          {/* ── Totais ───────────────────────────────────────────────────── */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-gray-100 rounded-xl p-3">
              <p className="text-xs text-gray-500 mb-1">Total</p>
              <p className="text-xl font-black tabular-nums">{brl(totalVenda)}</p>
            </div>
            <div className="bg-gray-100 rounded-xl p-3">
              <p className="text-xs text-gray-500 mb-1">Pago</p>
              <p className="text-xl font-black tabular-nums text-success-700">{brl(totalPago)}</p>
            </div>
            <div className={`rounded-xl p-3 ${troco > 0 ? 'bg-warning-100' : restante > 0 ? 'bg-danger-50' : 'bg-success-50'}`}>
              <p className="text-xs text-gray-500 mb-1">{troco > 0 ? 'Troco' : 'Restante'}</p>
              <p className={`text-xl font-black tabular-nums ${troco > 0 ? 'text-warning-700' : restante > 0 ? 'text-danger-600' : 'text-success-700'}`}>
                {brl(troco > 0 ? troco : restante)}
              </p>
            </div>
          </div>

          {/* ── Pagamentos adicionados ───────────────────────────────────── */}
          {pagamentos.length > 0 && (
            <div className="space-y-1">
              {pagamentos.map((p, i) => (
                <div key={i} className="bg-gray-100 rounded-lg px-3 py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle size={14} className="text-success-700 shrink-0" />
                      <span className="text-gray-600">{p.formaPagamento}</span>
                      {p.parcelas && p.parcelas > 1 && <span className="text-xs text-gray-500">{p.parcelas}x</span>}
                      {(p.bandeira || p.nsu) && (
                        <span className="text-xs text-gray-500">{[p.bandeira, p.nsu && `NSU ${p.nsu}`].filter(Boolean).join(' · ')}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums font-medium">{brl(p.valor)}</span>
                      <button onClick={() => removePagamento(i)} className="text-gray-400 hover:text-danger-600">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  {confirmandoRemocao === i && (
                    <div className="mt-2 pt-2 border-t border-gray-200 text-xs space-y-1.5">
                      <p className="text-warning-700">
                        Este cartão já foi APROVADO na maquininha. Remover daqui não devolve o dinheiro:
                        faça o cancelamento/estorno na própria maquininha.
                      </p>
                      <div className="flex gap-3">
                        <button onClick={() => removePagamento(i)} className="text-danger-600 hover:text-danger-700 font-medium">
                          Já estornei, remover
                        </button>
                        <button onClick={() => setConfirmandoRemocao(null)} className="text-gray-500 hover:text-gray-900">
                          Manter
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ── Seletor de método ────────────────────────────────────────── */}
          {!pago && (
            <>
              {pagamentos.length > 0 && (
                <p className="text-sm text-warning-700 bg-warning-100 border border-warning-300 rounded-lg px-3 py-2">
                  Pago {brl(totalPago)} · falta <strong className="tabular-nums">{brl(restante)}</strong>.
                  Escolha a próxima forma (F1–F6, F9).
                </p>
              )}
              <div className="grid grid-cols-4 gap-2">
                {METODOS.map(m => {
                  const Icon = m.icon
                  const ativo = metodo === m.value
                  return (
                    <button
                      key={m.value}
                      onClick={() => setMetodo(m.value)}
                      disabled={cartaoOcupado && !ativo}
                      className={`flex flex-col items-center gap-1.5 py-3 rounded-xl text-xs font-medium transition-all
                        disabled:opacity-40 disabled:cursor-not-allowed
                        ${ativo ? m.cor + ' text-white shadow-lg scale-105' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}
                    >
                      <Icon size={20} />
                      <span>{m.label} <span className="font-normal opacity-60">[{m.atalho}]</span></span>
                    </button>
                  )
                })}
              </div>

              {/* ── Painel Dinheiro / Fiado ─────────────────────────────── */}
              {(metodo === 'DINHEIRO' || metodo === 'FIADO') && (
                <div className="space-y-3">
                  {metodo === 'DINHEIRO' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-gray-500">Valor recebido do cliente:</span>
                      <button type="button" onClick={() => setValor(restante)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors
                          ${valor === restante ? 'bg-success-700 text-white' : 'bg-gray-100 text-gray-400 hover:bg-gray-200'}`}>
                        Exato
                      </button>
                      {NOTAS.filter(n => n > restante).slice(0, 4).map(n => (
                        <button key={n} type="button" onClick={() => setValor(n)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums transition-colors
                            ${valor === n ? 'bg-success-700 text-white' : 'bg-gray-100 text-gray-400 hover:bg-gray-200'}`}>
                          {brl(n)}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <CurrencyInput
                      value={valor}
                      onChange={setValor}
                      onKeyDown={e => e.key === 'Enter' && confirmarDinheiro()}
                      autoFocus
                      className="flex-1 [&_input]:text-lg [&_input]:font-bold"
                    />
                    <button
                      onClick={confirmarDinheiro}
                      aria-label="Lançar pagamento"
                      title="Lançar este valor (Enter ou F8)"
                      className="px-4 bg-success-600 hover:bg-success-500 rounded-lg font-bold transition-colors flex items-center gap-1.5 text-white"
                    >
                      ✓ <span className="text-xs font-normal opacity-70">[F8]</span>
                    </button>
                  </div>
                  {acimaDoRestante && (
                    <p className="text-xs text-danger-600">Fiado não dá troco: o máximo é {brl(restante)}.</p>
                  )}
                  {metodo === 'DINHEIRO' && valor > restante + 0.009 && (
                    <div className="flex items-center justify-between rounded-xl border border-warning-300 bg-warning-100 px-4 py-3">
                      <span className="text-sm font-semibold text-warning-800">Troco para o cliente</span>
                      <span className="text-2xl font-black tabular-nums text-warning-700">{brl(valor - restante)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* ── Painel Cartão (Débito / Crédito / Voucher) ─────────── */}
              {(metodo === 'DEBITO' || metodo === 'CREDITO' || metodo === 'VOUCHER') && (
                <PainelCartao
                  key={metodo}
                  metodo={metodo}
                  valor={valor}
                  maximo={restante}
                  setValor={setValor}
                  vendaId={vendaId}
                  onAprovado={cartaoAprovado}
                  onOcupado={setCartaoOcupado}
                />
              )}

              {/* ── Painel PIX ─────────────────────────────────────────── */}
              {metodo === 'PIX' && temPixMaquininha && (
                <div className="grid grid-cols-2 gap-1 bg-gray-100 rounded-lg p-1 text-sm">
                  {[{ naTela: false, rotulo: 'Na maquininha' }, { naTela: true, rotulo: 'QR na tela' }].map(o => (
                    <button
                      key={o.rotulo}
                      onClick={() => setPixNaTela(o.naTela)}
                      disabled={cartaoOcupado || pixSt === 'aguardando'}
                      className={`py-1.5 rounded-md font-medium transition-colors disabled:opacity-50 ${
                        pixNaTela === o.naTela ? 'bg-teal-600 text-white' : 'text-gray-500 hover:text-gray-900'}`}
                    >
                      {o.rotulo}
                    </button>
                  ))}
                </div>
              )}
              {metodo === 'PIX' && pixNaMaquininha && (
                <PainelCartao
                  key="PIX"
                  metodo="PIX"
                  valor={valor}
                  maximo={restante}
                  setValor={setValor}
                  vendaId={vendaId}
                  onAprovado={cartaoAprovado}
                  onOcupado={setCartaoOcupado}
                />
              )}
              {metodo === 'PIX' && !pixNaMaquininha && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <CurrencyInput
                      value={valor}
                      onChange={setValor}
                      disabled={pixSt === 'aguardando' || pixSt === 'aprovado'}
                      className="flex-1 [&_input]:text-lg [&_input]:font-bold [&_input]:focus:border-teal-500"
                    />
                    {(pixSt === 'idle' || pixSt === 'erro') ? (
                      <button
                        onClick={gerarPix}
                        disabled={!valor || acimaDoRestante}
                        className="px-4 bg-teal-600 hover:bg-teal-500 rounded-lg font-bold transition-colors disabled:opacity-50 text-white"
                      >
                        Gerar QR <span className="text-xs font-normal opacity-70">[F8]</span>
                      </button>
                    ) : null}
                  </div>

                  {pixSt === 'gerando' && (
                    <div className="flex items-center gap-2 text-teal-700 text-sm">
                      <Loader2 size={16} className="animate-spin" /> Gerando QR Code...
                    </div>
                  )}

                  {pixSt === 'aguardando' && (
                    <div className="space-y-3">
                      {/* QR Code */}
                      {pixImg && (
                        <div className="flex justify-center">
                          <div className="bg-white p-3 rounded-xl">
                            <img
                              src={`data:image/png;base64,${pixImg}`}
                              alt="QR Code PIX"
                              className="w-48 h-48 object-contain"
                            />
                          </div>
                        </div>
                      )}

                      {/* Pix Copia e Cola */}
                      {pixQr && (
                        <div className="bg-gray-100 rounded-lg p-3 space-y-2">
                          <p className="text-xs text-gray-500">Pix Copia e Cola</p>
                          <p className="text-xs text-teal-700 break-all font-mono leading-relaxed line-clamp-3">
                            {pixQr}
                          </p>
                          <button
                            onClick={copiarPix}
                            className="flex items-center gap-1.5 text-xs text-teal-700 hover:text-teal-600"
                          >
                            <Copy size={12} /> Copiar código
                          </button>
                        </div>
                      )}

                      <div className="flex items-center gap-2 text-sm text-teal-700 justify-center">
                        <Loader2 size={14} className="animate-spin" />
                        Aguardando pagamento...
                      </div>
                      <button
                        onClick={() => { stopPixPoll(); setPixSt('idle'); setPixMpId('') }}
                        className="text-xs text-gray-500 hover:text-gray-600 w-full text-center"
                      >
                        Cancelar e gerar novo
                      </button>
                    </div>
                  )}

                  {pixSt === 'aprovado' && (
                    <div className="bg-success-50 border border-success-700 rounded-xl p-4 flex items-center gap-3">
                      <CheckCircle size={28} className="text-success-700 shrink-0" />
                      <div>
                        <p className="font-bold text-success-700">PIX confirmado!</p>
                        <p className="text-xs text-gray-500">ID: {pixMpId}</p>
                      </div>
                    </div>
                  )}

                  {pixSt === 'erro' && (
                    <p className="text-sm text-danger-600 text-center">
                      Não foi possível gerar o PIX. Veja o motivo na mensagem acima.
                    </p>
                  )}
                </div>
              )}

              {/* ── Painel Cheque ───────────────────────────────────────── */}
              {metodo === 'CHEQUE' && (
                <div className="space-y-3">
                  <CurrencyInput
                    value={valor}
                    onChange={setValor}
                    placeholder="Valor do cheque"
                    className="[&_input]:text-lg [&_input]:font-bold"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      placeholder="Banco"
                      value={chequeBanco}
                      onChange={e => setChequeBanco(e.target.value)}
                      className="bg-gray-100 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-warning-500"
                    />
                    <input
                      placeholder="Nº do Cheque *"
                      value={chequeNum}
                      onChange={e => setChequeNum(e.target.value)}
                      className="bg-gray-100 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-warning-500"
                    />
                  </div>
                  <input
                    placeholder="Titular do cheque"
                    value={chequeTit}
                    onChange={e => setChequeTit(e.target.value)}
                    className="w-full bg-gray-100 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-warning-500"
                  />
                  <button
                    onClick={confirmarCheque}
                    disabled={!valor || !chequeBanco || !chequeNum}
                    className="w-full py-3 bg-warning-600 hover:bg-warning-500 rounded-xl font-bold transition-colors disabled:opacity-50 text-white"
                  >
                    Registrar Cheque <span className="text-xs font-normal opacity-70">[F8]</span>
                  </button>
                </div>
              )}
            </>
          )}

          {/* ── Venda Paga ── banner ─────────────────────────────────────── */}
          {pago && (
            <div className="bg-success-50 border border-success-700 rounded-xl p-4 flex items-center gap-3">
              <CheckCircle size={28} className="text-success-700 shrink-0" />
              <div>
                <p className="font-bold text-success-700">Pagamento completo!</p>
                {troco > 0 && <p className="text-sm text-warning-700">Troco a devolver: {brl(troco)}</p>}
              </div>
            </div>
          )}
        </div>

        {/* ── Footer: as duas modalidades lado a lado + Cancelar ───────────── */}
        <div className="px-6 py-4 border-t border-gray-200 space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-3">
            <BotaoModalidade
              icone={Printer}
              titulo="Não fiscal"
              descricao="Finalizar e imprimir comprovante"
              tecla="F10"
              ariaLabel="Finalizar venda não fiscal"
              cor="bg-success-600 hover:bg-success-500"
              habilitado={pago && naoFiscalLiberado}
              motivo={!naoFiscalLiberado ? 'Esta loja emite NFC-e em toda venda' : undefined}
              onClick={() => confirmarVenda('NAO_FISCAL')}
            />
            <BotaoModalidade
              icone={ReceiptText}
              titulo="NFC-e"
              descricao="Emitir nota fiscal (SEFAZ)"
              tecla="F11"
              ariaLabel="Finalizar venda com NFC-e"
              cor="bg-primary-600 hover:bg-primary-500"
              habilitado={pago && fiscalLiberado}
              motivo={!fiscalLiberado ? 'Emissão de NFC-e desligada' : undefined}
              onClick={() => confirmarVenda('FISCAL')}
            />
          </div>
          <button
            onClick={onCancelar}
            disabled={cartaoOcupado}
            className="w-full py-2 rounded-xl bg-gray-200 hover:bg-gray-300 text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Cancelar <span className="text-xs font-normal opacity-60">[Esc]</span>
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Botão de uma modalidade de finalização. Ícone, título e cor diferentes para a operadora não
 * confundir: verde com impressora = não fiscal; azul com nota = NFC-e.
 */
function BotaoModalidade({ icone: Icon, titulo, descricao, tecla, ariaLabel, cor, habilitado, motivo, onClick }: {
  icone: React.ElementType
  titulo: string
  descricao: string
  tecla: string
  ariaLabel: string
  cor: string
  habilitado: boolean
  /** Por que a modalidade não está disponível nesta loja. */
  motivo?: string
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      disabled={!habilitado}
      aria-label={ariaLabel}
      title={motivo}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-colors text-white
                  disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed ${cor}`}
    >
      <Icon size={28} className="shrink-0" />
      <span className="min-w-0">
        <span className="block font-bold text-sm">
          {titulo} <span className="text-xs font-normal opacity-70">[{tecla}]</span>
        </span>
        <span className="block text-[11px] leading-tight opacity-80">{motivo ?? descricao}</span>
      </span>
    </button>
  )
}
