import { useState, useCallback, useEffect, useRef } from 'react'
import { api, mensagemDeErro } from '@/shared/api/axios'
import { getUsuarioId } from '@/shared/auth'
import toast from 'react-hot-toast'

const brl = (v: number) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
import type { Venda, ItemVendaDTO, PagamentoDTO } from '@/types/venda'

/** Credencial de administrador que libera um fiado acima do limite do cliente. */
export interface AutorizacaoLimite { login: string; senha: string }

/** Credencial de administrador que autoriza excluir item / cancelar venda no PDV. */
export interface AutorizacaoOperacao { login?: string; senha: string; motivo?: string }

/** Cédulas e moedas contadas (formato da API). */
export interface CedulasApi { cedulas: { valor: number; quantidade: number }[] }

/** Resposta 409 do backend quando o fiado ultrapassa o limite de crédito. */
export interface LimiteExcedidoInfo {
  clienteNome: string
  limite: number
  saldoAtual: number
  valorFiado: number
  excedente: number
}

/** Lançado por fecharVenda quando o fiado passa do limite e falta autorização de administrador. */
export class LimiteExcedidoError extends Error {
  constructor(public info: LimiteExcedidoInfo, message: string) {
    super(message)
    this.name = 'LimiteExcedidoError'
  }
}

/** Soma dos itens menos o desconto da venda, em centavos (evita erro de arredondamento). */
export function totalPelosItens(venda: Venda): number {
  const itens = (venda.itens ?? []).reduce((s, i) => s + Math.round(Number(i.totalItem ?? 0) * 100), 0)
  return (itens - Math.round(Number(venda.desconto ?? 0) * 100)) / 100
}

/** O total mostrado bate com a soma dos itens? */
export function totalConfere(venda: Venda): boolean {
  return Math.abs(totalPelosItens(venda) - Number(venda.total ?? 0)) < 0.005
}

