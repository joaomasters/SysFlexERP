import { test, expect } from '../../fixtures'
import { semAcento } from '../../support/dados/texto'

test.describe('Pesquisa de itens do inventário', () => {
    test('Deve filtrar os itens pelo nome sem acento e pelo código', async ({ inventarioPage, inventarioApi, evidencia }) => {
        const inventarioId = await inventarioApi.aberto()
        const itens = await inventarioApi.itens(inventarioId)
        expect(itens.length).toBeGreaterThan(1)
        // Um produto com código e cujo nome não é parte do nome de outro: a busca tem de achar só ele
        const alvo = itens.map(i => i.produto).find(p =>
            p.codigoInterno && itens.filter(i => i.produto.nome.includes(p.nome)).length === 1)!
        expect(alvo, 'produto com código interno e nome único no inventário').toBeTruthy()

        await test.step('Abrir o inventário mostra todos os itens', async () => {
            await inventarioPage.abrir(inventarioId)
            await expect(inventarioPage.itens).toHaveCount(itens.length)
        })

        await test.step('Pesquisar pelo nome sem acento', async () => {
            await inventarioPage.busca.fill(semAcento(alvo.nome))
            await expect(inventarioPage.itens).not.toHaveCount(itens.length)
            await expect(inventarioPage.item(alvo.nome)).toHaveCount(1)
            await evidencia('01 - Pesquisa pelo nome')
        })

        await test.step('Pesquisar pelo código interno', async () => {
            await inventarioPage.busca.fill(alvo.codigoInterno!)
            await expect(inventarioPage.item(alvo.nome)).toHaveCount(1)
        })

        await test.step('Avisar quando não há resultado, e limpar a pesquisa', async () => {
            await inventarioPage.busca.fill('zzz-nao-existe-zzz')
            await expect(inventarioPage.nenhumEncontrado).toBeVisible()
            await evidencia('02 - Nenhum produto encontrado')
            await inventarioPage.btnLimparPesquisa.click()
            await expect(inventarioPage.busca).toHaveValue('')
            await expect(inventarioPage.itens).toHaveCount(itens.length)
        })
    })
})
