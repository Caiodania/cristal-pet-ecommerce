# Prompts para gerar as esculturas de exemplo

Objetivo: uma imagem de **escultura em resina branca, sobre uma base com o nome do pet**, para cada cachorro da vitrine, no estilo das referências (peça off-white fosca, base hexagonal baixa com o nome em relevo, cena de casa com luz suave).

## Como usar

1. Abra o Gemini (ou o AI Studio) com o **modelo de imagem** (Nano Banana). Anexe a **foto do cachorro** (as fotos estão em `public/images/exemplos/<id>.webp`) e, se o modelo aceitar, **uma das imagens de referência** de escultura (anexe 1 ou 2 só para o estilo).
2. Cole o **prompt base** abaixo e acrescente a linha do cachorro e a cena da tabela.
3. Gere em formato vertical (4:5 ou 3:4). Escolha o resultado mais fiel ao cachorro.
4. Salve em `public/images/esculturas/_originais/<id>.png` (o nome do arquivo é o **id**: `mel.png`, `duque.png`…).
5. Rode `npm run esculturas`. Pronto: o site passa a mostrar a escultura no lugar do espaço reservado.

Dica: confira sempre **orelhas, focinho, cauda e o comprimento do pelo**. É onde a IA mais erra. Se errar, gere de novo ou peça "keep the exact same ears and muzzle shape as the photo".

## Prompt base (inglês: costuma render melhor)

```
Using the attached photo of the dog, create a premium product photograph of a
hand-finished sculpture of this exact dog, cast in matte off-white resin (warm
cream white, subtly porcelain-like), all one single color. Preserve the dog's
real proportions, face, ears, muzzle, tail and coat length, with the fur
sculpted in fine detail as carved relief. Remove any accessories (no bow, no
hat, no bandana, no collar): only the dog. The sculpture sits centered on a low
hexagonal plinth in the same off-white resin, with the name "{NOME}" in
embossed capital letters on the front face of the plinth, in a bold classic
book serif typeface like PT Serif Bold (the same lettering printed on the 3D
file). {CENA} Soft natural
window light, shallow depth of field, realistic materials, elegant and calm
mood. Vertical 4:5 composition, the sculpture fills about 60% of the frame.
No people, no text other than the name on the plinth, no watermark.
```

## Cada cachorro

Troque `{NOME}` e `{CENA}` no prompt base e acrescente a descrição como primeira frase ("The dog is …").

| id | Nome na base | Descrição do cachorro | Cena (`{CENA}`) |
|---|---|---|---|
| `mel` | MEL | cream pomeranian, sitting, fluffy double coat, pointed ears, smiling | On a travertine console table under a round mirror with a gold frame, a vase of dried pampas grass beside it. |
| `duque` | DUQUE | golden cocker spaniel, sitting, long feathered ears, wavy coat | On a white floating shelf against a light plaster wall, a green plant leaf out of focus beside it. |
| `sol` | SOL | golden retriever, sitting, medium-long coat, gentle face | On a living-room sideboard with a few white ceramic vases blurred in the background. |
| `luna` | LUNA | cream and white shih tzu, sitting, long coat with a topknot, round face, flat muzzle | On a light wooden table next to a window, soft linen curtain in the background. |
| `toby` | TOBY | caramel and white mixed-breed dog, sitting, short coat, floppy ears, pointed muzzle | On a simple natural wood table, plain warm-gray wall in the background. |
| `apolo` | APOLO | golden retriever, sitting, long feathered coat, open-mouth smile, head slightly turned | On a polished concrete floor in a bright room, a tall window blurred behind. |
| `nina` | NINA | white pomeranian, sitting, very fluffy coat, small pointed ears | On a white shelf in a bright minimalist room, a small plant blurred beside it. |
| `kobe` | KOBE | cream pomeranian, lying down with front paws stretched forward, fluffy coat | On a travertine coffee table, soft daylight from a window on the left. |
| `neve` | NEVE | long-haired white dog (maltese type), sitting, silky long coat falling to the sides | On a pale oak console table, an out-of-focus mirror and dried flowers behind. |
| `pipoca` | PIPOCA | golden retriever puppy, sitting, round head, soft puppy fur, floppy ears | On a wooden shelf in a cozy bright room, plant leaves blurred in the background. |

