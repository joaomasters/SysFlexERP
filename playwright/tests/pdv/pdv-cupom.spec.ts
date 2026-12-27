import { test, expect } from '../../fixtures'
import { num } from '../../support/dados/dinheiro'

test.describe('Cupom com desconto', () => {
    // Os dois testes mudam a largura do papel da empresa: um de cada vez
    test.describe.configure({ mode: 'serial' })

    for (const largura of [80, 58]) {
        test(`Deve imprimir em Arial, com a conta fechando e sem estourar a bobina de ${largura} mm`, async ({ page, pdvPage, pdvApi, comprovanteApi, cupomImpresso, evidencia }) => {
            await comprovanteApi.alterarConfiguracao({ larguraPapelMm: largura })
            await cupomImpresso.interceptarImpressao()
            const { vendaId, total } = await pdvApi.abrirVendaComItem(2)

            await test.step('Dar R$ 5,00 de desconto no item', async () => {
                await pdvPage.abrirComanda(vendaId)
                await pdvPage.btnDescontoItem.click()
                await pdvPage.desconto.aplicar('500')
                await expect(pdvPage.desconto.janela).toHaveCount(0)
                await evidencia('01 - Item com desconto')
            })

            await test.step('Pagar em dinheiro e finalizar', async () => {
                await page.keyboard.press('F10')
                await pdvPage.pagamento.btnLancar.click()
                await pdvPage.pagamento.btnFinalizarNaoFiscal.click()
                await expect(pdvPage.vendaFinalizada.titulo(vendaId)).toBeVisible()
                await evidencia('02 - Venda finalizada')
            })

            await test.step('O cupom fecha a conta e cabe na bobina', async () => {
                await pdvPage.vendaFinalizada.btnImprimir.click()
                const recibo = await cupomImpresso.abrirRecibo()
                await evidencia(`03 - Cupom de ${largura} mm`, recibo.page())

                for (const linha of [
                    `Sub Total: ${num(total)}`,
                    'Desconto -5,00',
                    'Desconto nos itens: 5,00',
                    `Total: ${num(total - 5)}`,
                ]) {
                    // Texto como aparece no papel: rótulo e valor ficam em elementos separados
                    await expect(recibo).toContainText(linha, { useInnerText: true })
                }
                await expect(recibo).toHaveCSS('font-family', /Arial/)
                expect(await cupomImpresso.excedenteDaBobina(recibo)).toBeLessThanOrEqual(0)
            })
        })
    }
})
