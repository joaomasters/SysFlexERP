import type { APIResponse } from '@playwright/test'
import { ApiBase } from '../ApiBase'

interface ChaveApi {
    id: number
    nome: string
    revogadaEm: string | null
}

export interface MudancaApi {
    seq: number
    entidade: string
    id: number
    dados: { status?: string; pagamentos?: { forma: string }[] }
}

const url = '/api/integracao'

// Chaves de leitura do SysAnalytics e o feed que elas abrem
export class IntegracaoApi extends ApiBase {
    /** Cria uma chave e devolve o segredo, que o sistema só mostra uma vez. */
    async criarChave(nome: string): Promise<string> {
        const { chave, segredo } = await this.gravar<{ chave: ChaveApi; segredo: string }>('post', `${url}/chaves`, { nome })
        this.aoLimpar(() => this.gravar('delete', `${url}/chaves/${chave.id}`))
        return segredo
    }

    /** Para chave criada pela tela: chame antes de criar, e ela é revogada no fim, se ainda estiver ativa. */
    revogarDepois(nome: string) {
        this.aoLimpar(async () => {
            const chaves = await this.ler<ChaveApi[]>(`${url}/chaves`)
            for (const c of chaves.filter(c => c.nome === nome && !c.revogadaEm)) await this.gravar('delete', `${url}/chaves/${c.id}`)
        })
    }

    empresa(credencial = this.token): Promise<APIResponse> {
        return this.request.get(`${url}/v1/empresa`, { headers: { Authorization: `Bearer ${credencial}` } })
    }

    async mudancas(chave: string, depois: number, limite: number): Promise<{ cursor: number; mudancas: MudancaApi[] }> {
        const resposta = await this.request.get(`${url}/v1/mudancas`, {
            headers: { Authorization: `Bearer ${chave}` }, params: { depois, limite },
        })
        await this.verificar(resposta, 'ler o feed de mudanças')
        return resposta.json()
    }

    /** Tenta usar a chave de leitura numa rota comum do sistema. */
    produtosComChave(chave: string): Promise<APIResponse> {
        return this.request.get('/api/estoque/produtos', { headers: { Authorization: `Bearer ${chave}` } })
    }
}
