import { useEffect, useRef, useState } from 'react'
import { Loader2, CreditCard } from 'lucide-react'
import type { TransacaoTef } from '../agenteTef'

interface Props {
  transacao: TransacaoTef | null
  /** Rótulo enquanto ainda não há resposta do agente */
  aguardando?: string
  enviando: boolean
  onResponder: (perguntaId: number, valor: string) => void
  onCancelar: () => void
}

/**
 * O que o SiTef mostra e pergunta durante uma transação TEF: mensagens para o operador e o cliente,
 * menus (à vista/parcelado, funções administrativas), confirmações e campos a digitar. No menu, as teclas
 * numéricas escolhem a opção.
 */
export default function InteracaoTef({ transacao, aguardando, enviando, onResponder, onCancelar }: Props) {
  const pergunta = transacao?.pergunta
  const [campo, setCampo] = useState('')
  const campoRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setCampo('')
    if (pergunta?.tipo === 'CAMPO') setTimeout(() => campoRef.current?.focus(), 0)
  }, [pergunta?.id, pergunta?.tipo])

  // Atalho: no menu, a tecla do número escolhe a opção
  const responderRef = useRef(onResponder)
  responderRef.current = onResponder
  useEffect(() => {
    if (pergunta?.tipo !== 'MENU' && pergunta?.tipo !== 'SIM_NAO') return
    const onKey = (e: KeyboardEvent) => {
      if (enviando || e.ctrlKey || e.altKey || e.metaKey) return
      if (pergunta.tipo === 'SIM_NAO') {
        if (e.key === 's' || e.key === 'S') { e.preventDefault(); responderRef.current(pergunta.id, '0') }
        if (e.key === 'n' || e.key === 'N') { e.preventDefault(); responderRef.current(pergunta.id, '1') }
        return
      }
      const opcao = pergunta.opcoes?.find(o => o.codigo === e.key)
      if (opcao) { e.preventDefault(); responderRef.current(pergunta.id, opcao.codigo) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pergunta, enviando])

  const mensagem = transacao?.mensagemOperador || aguardando || 'Aguardando o pinpad...'
  const cliente = transacao?.mensagemCliente && transacao.mensagemCliente !== transacao.mensagemOperador
    ? transacao.mensagemCliente : null
  const min = pergunta?.tamanhoMinimo ?? 0
  const max = pergunta?.tamanhoMaximo || undefined
  const campoValido = campo.length >= min && (!max || campo.length <= max)

  return (
    <div className="bg-info-50 border border-info-300 rounded-xl p-4 space-y-3" data-testid="interacao-tef">
      {transacao?.titulo && !pergunta && (
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 text-center">{transacao.titulo}</p>
      )}

      {!pergunta && (
        <div className="text-center space-y-2">
          <Loader2 size={30} className="mx-auto text-primary-600 animate-spin" />
          <p className="text-sm font-medium text-primary-600" role="status">{mensagem}</p>
          {cliente && <p className="text-xs text-gray-500 flex items-center justify-center gap-1"><CreditCard size={12} /> Pinpad: {cliente}</p>}
        </div>
      )}

      {pergunta && (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-gray-800">{pergunta.texto}</p>

          {pergunta.tipo === 'MENU' && (
            <div className="grid gap-1.5">
              {pergunta.opcoes?.map(o => (
                <button
                  key={o.codigo}
                  type="button"
                  disabled={enviando}
                  onClick={() => onResponder(pergunta.id, o.codigo)}
                  className="text-left px-3 py-2 rounded-lg bg-white border border-gray-300 hover:border-primary-500 hover:bg-primary-50 text-sm disabled:opacity-50"
                >
                  <span className="font-mono text-xs text-gray-500 mr-2">{o.codigo}</span>{o.texto}
                </button>
              ))}
            </div>
          )}

          {pergunta.tipo === 'SIM_NAO' && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={enviando} onClick={() => onResponder(pergunta.id, '1')}
                className="py-2.5 rounded-lg bg-gray-200 hover:bg-gray-300 text-sm font-medium disabled:opacity-50">
                Não <span className="text-xs opacity-60">[N]</span>
              </button>
              <button type="button" disabled={enviando} onClick={() => onResponder(pergunta.id, '0')}
                className="py-2.5 rounded-lg bg-success-600 hover:bg-success-500 text-white text-sm font-bold disabled:opacity-50">
                Sim <span className="text-xs font-normal opacity-70">[S]</span>
              </button>
            </div>
          )}

          {pergunta.tipo === 'CAMPO' && (
            <form
              className="flex gap-2"
              onSubmit={e => { e.preventDefault(); if (campoValido && !enviando) onResponder(pergunta.id, campo) }}
            >
              <input
                ref={campoRef}
                aria-label={pergunta.texto}
                type={pergunta.mascarado ? 'password' : 'text'}
                inputMode={pergunta.valorMonetario ? 'decimal' : undefined}
                autoComplete="off"
                maxLength={max}
                value={campo}
                onChange={e => setCampo(e.target.value)}
                placeholder={pergunta.valorMonetario ? 'ex.: 45,90' : undefined}
                className="flex-1 min-w-0 bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
              <button type="submit" disabled={!campoValido || enviando}
                className="px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold disabled:opacity-50">
                OK
              </button>
            </form>
          )}

          {pergunta.tipo === 'TECLA' && (
            <button type="button" disabled={enviando} onClick={() => onResponder(pergunta.id, '')}
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold disabled:opacity-50">
              OK
            </button>
          )}
        </div>
      )}

      <div className="text-center">
        <button type="button" onClick={onCancelar} className="text-xs text-gray-500 hover:text-danger-600">
          Cancelar operação no pinpad
        </button>
      </div>
    </div>
  )
}
