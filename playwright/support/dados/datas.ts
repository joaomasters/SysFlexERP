const FUSO = 'America/Sao_Paulo'

/** Data no fuso da loja, como a API recebe: "2026-12-27". Em UTC, à noite já seria o dia seguinte. */
export const dataISO = (data = new Date()) => data.toLocaleDateString('sv-SE', { timeZone: FUSO })

/** Mês atual no fuso da loja: "2026-12". */
export const mesAtual = () => dataISO().slice(0, 7)

export const diasAtras = (dias: number) => dataISO(new Date(Date.now() - dias * 86_400_000))
