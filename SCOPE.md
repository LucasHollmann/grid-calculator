# Grid Calculator — Escopo do Projeto

> Este documento é a referência de escopo do projeto. Atualize-o sempre que o
> escopo mudar, em vez de confiar apenas no histórico de conversa.

## Ideia geral

Aplicativo desktop (Electron) com uma grade (grid) de células, onde cada
célula se comporta como uma calculadora independente. Ao lado da grade há um
painel de calculadora que edita a célula selecionada e mostra a operação por
extenso (ex.: `2 + 3 = 5`).

## Requisitos funcionais

### Grid
- Grade de **20x20** células (colunas `A`–`T`, linhas `1`–`20`).
- Sem cabeçalho/controles manuais de expandir-reduzir: a área da grade
  sempre mostra **o máximo de células que couber** no espaço disponível da
  janela (limitado a 20x20), recalculado automaticamente ao redimensionar a
  janela ou abrir/fechar o painel avançado. As células fora da área visível
  continuam existindo e mantêm seus valores/fórmulas — só não são
  renderizadas.

### Painel de calculadora (lateral direito)
- Interface enxuta, sem textos explicativos fixos na tela.
- Mostra a fórmula da célula selecionada com os botões de uma calculadora
  básica: dígitos, `+ - * /`, potenciação (`^`), raiz (`√`), parênteses,
  porcentagem, limpar, apagar.
- Ao clicar em uma célula (sem Ctrl), ela é selecionada e o painel mostra:
  - a fórmula "resolvida", com as referências substituídas pelos valores
    atuais, seguida do resultado — ex.: célula mostra `5`, painel mostra
    `2 + 3 = 5`;
  - a fórmula original (com as referências, ex. `A1 + B1`) para edição.

### Painel "Avançado"
- Um botão pequeno "Avançado" no painel da calculadora abre uma **extensão
  lateral** (mais um painel à direita), que contém o que não é usado no dia
  a dia:
  - Funções: `sin cos tan log ln round floor ceil min max`, constantes
    `pi`/`e`.
  - Datas: `DATE(ano, mes, dia)`, `TODAY()`, `DATEADD(data, dias)`.
  - Presets de fórmulas conhecidas, inseridos como modelo editável na célula
    selecionada (via botão "Inserir preset", nunca automaticamente ao
    navegar no combo, para não inserir fórmulas por engano):
    - Juros simples — `M = C(1 + i·n)`
    - Juros compostos — `M = C(1 + i)ⁿ`
    - Teorema de Pitágoras (hipotenusa)
    - Área e perímetro do círculo
    - IMC (índice de massa corporal)
    - Dias entre duas datas / somar dias a uma data

### Referências entre células
- Dentro da fórmula de uma célula, **Ctrl+Click** em outra célula insere a
  referência dela (ex. `B2`) na posição do cursor da fórmula em edição.
- O valor de uma célula referenciada é usado no cálculo da célula atual, e a
  célula atual **recalcula automaticamente** sempre que a célula referenciada
  mudar — inclusive em cadeia (A → B → C): isso é feito com um grafo de
  dependências e reavaliação topológica.
- Uma célula **nunca pode referenciar a si mesma**, direta ou
  indiretamente (detecção de ciclos antes de aceitar a fórmula).

### Tipos de dado por célula
Cada célula guarda o tipo do seu valor atual:
- `empty` (vazia) — sem fórmula.
- `number` — resultado numérico.
- `date` — resultado de data.
- `error` — fórmula inválida, referência circular, tipo incompatível, etc.

Regra de compatibilidade: uma fórmula **não pode misturar referências a
células de tipos diferentes** (ex. somar uma célula numérica com uma célula
de data diretamente não é permitido; apenas operações coerentes dentro do
mesmo tipo, como `data - data = número de dias`, ou `data ± número = data`).

### Operações suportadas
- Aritmética básica: `+ - * / ^` (potenciação), parênteses.
- Raiz quadrada (`sqrt`/`√`), funções trigonométricas, logaritmos, `abs`,
  `round`, `floor`, `ceil`, `min`, `max`, constantes `pi`/`e`.
- Datas: `DATE(ano, mes, dia)`, `TODAY()`, subtração entre datas (dias
  corridos), soma/subtração de dias a uma data.

## Decisões de design (para não perder depois)

- Endereçamento de célula no estilo planilha: coluna (letra) + linha
  (número), ex. `A1`, `T20`.
- A edição de fórmula acontece **somente no painel lateral**, não
  diretamente dentro da célula na grade (a célula na grade sempre mostra o
  valor calculado, ou um indicador de erro).
- Presets inserem um **modelo de fórmula com valores de exemplo** na célula
  selecionada (não é um formulário com campos); o usuário edita os números
  (ou troca por referências via Ctrl+Click) depois de inserir o preset.
- Stack: Electron (`main.js` + `preload.js` com `contextIsolation`) e
  renderer em HTML/CSS/JS puro (sem framework/bundler), para manter o setup
  simples. Lógica de parsing/avaliação/grafo de dependências isolada em
  `renderer/engine.js`; interface em `renderer/app.js`.

## Status

- 2026-12-18: escopo inicial definido e implementação inicial completa
  (grid 20x20 com expand/collapse manual, motor de fórmulas com
  referências, grafo de dependências reativo com detecção de ciclo e
  checagem de tipos, painel de calculadora com presets inline).
- 2026-12-18: interface simplificada a pedido do usuário — removido o
  cabeçalho e os controles manuais de expandir/reduzir linhas/colunas
  (substituídos por auto-fit responsivo ao tamanho da janela), removido o
  texto de ajuda sobre Ctrl+click, e presets/funções de data/funções
  trigonométricas e logarítmicas movidos para um painel "Avançado"
  recolhível, acessado por um botão na calculadora.
