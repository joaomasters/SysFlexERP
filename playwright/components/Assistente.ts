import type { Page, Locator } from '@playwright/test'

// Assistente de IA, disponível em todas as telas (AssistenteChat do frontend)
export class Assistente {
    readonly btnAbrir: Locator
    private readonly dialogo: Locator
    // O support/gemini-falso.mjs devolve como texto o JSON que o backend consultou
    private readonly resultados: Locator

    constructor(private readonly page: Page) {
        this.btnAbrir = page.getByRole('button', { name: 'Assistente' })
        this.dialogo = page.getByRole('dialog', { name: 'Assistente' })
        this.resultados = this.dialogo.getByText(/^Resultado: /)
    }

    async abrir() {
        await this.btnAbrir.click()
    }

    consultou(consulta: string): Locator {
        return this.dialogo.getByText(`Consultou: ${consulta}`)
    }

    /** Usa uma das perguntas prontas, que só aparecem na conversa vazia. */
    escolherSugestao<T>(pergunta: string): Promise<T> {
        return this.resposta(() => this.dialogo.getByRole('button', { name: pergunta }).click())
    }

    perguntar<T>(pergunta: string): Promise<T> {
        return this.resposta(async () => {
            await this.dialogo.getByPlaceholder(/qual o custo/).fill(pergunta)
            await this.dialogo.getByRole('button', { name: 'Enviar pergunta' }).click()
        })
    }

    private async resposta<T>(enviar: () => Promise<void>): Promise<T> {
        const nova = this.resultados.nth(await this.resultados.count())
        const respondida = this.page.waitForResponse('**/api/assistente/perguntar')
        await enviar()
        const servidor = await respondida
        // O sistema limita as perguntas por minuto, por hora e por dia: melhor mostrar o motivo do que esperar à toa
        if (!servidor.ok()) throw new Error(`O assistente recusou a pergunta: ${servidor.status()} ${await servidor.text()}`)
        return JSON.parse((await nova.innerText()).replace('Resultado: ', ''))
    }
}
