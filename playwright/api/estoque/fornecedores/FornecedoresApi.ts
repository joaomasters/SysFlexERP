import type { APIResponse } from '@playwright/test'
import { ApiBase } from '../../ApiBase'

export interface DadosFornecedorApi {
    nome: string
    tipoPessoa: 'PF' | 'PJ'
    cpfCnpj?: string
}

interface FornecedorApi extends DadosFornecedorApi {
    id: number
}

const url = '/api/estoque/fornecedores'

export class FornecedoresApi extends ApiBase {
    /** Devolve a resposta crua: os testes conferem também as recusas. */
    async tentarCriar(dados: DadosFornecedorApi): Promise<APIResponse> {
        const resposta = await this.request.post(url, { headers: this.headers, data: dados })
        if (resposta.ok()) this.inativarNoFim((await resposta.json()).id)
        return resposta
    }

    async criar(dados: DadosFornecedorApi): Promise<FornecedorApi> {
        const resposta = await this.verificar(await this.tentarCriar(dados), 'criar fornecedor')
        return resposta.json()
    }

    /** Para fornecedor cadastrado pela tela: chame antes de salvar, e ele é inativado no fim do teste. */
    limparDepois(nome: string) {
        this.aoLimpar(async () => {
            const fornecedores = await this.ler<FornecedorApi[]>(url)
            for (const f of fornecedores.filter(f => f.nome.toUpperCase() === nome.toUpperCase())) await this.inativar(f.id)
        })
    }

    private inativarNoFim(id: number) {
        this.aoLimpar(() => this.inativar(id))
    }

    // O backend não exclui fornecedor: só inativa
    private inativar(id: number) {
        return this.gravar('post', `${url}/${id}/inativar`)
    }
}
