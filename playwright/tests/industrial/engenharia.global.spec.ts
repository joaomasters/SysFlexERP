import { test, expect } from '../../fixtures'

test.describe('Engenharia de produto', () => {
    test('Deve criar e ativar a estrutura do produto pela tela', async ({ menu, engenhariaPage, fabrica, evidencia }) => {
        const perfil = await fabrica.produto('PERFIL E2E')
        const tarugo = await fabrica.produto('TARUGO E2E', 'INSUMO')

        await test.step('Salvar e ativar a primeira versão', async () => {
            await menu.abrirInicio()
            await menu.ir('Engenharia de produto')
            await expect(engenhariaPage.titulo).toBeVisible()
            await engenhariaPage.criarEAtivarEstrutura({ produto: perfil.nome, componente: tarugo.nome, quantidade: '1.1', perda: '10' })
            await expect(engenhariaPage.tituloEstrutura(perfil.nome, 1)).toBeVisible()
        })

        await test.step('Ativada, não é mais editável: só tornar obsoleta ou criar nova versão', async () => {
            await expect(engenhariaPage.btnTornarObsoleta).toBeVisible()
            await expect(engenhariaPage.btnNovaVersao).toBeVisible()
            await expect(engenhariaPage.btnSalvarRascunho).toHaveCount(0)
        })

        await test.step('Calcular o material para 100 kg, com a perda', async () => {
            await engenhariaPage.calcularNecessidade('100')
            // 100 × 1,1 / 0,9
            await expect(engenhariaPage.necessidade('122,2222 KG')).toBeVisible()
            await evidencia('01 - Estrutura ativa')
        })
    })
})
