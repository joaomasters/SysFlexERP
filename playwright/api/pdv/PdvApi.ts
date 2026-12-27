import { faker } from '@faker-js/faker'
import { test, type APIResponse } from '@playwright/test'
import { ambiente } from '../../support/ambiente'
import { centavos } from '../../support/dados/dinheiro'
import { etiquetaBalanca } from '../../support/dados/etiquetaBalanca'
import { ApiBase } from '../ApiBase'
import { ProdutosApi, type ProdutoApi } from '../estoque/produtos/ProdutosApi'

export interface ItemVendaApi {
    id: number
    totalItem: number
}

export interface VendaApi {
    id: number
    status: 'ABERTA' | 'FECHADA' | 'CANCELADA'
    total: number
    itens: ItemVendaApi[]
}

export interface ItemSorteado {
    produto: ProdutoApi
    quantidade: number
}

// Faixa de valor da venda sorteada: dá para dividir em várias formas, e a tela tem nota com troco (até R$ 200)
const VALOR_MINIMO = 20
const VALOR_MAXIMO = 150

const url = '/api/pdv'

export class PdvApi extends ApiBase {
    private readonly vendasDoTeste = new Set<number>()

    private get usuarioId(): number {
        return JSON.parse(Buffer.from(this.token.split('.')[1], 'base64url').toString()).usuarioId
    }

    /** Caixa aberto do usuário; abre um com R$ 100,00 se não houver. */
    async caixaAberto(): Promise<number> {
        let resposta = await this.request.get(`${url}/caixa/aberto?operadorId=${this.usuarioId}`, { headers: this.headers })
        if (!resposta.ok()) {
            resposta = await this.request.post(`${url}/caixa/abrir?valorAbertura=100`, { headers: this.headers })
        }
        await this.verificar(resposta, 'abrir caixa')
        return (await resposta.json()).id
    }

    async fechamentoDoCaixa(caixaId: number): Promise<{ totalVoucher: number }> {
        const resposta = await this.request.get(`${url}/caixa/${caixaId}/fechamento`, { headers: this.headers })
        await this.verificar(resposta, 'consultar fechamento do caixa')
        return resposta.json()
    }

    /** Comanda vazia no caixa do usuário. */
    async abrirVenda(): Promise<VendaApi> {
        const resposta = await this.request.post(`${url}/vendas/abrir`, {
            headers: this.headers, data: { caixaId: await this.caixaAberto() },
        })
        await this.verificar(resposta, 'abrir venda')
        const venda: VendaApi = await resposta.json()
        this.vendasDoTeste.add(venda.id)
        return venda
    }

    async adicionarItem(vendaId: number, produtoId: number, quantidade = 1): Promise<VendaApi> {
        const resposta = await this.request.post(`${url}/vendas/${vendaId}/itens`, {
            headers: this.headers, data: { produtoId, quantidade, tipoEntrada: 'MANUAL' },
        })
        await this.verificar(resposta, 'adicionar item')
        return resposta.json()
    }

    /** Comandas em aberto no caixa do usuário. */
    async listarAbertas(): Promise<VendaApi[]> {
        const resposta = await this.request.get(`${url}/vendas/abertas`, {
            headers: this.headers, params: { caixaId: await this.caixaAberto() },
        })
        await this.verificar(resposta, 'listar comandas abertas')
        return resposta.json()
    }

    /** Só comanda aberta: para as já encerradas o servidor responde 404. */
    async buscarVenda(vendaId: number): Promise<VendaApi> {
        const resposta = await this.request.get(`${url}/vendas/${vendaId}`, { headers: this.headers })
        await this.verificar(resposta, 'buscar venda')
        return resposta.json()
    }

