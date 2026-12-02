import { useEffect, useRef, useState } from 'react'
import { CheckCircle, Printer, Settings2, XCircle, AlertTriangle } from 'lucide-react'
import { Modal, Button, StatusBadge, LoadingState } from '@/shared/components/ui'
import type { TerminalPagamento } from '@/types/pagamento'
import {
  ESTADOS_FINAIS, cancelarTef, consultarTef, imprimirComprovante, iniciarTef, responderTef, statusAgente,
  type StatusAgente, type TransacaoTef,
} from '../agenteTef'
import InteracaoTef from './InteracaoTef'

interface Props {
  terminal: TerminalPagamento
  onClose: () => void
}

/**
 * Funções administrativas do SiTef pelo agente TEF deste computador: cancelamento de cartão, reimpressão
 * de comprovante e o que mais o menu do SiTef oferecer. Precisa ser aberta no computador do pinpad.
 */
export default function FuncoesTefModal({ terminal, onClose }: Props) {
  const url = terminal.agenteUrl ?? ''
  const [status, setStatus] = useState<StatusAgente | null | undefined>(undefined)
  const [erro, setErro] = useState('')
  const [tef, setTef] = useState<TransacaoTef | null>(null)
  const [enviando, setEnviando] = useState(false)
  const loopRef = useRef<{ parar: boolean } | null>(null)
  const emAndamento = !!tef && !ESTADOS_FINAIS.includes(tef.estado)

  useEffect(() => {
    statusAgente(url)
      .then(s => {
        setStatus(s)
        if (!s) setErro('O endereço responde, mas não é o SysFlex Agente TEF.')
      })
      .catch((e: Error) => { setStatus(null); setErro(e.message) })
    return () => { if (loopRef.current) loopRef.current.parar = true }
  }, [url])

  async function abrirMenu() {
    setErro('')
    try {
      const t = await iniciarTef(url, { referencia: `SYSFLEX-ADM-${Date.now()}`, tipo: 'ADMINISTRATIVO' })
      setTef(t)
      acompanhar(t.referencia)
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : 'Falha ao chamar o agente TEF')
    }
  }

  async function acompanhar(referencia: string) {
    const loop = { parar: false }
    loopRef.current = loop
    while (!loop.parar) {
      await new Promise(r => setTimeout(r, 500))
      if (loop.parar) return
      try {
        const x = await consultarTef(url, referencia)
        setTef(x)
        if (ESTADOS_FINAIS.includes(x.estado)) return
      } catch { /* tenta no próximo ciclo */ }
    }
  }

  async function responder(perguntaId: number, valor: string) {
    if (!tef) return
    setEnviando(true)
    try { setTef(await responderTef(url, tef.referencia, perguntaId, valor)) } catch { /* acompanhamento mostra */ }
    finally { setEnviando(false) }
  }

  return (
    <Modal title={`Funções TEF — ${terminal.nome}`} maxWidth="lg" onClose={() => { if (!emAndamento) onClose() }}>
      <div className="space-y-4">
        {status === undefined && <LoadingState>Procurando o agente TEF em {url}...</LoadingState>}

        {status && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge tone="success">Agente conectado</StatusBadge>
            <StatusBadge tone={status.modo === 'SITEF' ? 'info' : 'warning'}>
              {status.modo === 'SITEF' ? 'SiTef (cobrança real)' : 'Simulado (não cobra)'}
            </StatusBadge>
            <StatusBadge tone={status.pinpad === 1 ? 'success' : status.pinpad === 0 ? 'danger' : 'neutral'}>
              {status.pinpad === 1 ? 'Pinpad conectado' : status.pinpad === 0 ? 'Pinpad não encontrado' : 'Pinpad: sem leitura'}
            </StatusBadge>
            <span className="text-xs text-gray-500">versão {status.versao}</span>
          </div>
        )}

        {erro && (
          <div className="flex items-start gap-2 text-sm text-danger-600 bg-danger-50 border border-danger-200 rounded-lg p-3">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <span>{erro} Esta tela precisa ser aberta no computador onde o pinpad está ligado.</span>
          </div>
        )}

        {status && !tef && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">
              Abre o menu administrativo do SiTef: cancelamento de cartão, reimpressão de comprovante e demais
              funções. O cancelamento devolve o valor ao cliente no cartão, mas não altera a venda no SysFlex:
              cancele a venda lá também, se for o caso.
            </p>
            <Button variant="primary" onClick={abrirMenu}>
              <Settings2 size={15} /> Abrir menu administrativo
            </Button>
          </div>
        )}

        {tef && emAndamento && (
          <InteracaoTef
            transacao={tef}
            enviando={enviando}
            onResponder={responder}
            onCancelar={() => { cancelarTef(url, tef.referencia).then(setTef).catch(() => undefined) }}
          />
        )}

        {tef && !emAndamento && (
          <div className="space-y-3">
            {tef.estado === 'APROVADA' ? (
              <p className="flex items-center gap-2 text-sm text-success-700">
                <CheckCircle size={16} /> Operação concluída no SiTef
                {tef.resultado.nsu && <span className="text-xs text-gray-500">NSU {tef.resultado.nsu}</span>}
              </p>
            ) : (
              <p className="flex items-center gap-2 text-sm text-danger-600">
                <XCircle size={16} /> {tef.mensagem ?? 'Operação não concluída'}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {(tef.resultado.comprovanteCliente || tef.resultado.comprovanteLoja) && (
                <Button variant="secondary" onClick={() => imprimirComprovante(tef.resultado.comprovanteCliente, tef.resultado.comprovanteLoja)}>
                  <Printer size={15} /> Imprimir comprovante
                </Button>
              )}
              <Button variant="secondary" onClick={() => setTef(null)}>Nova operação</Button>
              <Button variant="ghost" onClick={onClose}>Fechar</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
