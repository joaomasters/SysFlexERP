import { useState } from 'react'
import { ReceiptText } from 'lucide-react'

interface Props {
  /** CPF/CNPJ do cliente da venda, quando houver */
  documentoInicial?: string
  /** Só os dígitos do CPF/CNPJ, ou undefined para o consumidor não identificado. */
  onEmitir: (documento?: string) => void
  onVoltar: () => void
}

const digitos = (v: string) => v.replace(/\D/g, '').slice(0, 14)

/** 000.000.000-00 ou 00.000.000/0000-00 conforme a quantidade de dígitos. */
function mascarar(d: string) {
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2')
  }
  return d.replace(/(\d{2})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

function dvValidos(d: string, pesos: (i: number) => number, tamanhoBase: number) {
  for (let t = tamanhoBase; t < d.length; t++) {
    let soma = 0
    for (let i = 0; i < t; i++) soma += Number(d[i]) * pesos(t - i)
    const resto = soma % 11
    if ((resto < 2 ? 0 : 11 - resto) !== Number(d[t])) return false
  }
  return true
}

export function documentoValido(d: string) {
  if (/^(\d)\1+$/.test(d)) return false
  if (d.length === 11) return dvValidos(d, p => p + 1, 9)
  if (d.length === 14) return dvValidos(d, p => ((p - 1) % 8) + 2, 12)
  return false
}

/**
 * "CPF na nota?" depois que a operadora escolheu finalizar com NFC-e. Enter confirma (em branco,
 * emite para o consumidor não identificado); Esc volta ao pagamento sem fechar a venda.
 */
export default function CpfNaNotaModal({ documentoInicial, onEmitir, onVoltar }: Props) {
  const [doc, setDoc] = useState(digitos(documentoInicial ?? ''))
  const [erro, setErro] = useState('')

  function confirmar() {
    if (!doc) { onEmitir(undefined); return }
    if (!documentoValido(doc)) {
      setErro(doc.length === 11 || doc.length === 14 ? 'CPF ou CNPJ inválido: confira os números.' : 'Digite os 11 dígitos do CPF ou os 14 do CNPJ.')
      return
    }
    onEmitir(doc)
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-4">
      <div role="dialog" aria-label="CPF na nota" className="bg-card border border-gray-200 rounded-2xl w-full max-w-sm p-6 space-y-4 text-gray-900">
        <div className="text-center space-y-1">
          <ReceiptText size={30} className="mx-auto text-primary-600" />
          <h2 className="text-lg font-bold">NFC-e · CPF na nota?</h2>
          <p className="text-xs text-gray-500">
            Digite o CPF ou CNPJ do cliente, ou deixe em branco para emitir sem identificar.
          </p>
        </div>
        <input
          autoFocus
          aria-label="CPF ou CNPJ do cliente"
          inputMode="numeric"
          placeholder="000.000.000-00"
          value={mascarar(doc)}
          onChange={e => { setDoc(digitos(e.target.value)); setErro('') }}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); confirmar() }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onVoltar() }
          }}
          className="w-full bg-gray-100 border border-gray-300 rounded-xl px-4 py-3 text-xl text-center font-bold tabular-nums tracking-wide focus:outline-none focus:border-primary-500"
        />
        {erro && <p className="text-sm text-danger-600 text-center">{erro}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onVoltar} className="py-3 rounded-xl bg-gray-200 hover:bg-gray-300 text-sm font-medium">
            Voltar <span className="opacity-60 text-xs">[Esc]</span>
          </button>
          <button onClick={confirmar} className="py-3 rounded-xl bg-primary-600 hover:bg-primary-500 text-sm font-bold text-white">
            {doc ? 'Emitir NFC-e' : 'NFC-e sem CPF'} <span className="opacity-70 text-xs font-normal">[Enter]</span>
          </button>
        </div>
      </div>
    </div>
  )
}
