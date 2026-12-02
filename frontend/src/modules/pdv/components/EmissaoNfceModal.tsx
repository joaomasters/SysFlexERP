import { useEffect, useRef } from 'react'
import { AlertTriangle, Loader2, Printer, ReceiptText, RefreshCw, Search, XCircle } from 'lucide-react'
import { formatBRL } from '@/shared/utils/mask'
import { ROTULO_STATUS_DOCUMENTO } from '@/types/fiscal'
import type { Nfce } from '@/types/fiscal'

export type FaseEmissao = 'emitindo' | 'consultando' | 'falhou'

interface Props {
  vendaId: number
  total: number
  fase: FaseEmissao
  /** Último documento da venda (o que voltou da SEFAZ ou ficou gravado); null = nem chegou a ser criado. */
  nfce: Nfce | null
  /** O que deu errado, como a SEFAZ/o provedor ou o servidor disseram. */
  erro: string | null
  onTentarNovamente: () => void
  onConsultar: () => void
  /** A operadora desiste da NFC-e: a venda (já gravada) sai com o comprovante não fiscal. */
  onConcluirNaoFiscal: () => void
}

/** Pode ter sido autorizada: só a consulta pela chave resolve; emitir de novo arriscaria duplicidade. */
const EM_ABERTO = ['PENDENTE', 'DESCONHECIDO']

/**
 * Emissão da NFC-e escolhida no pagamento. A venda fiscal só termina com a autorização da SEFAZ:
 * enquanto isso a janela não fecha sozinha, e em rejeição/falha diz o motivo e o que fazer.
 * Tentar de novo reenvia a MESMA venda (o servidor nunca duplica a venda nem a nota autorizada).
 */
export default function EmissaoNfceModal({
  vendaId, total, fase, nfce, erro, onTentarNovamente, onConsultar, onConcluirNaoFiscal,
}: Props) {
  const ocupado = fase !== 'falhou'
  const emAberto = nfce != null && EM_ABERTO.includes(nfce.status)
  // Denegada é definitiva (irregularidade do emitente ou destinatário): outra tentativa daria o mesmo
  const podeTentar = !emAberto && nfce?.status !== 'DENEGADA'
  const principal = emAberto ? onConsultar : podeTentar ? onTentarNovamente : undefined

  const principalRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (!ocupado) principalRef.current?.focus() }, [ocupado])

  const titulo = ocupado
    ? (fase === 'consultando' ? 'Consultando a SEFAZ…' : 'Emitindo NFC-e…')
    : emAberto ? 'Sem resposta da SEFAZ'
    : nfce?.status === 'REJEITADA' ? 'NFC-e rejeitada pela SEFAZ'
    : nfce?.status === 'DENEGADA' ? 'NFC-e denegada pela SEFAZ'
    : 'NFC-e não emitida'

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-4">
      <div role="dialog" aria-modal="true" aria-label="Emissão da NFC-e"
           className="bg-card border border-gray-200 rounded-2xl w-full max-w-md p-6 space-y-4 text-gray-900">
        <div className="text-center space-y-1">
          {ocupado
            ? <Loader2 size={32} className="mx-auto text-primary-600 animate-spin" />
            : emAberto
              ? <AlertTriangle size={32} className="mx-auto text-warning-600" />
              : <XCircle size={32} className="mx-auto text-danger-600" />}
          <h2 className="text-lg font-bold">{titulo}</h2>
          <p className="text-xs text-gray-500">
            Venda #{vendaId} · {formatBRL(total)}
            {nfce && <> · NFC-e série {nfce.serie} nº {nfce.numero}</>}
          </p>
        </div>

        {ocupado && (
          <p className="text-sm text-center text-gray-600">
            Aguardando a autorização da SEFAZ. A venda fiscal só é concluída depois dela.
          </p>
        )}

        {!ocupado && (
          <>
            <div className={`rounded-xl border px-4 py-3 text-sm space-y-1
                            ${emAberto ? 'border-warning-300 bg-warning-50' : 'border-danger-200 bg-danger-50'}`}>
              {nfce && (
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Situação: {ROTULO_STATUS_DOCUMENTO[nfce.status] ?? nfce.status}
                </p>
              )}
              <p className={emAberto ? 'text-warning-800' : 'text-danger-700'}>
                {erro ?? nfce?.mensagem ?? 'Falha de comunicação com o servidor.'}
              </p>
            </div>
            <p className="text-xs text-gray-500">
              {emAberto
                ? 'A nota pode ter sido autorizada. Consulte a SEFAZ antes de qualquer outra tentativa — emitir de novo poderia gerar nota em duplicidade.'
                : 'A venda, os itens e os pagamentos já estão gravados. Tentar de novo reenvia esta mesma venda, sem duplicá-la.'}
            </p>

            <div className="space-y-2">
              {principal && (
                <button
                  ref={principalRef}
                  onClick={principal}
                  className="w-full py-3 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-bold text-sm
                             flex items-center justify-center gap-2"
                >
                  {emAberto ? <Search size={16} /> : <RefreshCw size={16} />}
                  {emAberto ? 'Consultar na SEFAZ' : 'Tentar novamente'}
                  <span className="opacity-70 text-xs font-normal">[Enter]</span>
                </button>
              )}
              <button
                onClick={onConcluirNaoFiscal}
                className="w-full py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 text-sm font-medium
                           flex items-center justify-center gap-2"
              >
                <Printer size={15} /> Concluir sem NFC-e (comprovante não fiscal)
              </button>
            </div>
          </>
        )}

        <p className="flex items-center justify-center gap-1.5 text-[11px] text-gray-400">
          <ReceiptText size={12} /> Nota Fiscal de Consumidor Eletrônica
        </p>
      </div>
    </div>
  )
}
