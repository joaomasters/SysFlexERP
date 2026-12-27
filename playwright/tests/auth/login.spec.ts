import { test, expect } from '../../fixtures'
import { LoginPage } from '../../pages/auth/LoginPage'
import { sufixo } from '../../support/dados/texto'

test.describe('Troca de empresa no mesmo navegador', () => {
    // No mesmo worker os dois testes usam a mesma empresa vazia; criar outra é lento. O tempo inclui a criação
    test.describe.configure({ mode: 'default', timeout: 120_000 })

    test('Não deve mostrar dados da empresa anterior depois de sair e entrar em outra', async ({ page, menu, loginPage, produtosPage, produtosApi, empresaVazia, evidencia }) => {
        const produto = await produtosApi.criar({ nome: `Só da principal ${sufixo(10)}` })

        await test.step('Ver o produto na empresa principal', async () => {
            await produtosPage.abrir()
            // A lista é paginada: busca para achar o produto (a lista inteira fica no cache do mesmo jeito)
            await produtosPage.buscar(produto.nome)
            await expect(produtosPage.linha(produto.nome)).toHaveCount(1)
            await evidencia('01 - Produto da empresa principal')
        })

        await test.step('Sair e entrar na outra empresa', async () => {
            await menu.sair()
            await loginPage.entrar({ empresa: empresaVazia.codigo, usuario: empresaVazia.login, senha: empresaVazia.senha })
            await expect(page).toHaveURL(/\/inicio/)
        })

        await test.step('A lista de produtos está vazia', async () => {
            // Pelo menu, sem recarregar a página: é assim que o cache antigo apareceria
            await menu.ir('Produtos')
            await expect(produtosPage.titulo).toBeVisible()
            await expect(produtosPage.nenhumCadastrado).toBeVisible()
            await expect(produtosPage.linha(produto.nome)).toHaveCount(0)
            await evidencia('02 - Outra empresa sem produtos')
        })
    })

    test('Não deve continuar na empresa antiga em uma aba aberta quando a sessão muda', async ({ context, menu, produtosPage, empresaVazia, evidencia }) => {
        await test.step('Abrir os produtos da empresa principal', async () => {
            await produtosPage.abrir()
            await expect(produtosPage.itens).not.toHaveCount(0)
        })

        await test.step('Entrar na outra empresa em outra aba', async () => {
            const outraAba = await context.newPage()
            const login = new LoginPage(outraAba)
            await login.abrir()
            await login.entrar({ empresa: empresaVazia.codigo, usuario: empresaVazia.login, senha: empresaVazia.senha })
            await expect(outraAba).toHaveURL(/\/inicio/)
        })

        await test.step('A primeira aba passa para a outra empresa', async () => {
            await menu.ir('Produtos')
            await expect(produtosPage.titulo).toBeVisible()
            await expect(produtosPage.nenhumCadastrado).toBeVisible()
            await evidencia('01 - Aba antiga já na outra empresa')
        })
    })
})
