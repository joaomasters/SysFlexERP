import type { APIRequestContext, APIResponse } from '@playwright/test'
import { ambiente } from '../support/ambiente'

type Metodo = 'post' | 'put' | 'patch' | 'delete'

// Base das classes de API: autenticação, tratamento de erro e limpeza ficam num lugar só
export abstract class ApiBase {
    private readonly desfazer: (() => Promise<unknown>)[] = []

    // Sem token informado, usa o do globalSetup (auth.setup.ts); outro usuário passa o próprio
    constructor(protected readonly request: APIRequestContext, private readonly tokenProprio?: string) {}

    protected get token(): string {
        return this.tokenProprio ?? ambiente.token
    }

    protected get headers() {
        return { Authorization: `Bearer ${this.token}` }
    }

    protected async verificar(resposta: APIResponse, acao: string): Promise<APIResponse> {
        if (!resposta.ok()) {
            throw new Error(`Falha ao ${acao} via API: ${resposta.status()} ${await resposta.text()}`)
        }
        return resposta
    }

    /** GET que precisa dar certo; devolve o JSON. */
    protected async ler<T>(url: string, params?: Record<string, string | number>): Promise<T> {
        const resposta = await this.request.get(url, { headers: this.headers, params })
        await this.verificar(resposta, `consultar ${url}`)
        return resposta.json()
    }

    /** Gravação que precisa dar certo; devolve o JSON, se houver. */
    protected async gravar<T = void>(metodo: Metodo, url: string, data?: unknown): Promise<T> {
        const resposta = await this.request[metodo](url, { headers: this.headers, data })
        await this.verificar(resposta, `gravar em ${url}`)
        const texto = await resposta.text()
        return (texto ? JSON.parse(texto) : undefined) as T
    }

    /** Guarda como desfazer uma ação. Roda no fim do teste, da mais recente para a mais antiga. */
    protected aoLimpar(acao: () => Promise<unknown>) {
        this.desfazer.push(acao)
    }

    /** Desfaz o que a classe criou. As fixtures chamam no fim do teste, passe ou falhe. */
    async limpar(): Promise<void> {
        const erros: unknown[] = []
        // Uma falha não impede as outras limpezas
        for (const acao of this.desfazer.splice(0).reverse()) await acao().catch(e => erros.push(e))
        if (erros.length) throw new AggregateError(erros, `Limpeza incompleta: ${erros.join(' | ')}`)
    }
}
