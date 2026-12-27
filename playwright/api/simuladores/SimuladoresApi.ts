import type { APIRequestContext } from '@playwright/test'

interface UltimoDaVeloce {
    pagamento: { token: string; cnpj: string; tipo: number; parcelas: string; indice: number; pedido: number; url_retorno: string }
    aviso?: { status?: number }
}

interface UltimaDoGemini {
    chave: string
    corpo: {
        store: boolean
        tools: { name: string }[]
        input: { type: string; signature?: string; call_id?: string }[]
    }
}

interface TransacaoNoAgente {
    estado: string
    confirmacao: string
    resultado: { nsu: string }
}

// O que os serviços simulados receberam do SysFlex (support/*-falso.mjs e o agente TEF em modo SIMULADO)
export class SimuladoresApi {
    constructor(private readonly request: APIRequestContext) {}

    ultimoDaVeloce(endereco: string): Promise<UltimoDaVeloce> {
        return this.ler(`${endereco}/ultimo`)
    }

    ultimaDoGemini(endereco: string): Promise<UltimaDoGemini> {
        return this.ler(`${endereco}/ultima`)
    }

    transacaoNoAgenteTef(endereco: string, transacaoId: number): Promise<TransacaoNoAgente> {
        return this.ler(`${endereco}/transacoes/SYSFLEX-TT-${transacaoId}`)
    }

    private async ler<T>(url: string): Promise<T> {
        const resposta = await this.request.get(url)
        if (!resposta.ok()) throw new Error(`Simulador ${url} respondeu ${resposta.status()}`)
        return resposta.json()
    }
}
