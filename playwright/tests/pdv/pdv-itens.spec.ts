import { test, expect } from '../../fixtures'
import { faker } from '@faker-js/faker'
import { ambiente } from '../../support/ambiente'
import { brl, centavos, num } from '../../support/dados/dinheiro'
import { atrasarPrimeiraResposta } from '../../support/navegador/rede'

test.describe('Desconto no item', () => {
    test('Deve aplicar em R$, trocar em % e remover', async ({ pdvPage, pdvApi, evidencia }) => {
        const { desconto } = pdvPage
        const { vendaId, total, nome } = await pdvApi.abrirVendaComItem(2)
        const item = pdvPage.item(nome)

        await test.step('Aplicar R$ 5,00 reduz o item e o total', async () => {
            await pdvPage.abrirComanda(vendaId)
            await pdvPage.btnDescontoItem.click()
            await desconto.valor.fill('500')
            await expect(desconto.janela).toContainText(`-${brl(5)}`)
            await expect(desconto.janela).toContainText(brl(total - 5))
            await desconto.btnAplicar.click()

            await expect(desconto.janela).toHaveCount(0)
            await expect(item).toContainText(`-${brl(5)}`)
            await expect(pdvPage.total).toContainText(num(total - 5))
            await evidencia('01 - Desconto em reais')
        })

        await test.step('Trocar para 10% calcula sobre o valor cheio', async () => {
            await pdvPage.btnDescontoItem.click()
            await expect(desconto.janela).toContainText(brl(total))
            await desconto.btnPercentual.click()
            await desconto.valor.fill('10')
            const dezPorCento = Math.round(total * 10) / 100
            await expect(desconto.janela).toContainText(`-${brl(dezPorCento)}`)
            await desconto.btnAplicar.click()
            await expect(item).toContainText(`-${brl(dezPorCento)}`)
            await evidencia('02 - Desconto em percentual')
        })

        await test.step('Remover tira o desconto do item', async () => {
            await pdvPage.btnDescontoItem.click()
            await desconto.btnRemover.click()
            await expect(desconto.janela).toHaveCount(0)
            await expect(item).not.toContainText('-R$')
            await evidencia('03 - Sem desconto')
        })
    })

    test('Não deve aceitar desconto igual ou maior que o item, nem agir por trás da janela', async ({ page, pdvPage, pdvApi, evidencia }) => {
        const { desconto } = pdvPage
        const { vendaId } = await pdvApi.abrirVendaComItem(2)

        await test.step('100% de desconto fica bloqueado', async () => {
            await pdvPage.abrirComanda(vendaId)
            await pdvPage.btnDescontoItem.click()
            await desconto.btnPercentual.click()
            await desconto.valor.fill('100')
            await expect(desconto.btnAplicar).toBeDisabled()
            await expect(desconto.janela).toContainText('menor que o valor do item')
            await evidencia('01 - Desconto bloqueado')
        })

        await test.step('F10 e F4 não agem por trás da janela', async () => {
            await page.keyboard.press('F10')
            await page.keyboard.press('F4')
            await expect(desconto.janela).toBeVisible()
            await expect(pdvPage.total).toBeVisible()
        })

        await test.step('Esc fecha só a janela', async () => {
            await page.keyboard.press('Escape')
            await expect(desconto.janela).toHaveCount(0)
            await expect(pdvPage.btnDescontoItem).toBeVisible()
            await evidencia('02 - Comanda continua aberta')
        })
    })

    test('Não deve permitir desconto ao perfil CAIXA', async ({ operadorCaixa, evidencia }) => {
        const { page, pdvPage, pdvApi, toast } = operadorCaixa
        const { vendaId } = await pdvApi.abrirVendaComItem(2)

        await test.step('O botão aparece desabilitado, com o motivo', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnDescontoItem).toBeDisabled()
            await expect(pdvPage.btnDescontoItem).toHaveAttribute('title', 'Seu perfil não pode dar desconto')
            await evidencia('01 - Botão desabilitado', page)
        })

        await test.step('F6 avisa e não abre a janela', async () => {
            await page.keyboard.press('F6')
            await expect(toast.comMensagem('Seu perfil não pode dar desconto.')).toBeVisible()
            await expect(pdvPage.desconto.janela).toHaveCount(0)
            await evidencia('02 - Aviso de permissão', page)
        })
    })
})

