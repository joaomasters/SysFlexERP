import { test, expect } from '../../fixtures'
import { sufixo } from '../../support/dados/texto'
import { ambiente } from '../../support/ambiente'
import type { MaquininhasApi } from '../../api/maquininhas/MaquininhasApi'
import type { PdvPage } from '../../pages/pdv/PdvPage'

// Precisa do SysFlex Agente TEF em modo SIMULADO rodando neste computador (agente-tef/, ver docs/MAQUININHAS.md),
// com a origem do frontend de teste liberada em "origens". Ex.: E2E_AGENTE_TEF=http://127.0.0.1:17581
// O backend precisa estar com a funcionalidade ligada: FUNCIONALIDADE_TEF_SITEF=true (funcionalidades.yml).
const agente = ambiente.agenteTef

// O simulador do SiTef responde em alguns segundos, com mensagens no pinpad pelo caminho
const RESPOSTA_DO_PINPAD = { timeout: 20_000 }

async function criarPinpad(maquininhasApi: MaquininhasApi) {
    const { nome } = await maquininhasApi.criarTerminal({
        nome: `Pinpad Sicredi ${sufixo()}`, provedor: 'SICREDI', modoIntegracao: 'AGENTE_LOCAL', agenteUrl: agente,
    })
    return nome
}

/** Abre o pagamento da comanda no cartão, com o pinpad escolhido e o valor digitado. */
async function prepararCobranca(pdvPage: PdvPage, vendaId: number, pinpad: string, forma: 'Débito' | 'Crédito', centavos: string) {
    await test.step('Escolher o cartão, o pinpad e o valor', async () => {
        await pdvPage.abrirComanda(vendaId)
        await expect(pdvPage.btnFinalizar).toBeEnabled()
        await pdvPage.btnFinalizar.click()
        await pdvPage.pagamento.forma(forma).click()
        await pdvPage.pagamento.escolherMaquininha(pinpad, 'Sicredi')
        await pdvPage.pagamento.valor.fill(centavos)
    })
}

