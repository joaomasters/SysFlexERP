import { test, expect } from '../../fixtures'
import { cnpjAlfanumerico } from '../../support/dados/cnpj'
import { sufixo } from '../../support/dados/texto'

test.describe('CNPJ alfanumérico do fornecedor', () => {
    test('Deve aceitar CNPJ alfanumérico e recusar dígito errado', async ({ fornecedoresPage, fornecedoresApi, evidencia }) => {
        const nome = `Alfa ${sufixo()}`
        const cnpj = cnpjAlfanumerico()

        await test.step('Cadastrar pela tela com o CNPJ alfanumérico', async () => {
            fornecedoresApi.limparDepois(nome)
            await fornecedoresPage.abrir()
            await fornecedoresPage.btnNovo.click()
            await fornecedoresPage.preencher({ nome, cnpj: cnpj.semMascara.toLowerCase(), telefone: '43999990000', endereco: 'Rua A, 1' })
            await expect(fornecedoresPage.cnpj).toHaveValue(cnpj.formatado)
            await fornecedoresPage.btnSalvar.click()
            // A lista é paginada
            await fornecedoresPage.buscar(nome)
            await expect(fornecedoresPage.linha(nome)).toContainText(cnpj.formatado)
            await evidencia('01 - Fornecedor com CNPJ alfanumérico')
        })

        await test.step('O servidor recusa o dígito verificador errado', async () => {
            const errado = await fornecedoresApi.tentarCriar({ nome: `Alfa errado ${sufixo()}`, tipoPessoa: 'PJ', cpfCnpj: cnpj.digitoErrado })
            expect(errado.status()).toBe(422)
            expect((await errado.json()).message).toContain('CNPJ inválido')
        })
    })
})