test.describe('Atalhos do item', () => {
    test('Deve abrir o desconto do item selecionado com F6 e trocar de item com as setas', async ({ page, pdvPage, pdvApi, evidencia }) => {
        const { desconto, itens, itemSelecionado } = pdvPage
        const { vendaId, nomePrimeiro, nomeSegundo } = await pdvApi.abrirVendaComDoisItens()

        await test.step('F6 age no último item lançado', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(itens).toHaveCount(2)
            await expect(itemSelecionado).toContainText(nomeSegundo)
            await page.keyboard.press('F6')
            await expect(desconto.janela).toContainText(nomeSegundo)
            await evidencia('01 - Desconto do último item')
            await page.keyboard.press('Escape')
        })

        await test.step('Seta para cima escolhe o primeiro item, e o desconto vai para ele', async () => {
            await page.keyboard.press('ArrowUp')
            await expect(itemSelecionado).toContainText(nomePrimeiro)
            await page.keyboard.press('F6')
            await expect(desconto.janela).toContainText(nomePrimeiro)
            await desconto.valor.fill('100')
            await page.keyboard.press('Enter')
            await expect(desconto.janela).toHaveCount(0)
        })

        await test.step('Item com desconto continua na mesma posição, e selecionado', async () => {
            await expect(itens).toContainText([nomePrimeiro, nomeSegundo])
            await expect(itemSelecionado).toContainText(nomePrimeiro)
            await evidencia('02 - Primeiro item com desconto')
        })

        await test.step('PageDown funciona mesmo com o foco no campo de busca', async () => {
            await page.keyboard.press('F2')
            await page.keyboard.press('Escape')
            await page.keyboard.press('PageDown')
            await expect(itemSelecionado).toContainText(nomeSegundo)
        })

        await test.step('Clique também escolhe o item', async () => {
            await pdvPage.selecionarItem(nomePrimeiro)
            await expect(itemSelecionado).toContainText(nomePrimeiro)
            await evidencia('03 - Item escolhido pelo clique')
        })
    })

    test('Deve excluir o item com F8 só com a senha do administrador', async ({ page, pdvPage, pdvApi, evidencia }) => {
        const { itens, excluirItem } = pdvPage
        const { vendaId, nomePrimeiro, nomeSegundo } = await pdvApi.abrirVendaComDoisItens()

        await test.step('F8 pede a senha e Esc mantém o item', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(itens).toHaveCount(2)
            await page.keyboard.press('F8')
            await expect(excluirItem.titulo).toBeVisible()
            await expect(excluirItem.btnConfirmar).toBeDisabled()
            await evidencia('01 - Senha para excluir')
            await page.keyboard.press('Escape')
            await expect(excluirItem.titulo).toHaveCount(0)
            await expect(itens).toHaveCount(2)
        })

        await test.step('F10 não abre o pagamento por trás, e a senha exclui o item', async () => {
            await page.keyboard.press('F8')
            await expect(excluirItem.titulo).toBeVisible()
            await page.keyboard.press('F10')
            await expect(pdvPage.pagamento.titulo).toHaveCount(0)
            // O campo já vem com o foco; sem senha, Enter não exclui
            await expect(excluirItem.senha).toBeFocused()
            await page.keyboard.press('Enter')
            await expect(excluirItem.titulo).toBeVisible()
            await expect(itens).toHaveCount(2)
            await excluirItem.autorizar(ambiente.senhaAdministrador)
            await expect(excluirItem.titulo).toHaveCount(0)
            await expect(itens).toHaveCount(1)
            await expect(itens).toContainText(nomePrimeiro)
            await expect(itens).not.toContainText(nomeSegundo)
            await evidencia('02 - Item excluído')
        })
    })

    test('Não deve acionar os atalhos do item com o pagamento aberto', async ({ page, pdvPage, pdvApi, evidencia }) => {
        const { vendaId } = await pdvApi.abrirVendaComItem(2)

        await test.step('F6 e F8 não abrem nada sobre o pagamento', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnDescontoItem).toBeVisible()
            await page.keyboard.press('F10')
            await expect(pdvPage.pagamento.titulo).toBeVisible()
            await page.keyboard.press('F6')
            await page.keyboard.press('F8')
            await expect(pdvPage.desconto.janela).toHaveCount(0)
            await expect(pdvPage.excluirItem.titulo).toHaveCount(0)
            await evidencia('01 - Só o pagamento aberto')
        })
    })

    test('Deve mudar a quantidade do item com + e − e com F7', async ({ page, pdvPage, pdvApi, produtosApi, evidencia }) => {
        const { vendaId } = await pdvApi.abrirVendaComItem()
        const espeto = await produtosApi.criar({ nome: `Espeto ${faker.string.alphanumeric(6)}`, precoVenda: 9 })
        await pdvApi.adicionarItem(vendaId, espeto.id)
        const linha = pdvPage.item(espeto.nome)

        await test.step('Tecla + soma uma unidade', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnFinalizar).toBeEnabled()
            await linha.click()
            await page.keyboard.press('+')
            await expect(linha).toContainText('2 un')
            await expect(linha).toContainText('R$ 18,00')
            await evidencia('01 - Duas unidades')
        })

        await test.step('F7 informa a quantidade', async () => {
            await page.keyboard.press('F7')
            await pdvPage.quantidade.alterar('5')
            await expect(linha).toContainText('5 un')
            await evidencia('02 - Cinco unidades')
        })

        await test.step('Tecla − tira uma unidade', async () => {
            await page.keyboard.press('-')
            await expect(linha).toContainText('4 un')
            await expect(linha).toContainText('R$ 36,00')
            await evidencia('03 - Quatro unidades')
        })
    })
})

