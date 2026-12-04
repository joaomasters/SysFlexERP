# Comandas físicas (cartões com código de barras)

Cartões ou etiquetas com código de barras **Code 128** que identificam uma comanda **já aberta** no PDV.

> A abertura de comandas não muda: a comanda continua nascendo só pelo botão **Nova Comanda**.
> O cartão é apenas outra forma de localizar a comanda.

## Fluxo

| Onde | O que fazer | O que acontece |
|---|---|---|
| Gestão | *PDV → Comandas físicas*: gerar lote e imprimir (Cartões ou Etiquetas) | Cartões `CMD000001`, `CMD000002`… em PDF A4 |
| Abertura | **Nova Comanda** (igual a hoje) → bipar um cartão livre → **Enter** | Cartão vinculado à comanda |
| Balcão | Bipar o cartão | A comanda dele abre na tela; os produtos bipados entram nela |
| Caixa | Bipar o cartão (ou **F3**) → **F10** | Comanda com itens e total; pagamento normal |
| Após pagar ou cancelar | (nada) | O cartão fica livre sozinho |

Sem leitor: **F3** (ou *Vincular cartão* no painel da comanda) aceita o código digitado.
O código também pode ser digitado na busca de produto.

## Regras

- Código `CMD` + 6 dígitos (o número do cartão é o id). O prefixo em letras nunca coincide com EAN de produto ou etiqueta de balança.
- Um cartão fica em uso enquanto existe venda `ABERTA` com ele (`vendas.comanda_fisica_id`). Um índice único parcial no banco impede o mesmo cartão em duas comandas abertas.
- Uma comanda tem no máximo um cartão. Para trocar: *Desvincular* e bipar o outro.
- Cartão livre bipado **sem** comanda na tela só gera um aviso. Nunca abre comanda.
- Cartão perdido: *Inativar* (não pode estar em uso). Inativo não é vinculado.
- **Caixa diferente:** comanda **com cartão** paga em outro caixa passa para o caixa que recebeu (o dinheiro entra na gaveta certa). Vendedor e comissão não mudam. Fica registrado na auditoria. Comandas sem cartão não são afetadas.
- Vincular, desvincular, gerar lote e inativar ficam na auditoria (módulo PDV).

## Permissões

| Ação | Permissão |
|---|---|
| Gerar lote, inativar/reativar cartão | PDV · Editar |
| Ver lotes, imprimir PDF, ler cartão | PDV · Ver |
| Vincular/desvincular na comanda | PDV · Criar |

## Liga/desliga

`comanda-fisica` em `backend/src/main/resources/funcionalidades.yml` (variável `FUNCIONALIDADE_COMANDA_FISICA`).
Desligada: o menu some e o PDV volta a aceitar só dígitos no leitor, exatamente como antes.

## Impressão

- **Cartões:** 85,6 × 54 mm (tamanho de cartão de crédito), 10 por A4, com linha de corte. Recomenda-se plastificar.
- **Etiquetas:** 63,5 × 38,1 mm, 21 por A4 (Pimaco A4256 / Avery L7160).
- Imprimir em **100% / tamanho real** (sem "ajustar à página"), para a etiqueta cair na grade.
- O título no topo (ex.: nome da loja) é opcional e é escolhido na tela antes de imprimir.
