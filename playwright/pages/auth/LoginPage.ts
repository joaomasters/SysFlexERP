import type { Page, Locator } from '@playwright/test'

export interface Credenciais {
    empresa: string
    usuario: string
    senha: string
    /** Só no acesso da plataforma (empresa 000). */
    codigoAutenticador?: string
}

// Tela de login (LoginPage do frontend, rota /login). Os rótulos não são ligados aos campos: usa o placeholder
export class LoginPage {
    readonly empresa: Locator
    readonly usuario: Locator
    readonly senha: Locator
    readonly codigoAutenticador: Locator
    readonly btnEntrar: Locator
    readonly credenciaisIncorretas: Locator

    constructor(private readonly page: Page) {
        this.empresa = page.getByPlaceholder('Ex: 001')
        this.usuario = page.getByPlaceholder('Digite seu usuário')
        this.senha = page.getByPlaceholder('••••••')
        this.codigoAutenticador = page.getByPlaceholder('6 dígitos')
        this.btnEntrar = page.getByRole('button', { name: 'Entrar' })
        this.credenciaisIncorretas = page.getByText('Código da empresa, usuário ou senha incorretos')
    }

    async abrir() {
        await this.page.goto('/login')
    }

    async entrar({ empresa, usuario, senha, codigoAutenticador }: Credenciais) {
        await this.empresa.fill(empresa)
        await this.usuario.fill(usuario)
        await this.senha.fill(senha)
        if (codigoAutenticador) await this.codigoAutenticador.fill(codigoAutenticador)
        await this.btnEntrar.click()
    }
}