// Itens lançados quase juntos com a internet lenta: o total da venda saía menor que a soma dos itens.
// Eram duas causas, uma no servidor (soma sem trava) e outra na tela (resposta antiga por cima da nova).
test.describe('Itens lançados ao mesmo tempo', () => {
    test('Deve somar no servidor todos os itens lançados juntos', async ({ pdvApi }) => {
        const sorteados = await pdvApi.sortearItens(5)

        // Várias rodadas, porque a colisão depende do tempo de cada requisição
        for (let rodada = 1; rodada <= 5; rodada++) {
            await test.step(`Rodada ${rodada}: 5 itens ao mesmo tempo`, async () => {
                const { id } = await pdvApi.abrirVenda()
                // adicionarItem falha se o servidor recusar algum lançamento
                await Promise.all(sorteados.map(({ produto, quantidade }) => pdvApi.adicionarItem(id, produto.id, quantidade)))

                const venda = await pdvApi.buscarVenda(id)
                const soma = venda.itens.reduce((s, i) => s + i.totalItem, 0)
                expect(venda.itens).toHaveLength(5)
                expect(centavos(venda.total), `venda ${id}`).toBe(centavos(soma))
            })
        }
    })

    test('Não deve perder o 2º item na tela quando a resposta do 1º atrasa', async ({ page, pdvPage, pdvApi, produtosApi, toast, evidencia }) => {
        // Os dois tipos de leitura do caixa: etiqueta de balança (por peso) e código de barras comum (por unidade)
        const pesado = await pdvApi.sortearEtiquetaDeBalanca()
        const carvao = await produtosApi.criar({
            nome: `Carvão 3 kg ${faker.string.alphanumeric(6)}`,
            precoVenda: faker.number.float({ min: 10, max: 50, fractionDigits: 2 }),
        })
        const bipados = [pesado, { nome: carvao.nome, valor: carvao.precoVenda, codigo: carvao.ean13 }]

        const { id: vendaId } = await pdvApi.abrirVenda()
        await atrasarPrimeiraResposta(page, `**/pdv/vendas/${vendaId}/itens`, 2000)

        await test.step('Bipar a etiqueta e o código de barras em seguida, sem esperar', async () => {
            await pdvPage.abrirComanda(vendaId)
            // O aviso de cada item sai depois de a tela receber a resposta dele. Eles somem sozinhos e podem
            // vir fora de ordem, então a espera pelos dois começa antes de bipar
            const respostasNaTela = Promise.all(bipados.map(({ nome }) =>
                expect(toast.comMensagem(`${nome} adicionado`)).toBeVisible()))
            for (const { codigo } of bipados) await pdvPage.biparCodigo(codigo)
            await respostasNaTela
        })

        await test.step('A tela mostra os dois itens e a soma deles', async () => {
            await expect(pdvPage.itens).toHaveCount(2)
            for (const { nome, valor } of bipados) await expect(pdvPage.item(nome)).toContainText(brl(valor))
            const soma = bipados.reduce((s, { valor }) => s + centavos(valor), 0) / 100
            await expect(pdvPage.total).toContainText(num(soma))
            await evidencia('01 - Item de balança e item por unidade')
        })

        await test.step('O servidor gravou o mesmo total', async () => {
            const { total } = await pdvApi.buscarVenda(vendaId)
            await expect(pdvPage.total).toContainText(num(total))
        })
    })
})
