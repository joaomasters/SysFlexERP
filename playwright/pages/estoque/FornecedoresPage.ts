import type { Page, Locator } from '@playwright/test'

export interface DadosFornecedor {
    nome: string
    cnpj: string
    telefone: string
    endereco: string
}

// Cadastro de fornecedores (FornecedoresPage do frontend, rota /estoque/fornecedores)
export class FornecedoresPage {
    readonly btnNovo: Locator
    readonly nome: Locator
    readonly cnpj: Locator
    readonly telefone: Locator
    readonly endereco: Locator
    readonly btnSalvar: Locator

    constructor(private readonly page: Page) {
        this.btnNovo = page.getByRole('button', { name: 'Novo Fornecedor' })
        this.nome = this.campo('Nome / Razão social *')
        this.cnpj = this.campo('CNPJ *')
        this.telefone = this.campo('Telefone *')
        this.endereco = this.campo('Endereço *')
        this.btnSalvar = page.getByRole('button', { name: 'Salvar Fornecedor' })
    }

    async abrir() {
        await this.page.goto('/estoque/fornecedores')
    }

    // Sem o botão Salvar: o teste confere o formulário antes
    async preencher(dados: DadosFornecedor) {
        await this.nome.fill(dados.nome)
        await this.cnpj.fill(dados.cnpj)
        await this.telefone.fill(dados.telefone)
        await this.endereco.fill(dados.endereco)
    }

    async buscar(nome: string) {
        await this.page.getByPlaceholder('Buscar por nome, CNPJ/CPF ou contato...').fill(nome)
    }

    linha(nome: string): Locator {
        return this.page.getByRole('row').filter({ hasText: nome })
    }

    // O rótulo do formulário não é ligado ao campo: sobe do rótulo para o grupo e pega o campo dele
    private campo(rotulo: string): Locator {
        return this.page.getByText(rotulo, { exact: true }).locator('..').getByRole('textbox')
    }
}