    /**
     * Produtos diferentes sorteados da base: ativos, com preço e estoque de sobra (os testes em paralelo
     * também vendem). A quantidade parte de `quantidade` e sobe até o item valer pelo menos R$ 20,00.
     * `filtro` restringe o sorteio, por exemplo aos produtos de balança.
     */
    async sortearItens(quantos = 1, quantidade = 1, filtro: (p: ProdutoApi) => boolean = () => true): Promise<ItemSorteado[]> {
        const produtos = await new ProdutosApi(this.request, this.token).listar()
        const candidatos = produtos
            // Os criados pelos testes (código E2E...) têm o estoque conferido por quem os criou
            .filter(p => p.ativo && p.precoVenda > 0 && !p.codigoInterno?.startsWith('E2E'))
            .filter(filtro)
            .map(produto => ({ produto, quantidade: Math.max(quantidade, Math.ceil(VALOR_MINIMO / produto.precoVenda)) }))
            .filter(i => i.quantidade * i.produto.precoVenda <= VALOR_MAXIMO)
            .filter(i => Number(i.produto.estoqueAtual ?? 0) >= i.quantidade * 5)
        if (candidatos.length < quantos) {
            throw new Error(`O sorteio precisa de ${quantos} produto(s) ativo(s) com estoque, e a base tem ${candidatos.length}`)
        }
        const sorteados = faker.helpers.arrayElements(candidatos, quantos)
        // Aparece no relatório: sem isso, uma falha com produto sorteado não teria como ser repetida
        for (const { produto, quantidade } of sorteados) {
            test.info().annotations.push({
                type: 'produto sorteado',
                description: `#${produto.id} ${produto.nome}: ${quantidade} ${produto.unidadeMedida} a R$ ${produto.precoVenda}`,
            })
        }
        return sorteados
    }

    /** Produto sorteado entre os vendidos por peso, com a etiqueta que a balança imprimiria para ele. */
    async sortearEtiquetaDeBalanca() {
        const [{ produto, quantidade }] = await this.sortearItens(1, 1, p => p.unidadeMedida === 'KG' && Boolean(p.codigoBalanca))
        const valor = centavos(quantidade * produto.precoVenda) / 100
        return { nome: produto.nome, valor, codigo: etiquetaBalanca(produto.codigoBalanca!, valor) }
    }

    /** Comanda aberta com um produto sorteado. `total` é o valor da comanda, entre R$ 20 e R$ 150. */
    async abrirVendaComItem(quantidade = 1) {
        const [item] = await this.sortearItens(1, quantidade)
        const venda = await this.abrirVenda()
        const { total } = await this.adicionarItem(venda.id, item.produto.id, item.quantidade)
        return { vendaId: venda.id, total, nome: item.produto.nome }
    }

    /** Comanda aberta com dois produtos diferentes, na ordem em que foram lançados. */
    async abrirVendaComDoisItens() {
        const itens = await this.sortearItens(2)
        const venda = await this.abrirVenda()
        for (const { produto, quantidade } of itens) await this.adicionarItem(venda.id, produto.id, quantidade)
        return { vendaId: venda.id, nomePrimeiro: itens[0].produto.nome, nomeSegundo: itens[1].produto.nome }
    }

    async fecharVendaEmDinheiro(vendaId: number, valor: number): Promise<VendaApi> {
        const resposta = await this.request.post(`${url}/vendas/fechar`, {
            headers: this.headers, data: { vendaId, pagamentos: [{ formaPagamento: 'DINHEIRO', valor }] },
        })
        await this.verificar(resposta, 'fechar venda')
        return resposta.json()
    }

    /** Devolve a resposta crua: os testes conferem também as recusas. */
    estornarVenda(vendaId: number, dados: { senha: string; motivo: string }): Promise<APIResponse> {
        return this.request.post(`${url}/vendas/${vendaId}/estornar`, { headers: this.headers, data: dados })
    }

    private async cancelarVenda(vendaId: number) {
        const resposta = await this.request.post(`${url}/vendas/${vendaId}/cancelar`, {
            headers: this.headers, data: { senha: ambiente.senhaAdministrador, motivo: 'Limpeza do teste E2E' },
        })
        await this.verificar(resposta, 'cancelar venda')
    }

    // Cancela só as comandas que o teste deixou abertas: as finalizadas e canceladas ficam como estão
    override async limpar() {
        await super.limpar()
        if (this.vendasDoTeste.size === 0) return
        const abertas = await this.listarAbertas()
        for (const { id } of abertas.filter(v => this.vendasDoTeste.has(v.id))) await this.cancelarVenda(id)
        this.vendasDoTeste.clear()
    }
}
