import { useState, type ReactNode } from 'react'
import { Printer } from 'lucide-react'
import { Card, Button, Table, THead, TH, TBody, TR, TD, EmptyState } from '@/shared/components/ui'
import { dataISO } from '@/shared/utils/data'

interface Props {
  /** id da área impressa — único por relatório (a impressão isola esse elemento). */
  id: string
  titulo: string
  /** Texto de apoio na impressão (período, filtros). */
  descricaoImpressao?: string
  /** Filtros exibidos acima do relatório (some na impressão). */
  filtros?: ReactNode
  children: ReactNode
}

/**
 * Moldura comum dos relatórios/indicadores da página Relatórios, com o MESMO layout dos
 * relatórios em modal (Estoque, Validade, Perdas...): cabeçalho com título, barra de filtros
 * cinza com o botão Imprimir e a área do relatório. Cabeçalho e filtros somem na impressão,
 * que usa um cabeçalho próprio — mesma técnica de "print isolado": só #id fica visível.
 */
export default function PainelRelatorio({ id, titulo, descricaoImpressao, filtros, children }: Props) {
  return (
    <div className="space-y-4">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #${id}, #${id} * { visibility: visible; }
          #${id} { position: absolute; top: 0; left: 0; width: 100%; }
        }
      `}</style>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm w-full flex flex-col overflow-hidden print:border-0 print:shadow-none print:rounded-none">
        {/* Cabeçalho — some na impressão */}
        <div className="px-4 sm:px-6 py-4 border-b print:hidden">
          <h2 className="font-bold text-gray-900">{titulo}</h2>
          {descricaoImpressao && <p className="text-xs text-gray-400">{descricaoImpressao}</p>}
        </div>

        {/* Filtros + Imprimir — somem na impressão */}
        <div className="flex flex-wrap items-end gap-3 px-4 sm:px-6 py-3 border-b bg-gray-50 print:hidden">
          {filtros}
          <Button variant="primary" size="sm" onClick={() => window.print()} className="ml-auto">
            <Printer size={14} /> Imprimir
          </Button>
        </div>

        {/* Área impressa */}
        <div id={id} className="p-4 sm:p-6 flex flex-col gap-4 sm:gap-6 bg-white print:p-8">
          <div className="hidden print:block">
            <h1 className="text-xl font-bold text-gray-900">{titulo}</h1>
            <p className="text-xs text-gray-500">
              {descricaoImpressao ? `${descricaoImpressao} — ` : ''}Gerado em {new Date().toLocaleString('pt-BR')}
            </p>
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}

const selectClass = 'border border-gray-300 rounded-lg px-2 py-1.5 text-sm bg-white'

/** Campo de data compacto da barra de filtros (mesmo estilo dos relatórios em modal). */
export function FiltroData({ label, value, onChange, erro }: {
  label: string; value: string; onChange: (v: string) => void; erro?: string
}) {
  return (
    <div>
      <label className="text-[11px] text-gray-500 block mb-1">{label}</label>
      <input type="date" value={value} onChange={e => onChange(e.target.value)}
        className={`${selectClass} ${erro ? '!border-danger-500' : ''}`} />
      {erro && <p className="text-danger-600 text-xs mt-1">{erro}</p>}
    </div>
  )
}

/** Intervalo de datas padrão: do 1º dia do mês até hoje. */
export function periodoPadrao() {
  const hoje = new Date()
  const iso = dataISO
  return {
    inicio: iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)),
    fim: iso(hoje),
  }
}

export const dataBR = (iso: string) => iso.split('-').reverse().join('/')

/** Período De/Até com o padrão do mês e os campos prontos para a barra de filtros. */
export function usePeriodo() {
  const [periodo, setPeriodo] = useState(periodoPadrao)
  const valido = !!periodo.inicio && !!periodo.fim && periodo.inicio <= periodo.fim
  const filtros = (
    <>
      <FiltroData label="De" value={periodo.inicio} onChange={inicio => setPeriodo(p => ({ ...p, inicio }))} />
      <FiltroData label="Até" value={periodo.fim} onChange={fim => setPeriodo(p => ({ ...p, fim }))}
        erro={!valido ? 'Período inválido.' : undefined} />
    </>
  )
  const descricao = valido ? `Período: ${dataBR(periodo.inicio)} a ${dataBR(periodo.fim)}` : undefined
  const query = `inicio=${periodo.inicio}&fim=${periodo.fim}`
  return { ...periodo, valido, filtros, descricao, query }
}

/** Cartão de indicador (número grande + legenda). */
export function Indicador({ label, valor, icone, cor, detalhe }: {
  label: string; valor: ReactNode; icone: ReactNode; cor: string; detalhe?: string
}) {
  return (
    <Card padding="md" className="min-w-0 print:border print:shadow-none">
      <div className={`inline-flex p-2 rounded-lg ${cor} mb-2 sm:mb-3`}>{icone}</div>
      <p className="text-lg sm:text-2xl font-bold text-gray-900 tabular-nums break-words">{valor}</p>
      <p className="text-xs text-gray-500 mt-1">{label}</p>
      {detalhe && <p className="text-[11px] text-gray-400 mt-0.5">{detalhe}</p>}
    </Card>
  )
}

/** Barra horizontal de proporção (0–100) usada nas tabelas de participação. */
export function BarraPercentual({ valor, tom = 'bg-primary-500' }: { valor: number; tom?: string }) {
  return (
    <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden min-w-[80px] print:hidden">
      <div className={`h-full ${tom} rounded-full`} style={{ width: `${Math.min(100, Math.max(0, valor))}%` }} />
    </div>
  )
}

export const pct = (v: number) => `${(v ?? 0).toFixed(1).replace('.', ',')}%`

const rotuloForma: Record<string, string> = {
  DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Cartão de débito', CREDITO: 'Cartão de crédito',
  CARTAO_DEBITO: 'Cartão de débito', CARTAO_CREDITO: 'Cartão de crédito', FIADO: 'Fiado / a prazo',
  VOUCHER: 'Voucher (vale-alimentação/refeição)', CHEQUE: 'Cheque', CONVENIO: 'Convênio',
}
/** Nome da forma de pagamento para exibição. */
export const nomeForma = (f: string) => rotuloForma[f] ?? f

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
/** "dez/26" */
export const nomeMes = (ano: number, mes: number) => `${MESES[mes - 1]}/${String(ano).slice(-2)}`

/** Data e hora curtas: "26/12/2026 14:05". */
export const dataHoraBR = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'

/** "▲ 12,3%" verde / "▼ 4,0%" vermelho; sem base, "—". inverter: quando subir é ruim (descontos, cancelamentos). */
export function Variacao({ valor, inverter = false }: { valor?: number | null; inverter?: boolean }) {
  if (valor == null) return <span className="text-gray-400">—</span>
  const sobe = valor > 0.05, desce = valor < -0.05
  const bom = inverter ? desce : sobe
  const ruim = inverter ? sobe : desce
  const cor = bom ? 'text-success-600' : ruim ? 'text-danger-600' : 'text-gray-500'
  return (
    <span className={`tabular-nums whitespace-nowrap ${cor}`}>
      {sobe ? '▲' : desce ? '▼' : '='} {pct(Math.abs(valor))}
    </span>
  )
}

export interface Coluna<T> {
  titulo: string
  valor: (linha: T) => ReactNode
  align?: 'left' | 'right'
  className?: string
  /** Não aparece no cartão do celular (detalhe secundário). */
  ocultarNoCelular?: boolean
}

/**
 * Tabela que vira lista de cartões no celular: no computador (md+) e na impressão é a tabela
 * de sempre; em tela estreita cada linha é um cartão com a 1ª coluna como título e as demais
 * em pares rótulo/valor — sem rolagem lateral.
 */
export function TabelaResponsiva<T>({ colunas, linhas, chave, vazio, rodape, destaque }: {
  colunas: Coluna<T>[]
  linhas: T[]
  chave: (linha: T) => string | number
  vazio?: string
  /** Linha de total, uma célula por coluna (null = vazia). */
  rodape?: (ReactNode | null)[]
  /** Classe extra da linha/cartão (ex.: realçar uma linha). */
  destaque?: (linha: T) => string | undefined
}) {
  const [primeira, ...resto] = colunas
  return (
    <Card padding="none" className="overflow-hidden print:border print:shadow-none">
      {/* Computador e impressão */}
      <div className="hidden md:block print:block">
        <Table>
          <THead>
            <tr>{colunas.map(c => <TH key={c.titulo} align={c.align}>{c.titulo}</TH>)}</tr>
          </THead>
          <TBody>
            {linhas.map(l => (
              <TR key={chave(l)} className={destaque?.(l) ?? ''}>
                {colunas.map(c => (
                  <TD key={c.titulo} align={c.align} className={`${c.align === 'right' ? 'tabular-nums' : ''} ${c.className ?? ''}`}>
                    {c.valor(l)}
                  </TD>
                ))}
              </TR>
            ))}
            {rodape && linhas.length > 0 && (
              <TR className="bg-gray-50 font-semibold">
                {colunas.map((c, i) => (
                  <TD key={c.titulo} align={c.align} className="tabular-nums">{rodape[i]}</TD>
                ))}
              </TR>
            )}
          </TBody>
        </Table>
      </div>

      {/* Celular */}
      <ul className="md:hidden print:hidden divide-y divide-gray-100">
        {linhas.map(l => (
          <li key={chave(l)} className={`px-4 py-3 ${destaque?.(l) ?? ''}`}>
            <div className="font-medium text-gray-900 text-sm break-words">{primeira.valor(l)}</div>
            <dl className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
              {resto.filter(c => !c.ocultarNoCelular).map(c => (
                <div key={c.titulo} className="min-w-0">
                  <dt className="text-[11px] text-gray-500 leading-tight">{c.titulo}</dt>
                  <dd className="text-sm text-gray-900 tabular-nums break-words">{c.valor(l)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
        {rodape && linhas.length > 0 && (
          <li className="px-4 py-3 bg-gray-50">
            <div className="font-semibold text-gray-900 text-sm">{rodape[0] ?? 'Total'}</div>
            <dl className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
              {resto.map((c, i) => (c.ocultarNoCelular || rodape[i + 1] == null ? null : (
                <div key={c.titulo} className="min-w-0">
                  <dt className="text-[11px] text-gray-500 leading-tight">{c.titulo}</dt>
                  <dd className="text-sm font-semibold tabular-nums">{rodape[i + 1]}</dd>
                </div>
              )))}
            </dl>
          </li>
        )}
      </ul>

      {linhas.length === 0 && <EmptyState>{vazio ?? 'Nada para mostrar no período.'}</EmptyState>}
    </Card>
  )
}

/** Título de seção dentro do relatório. */
export function Secao({ titulo, children, acao }: { titulo: string; children: ReactNode; acao?: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm sm:text-base font-semibold text-gray-700">{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
  )
}
