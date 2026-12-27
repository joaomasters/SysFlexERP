import type { Page } from '@playwright/test'

type JanelaMarcada = Window & { marcaDoTeste?: true }

/** Marca a janela: se a tela recarregar, a marca some. */
export const marcarJanela = (page: Page) => page.evaluate(() => { (window as JanelaMarcada).marcaDoTeste = true })

export const recarregou = (page: Page) => page.evaluate(() => !(window as JanelaMarcada).marcaDoTeste)

/** Deixa a sessão como a da visualização do JARVIS (somente leitura), sem passar pelo login dele. Vale após recarregar. */
export async function simularVisualizacaoJarvis(page: Page) {
    await page.evaluate(() => {
        const sessao = JSON.parse(localStorage.getItem('acougue_sessao')!)
        sessionStorage.setItem('jarvis_visualizacao', JSON.stringify({ ...sessao, somenteLeitura: true, jarvis: true }))
    })
}

/** Token somente leitura que o JARVIS recebe ao abrir uma empresa. */
export const tokenDaVisualizacaoJarvis = (page: Page): Promise<string> =>
    page.evaluate(() => JSON.parse(sessionStorage.getItem('jarvis_visualizacao')!).token)
