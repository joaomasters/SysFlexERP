import { faker } from '@faker-js/faker'
import type { APIResponse } from '@playwright/test'
import { ApiBase } from '../../ApiBase'
import { FISCAL_PRODUTO } from '../../../support/fiscal/produtoFiscal'

// Valores aceitos pelo banco (migration V29 / TIPOS_PRODUTO do frontend)
export type TipoProdutoApi =
    | 'CORTE' | 'BEBIDA' | 'ALIMENTO' | 'MERCEARIA' | 'HORTIFRUTI' | 'FRIOS_LATICINIOS' | 'PADARIA'
    | 'CONGELADOS' | 'LIMPEZA' | 'HIGIENE' | 'INDUSTRIALIZADO' | 'INSUMO' | 'SUBPRODUTO' | 'OUTROS'

export interface DadosProdutoApi {
    nome: string
    unidadeMedida: 'KG' | 'UN' | 'CX' | 'G'
    tipoProduto: TipoProdutoApi
    precoVenda: number
    estoqueMinimo: number
    estoqueAtual?: number
    codigoInterno?: string
    ean13?: string
    codigoBalanca?: number
    marca?: string
    precoCusto?: number
    estoqueMaximo?: number
    ncm?: string | null
    cest?: string
    cfop?: string
    origem?: string
    csosn?: string
}

export interface ProdutoApi extends DadosProdutoApi {
    id: number
    codigoInterno: string
    ean13: string
    ativo: boolean
}

// EAN-13 com prefixo Brasil (789); aleatório para não colidir entre testes
export const eanAleatorio = () => '789' + faker.string.numeric(10)

const url = '/api/estoque/produtos'

export class ProdutosApi extends ApiBase {
    private readonly criados = new Set<number>()

    // Campos não informados recebem valores válidos gerados pelo faker
    async criar(dados: Partial<DadosProdutoApi> = {}): Promise<ProdutoApi> {
        const resposta = await this.tentarCriar(dados)
        await this.verificar(resposta, 'criar produto')
        return resposta.json()
    }

    /** Devolve a resposta crua: os testes conferem também as recusas. */
    async tentarCriar(dados: Partial<DadosProdutoApi> = {}): Promise<APIResponse> {
        const resposta = await this.request.post(url, {
            headers: this.headers,
            data: {
                nome: `${faker.commerce.productName()} ${Date.now()}`,
                unidadeMedida: 'UN',
                tipoProduto: 'INDUSTRIALIZADO',
                precoVenda: Number(faker.commerce.price()),
                estoqueMinimo: 0,
                // O código automático do backend (count + 1) colide quando testes criam produtos em paralelo
                codigoInterno: `E2E${faker.string.alphanumeric({ length: 12, casing: 'upper' })}`,
                ean13: eanAleatorio(),
                ...FISCAL_PRODUTO,
                ...dados,
            },
        })
        if (resposta.ok()) this.criados.add((await resposta.json()).id)
        return resposta
    }

    /** Devolve a resposta crua: os testes conferem também as recusas. */
    tentarAlterar(produto: ProdutoApi, mudancas: Partial<DadosProdutoApi>): Promise<APIResponse> {
        return this.request.put(`${url}/${produto.id}`, { headers: this.headers, data: { ...produto, ...mudancas } })
    }

    /** Para produto cadastrado pela tela: chame antes de salvar, e ele é inativado no fim do teste. */
    limparDepois(nome: string) {
        this.aoLimpar(async () => {
            const produtos = await this.ler<ProdutoApi[]>(url, { nome })
            for (const p of produtos.filter(p => p.nome === nome.toUpperCase())) await this.inativar(p.id)
        })
    }

    // Produto ativo com exatamente esse nome (o backend busca por trecho e grava a descrição em MAIÚSCULAS)
    async buscarPorNome(nome: string): Promise<ProdutoApi> {
        const resposta = await this.request.get(url, { headers: this.headers, params: { nome } })
        await this.verificar(resposta, 'buscar produto')
        const produto = (await resposta.json() as ProdutoApi[]).find(p => p.nome === nome.toUpperCase())
        if (!produto) throw new Error(`Produto "${nome}" não encontrado via API`)
        return produto
    }

    async listar(): Promise<ProdutoApi[]> {
        const resposta = await this.request.get(url, { headers: this.headers })
        await this.verificar(resposta, 'listar produtos')
        return resposta.json()
    }

    async buscarPorId(id: number): Promise<ProdutoApi> {
        const resposta = await this.request.get(`${url}/${id}`, { headers: this.headers })
        await this.verificar(resposta, 'buscar produto')
        return resposta.json()
    }

    // O backend não exclui produto: o DELETE só inativa (ativo = false)
    async inativar(id: number) {
        const resposta = await this.request.delete(`${url}/${id}`, { headers: this.headers })
        await this.verificar(resposta, 'inativar produto')
        this.criados.delete(id)
    }

    override async limpar() {
        await super.limpar()
        for (const id of this.criados) await this.inativar(id)
    }
}