## Observações

- **Fidelidade vem da foto.** O modelo não "sabe" quem é o cachorro: ele copia da foto anexada. Fotos nítidas, de corpo inteiro e bem iluminadas dão esculturas melhores (as mesmas dicas que o site dá ao cliente).
- **O que a imagem não é:** é uma prévia de marketing, não o arquivo de impressão. A escultura real sai do fluxo da loja (prévia aprovada → Meshy → STL → impressora).
- **Autorização:** as fotos são de pets atendidos pela Cristal Pet. Antes de publicar, confirme com os tutores o uso da foto e do nome do pet na vitrine. Os nomes de Duque, Sol, Nina, Neve e Pipoca são de exemplo: troque em `content/exemplos.ts` (e no prompt) pelos reais.
- **Quantas?** Hoje há 4 prontas (Mel, Luna, Toby e Apolo): o hero usa a Mel e o carrossel mostra as quatro. Mais esculturas entram no carrossel sozinhas; as que faltam só aparecem como "em breve" se houver menos de quatro prontas.
- **Pelo próprio sistema:** quando o adaptador do Gemini estiver ligado na loja (`server/providers/`), este mesmo prompt vira o `prompts.ts` da prévia do cliente.

## Imagens das opções do configurador (tipo, cor, nome)

O configurador mostra uma imagem em cada opção, para o cliente ter noção do que está pedindo. Elas ficam em `public/images/opcoes/_originais/` e o `npm run esculturas` converte para o site (640 x 800, WebP).

| Arquivo | Onde aparece | O que mostra |
|---|---|---|
| `tipo-sentado` | passo "Tipo" | escultura sentada, corpo inteiro |
| `tipo-busto` | passo "Tipo" | só cabeça e peito, na base |
| `tipo-na-pose` | passo "Tipo" | uma pose que não é sentada (deitado, em pé), para mostrar que a foto manda |
| `nome-exemplo` | passo "Nome" | close da base com o nome em alto-relevo |

**Tipos atualizados com as imagens do cliente:** Luna deitada em `tipo-na-pose`, Apolo sentado em `tipo-sentado` e busto de Toby em `tipo-busto`. O processamento preserva as fotos completas em WebP 640×800, sem cortar a escultura ou a base. `node scripts/opcoes-ilustrativas.mjs` mantém os tipos já existentes; `nome-exemplo` continua como referência provisória da Mel.

**As cores = os filamentos do dono (08/12/2026: 5 cores à venda; o Caramelo saiu).** Os fabricantes (Multfila e Voolt3D) não publicam o hex das cores, então o hex foi medido nas fotos das caixas, com a etiqueta branca como referência de luz. Esse mesmo hex vale na bolinha da cor, na simulação na foto, no texto da IA da prévia e na ficha de produção:

| Cor no site (id) | Filamento | Acabamento | Hex | Como saiu o hex |
|---|---|---|---|---|
| Branco (`branco`) | PLA Premium Branco Velvet (Voolt3D) | fosco | `#eeede8` | **de referência** (07/12): o filamento não aparece na foto da caixa (só a embalagem). Branco de PLA velvet, levemente quente. Confira com uma peça impressa |
| Fóssil (`bege`) | PLA Premium Fóssil Velvet (Voolt3D) | fosco | `#c9b590` | medido (20/11) e conferido de novo (02/12) |
| ~~Caramelo (`marrom`)~~ | PLA Matte Caramelo (Multfila) | fosco | `#bd9a5c` | **fora de linha desde 08/12/2026** (o dono não tem o filamento). Medido (20/11) e conferido de novo (02/12) |
| Marrom (`cafe`) | PLA Premium Marrom (Voolt3D) | acetinado | `#69503f` | **estimado**: o filamento só aparece pela janela da caixa roxa, atrás do plástico, e a luz roxa tinge a foto. Claridade medida, tom de marrom corrigido. Confira com uma peça impressa |
| Cinza (`cinza`) | PLA Matte Cinza (Multfila) | fosco | `#a5a4a0` | medido (20/11) e conferido de novo (02/12) |
| Preto (`preto`) | PLA Premium Preto Velvet (Voolt3D) | fosco | `#2a2a2b` | **de referência** (07/12): o filamento não aparece na foto da caixa. Preto velvet (fosco aveludado reflete pouco e parece um carvão escuro, não preto puro). Confira com uma peça impressa |

