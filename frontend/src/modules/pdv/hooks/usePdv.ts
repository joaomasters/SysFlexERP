import { useState, useCallback, useEffect, useRef } from 'react'
import { api, mensagemDeErro } from '@/shared/api/axios'
import { getUsuarioId } from '@/shared/auth'
import toast from 'react-hot-toast'
import { totalConfere } from '../totais'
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

/** Lançado por fecharVenda quando o total não bate com os itens: a venda não foi finalizada. */
export class ValorDivergenteError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValorDivergenteError'
  }
}

export function usePdv() {
  const [venda, setVendaState]    = useState<Venda | null>(null)
  const [caixaId, setCaixaId]     = useState<number | null>(null)
  const [semCaixa, setSemCaixa]   = useState(false)
  const [comandas, setComandas]   = useState<Venda[]>([])
  const [loading, setLoading]     = useState(false)
  const [pendentes, setPendentes] = useState(0)

  // Comanda da tela no instante da leitura: o estado do React só muda no próximo desenho, e dois
  // produtos bipados seguidos sem comanda aberta abririam duas.
  const vendaRef = useRef<Venda | null>(null)
  const setVenda = useCallback((v: Venda | null) => {
    vendaRef.current = v
    setVendaState(v)
  }, [])

  // Alterações da comanda vão ao servidor uma por vez, na ordem em que o operador fez. Com a internet
  // lenta elas se cruzavam, e a resposta mais antiga podia chegar por último e ficar na tela.
  const filaRef = useRef<Promise<unknown>>(Promise.resolve())
  const enfileirar = useCallback(<T,>(tarefa: () => Promise<T>): Promise<T> => {
    setPendentes(n => n + 1)
    const resultado = filaRef.current.then(tarefa).finally(() => setPendentes(n => n - 1))
    filaRef.current = resultado.catch(() => undefined)
    return resultado
  }, [])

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

  // Resposta do servidor: atualiza a aba e, se a comanda ainda for a da tela, a tela também
  const aplicarAtualizacao = useCallback((vendaAtualizada: Venda) => {
    if (vendaRef.current?.id === vendaAtualizada.id) setVenda(vendaAtualizada)
    atualizarComandaLocal(vendaAtualizada)
  }, [setVenda, atualizarComandaLocal])

  // Sem resposta (internet caiu ou demorou), a alteração pode ter sido gravada: mostra o que está no servidor
  const recarregarComanda = useCallback(async (vendaId: number) => {
    try {
      const { data } = await api.get<Venda>(`/pdv/vendas/${vendaId}`, { silent: true } as any)
      aplicarAtualizacao(data)
    } catch {
      // continua sem conexão: o fechamento confere os valores no servidor de qualquer forma
    }
  }, [aplicarAtualizacao])

  const iniciarVenda = useCallback(async (clienteId?: number): Promise<Venda> => {
    if (!caixaId) throw new Error('Nenhum caixa aberto.')
    const { data } = await api.post<Venda>('/pdv/vendas/abrir', {
      operadorId,
      caixaId,
      clienteId:  clienteId ?? null,
    })
    setVenda(data)
    // Direto na lista: recarregar aqui podia trazer o total de antes do primeiro item
    setComandas(prev => [...prev.filter(c => c.id !== data.id), data])
    return data
  }, [caixaId, operadorId, setVenda])

  /** Lança um item na comanda que estava na tela na hora da leitura, abrindo uma se não havia. */
  const lancarItem = useCallback((obterItem: () => Promise<{ nome: string; dto: object }>) => {
    const comandaDaLeitura = vendaRef.current
    return enfileirar(async () => {
      let alvo = comandaDaLeitura
      try {
        const { nome, dto } = await obterItem()
        alvo = alvo ?? vendaRef.current ?? await iniciarVenda()
        const { data } = await api.post<Venda>(`/pdv/vendas/${alvo.id}/itens`, dto)
        aplicarAtualizacao(data)
        toast.success(`${nome} adicionado`, { duration: 1500 })
      } catch (e: any) {
        // o aviso já foi mostrado pelo interceptor do axios
        if (alvo && !e?.response) await recarregarComanda(alvo.id)
      }
    })
  }, [enfileirar, iniciarVenda, aplicarAtualizacao, recarregarComanda])

  const adicionarItem = useCallback((barcode: string) => lancarItem(async () => {
    const { data } = await api.get<ItemVendaDTO>(`/pdv/barcode/${barcode}`)
    return { nome: data.nomeProduto, dto: data }
  }), [lancarItem])

  /**
   * Produto escolhido na busca (sem código de barras): abre a comanda se
   * preciso, como o leitor faz. O servidor calcula o total pelo preço atual.
   */
  const adicionarProduto = useCallback((produtoId: number, nome: string, quantidade: number) =>
    lancarItem(async () => ({ nome, dto: { produtoId, quantidade, tipoEntrada: 'MANUAL' } })), [lancarItem])

  const adicionarItemManual = useCallback(async (dto: ItemVendaDTO) => {
    if (!venda) {
      toast.error('Abra uma venda primeiro.')
      return
    }
    setLoading(true)
    try {
      const { data } = await enfileirar(() => api.post<Venda>(`/pdv/vendas/${venda.id}/itens`, dto))
      aplicarAtualizacao(data)
    } finally {
      setLoading(false)
    }
  }, [venda, enfileirar, aplicarAtualizacao])

  const removerItem = useCallback(async (itemId: number, autorizacao: AutorizacaoOperacao) => {
    if (!venda) return
    const { data } = await enfileirar(() => api.post<Venda>(`/pdv/vendas/${venda.id}/itens/${itemId}/remover`, autorizacao))
    aplicarAtualizacao(data)
  }, [venda, enfileirar, aplicarAtualizacao])

  const alterarQuantidadeItem = useCallback(async (itemId: number, quantidade: number) => {
    if (!venda) return
    const { data } = await enfileirar(() => api.put<Venda>(`/pdv/vendas/${venda.id}/itens/${itemId}/quantidade`, { quantidade }))
    aplicarAtualizacao(data)
  }, [venda, enfileirar, aplicarAtualizacao])

  const aplicarDescontoItem = useCallback(async (itemId: number, valor: number) => {
    if (!venda) return
    const { data } = await enfileirar(() => api.put<Venda>(`/pdv/vendas/${venda.id}/itens/${itemId}/desconto`, { valor }))
    aplicarAtualizacao(data)
  }, [venda, enfileirar, aplicarAtualizacao])

  const fecharVenda = useCallback(async (pagamentos: PagamentoDTO[], autorizacaoLimite?: AutorizacaoLimite) => {
    if (!venda) return
    setLoading(true)
    try {
      // silent: o toast global não deve aparecer no "limite excedido" — isso abre o pedido de autorização
      const { data: vendaFechada } = await enfileirar(() => api.post<Venda>(
        `/pdv/vendas/fechar`,
        { vendaId: venda.id, pagamentos, totalConferido: venda.total, ...(autorizacaoLimite ? { autorizacaoLimite } : {}) },
        { silent: true } as any
      ))
      toast.success('Venda finalizada!')
      setVenda(null)
      carregarComandas()
      return vendaFechada
    } catch (e: any) {
      const data = e?.response?.data
      if (e?.response?.status === 409 && data?.codigo === 'LIMITE_CREDITO_EXCEDIDO') {
        throw new LimiteExcedidoError(data as LimiteExcedidoInfo, String(data.message ?? 'Limite de crédito excedido.'))
      }
      if (e?.response?.status === 409 && data?.codigo === 'VALOR_DIVERGENTE') {
        // O pagamento já lançado continua na janela; o total é atualizado e o operador acerta a diferença
        toast.error(mensagemDeErro(e), { duration: 10_000 })
        await recarregarComanda(venda.id)
        throw new ValorDivergenteError(mensagemDeErro(e))
      }
      toast.error(mensagemDeErro(e))
      throw e
    } finally {
      setLoading(false)
    }
  }, [venda, setVenda, enfileirar, carregarComandas, recarregarComanda])

  /**
   * Antes de abrir o pagamento: o total da tela tem de ser a soma dos itens. Se não for, o servidor
   * refaz a conta e devolve false, para o operador conferir o valor novo antes de cobrar.
   */
  const conferirTotal = useCallback(async (): Promise<boolean> => {
    if (!venda) return false
    if (totalConfere(venda)) return true
    toast.error('O total não bate com a soma dos itens. O pagamento foi bloqueado e o valor está sendo recalculado.', { duration: 8000 })
    try {
      const { data } = await enfileirar(() => api.post<Venda>(`/pdv/vendas/${venda.id}/conferir-total`))
      aplicarAtualizacao(data)
    } catch {
      // erro já mostrado pelo interceptor do axios; o pagamento continua bloqueado
    }
    return false
  }, [venda, enfileirar, aplicarAtualizacao])

  const cancelarVenda = useCallback(async (autorizacao: AutorizacaoOperacao) => {
    if (!venda) return
    await enfileirar(() => api.post(`/pdv/vendas/${venda.id}/cancelar`, autorizacao))
    toast('Venda cancelada', { icon: '⚠️' })
    setVenda(null)
    carregarComandas()
  }, [venda, setVenda, enfileirar, carregarComandas])

  /**
   * Prende o cartão de comanda física (código lido, ex.: CMD000042) à comanda aberta na tela.
   * Não abre comanda: ela já existe (criada pelo "Nova Comanda").
   */
  const vincularComandaFisica = useCallback(async (codigo: string) => {
    if (!venda) return
    const { data } = await enfileirar(() => api.post<Venda>(`/pdv/vendas/${venda.id}/comanda-fisica`, { codigo }))
    aplicarAtualizacao(data)
    return data
  }, [venda, enfileirar, aplicarAtualizacao])

  /** Solta o cartão da comanda aberta (ex.: bipou o cartão errado). A comanda continua aberta. */
  const desvincularComandaFisica = useCallback(async () => {
    if (!venda) return
    const { data } = await enfileirar(() => api.post<Venda>(`/pdv/vendas/${venda.id}/comanda-fisica/desvincular`))
    aplicarAtualizacao(data)
  }, [venda, enfileirar, aplicarAtualizacao])

  /** Sai da comanda aberta e volta à tela inicial do PDV. A comanda continua em aberto, nas abas. */
  const sairDaComanda = useCallback(() => {
    setVenda(null)
    carregarComandas()
  }, [setVenda, carregarComandas])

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
  }, [caixaId, setVenda, verificarCaixa])

  return {
    venda,
    comandas,
    caixaId,
    semCaixa,
    operadorId,
    loading,
    scanLoading: pendentes > 0,
    totalVenda: venda?.total ?? 0,
    adicionarItem,
    adicionarItemManual,
    adicionarProduto,
    removerItem,
    aplicarDescontoItem,
    alterarQuantidadeItem,
    fecharVenda,
    conferirTotal,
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
