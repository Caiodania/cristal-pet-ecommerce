# Arquivo 3D da escultura com o Meshy

**Estado:** ligado. O adaptador [`server/providers/meshy.ts`](../server/providers/meshy.ts) transforma a imagem aprovada da escultura num **STL pronto para o fatiador**: em pé (Z para cima), com a base apoiada em Z = 0 e **na altura da peça** (Mini 10 cm, Pequena 15 cm, Média 20 cm, Grande 25 cm). Conferido com uma tarefa real em 20/11/2026: uma escultura levou cerca de 1 minuto e 20 créditos, e o STL saiu com 150,0 mm de altura.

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
        │   o servidor guarda STL e GLB no armazenamento privado (os links do Meshy vencem em 3 dias)
        ▼
Painel mostra "Baixar STL" (nome CP-XXXXXX-Pet.stl) e "Baixar GLB"
```

- **Pedido ao Meshy:** `ai_model` = `MESHY_AI_MODEL`, **sem textura** (a peça é impressa numa cor só; com textura custaria 30 créditos em vez de 20), `target_formats: ["stl", "glb"]`.
- **Escala:** a API não recebe a altura. O STL do Meshy vem em pé, centrado e numa unidade qualquer; o adaptador mede a altura (eixo Z) e escala por igual para a altura do tamanho escolhido. **A altura inclui a base** (falta o cliente confirmar se é assim que ele mede).
- **Custo:** o Meshy só cobra a tarefa que termina (se falhar, os créditos voltam). O painel registra `créditos × MESHY_CREDIT_COST_CENTS`.
- **Falhas:** imagem que não vira 3D (`invalid_input`, imagem complexa demais) aparece como recusa, com o motivo; erro do Meshy pode ser repetido. Sem créditos, chave errada ou muitas tarefas ao mesmo tempo viram avisos claros no painel. Instabilidade durante a geração não derruba nada: o painel continua perguntando.

## Tamanho do arquivo

A malha completa do Meshy tem cerca de **1 milhão de triângulos (STL de ~48 MB)**, quase no limite de **50 MB por arquivo do Supabase gratuito**. Por isso o padrão pede uma malha de **300 mil triângulos (STL de ~15 MB)**, detalhada o bastante para peças de 10 a 25 cm.

Para o máximo de detalhe, use `MESHY_TARGET_POLYCOUNT=0` (malha completa). Isso precisa do Supabase pago (arquivos maiores que 50 MB) e ocupa mais espaço: cada escultura guarda STL e GLB.

**Espaço:** com 300 mil triângulos, cada escultura ocupa ~20 MB (STL + GLB). O Supabase gratuito tem 1 GB no total (fotos, prévias e arquivos 3D). Acompanhe em Storage e, quando a peça já estiver impressa e entregue, os arquivos podem ser apagados.

## Antes de imprimir

- Abra o STL no fatiador e confira: parede fina (orelhas, rabo), buracos na malha e a base. O painel mostra esse lembrete.
- O nome em relevo na base da prévia nem sempre vem nítido no 3D: se precisar, acrescente o texto no fatiador.
- Comece com uma peça pequena de teste para validar escala e acabamento na sua impressora.

## Testes

`server/__tests__/meshy.test.ts` cobre o pedido enviado (imagem em data URI, sem textura, STL e GLB, malha simplificada ou completa), as recusas na criação (sem créditos, chave, ocupado), o andamento, a escala do STL (altura, base em Z = 0, centro) e as falhas da tarefa, sem rede e sem créditos. O fluxo do painel (progresso, custo, gerar de novo, pedido cancelado) é coberto por `server/__tests__/painel.test.ts` com o provedor simulado.
