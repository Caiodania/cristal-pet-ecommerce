# Pendências: informações, fotos e contas que faltam

Tudo o que depende do cliente está marcado no código. Para achar:

```bash
grep -rn "TODO-" --include=*.ts --include=*.tsx app components content lib server
```

No site gerado, cada espaço reservado leva `data-todo="…"` no HTML e aparece para o visitante como **"Em breve"** (foto) ou **"A definir"** (dado). Antes do lançamento, `grep -rn 'data-todo' out/` tem de voltar vazio.

## Contas e chaves (para ligar o que já está pronto)

- **Supabase:** projeto, as migrations (`0001` a `0008`; a `0006` é a do pagamento, a `0007`, a dos vouchers em lote e a `0008`, a do voucher de 10%, que **precisa ser aplicada antes de publicar** o código de 07/12/2026) e as três chaves (URL, anon e service_role). Roteiro e verificação em [`backend.md`](backend.md#ligar-o-supabase).
- **Login dos clientes (Supabase Auth):** ligar "Confirm email", cadastrar o endereço da loja e as páginas `/confirmar` e `/redefinir-senha` nas *Redirect URLs*, e configurar um **SMTP próprio** (Resend, Brevo, SES…): **sem ele ninguém de fora compra**: o e-mail padrão do Supabase só entrega para membros da equipe do projeto (e 2 por hora), e em 23/11/2026 a confirmação por e-mail estava ligada. O `check:supabase` não testa isso (cria contas já confirmadas): teste criando uma conta no site com um e-mail que não seja da equipe. Passo a passo em [`backend.md`](backend.md#contas-e-login).
- **Login com Google (opcional):** criar o *OAuth client* no Google Cloud, colar no Supabase e definir `AUTH_GOOGLE=1`.
- **Conta do dono:** definir `ADMIN_EMAILS` na Netlify e criar essa conta no Supabase (Authentication > Users > Add user, com *Auto Confirm* e senha forte) antes de divulgar o site. Detalhe e cuidados em [`guia-supabase-netlify.md`](guia-supabase-netlify.md#passo-5-variáveis-na-netlify). Depois: considerar login com Google e verificação em duas etapas nessa conta.
- **Netlify:** site, variáveis de ambiente e domínio.
- **IA de imagem (Gemini) e IA 3D (Meshy): ligadas** com as chaves do cliente (20/11/2026; testadas com uma geração real de cada). Falta cadastrar as variáveis na Netlify ([`nano-banana.md`](nano-banana.md) e [`meshy.md`](meshy.md)) e confirmar os valores de custo: a reserva por prévia (`GEMINI_ESTIMATED_COST_CENTS`), o teto diário (`PREVIEW_DAILY_BUDGET_CENTS`) e o preço do crédito do Meshy (`MESHY_CREDIT_COST_CENTS`). Configurar também orçamento e alertas no Google Cloud.
- **Pagamento (Mercado Pago): integrado** (22/11/2026, Checkout Pro; tokens de produção e de teste conferidos na API). **Cobrando de verdade desde 08/12/2026** (`/api/config` com `"mode":"live"`). Falta: um pagamento real de teste (o dono marca "Cobrar pelo Mercado Pago" no carrinho e depois devolve o dinheiro no Mercado Pago), conferir na conta do Mercado Pago o **parcelamento sem juros** (o site anuncia 6x sem juros) e renovar os Access Tokens. O frete já entra no pagamento (tabela por CEP desde 02/12/2026, [`frete.md`](frete.md)); **falta o Alexandre confirmar os valores** das faixas em `content/frete.ts` (hoje provisórios: R$ 10 / 25 / 35 / 50). Passo a passo em [`mercado-pago.md`](mercado-pago.md).
- **Quadros: pausados** (22/11/2026). A loja começa só com as esculturas; o código dos quadros continua pronto e escondido (`portraitsOnSale` em `content/quadros.ts`). Para lançar: [`quadros.md`](quadros.md).
- **Cloudflare Turnstile** (gratuito): chaves de site e secreta. Recomendado em produção: protege o cadastro (onde se criam contas em massa para ganhar prévias).

## TODO-CLIENTE (informação)

**Produto** (`content/estatua.ts`, tudo provisório até o dono passar)
- Impressora: volume máximo; isso limita os tamanhos. O material é filamento PLA (cores abaixo).
- Tamanhos e preços: **feito** (alturas novas e a Pequena a R$ 149 em 08/12/2026; Média e Grande mais baratas em 14/12/2026, passadas pelo dono). Pequena 10 cm R$ 149,00 · Média 15 cm R$ 199,00 (6x R$ 33,17) · Grande 20 cm R$ 240,00 (6x R$ 40,00), à vista ou em 6x sem juros, o mesmo valor para qualquer tipo e cor (`content/estatua.ts`). Até 08/12/2026 as alturas eram 15, 20 e 25 cm (e a Pequena custava R$ 199): os pedidos dessa época continuam nessas alturas (e cada pedido guarda o preço que pagou) na ficha de produção e no arquivo 3D (`previousHeights`). Falta confirmar se a altura inclui a base e quanto custa o frete. Na Pequena de 10 cm a base é menor: um nome comprido pode não caber em relevo (o painel avisa e o dono grava à mão).
- Tipos de escultura que a impressora consegue (hoje provisórios: corpo inteiro, sentado, busto). Hoje nenhum tipo cobra a mais: se algum tiver acréscimo, é o `priceDeltaCents` dele.
- Cores: **feito** (02/12, 07/12 e 08/12/2026, fotos das caixas de filamento). Os 5 filamentos do dono à venda: Branco (PLA Premium Branco Velvet, Voolt3D), Fóssil (PLA Premium Fóssil Velvet, Voolt3D), Marrom (PLA Premium Marrom, Voolt3D), Cinza (PLA Matte Cinza, Multfila) e Preto (PLA Premium Preto Velvet, Voolt3D). O Caramelo (PLA Matte Caramelo, Multfila) saiu em 08/12/2026: o dono não tem esse filamento. As cores na tela foram medidas nas fotos (tabela em [prompts-esculturas.md](prompts-esculturas.md)); **o Marrom foi estimado** (a caixa roxa tinge a foto) e **o Branco e o Preto Velvet são valores de referência** (o filamento não aparece nas fotos das caixas): TODO-CLIENTE conferir os três com uma peça impressa. Se algum tom sair diferente da peça, ajuste o `swatch` em `content/estatua.ts`. Filamento novo = uma cor lá e uma linha em `PROMPT_COLORS`.
- Galeria da página inicial (`public/images/esculturas/`): as quatro esculturas de exemplo são de um tom claro, perto do creme, e não de um filamento exato. Se quiser, gere de novo nas cores à venda.
- Plaquinha com o nome do pet: existe?
- Prazo de entrega: **feito** (15/12/2026): de 20 a 30 dias depois do pagamento, já contando produção e transporte (`deliveryTime` em `content/frete.ts`; aparece em Entrega e frete, no FAQ e no carrinho). A oferta da 2ª peça está ligada: 10% em cada escultura comprada a partir da 2ª (confirmado em 20/11/2026; [detalhes](vouchers-e-promocao.md)).
- Voucher: **feito** (07/12/2026, áudio do Alexandre). Vale **10% de desconto nas esculturas**, entregue junto com a lembrancinha de fim de ano; a escultura Mini de 10 cm saiu. Falta o Alexandre escolher como entregar: códigos de uso único (lote) ou uma frase única para todos (ex.: `CRISTAL-NATAL`, criada em "Um código só" com o número de usos), e a validade. QR code: o site não gera; dá para fazer um QR do link do voucher em qualquer gerador ([detalhes](vouchers-e-promocao.md)).
- Entrega local e envio: falta confirmar os **valores do frete** e **de onde as esculturas saem** (a tabela tem uma faixa "Indaiatuba", a mais barata, porque a estimativa partiu de lá). A **retirada** continua, sem frete, mas **sem local publicado** desde 15/12/2026: o site diz que o local e o horário são combinados com o cliente quando a escultura ficar pronta (`pickupNote` em `content/frete.ts`).
- CEP automático: usa o ViaCEP (gratuito, sem chave). Se o volume crescer, trocar por um provedor pago no `server/services/cep.ts`.
- Por quanto tempo guardar as fotos dos clientes (e agendar a limpeza dos arquivos expirados).
- **Quantas prévias por conta** (hoje 3, em `content/estatua.ts`) e quando liberar extras (por exemplo, a quem já fez um pedido).
- **Exclusão de conta (LGPD):** como atender o pedido de um cliente (hoje é manual, no painel do Supabase). Decidir se vale construir o autoatendimento em "Minha conta" (excluir a conta, apagar fotos e imagens).

**Loja**
- Nome comercial e logo: **feito** (AUmor de Patas, com o logo e a paleta que o cliente mandou; `content/site.ts` e `assets/marca/`). E-mail da empresa (aumordepata@gmail.com) desde 15/12/2026. **Sem WhatsApp da loja no site** desde 15/12/2026: o número era o celular pessoal do Alexandre e ele pediu para tirar; os botões de contato abrem o e-mail (`site.whatsapp = null` em `content/site.ts`; com um número da empresa, os botões de WhatsApp voltam sozinhos). **Sem endereço no site** desde 15/12/2026 (o que aparecia, Rua México, 311, era o da Cristal Pet; o Alexandre pediu para tirar). **Falta confirmar com o cliente** o horário, o Instagram e o Facebook: hoje ainda são os da Cristal Pet Móvel (o Facebook é um perfil pessoal).
- CNPJ, razão social e endereço: **tirados do site a pedido do Alexandre** (15/12/2026; o "A definir" das políticas saiu). Atenção: o Decreto 7.962/2013 (art. 2º) pede que a loja virtual mostre, em destaque, o nome empresarial e o CNPJ (ou CPF) e o endereço físico. Levar para a revisão jurídica e voltar com esses dados quando a empresa tiver.
- Endereço do site institucional da AUmor de Patas, se houver (para o rodapé apontar).
- Link da página comercial do Facebook (o atual parece perfil pessoal).
- Domínio final (`NEXT_PUBLIC_SITE_URL`).
- **Páginas legais: textos escritos em 14/12/2026** (privacidade, termos, trocas, entrega), a partir do que o site faz de verdade (dados, serviços, prazos). **Falta a revisão jurídica** antes de tirar o `noindex`, com atenção a: (1) a regra de cancelamento em Trocas e devoluções (reembolso integral até "Em produção"; depois, só por defeito ou peça diferente). O art. 49 do CDC (7 dias de arrependimento na compra pela internet) não tem exceção expressa para produto personalizado; (2) a guarda dos registros de acesso (Marco Civil, art. 15: 6 meses), que hoje depende dos logs da Netlify e do Supabase; (3) a regra de 18 anos para conta e compra; (4) o prazo de guarda das fotos (hoje: enquanto a conta existir). Nenhum dado aparece mais como "A definir" nas políticas (15/12/2026): o CNPJ e o endereço saíram e o prazo de entrega é de 20 a 30 dias. O contato nas páginas é o e-mail da empresa.
- **Aviso de IA (14/12/2026):** o cliente é avisado de que a escultura é uma interpretação feita por IA, não uma cópia exata, em vários pontos: antes de enviar a foto, embaixo da prévia (com a lista do que pode mudar), numa caixa de aceite própria e obrigatória no carrinho, no FAQ, na seção destacada `#ia` dos termos e em Trocas ("o que não é defeito"). As imagens da vitrine e do topo têm legenda dizendo que são prévias de IA. Os textos ficam em `content/ia.ts`. Quando houver fotos de peças impressas de verdade, vale trocar as imagens da vitrine por elas.

**Textos novos a aprovar** (escritos por mim, só com o que já se sabe)
- H1 da vitrine, os três benefícios e o FAQ.

## TODO-FOTO (imagens)

- **Esculturas de exemplo** (hero + carrossel): **prontas** — Mel (no hero), Luna, Toby e Apolo, as quatro do carrossel. Os outros pets de `content/exemplos.ts` (Duque, Sol, Nina, Kobe, Neve, Pipoca) são opcionais: não aparecem enquanto houver quatro esculturas.
  Para acrescentar mais: gerar a imagem com os prompts de [`docs/prompts-esculturas.md`](prompts-esculturas.md),
  salvar em `public/images/esculturas/_originais/<id>.png` (ou .jpg) e rodar `npm run esculturas`.
  **Autorização dos tutores** (`TODO-CLIENTE`): confirmar o uso da foto e do nome de cada pet na vitrine; os nomes de Duque, Sol, Nina, Neve e Pipoca são de demonstração.
- **Imagens das opções do configurador**: os três tipos já usam as fotos fornecidas pelo cliente — Luna (pose da foto), Apolo (sentado) e Toby (busto). As cores pintam a escultura do tipo escolhido com a cor do filamento; o exemplo do nome continua como referência provisória da Mel. Para atualizar, veja o fim de [`prompts-esculturas.md`](prompts-esculturas.md).
- Logo em alta resolução: o do cliente tem 1254 px e fundo branco; peça o arquivo vetorial (SVG/PDF) ou um PNG com fundo transparente maior, se tiver, e troque em `assets/marca/` (`npm run marca` refaz tudo). A imagem de compartilhamento (OG) e o favicon já saem do logo.
