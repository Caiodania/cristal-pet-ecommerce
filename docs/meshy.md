# Arquivo 3D da escultura com o Meshy

**Estado:** ligado. O adaptador [`server/providers/meshy.ts`](../server/providers/meshy.ts) transforma a imagem aprovada da escultura num **STL pronto para o fatiador**: em pé (Z para cima), com a base apoiada em Z = 0 e **na altura da peça** (Pequena 10 cm, Média 15 cm, Grande 20 cm desde 08/12/2026; os pedidos de antes continuam na altura da época, 15, 20 ou 25 cm, e a Mini do voucher, 10 cm). Conferido com uma tarefa real em 20/11/2026: uma escultura levou cerca de 1 minuto e 20 créditos, e o STL saiu com 150,0 mm de altura.

## Ativar na Netlify

Cadastre nas variáveis de ambiente da função (Site configuration → Environment variables) e faça um novo deploy:

| Variável | Valor |
|---|---|
| `MODEL_PROVIDER` | `meshy` |
| `MESHY_API_KEY` | a chave do Meshy (começa com `msy_`). Só no servidor: nunca `NEXT_PUBLIC_` |
| `MESHY_AI_MODEL` | `meshy-7.1` (padrão) |
| `MESHY_TARGET_POLYCOUNT` | `300000` (padrão). Veja "Tamanho do arquivo" |
| `MESHY_CREDIT_COST_CENTS` | quanto custa um crédito, em centavos de real (ex.: `11`). O painel soma o custo de cada peça; `0` = não contar |
| `MODEL_AUTO` | `never` (padrão): o arquivo só é gerado quando o dono clica no painel |

A faixa "Modo demonstração" some do site quando a IA de imagem e a de 3D estão as duas reais.

## Como funciona

```
Dono abre o pedido e clica "Gerar arquivo 3D" (confirma o custo)
        │   POST https://api.meshy.ai/openapi/v1/image-to-3d   (a imagem vai junto, em data URI)
        ▼
Meshy gera a malha (~1 min). O painel pergunta o andamento a cada 3 s (barra de progresso)
        │   GET .../image-to-3d/{id}  → PENDING | IN_PROGRESS (progress) | SUCCEEDED | FAILED
        ▼
Pronto: o adaptador baixa o STL, escala para a altura da peça, centraliza e apoia a base
        │   o servidor grava o NOME do pet em relevo na base (o Meshy não faz letras)
        │   e guarda o STL no armazenamento privado (os links do Meshy vencem em 3 dias)
        ▼
Painel mostra "Baixar STL" (nome CP-XXXXXX-Pet.stl), onde o nome ficou e "Onde vai o nome"
```

- **Pedido ao Meshy:** `ai_model` = `MESHY_AI_MODEL`, **sem textura** (a peça é impressa numa cor só; com textura custaria 30 créditos em vez de 20), `target_formats: ["stl", "glb"]`.
- **Escala:** a API não recebe a altura. O STL do Meshy vem em pé, centrado e numa unidade qualquer; o adaptador mede a altura (eixo Z) e escala por igual para a altura do tamanho escolhido. **A altura inclui a base** (falta o cliente confirmar se é assim que ele mede).
- **GLB:** o Meshy também devolve um GLB, mas ele não tem o nome gravado; por isso não é guardado nem oferecido no painel.
- **Custo:** o Meshy só cobra a tarefa que termina (se falhar, os créditos voltam). O painel registra `créditos × MESHY_CREDIT_COST_CENTS`.
- **Falhas:** imagem que não vira 3D (`invalid_input`, imagem complexa demais) aparece como recusa, com o motivo; erro do Meshy pode ser repetido. Sem créditos, chave errada ou muitas tarefas ao mesmo tempo viram avisos claros no painel. Instabilidade durante a geração não derruba nada: o painel continua perguntando.

## Tamanho do arquivo

A malha completa do Meshy tem cerca de **1 milhão de triângulos (STL de ~48 MB)**, quase no limite de **50 MB por arquivo do Supabase gratuito**. Por isso o padrão pede uma malha de **300 mil triângulos (STL de ~15 MB)**, detalhada o bastante para peças de 10 a 20 cm (e as de 25 cm dos pedidos antigos).

Para o máximo de detalhe, use `MESHY_TARGET_POLYCOUNT=0` (malha completa). Isso precisa do Supabase pago (arquivos maiores que 50 MB) e ocupa mais espaço.

**Espaço:** com 300 mil triângulos, cada escultura ocupa ~15 a 22 MB (o STL; o nome gravado acrescenta de 1 a 7 MB, conforme o tamanho do nome). O Supabase gratuito tem 1 GB no total (fotos, prévias e arquivos 3D). Acompanhe em Storage e, quando a peça já estiver impressa e entregue, os arquivos podem ser apagados.

