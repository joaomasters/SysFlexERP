/*
 Cliente do SysFlex Agente TEF (protocolo 2), o programa do computador do caixa que conversa com o
 CliSiTef e o pinpad. Contrato em docs/MAQUININHAS.md. Tudo aqui roda no navegador do caixa e chama
 o agente em 127.0.0.1: o servidor do SysFlex não enxerga o pinpad.
*/

export type TipoTef = 'DEBITO' | 'CREDITO' | 'ADMINISTRATIVO'
export type EstadoTef = 'EM_ANDAMENTO' | 'AGUARDANDO_RESPOSTA' | 'APROVADA' | 'NEGADA' | 'CANCELADA' | 'ERRO'

export interface PerguntaTef {
  id: number
  tipo: 'MENU' | 'SIM_NAO' | 'CAMPO' | 'TECLA'
  texto: string
  opcoes?: { codigo: string; texto: string }[]
  tamanhoMinimo?: number
  tamanhoMaximo?: number
  mascarado?: boolean
  valorMonetario?: boolean
}

export interface TransacaoTef {
  referencia: string
  tipo: TipoTef
  valorCentavos: number
  parcelas: number
  estado: EstadoTef
  confirmacao?: 'PENDENTE' | 'CONFIRMADA' | 'DESFEITA'
  titulo?: string
  mensagemOperador?: string
  mensagemCliente?: string
  pergunta?: PerguntaTef
  mensagem?: string
  resultado: {
    nsu?: string
    nsuSitef?: string
    autorizacao?: string
    bandeira?: string
    codigoBandeira?: string
    rede?: string
    comprovanteCliente?: string
    comprovanteLoja?: string
    codigoRetorno?: number
  }
}

export interface StatusAgente {
  agente: string
  protocolo: number
  versao: string
  modo: 'SIMULADO' | 'SITEF'
  ocupado: boolean
  pinpad: number | null
}

export const ESTADOS_FINAIS: EstadoTef[] = ['APROVADA', 'NEGADA', 'CANCELADA', 'ERRO']

export class ErroAgente extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
    this.name = 'ErroAgente'
  }
}

async function chamar<T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  let resp: Response
  try {
    resp = await fetch(url, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
      signal: AbortSignal.timeout(init?.timeoutMs ?? 15_000),
    })
  } catch {
    throw new ErroAgente('Agente TEF não respondeu. Verifique se ele está aberto neste computador.')
  }
  const corpo = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new ErroAgente((corpo as { erro?: string }).erro ?? `Agente respondeu HTTP ${resp.status}`, resp.status)
  return corpo as T
}

const base = (agenteUrl: string) => agenteUrl.trim().replace(/\/+$/, '')

/** Status do agente; null se não for o agente do SysFlex (agente de terceiros, protocolo antigo). */
export async function statusAgente(agenteUrl: string, timeoutMs = 3000): Promise<StatusAgente | null> {
  const s = await chamar<Partial<StatusAgente>>(`${base(agenteUrl)}/status`, { timeoutMs })
  return typeof s.protocolo === 'number' && s.protocolo >= 2 ? (s as StatusAgente) : null
}

export function iniciarTef(agenteUrl: string, pedido: {
  referencia: string; tipo: TipoTef; valorCentavos?: number; parcelas?: number; cupomFiscal?: string
}) {
  return chamar<TransacaoTef>(`${base(agenteUrl)}/transacoes`, { method: 'POST', body: JSON.stringify(pedido) })
}

export function consultarTef(agenteUrl: string, referencia: string) {
  return chamar<TransacaoTef>(`${base(agenteUrl)}/transacoes/${encodeURIComponent(referencia)}`, { timeoutMs: 5000 })
}

export function responderTef(agenteUrl: string, referencia: string, perguntaId: number, valor: string) {
  return chamar<TransacaoTef>(`${base(agenteUrl)}/transacoes/${encodeURIComponent(referencia)}/resposta`,
    { method: 'POST', body: JSON.stringify({ perguntaId, valor }) })
}

export function cancelarTef(agenteUrl: string, referencia: string) {
  return chamar<TransacaoTef>(`${base(agenteUrl)}/transacoes/${encodeURIComponent(referencia)}/cancelar`, { method: 'POST' })
}

/** Confirma no SiTef (o SysFlex registrou o pagamento) ou desfaz (não registrou). Tenta de novo se falhar. */
export async function confirmarTef(agenteUrl: string, referencia: string, confirmar: boolean): Promise<TransacaoTef> {
  let erro: unknown
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    try {
      return await chamar<TransacaoTef>(`${base(agenteUrl)}/transacoes/${encodeURIComponent(referencia)}/confirmar`,
        { method: 'POST', body: JSON.stringify({ confirmar }), timeoutMs: 60_000 })
    } catch (e) {
      erro = e
      await new Promise(r => setTimeout(r, 800))
    }
  }
  throw erro
}

/** Imprime os comprovantes do TEF (texto do SiTef, em fonte monoespaçada) pela impressora do caixa. */
export function imprimirComprovante(...vias: (string | undefined | null)[]) {
  const textos = vias.filter((v): v is string => !!v && v.trim() !== '')
  if (textos.length === 0) return
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument
  if (!doc) { iframe.remove(); return }
  const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  doc.open()
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>Comprovante</title><style>
    @page { margin: 2mm; }
    body { margin: 0; font: 11px/1.25 'Courier New', monospace; color: #000; }
    pre { white-space: pre-wrap; margin: 0 0 6mm; }
    .corte { border-top: 1px dashed #000; margin: 0 0 6mm; }
  </style></head><body>${textos.map(escapar).map(t => `<pre>${t}</pre>`).join('<div class="corte"></div>')}</body></html>`)
  doc.close()
  const win = iframe.contentWindow
  setTimeout(() => {
    win?.focus()
    win?.print()
    setTimeout(() => iframe.remove(), 1000)
  }, 100)
}
