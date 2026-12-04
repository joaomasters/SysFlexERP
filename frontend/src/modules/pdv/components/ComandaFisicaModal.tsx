import { useState } from 'react'
import { X, ScanBarcode } from 'lucide-react'
import { ehCodigoComanda, normalizarCodigoComanda } from '../comandaFisica/codigo'

interface Props {
  titulo: string
  descricao: string
  enviando?: boolean
  /** Recebe o código já normalizado (ex.: CMD000042). */
  onLer: (codigo: string) => void | Promise<void>
  onFechar: () => void
}

/**
 * Leitura do cartão de comanda física: o leitor "digita" o código no campo e manda Enter.
 * Também aceita o código digitado à mão (impresso embaixo das barras), se o leitor falhar.
 */
export default function ComandaFisicaModal({ titulo, descricao, enviando, onLer, onFechar }: Props) {
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  async function confirmar() {
    if (enviando) return
    if (!ehCodigoComanda(texto)) {
      setErro('Código inválido. O código do cartão é como CMD000042.')
      return
    }
    setErro(null)
    await onLer(normalizarCodigoComanda(texto))
    setTexto('')
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-sm p-6 space-y-4 text-gray-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <ScanBarcode size={22} className="text-primary-600 shrink-0" />
            <h2 className="font-bold text-lg">{titulo}</h2>
          </div>
          <button onClick={onFechar} className="text-gray-500 hover:text-gray-900" aria-label="Fechar">
            <X size={20} />
          </button>
        </div>
        <p className="text-sm text-gray-500">{descricao}</p>
        <input
          autoFocus
          value={texto}
          onChange={e => { setTexto(e.target.value); setErro(null) }}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); confirmar() }
            if (e.key === 'Escape') onFechar()
          }}
          placeholder="Bipe o cartão ou digite CMD000042"
          aria-label="Código do cartão de comanda"
          className="w-full bg-gray-100 border border-gray-200 rounded-lg px-3 py-3 text-lg text-center tracking-widest uppercase
                     focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
        {erro && <p className="text-sm text-danger-600">{erro}</p>}
        <div className="flex gap-3">
          <button onClick={onFechar}
            className="flex-1 py-3 rounded-xl bg-gray-200 hover:bg-gray-300 text-sm font-medium">
            Cancelar <span className="opacity-60">[Esc]</span>
          </button>
          <button onClick={confirmar} disabled={!texto.trim() || enviando}
            className="flex-1 py-3 rounded-xl bg-primary-600 hover:bg-primary-500 disabled:opacity-50 font-bold text-sm text-white">
            {enviando ? 'Lendo...' : <>Confirmar <span className="opacity-70 font-normal">[Enter]</span></>}
          </button>
        </div>
      </div>
    </div>
  )
}
