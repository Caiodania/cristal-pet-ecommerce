// Gera imagens ILUSTRATIVAS provisórias das opções (tipos e nome) a partir da
// escultura da Mel, para o cliente ter uma noção de cada escolha enquanto as
// imagens de verdade não existem.
//
//   node scripts/opcoes-ilustrativas.mjs     (depois: npm run esculturas)
//
// O que faz:
//   tipo-sentado a foto da Mel inteira (somente se não houver imagem própria)
//   tipo-busto   recorte da cabeça e do peito da Mel (somente se não houver imagem própria)
//   nome-exemplo close da base da Mel com o nome em relevo
//
// As cores não têm imagem: o site pinta a escultura do tipo com a cor do
// filamento (components/store/SculpturePreview.tsx).
//
// Para trocar por imagens de verdade: gere as imagens (veja
// docs/prompts-esculturas.md), salve com o MESMO nome em
// public/images/opcoes/_originais/ e rode `npm run esculturas`.
import { mkdirSync, existsSync } from "node:fs";
import sharp from "sharp";

const source = "public/images/esculturas/_originais/mel.jpg";
const outDir = "public/images/opcoes/_originais";
if (!existsSync(source)) {
  console.error(`Falta ${source}. Salve a imagem da escultura da Mel nesse caminho.`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

async function save(name, pipeline) {
  await pipeline.resize(800, 1000, { fit: "cover" }).jpeg({ quality: 92 }).toFile(`${outDir}/${name}.jpg`);
  console.log(`OK   ${name}.jpg`);
}

// Tipos: não sobrescrever os modelos fornecidos pelo cliente.
if (!existsSync(`${outDir}/tipo-sentado.jpg`)) {
  await save("tipo-sentado", sharp(source));
}
if (!existsSync(`${outDir}/tipo-busto.jpg`)) {
  // Busto provisório: cabeça e peito (4:5), cortando antes das patas.
  await save(
    "tipo-busto",
    sharp(source).extract({ left: 300, top: 230, width: 1000, height: 1250 }),
  );
}

// nome em relevo: recorte real da base da Mel (patas e letras), para o passo do nome
await save("nome-exemplo", sharp(source).extract({ left: 640, top: 1200, width: 640, height: 800 }));
