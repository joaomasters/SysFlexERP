import { test, expect } from '../../fixtures'
import { MenuLateral } from '../../components/MenuLateral'
import { PdvPage } from '../../pages/pdv/PdvPage'
import { ambiente } from '../../support/ambiente'
import { marcarJanela, recarregou } from '../../support/navegador/navegador'

test.describe('Limpar cache (SUPER_ADMIN)', () => {
    test('Deve recarregar os outros computadores da empresa, mas não o PDV no meio da venda', async ({ manutencaoPage, manutencaoApi, novoComputador, confirmDialog, toast, evidencia }) => {
        // Limpar o cache recarrega TODOS os navegadores abertos da empresa, inclusive os de
        // outros testes rodando em paralelo. Rode à parte: E2E_LIMPAR_CACHE=1 --workers=1
        test.skip(!ambiente.podeLimparCache, 'Defina E2E_LIMPAR_CACHE=1 e rode sozinho')
        const escritorio = await novoComputador()
        const menuEscritorio = new MenuLateral(escritorio)
        const caixa = await novoComputador()
        const pdvCaixa = new PdvPage(caixa)

        await test.step('Deixar dois computadores abertos: um no menu, outro no PDV', async () => {
            await menuEscritorio.abrirInicio()
            await expect(menuEscritorio.link('Produtos')).toBeVisible()
            await marcarJanela(escritorio)
            await pdvCaixa.abrir()
            await expect(pdvCaixa.btnNovaComanda).toBeVisible()
            await marcarJanela(caixa)
        })

        await test.step('Limpar o cache pela tela', async () => {
            const antes = await manutencaoApi.cache()
            await manutencaoPage.abrir()
            await expect(manutencaoPage.ultimaLimpeza).toBeVisible()
            await manutencaoPage.btnLimparCache.click()
            await confirmDialog.confirmarNaJanela('Limpar o cache da empresa?', 'Limpar cache')
            await expect(toast.comMensagem('Cache limpo.')).toBeVisible()

            const depois = await manutencaoApi.cache()
            expect(depois.versao).toBe(antes.versao + 1)
            expect(depois.limpoPor).toBeTruthy()
            await evidencia('01 - Cache limpo')
        })

        await test.step('O outro computador recarrega na próxima chamada à API, e continua logado', async () => {
            await menuEscritorio.ir('Produtos')
            await expect.poll(() => recarregou(escritorio), { timeout: 15_000 }).toBe(true)
            await expect(escritorio).not.toHaveURL(/\/login/)
            await evidencia('02 - Outro computador recarregado', escritorio)
        })

        await test.step('O PDV só avisa, porque pode ter cobrança na maquininha', async () => {
            // A busca de cliente chama a API
            await pdvCaixa.btnNovaComanda.click()
            await pdvCaixa.nomeCliente.fill('Maria')
            await expect(pdvCaixa.aviso(/limpou o cache do sistema/)).toBeVisible()
            expect(await recarregou(caixa)).toBe(false)
            await evidencia('03 - Aviso no PDV', caixa)
        })
    })

    test('Deve mostrar Manutenção no menu do SUPER_ADMIN', async ({ menu, evidencia }) => {
        await menu.abrirInicio()
        await expect(menu.link('Manutenção')).toBeVisible()
        await evidencia('01 - Menu do SUPER_ADMIN')
    })
})
