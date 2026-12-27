import type { Page, Locator } from '@playwright/test'

// Painel da plataforma (JarvisPage do frontend, rota /jarvis) e a faixa mostrada ao visualizar uma empresa
export class JarvisPage {
    readonly titulo: Locator
    readonly faixaSomenteLeitura: Locator
    readonly acessosRecentes: Locator

    constructor(private readonly page: Page) {
        this.titulo = page.getByRole('heading', { name: 'JARVIS' })
        this.faixaSomenteLeitura = page.getByText(/JARVIS — somente leitura/)
        this.acessosRecentes = page.getByRole('heading', { name: 'Acessos recentes' })
    }

    async verEmpresa(codigo: string) {
        await this.page.getByRole('button', { name: `Ver empresa ${codigo}` }).click()
    }

    async voltar() {
        await this.page.getByRole('button', { name: 'Voltar ao JARVIS' }).click()
    }

    /** O mais recente: a lista repete a cada visualização. */
    acesso(login: string, codigoEmpresa: string): Locator {
        return this.page.getByText(`${login} visualizou ${codigoEmpresa}`).first()
    }
}