Branco e preto voltaram à loja em 07/12/2026 (de 02/12 a 07/12 ficaram fora de linha, porque o dono não tinha os filamentos). O Caramelo saiu em 08/12/2026, pelo mesmo motivo: hoje é a única cor em `retiredColors`. Para trazê-lo de volta, mova-o de novo para `colors` e devolva a linha dele em `PROMPT_COLORS` (`marrom: "golden caramel, a warm honey-ochre tan"`). O mecanismo: quando o dono ficar sem um filamento, mova a cor de `colors` para `retiredColors` (e tire a linha dela de `PROMPT_COLORS`). As prévias, carrinhos e pedidos antigos nela continuam com nome; prévia, "gerar outra" e pedido novo são recusados com aviso; o carrinho antigo mostra o aviso para remover o item; a ficha de produção avisa "cor fora de linha". Os ids `bege` e `marrom` são de antes da troca de nomes e não mudam (prévias e pedidos gravados usam esses ids); por isso o Marrom é `cafe`.

As cores escuras (Marrom e Preto) ganham no prompt da prévia um pedido de luz suave que mostre o pelo e o relevo (`DARK_FILAMENT_LUMINANCE`), para a escultura não sair chapada. A simulação na foto também mostra o relevo no preto.

**As cores não têm imagem própria.** Na vitrine e nos cartões do passo "Cor", `SculpturePreview` pinta a escultura do tipo escolhido com a cor do filamento, só dentro da máscara da peça e da base (`public/images/opcoes/mascaras/`). O cenário usa sempre a fotografia original, sem filtro. A conta fica em `lib/loja/material.ts`: a cor medida do filamento (`swatch` em `content/estatua.ts`) aparece no tom médio da peça, a sombra escurece, a luz clareia e o acabamento acetinado (PLA comum) brilha um pouco mais que o fosco. Nos cartões pequenos aparece só a peça, ampliada (recorte por tipo no componente).

Ao substituir uma foto de tipo, alinhe novamente sua máscara ao WebP final de 640×800 (o traço de 2,4 px no contorno alarga a máscara para cobrir a borda da cor original), ajuste a faixa de luminosidade do tipo em `lib/loja/material.ts` e o recorte em `SculpturePreview`, e mude o `?v=` da máscara no componente.

**Para trocar por imagens de verdade:** gere no Gemini com a escultura da Mel anexada como referência de estilo, salve com o **mesmo nome** e rode `npm run esculturas`:

```
Using the attached sculpture only as a style reference (material finish,
octagonal plinth, soft interior light, camera angle), create a product
photograph of a hand-finished sculpture of a golden retriever, sitting, in
a single uniform {COR}, on a low octagonal plinth of the same color, in a
bright out-of-focus living room. Vertical 4:5. No text, no people, no watermark.
```

`{COR}`: a descrição que a IA da prévia usa para a cor (`describeMaterial` em `server/providers/prompts.ts`, com nome, hex e acabamento do filamento). Para o busto, troque "sitting" por "bust: head, neck and upper chest only, resting on the plinth". Para `tipo-na-pose`, "lying down with front paws forward". Para `nome-exemplo`, "close-up of the plinth's front face with the word NOME in raised embossed bold serif capitals (like PT Serif Bold), a paw visible above".

**Letra do nome:** a mesma em todo lugar. O arquivo 3D grava o nome com a fonte PT Serif Bold (`server/stl/letras.ts`, veja [meshy.md](meshy.md)), e o prompt da prévia (`server/providers/prompts.ts`, versão `estatua-v8`) pede essa mesma serifa forte. Ao gerar imagens novas para a loja, peça a mesma letra.
