import type { Page, Request } from '@playwright/test'
import { setTimeout as latencia } from 'node:timers/promises'

/**
 * Simula internet lenta: a primeira requisição para `url` é processada na hora pelo servidor, mas a
 * resposta demora `ms` para chegar à tela. O tempo é a condição testada, não uma espera do teste.
 */
export async function atrasarPrimeiraResposta(page: Page, url: string, ms: number) {
    await page.route(url, async route => {
        const response = await route.fetch()
        await latencia(ms)
        await route.fulfill({ response })
    }, { times: 1 })
}

/** Acompanha as requisições da página: quando ela terminou de carregar os dados e quais deram erro no servidor. */
export class MonitorDeRede {
    readonly errosDoServidor: string[] = []
    private readonly pendentes = new Set<Request>()
    private ultimaAtividade = Date.now()

    constructor(page: Page) {
        page.on('request', r => this.registrar(() => this.pendentes.add(r)))
        page.on('requestfinished', r => this.registrar(() => this.pendentes.delete(r)))
        page.on('requestfailed', r => this.registrar(() => this.pendentes.delete(r)))
        page.on('response', r => { if (r.status() >= 500) this.errosDoServidor.push(`${r.status()} ${r.url()}`) })
    }

    /** Há quantos milissegundos nada é pedido nem respondido. Zero enquanto houver resposta pendente. */
    silencio(): number {
        return this.pendentes.size ? 0 : Date.now() - this.ultimaAtividade
    }

    private registrar(acao: () => void) {
        acao()
        this.ultimaAtividade = Date.now()
    }
}