export function usePdv() {
  const [venda, setVendaEstado]   = useState<Venda | null>(null)
  // Venda mais recente, para as operações da fila (o "venda" do render pode estar velho)
  const vendaRef = useRef<Venda | null>(null)
  const setVenda = useCallback((v: Venda | null) => { vendaRef.current = v; setVendaEstado(v) }, [])

  // Operações que mudam a comanda rodam uma de cada vez, na ordem em que o caixa fez. Com a
  // internet lenta, dois itens bipados em seguida iam juntos, e a resposta que chegava por
  // último (às vezes a mais antiga) ficava na tela.
  const filaRef = useRef<Promise<unknown>>(Promise.resolve())
  const enfileirar = useCallback(<T,>(tarefa: () => Promise<T>): Promise<T> => {
    const p = filaRef.current.then(tarefa, tarefa)
    filaRef.current = p.catch(() => undefined)
    return p
  }, [])
  const [caixaId, setCaixaId]     = useState<number | null>(null)
  const [semCaixa, setSemCaixa]   = useState(false)
  const [comandas, setComandas]   = useState<Venda[]>([])
  const [loading, setLoading]     = useState(false)
  const [scanLoading, setScan]    = useState(false)

  const operadorId = getUsuarioId()

  // Descobre o caixa aberto do operador logado, em vez de fixar um id que
  // pode estar fechado ou pertencer a outro operador (isso travava toda
  // venda com "Caixa está fechado" e não dava pra ter mais de um caixa
  // aberto ao mesmo tempo no sistema).
  const verificarCaixa = useCallback(() => {
    if (!operadorId) return
    api.get<{ id: number }>('/pdv/caixa/aberto', { params: { operadorId }, silent: true } as any)
      .then(({ data }) => { setCaixaId(data.id); setSemCaixa(false) })
      .catch(() => { setCaixaId(null); setSemCaixa(true) })
  }, [operadorId])

  useEffect(() => { verificarCaixa() }, [verificarCaixa])

  const carregarComandas = useCallback(async () => {
    if (!caixaId) return
    const { data } = await api.get<Venda[]>('/pdv/vendas/abertas', { params: { caixaId } })
    setComandas(data)
  }, [caixaId])

  // Sempre que o caixa for identificado, já carrega as comandas em aberto
  useEffect(() => { carregarComandas() }, [carregarComandas])

  const selecionarComanda = useCallback(async (vendaId: number) => {
    const { data } = await api.get<Venda>(`/pdv/vendas/${vendaId}`)
    setVenda(data)
  }, [setVenda])

  // Atualiza uma comanda específica na lista local, sem precisar recarregar tudo da API
  const atualizarComandaLocal = useCallback((vendaAtualizada: Venda) => {
    setComandas(prev => prev.map(c => c.id === vendaAtualizada.id ? vendaAtualizada : c))
  }, [])

  const iniciarVenda = useCallback(async (clienteId?: number): Promise<Venda> => {
    if (!caixaId) throw new Error('Nenhum caixa aberto.')
    const { data } = await api.post<Venda>('/pdv/vendas/abrir', {
      operadorId,
      caixaId,
      clienteId:  clienteId ?? null,
    })
    setVenda(data)
    carregarComandas()
    return data
  }, [caixaId, operadorId, carregarComandas, setVenda])

  const adicionarItem = useCallback((barcode: string) => enfileirar(async () => {
    setScan(true)
    try {
      // 1. Decodificar barcode
      const { data: itemDto } = await api.get<ItemVendaDTO>(`/pdv/barcode/${barcode}`)

      // 2. Garantir que há uma venda aberta
      let vendaAtual = vendaRef.current
      if (!vendaAtual) {
        vendaAtual = await iniciarVenda()
      }

      // 3. Adicionar item
      const { data: vendaAtualizada } = await api.post<Venda>(
        `/pdv/vendas/${vendaAtual.id}/itens`,
        itemDto
      )
      setVenda(vendaAtualizada)
      atualizarComandaLocal(vendaAtualizada)
      toast.success(`${itemDto.nomeProduto} adicionado`, { duration: 1500 })
    } catch {
      // erro já tratado pelo interceptor do axios
    } finally {
      setScan(false)
    }
  }), [enfileirar, iniciarVenda, atualizarComandaLocal, setVenda])

  /**
   * Produto escolhido na busca (sem código de barras): abre a comanda se
   * preciso, como o leitor faz. O servidor calcula o total pelo preço atual.
   */
  const adicionarProduto = useCallback((produtoId: number, nome: string, quantidade: number) => enfileirar(async () => {
    setScan(true)
    try {
      let vendaAtual = vendaRef.current
      if (!vendaAtual) {
        vendaAtual = await iniciarVenda()
      }
      const { data: vendaAtualizada } = await api.post<Venda>(
        `/pdv/vendas/${vendaAtual.id}/itens`,
        { produtoId, quantidade, tipoEntrada: 'MANUAL' }
      )
      setVenda(vendaAtualizada)
      atualizarComandaLocal(vendaAtualizada)
      toast.success(`${nome} adicionado`, { duration: 1500 })
    } catch {
      // erro já tratado pelo interceptor do axios
    } finally {
      setScan(false)
    }
  }), [enfileirar, iniciarVenda, atualizarComandaLocal, setVenda])

  const adicionarItemManual = useCallback((dto: ItemVendaDTO) => enfileirar(async () => {
    const venda = vendaRef.current
    if (!venda) {
      toast.error('Abra uma venda primeiro.')
      return
    }
    setLoading(true)
    try {
      const { data } = await api.post<Venda>(`/pdv/vendas/${venda.id}/itens`, dto)
      setVenda(data)
      atualizarComandaLocal(data)
    } finally {
      setLoading(false)
    }
  }), [enfileirar, atualizarComandaLocal, setVenda])

  const removerItem = useCallback((itemId: number, autorizacao: AutorizacaoOperacao) => enfileirar(async () => {
    const venda = vendaRef.current
    if (!venda) return
    const { data } = await api.post<Venda>(`/pdv/vendas/${venda.id}/itens/${itemId}/remover`, autorizacao)
    setVenda(data)
    atualizarComandaLocal(data)
  }), [enfileirar, atualizarComandaLocal, setVenda])

  const alterarQuantidadeItem = useCallback((itemId: number, quantidade: number) => enfileirar(async () => {
    const venda = vendaRef.current
    if (!venda) return
    const { data } = await api.put<Venda>(`/pdv/vendas/${venda.id}/itens/${itemId}/quantidade`, { quantidade })
    setVenda(data)
    atualizarComandaLocal(data)
  }), [enfileirar, atualizarComandaLocal, setVenda])

  const aplicarDescontoItem = useCallback((itemId: number, valor: number) => enfileirar(async () => {
    const venda = vendaRef.current
    if (!venda) return
    const { data } = await api.put<Venda>(`/pdv/vendas/${venda.id}/itens/${itemId}/desconto`, { valor })
    setVenda(data)
    atualizarComandaLocal(data)
  }), [enfileirar, atualizarComandaLocal, setVenda])

  const fecharVenda = useCallback((pagamentos: PagamentoDTO[], autorizacaoLimite?: AutorizacaoLimite) => enfileirar(async () => {
    const venda = vendaRef.current
    if (!venda) return
    setLoading(true)
    try {
      // silent: o toast global não deve aparecer no "limite excedido" — isso abre o pedido de autorização.
      // totalConferido: o servidor recusa se o total da venda não for o que o caixa está vendo.
      const { data: vendaFechada } = await api.post<Venda>(
        `/pdv/vendas/fechar`,
        { vendaId: venda.id, pagamentos, totalConferido: venda.total, ...(autorizacaoLimite ? { autorizacaoLimite } : {}) },
        { silent: true } as any
      )
      toast.success('Venda finalizada!')
      setVenda(null)
      carregarComandas()
      return vendaFechada
    } catch (e: any) {
      const data = e?.response?.data
      if (e?.response?.status === 409 && data?.codigo === 'LIMITE_CREDITO_EXCEDIDO') {
        throw new LimiteExcedidoError(data as LimiteExcedidoInfo, String(data.message ?? 'Limite de crédito excedido.'))
      }
      toast.error(mensagemDeErro(e))
      // Recarrega a comanda: se o total divergia, o servidor já corrigiu e a tela passa a mostrar o certo
      api.get<Venda>(`/pdv/vendas/${venda.id}`, { silent: true } as any)
        .then(({ data }) => { if (vendaRef.current?.id === data.id) { setVenda(data); atualizarComandaLocal(data) } })
        .catch(() => undefined)
      throw e
    } finally {
      setLoading(false)
    }
  }), [enfileirar, carregarComandas, setVenda, atualizarComandaLocal])

  /**
   * Antes de abrir o pagamento: espera os lançamentos em andamento, relê a comanda do servidor e
   * confere se o total bate com a soma dos itens. Se não bater, avisa e não deixa finalizar.
   */
  const conferirParaFinalizar = useCallback(async (): Promise<boolean> => {
    await filaRef.current
    const atual = vendaRef.current
    if (!atual) return false
    let conferida = atual
    try {
      const { data } = await api.get<Venda>(`/pdv/vendas/${atual.id}`, { silent: true } as any)
      if (vendaRef.current?.id === data.id) { setVenda(data); atualizarComandaLocal(data) }
      conferida = data
    } catch {
      // sem conexão para reler: confere com o que está na tela
    }
    if (!totalConfere(conferida)) {
      toast.error(
        `Divergência no total: os itens somam ${brl(totalPelosItens(conferida))}, mas o total está ${brl(conferida.total ?? 0)}. `
          + 'Não finalize: confira os itens ou reabra a comanda.',
        { duration: 8000 })
      return false
    }
    return true
  }, [setVenda, atualizarComandaLocal])

  const cancelarVenda = useCallback(async (autorizacao: AutorizacaoOperacao) => {
    if (!venda) return
    await api.post(`/pdv/vendas/${venda.id}/cancelar`, autorizacao)
    toast('Venda cancelada', { icon: '⚠️' })
    setVenda(null)
    carregarComandas()
  }, [venda, carregarComandas])

  /**
   * Prende o cartão de comanda física (código lido, ex.: CMD000042) à comanda aberta na tela.
   * Não abre comanda: ela já existe (criada pelo "Nova Comanda").
   */
  const vincularComandaFisica = useCallback(async (codigo: string) => {
    if (!venda) return
    const { data } = await api.post<Venda>(`/pdv/vendas/${venda.id}/comanda-fisica`, { codigo })
    setVenda(data)
    atualizarComandaLocal(data)
    return data
  }, [venda, atualizarComandaLocal])

  /** Solta o cartão da comanda aberta (ex.: bipou o cartão errado). A comanda continua aberta. */
  const desvincularComandaFisica = useCallback(async () => {
    if (!venda) return
    const { data } = await api.post<Venda>(`/pdv/vendas/${venda.id}/comanda-fisica/desvincular`)
    setVenda(data)
    atualizarComandaLocal(data)
  }, [venda, atualizarComandaLocal])

  /** Sai da comanda aberta e volta à tela inicial do PDV. A comanda continua em aberto, nas abas. */
  const sairDaComanda = useCallback(() => {
    setVenda(null)
    carregarComandas()
  }, [carregarComandas])

  const abrirCaixa = useCallback(async (valorAbertura: number, cedulas?: CedulasApi) => {
    if (!operadorId) throw new Error('Usuário não identificado.')
    await api.post('/pdv/caixa/abrir', cedulas ?? null, { params: { operadorId, valorAbertura } })
    verificarCaixa()
  }, [operadorId, verificarCaixa])

  const fecharCaixa = useCallback(async (valorInformado: number, cedulas?: CedulasApi) => {
    if (!caixaId) return
    await api.post(`/pdv/caixa/${caixaId}/fechar`, cedulas ?? null, { params: { valorInformado } })
    setCaixaId(null)
    setVenda(null)
    setComandas([])
    verificarCaixa()
  }, [caixaId, verificarCaixa])

  return {
    venda,
    comandas,
    caixaId,
    semCaixa,
    operadorId,
    loading,
    scanLoading,
    totalVenda: venda?.total ?? 0,
    adicionarItem,
    adicionarItemManual,
    adicionarProduto,
    removerItem,
    aplicarDescontoItem,
    alterarQuantidadeItem,
    fecharVenda,
    conferirParaFinalizar,
    cancelarVenda,
    sairDaComanda,
    iniciarVenda,
    selecionarComanda,
    vincularComandaFisica,
    desvincularComandaFisica,
    abrirCaixa,
    fecharCaixa,
    novaComanda: () => setVenda(null), // limpa a comanda ativa, sem fechar nenhuma
  }
}