## O nome do pet na base

O Meshy transforma a imagem da prévia em 3D, mas **não reproduz letras pequenas**: a base sai lisa. Então o nome é gravado depois, no nosso servidor ([`server/stl/nome-na-base.ts`](../server/stl/nome-na-base.ts)), na grafia exata que o cliente digitou:

1. **Acha a base:** o topo é a maior área plana virada para cima perto do chão; as faces laterais são os triângulos verticais abaixo dele, agrupados pela direção (a base octogonal tem 8 faces retas).
2. **Escolhe a face:** a frente (para onde o pet olha). Numa base comprida (pet em pé, de perfil) vai na lateral larga, com a cabeça do pet à esquerda. Se a letra ficar menor que 5 mm, tenta os outros lados.
3. **Desenha as letras** com a fonte **PT Serif Bold** (serifada, a mesma que o prompt da prévia pede à IA e a das fotos da loja; ParaType, licença OFL em [`scripts/fontes/PT_Serif-OFL.txt`](../scripts/fontes/PT_Serif-OFL.txt)). Os desenhos estão em [`server/stl/letras.ts`](../server/stl/letras.ts), gerado por `node scripts/gerar-letras.mjs` a partir de `scripts/fontes/PT_Serif-Web-Bold.ttf` (para trocar de fonte: `node scripts/gerar-letras.mjs outra.ttf` e mude também a frase do nome em `server/providers/prompts.ts`). Em letra pequena os traços finos e as serifas são engrossados até ~0,9 mm, para o bico de 0,4 mm imprimir; em letra grande o desenho fica como na fonte. Relevo de 0,7 a 1,4 mm, entrando ~1 mm na base. Nome comprido com espaço vai em duas linhas. Letra de 3 a 16 mm.
4. **Junta no STL:** os triângulos das letras vão no fim do arquivo (malha fechada) e o cabeçalho marca onde a escultura termina (`escultura=N`). Os fatiadores (Bambu Studio, Orca, PrusaSlicer, Cura) juntam as peças sobrepostas sozinhos.

**No painel**, o dono vê onde o nome ficou e o tamanho da letra, e pode trocar o lado ou tirar o nome ("Onde vai o nome" → Aplicar). Isso **não chama o Meshy e não custa nada**: o servidor corta o arquivo na marca do cabeçalho e grava de novo. Arquivos gerados antes desta versão aparecem com "Gravar o nome na base".

Onde o nome ficou é guardado no próprio caminho do arquivo (sem coluna nova no banco): `models/<id>.n-frente-60.stl` (frente, letra de 6,0 mm), `.n-manual-too_long.stl` (não coube: põe no fatiador), `.n-nenhum.stl` (o dono tirou) e `models/<id>.stl` (ainda não gravado).

**Quando não grava:** nome comprido demais para a base (letra abaixo de 3 mm) ou base sem faces retas. O painel avisa e o texto vai pelo fatiador (ferramenta de texto). Letras que a fonte não tem viram a letra sem acento (Ğ → G); emoji sai, e o painel mostra o que ficou de fora.

**A conferir com o primeiro STL real:** a direção para onde o pet olha no STL do Meshy foi medida no GLB (o STL foi considerado no mesmo sistema do Blender: pet olhando para −Y). Se o nome sair atrás em vez de na frente, é só escolher outro lado no painel (e avisar para ajustar o padrão).

## Antes de imprimir

- Abra o STL no fatiador e confira: parede fina (orelhas, rabo), buracos na malha e a base. O painel mostra esse lembrete.
- Confira o nome na base: grafia, lado e se as letras estão nítidas na pré-visualização do fatiador. Letra menor que 4 mm pode não sair bem em bico de 0,4 mm.
- Comece com uma peça pequena de teste para validar escala e acabamento na sua impressora.

## Testes

`server/__tests__/meshy.test.ts` cobre o pedido enviado (imagem em data URI, sem textura, STL e GLB, malha simplificada ou completa), as recusas na criação (sem créditos, chave, ocupado), o andamento, a escala do STL (altura, base em Z = 0, centro) e as falhas da tarefa, sem rede e sem créditos. `server/__tests__/nome-na-base.test.ts` cobre a gravação do nome (base, lados, escrita não espelhada, duas linhas, malha fechada, trocar e tirar o nome, acentos, base sem faces retas). O fluxo do painel (progresso, custo, gerar de novo, pedido cancelado, trocar o lado do nome) é coberto por `server/__tests__/painel.test.ts` com o provedor simulado.
