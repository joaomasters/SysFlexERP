import type { Page, Locator } from '@playwright/test'

// Consulta SQL do SUPER_ADMIN (ConsultaSqlPage do frontend, rota /acesso/consulta-sql)
export class ConsultaSqlPage {
    readonly consulta: Locator
    readonly btnExecutar: Locator
    readonly btnBaixarCsv: Locator
    readonly resultado: Locator
    readonly erro: Locator

    constructor(private readonly page: Page) {
        this.consulta = page.getByLabel('Consulta SQL')
        this.btnExecutar = page.getByRole('button', { name: /Executar/ })
        this.btnBaixarCsv = page.getByRole('button', { name: 'Baixar CSV' })
        this.resultado = page.getByRole('table', { name: 'Resultado da consulta' })
        this.erro = page.getByRole('alert')
    }

    async usarExemplo(nome: string) {
        await this.page.getByRole('button', { name: nome }).click()
    }

    async executar(sql?: string) {
        if (sql) await this.consulta.fill(sql)
        await this.btnExecutar.click()
    }
}