test.describe('Pinpad SiTef pelo SysFlex Agente TEF', () => {
    test.skip(!agente, 'Defina E2E_AGENTE_TEF com o endereço do agente TEF em modo SIMULADO')
    // Um de cada vez: o pinpad atende uma cobrança por vez. Nenhum depende do anterior
    test.describe.configure({ mode: 'default' })

    test('Deve cobrar crédito parcelado no pinpad, registrar e confirmar no SiTef', async ({ pdvPage, pdvPage: { pagamento }, pdvApi, maquininhasApi, transacoesApi, simuladoresApi, evidencia }) => {
        const pinpad = await criarPinpad(maquininhasApi)
        const { vendaId } = await pdvApi.abrirVendaComItem()
        await prepararCobranca(pdvPage, vendaId, pinpad, 'Crédito', '1500')
        await pagamento.parcelas.selectOption('2')

        const transacaoId = await test.step('Cobrar no pinpad', async () => {
            const id = await pagamento.enviarParaMaquininha()
            await expect(pagamento.mensagemDoPinpad).toBeVisible()
            await expect(pagamento.cartaoAprovado('15,00', 'MASTERCARD · NSU \\d+')).toBeVisible(RESPOSTA_DO_PINPAD)
            await expect(pagamento.cartaoAprovado('15,00', 'MASTERCARD')).toContainText('aprovado em 2x')
            await expect(pagamento.btnImprimirComprovante).toBeVisible()
            await evidencia('01 - Crédito aprovado')
            return id
        })

        await test.step('Registrada no SysFlex com os dados do SiTef e confirmada no agente', async () => {
            const transacao = await transacoesApi.buscar(transacaoId)
            expect(transacao).toMatchObject({ status: 'APROVADA', bandeira: 'MASTERCARD', parcelas: 2 })
            const noAgente = await simuladoresApi.transacaoNoAgenteTef(agente!, transacaoId)
            expect(noAgente).toMatchObject({ estado: 'APROVADA', confirmacao: 'CONFIRMADA' })
            expect(noAgente.resultado.nsu).toBe(transacao.nsu)
        })
    })

    test('Deve levar a pergunta do SiTef ao caixa e seguir com a resposta', async ({ page, pdvPage, pdvPage: { pagamento }, pdvApi, maquininhasApi, evidencia }) => {
        const pinpad = await criarPinpad(maquininhasApi)
        const { vendaId } = await pdvApi.abrirVendaComItem()
        // No simulador, valor final ,07 faz o SiTef perguntar se confirma (cartão do exterior)
        await prepararCobranca(pdvPage, vendaId, pinpad, 'Débito', '1007')

        await test.step('A pergunta aparece na tela do caixa', async () => {
            await pagamento.enviarParaMaquininha()
            await expect(pagamento.aviso('Cartao emitido no exterior. Confirma a transacao?')).toBeVisible(RESPOSTA_DO_PINPAD)
            await evidencia('01 - Pergunta do SiTef')
        })

        await test.step('Responder "s" aprova', async () => {
            await page.keyboard.press('s')
            await expect(pagamento.cartaoAprovado('10,07', 'VISA ELECTRON')).toBeVisible(RESPOSTA_DO_PINPAD)
            await evidencia('02 - Débito aprovado')
        })
    })

    test('Deve mostrar a recusa do autorizador e permitir tentar de novo', async ({ pdvPage, pdvPage: { pagamento }, pdvApi, maquininhasApi, evidencia }) => {
        const pinpad = await criarPinpad(maquininhasApi)
        const { vendaId } = await pdvApi.abrirVendaComItem()
        // No simulador, valor final ,05 é negado por saldo insuficiente
        await prepararCobranca(pdvPage, vendaId, pinpad, 'Débito', '1005')

        await pagamento.enviarParaMaquininha()
        await expect(pagamento.naoAprovado).toBeVisible(RESPOSTA_DO_PINPAD)
        await expect(pagamento.aviso(/saldo insuficiente/)).toBeVisible()
        await expect(pagamento.btnTentarNovamente).toBeVisible()
        await evidencia('01 - Saldo insuficiente')
    })

    test('Deve cancelar no pinpad pela pergunta em aberto', async ({ pdvPage, pdvPage: { pagamento }, pdvApi, maquininhasApi, evidencia }) => {
        const pinpad = await criarPinpad(maquininhasApi)
        const { vendaId } = await pdvApi.abrirVendaComItem()
        await prepararCobranca(pdvPage, vendaId, pinpad, 'Débito', '1007')

        await test.step('Parar na pergunta do SiTef', async () => {
            await pagamento.enviarParaMaquininha()
            await expect(pagamento.aviso('Cartao emitido no exterior. Confirma a transacao?')).toBeVisible(RESPOSTA_DO_PINPAD)
        })

        await test.step('Cancelar a operação', async () => {
            await pagamento.btnCancelarNoPinpad.click()
            await expect(pagamento.naoAprovado).toBeVisible(RESPOSTA_DO_PINPAD)
            await expect(pagamento.aviso(/Operação cancelada/)).toBeVisible()
            await evidencia('01 - Operação cancelada')
        })
    })

    test('Deve abrir o menu administrativo do SiTef na tela de maquininhas', async ({ maquininhasPage, maquininhasPage: { funcoesTef }, maquininhasApi, evidencia }) => {
        const pinpad = await criarPinpad(maquininhasApi)

        await test.step('Conectar no agente deste computador', async () => {
            await maquininhasPage.abrir()
            await maquininhasPage.abrirFuncoesTef(pinpad)
            await expect(funcoesTef.agenteConectado).toBeVisible()
            await expect(funcoesTef.modoSimulado).toBeVisible()
        })

        await test.step('Reimprimir o último comprovante', async () => {
            await funcoesTef.btnAbrirMenu.click()
            await funcoesTef.escolher(/Reimpressao do ultimo comprovante/)
            await expect(funcoesTef.operacaoConcluida).toBeVisible(RESPOSTA_DO_PINPAD)
            await expect(funcoesTef.btnImprimirComprovante).toBeVisible()
            await evidencia('01 - Reimpressão concluída')
        })
    })
})
