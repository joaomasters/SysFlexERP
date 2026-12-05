import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ReciboCupom, { larguraCabecaMm } from './components/ReciboCupom'
import type { Venda } from '@/types/venda'
import type { ConfiguracaoComprovante, PagamentoCupom } from '@/types/comprovante'
import type { Nfce } from '@/types/fiscal'

/**
 * Imprime o cupom num iframe escondido, com só o HTML do cupom: o resto da
 * tela do PDV nunca vai para o papel, e a página tem a largura que a cabeça
 * térmica imprime (72 mm na bobina de 80; 48 mm na de 58), altura automática.
 *
 * Com o Chrome do caixa aberto com --kiosk-printing, sai direto na impressora
 * padrão do Windows, sem a janela de impressão (ver docs/IMPRESSORA.md).
 */
export function imprimirComprovante(
  venda: Venda,
  operador: string,
  config: ConfiguracaoComprovante,
  pagamentos?: PagamentoCupom[],
  vias = config.vias,
  nfce?: Nfce | null,
) {
  imprimirCupons([{ venda, operador, pagamentos, nfce }], config, vias)
}

export interface CupomParaImprimir {
  venda: Venda
  operador: string
  pagamentos?: PagamentoCupom[]
  nfce?: Nfce | null
}

/** Vários cupons num só trabalho de impressão, cada via em sua própria "página" da bobina. */
export function imprimirCupons(cupons: CupomParaImprimir[], config: ConfiguracaoComprovante, vias = 1) {
  if (cupons.length === 0) return
  const paginas = cupons.flatMap(({ venda, operador, pagamentos, nfce }) => {
    const umaVia = renderToStaticMarkup(createElement(ReciboCupom, { venda, operador, config, pagamentos, nfce }))
    return Array.from({ length: Math.max(1, vias) }, () => umaVia)
  })
  const corpo = paginas.map((p, i) =>
    `<div style="${i > 0 ? 'page-break-before: always;' : ''}">${p}</div>`).join('')
  const titulo = cupons.length === 1 ? `Cupom ${cupons[0].venda.id}` : `Cupons (${cupons.length})`

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${titulo}</title>
    <style>
      /* página = área que a cabeça imprime (72 mm na bobina de 80); o cupom
         fica alinhado à esquerda, mais estreito pela margem à direita */
      @page { size: ${larguraCabecaMm(config.larguraPapelMm)}mm auto; margin: 0; }
      html, body { margin: 0; padding: 0; background: #fff; }
    </style></head><body>${corpo}</body></html>`

  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument
  if (!doc || !iframe.contentWindow) {
    iframe.remove()
    throw new Error('Não foi possível preparar a impressão.')
  }
  doc.open()
  doc.write(html)
  doc.close()

  const janela = iframe.contentWindow
  const remover = () => setTimeout(() => iframe.remove(), 1000)
  janela.onafterprint = remover
  // dá um instante para o layout do iframe ficar pronto antes de imprimir
  setTimeout(() => {
    janela.focus()
    janela.print()
    setTimeout(remover, 60_000) // garante a limpeza mesmo se onafterprint não disparar
  }, 150)
}
