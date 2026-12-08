// Arquivo de impressão: imagem da escultura → modelo 3D pronto para a impressora.
//
// É a etapa CARA e fica sob controle do dono: só roda quando ele pede no painel
// (ou, se configurado, ao receber/confirmar o pedido: MODEL_AUTO). A etapa 1
// (imagem da prévia) é barata e o cliente a repete à vontade; esta roda uma vez
// por escultura pedida.
//
// O nome do pet: o Meshy não reproduz letras, então, quando o STL chega, o nome
// é gravado em relevo na base aqui (server/stl/nome-na-base.ts). O dono pode
// trocar o nome de lugar ou tirá-lo depois, de graça (o Meshy não é chamado).

import { sculptureSize } from "../../lib/loja/produtos";
import { NAME_SIDES, NAME_SIDE_LABEL, type ModelDto, type ModelNameDto, type NameSide } from "../../lib/loja/tipos";
import type { Ctx } from "../context";
import { HttpError } from "../http";
import { sanitizePetName } from "../providers/prompts";
import { engraveName, printableName, withoutName, type EngraveProblem } from "../stl/nome-na-base";
import type { PreviewRecord } from "../store/types";
import { URL_TTL_SECONDS, resolveFile, statueOptions } from "./previews";

async function loadItem(ctx: Ctx, orderId: string, itemId: string) {
  const order = await ctx.store.getOrderById(orderId);
  const item = order?.items.find((i) => i.id === itemId);
  if (!order || !item) throw new HttpError(404, "not_found", "Item do pedido não encontrado.");
  if (item.productType === "quadro") throw new HttpError(409, "model_not_applicable", "Quadros são produzidos por um parceiro e não usam arquivo 3D.");
  const preview = await ctx.store.getPreviewById(item.previewId);
  if (preview?.options.productType === "quadro") throw new HttpError(409, "model_not_applicable", "Quadros não usam arquivo 3D.");
  if (!preview?.imagePath) throw new HttpError(409, "image_missing", "Este item não tem imagem de prévia.");
  return { order, item, preview };
}

// ───────── Onde o nome ficou: guardado no próprio caminho do STL ─────────
//
// models/<id>.stl                       nome ainda não gravado (sem nome, ou arquivo antigo)
// models/<id>.n-<lado>-<décimos>.stl    gravado nesse lado, letras de <décimos>/10 mm
// models/<id>.n-manual-<motivo>.stl     não deu para gravar: o dono põe no fatiador
// models/<id>.n-nenhum.stl              o dono tirou o nome
// Assim não precisa de coluna nova no banco (nem de migration).

type NameMark =
  | { kind: "gravado"; side: NameSide; letterMm: number }
  | { kind: "manual"; problem: EngraveProblem }
  | { kind: "nenhum" };

const PROBLEMS: Record<EngraveProblem, string> = {
  no_base: "Não achei uma base com faces retas neste arquivo.",
  no_face: "Esse lado da base não tem uma face reta para o nome.",
  too_long: "O nome é comprido demais para esta base: as letras ficariam com menos de 3 mm.",
  no_letters: "O nome não tem letras que dê para gravar.",
};

export function stlPathOf(recId: string, mark?: NameMark): string {
  if (!mark) return `models/${recId}.stl`;
  if (mark.kind === "gravado") return `models/${recId}.n-${mark.side}-${Math.round(mark.letterMm * 10)}.stl`;
  if (mark.kind === "manual") return `models/${recId}.n-manual-${mark.problem}.stl`;
  return `models/${recId}.n-nenhum.stl`;
}

export function nameMarkOf(path: string | undefined): NameMark | undefined {
  const p = path ?? "";
  if (/\.n-nenhum\.stl$/.test(p)) return { kind: "nenhum" };
  const manual = /\.n-manual-([a-z_]+)\.stl$/.exec(p);
  if (manual) return manual[1] in PROBLEMS ? { kind: "manual", problem: manual[1] as EngraveProblem } : undefined;
  const done = new RegExp(`\\.n-(${NAME_SIDES.join("|")})-(\\d+)\\.stl$`).exec(p);
  return done ? { kind: "gravado", side: done[1] as NameSide, letterMm: Number(done[2]) / 10 } : undefined;
}

/** O nome que vai na base: o que o cliente digitou, como a prévia mostrou (maiúsculas). */
const petNameOf = (rec: PreviewRecord) =>
  rec.options.productType === "quadro" ? undefined : sanitizePetName(rec.options.petName);

function nameDtoOf(rec: PreviewRecord): ModelNameDto | undefined {
  const pet = petNameOf(rec);
  if (!pet || rec.modelStatus !== "ready" || !rec.stlPath) return undefined;
  const { text, dropped } = printableName(pet);
  const mark = nameMarkOf(rec.stlPath);
  if (!mark) return { text: text || pet, state: "pendente" };
  if (mark.kind === "nenhum") return { text: text || pet, state: "nenhum" };
  if (mark.kind === "manual") return { text: text || pet, state: "manual", problem: PROBLEMS[mark.problem] };
  return { text, state: "gravado", side: mark.side, letterMm: mark.letterMm, ...(dropped.length ? { dropped } : {}) };
}

/** Grava o nome no STL e diz em que caminho ele fica guardado. */
function withName(rec: PreviewRecord, stl: Uint8Array, side: NameSide | "auto"): { bytes: Uint8Array; path: string; result?: ReturnType<typeof engraveName> } {
  const pet = petNameOf(rec);
  if (!pet) return { bytes: withoutName(stl), path: stlPathOf(rec.id) };
  const result = engraveName(stl, pet, side);
  const path = result.ok
    ? stlPathOf(rec.id, { kind: "gravado", side: result.side, letterMm: result.letterMm })
    : stlPathOf(rec.id, { kind: "manual", problem: result.reason });
  return { bytes: result.stl, path, result };
}

/** Apaga um arquivo que deixou de valer (falhar aqui não atrapalha o dono). */
async function discard(ctx: Ctx, path: string | undefined, keep?: string) {
  if (!path || path === keep) return;
  await ctx.files.remove(path).catch(() => undefined);
}

/** Estado do arquivo 3D de uma escultura, com link temporário quando pronto. */
export async function modelDtoOf(
  ctx: Ctx,
  rec: PreviewRecord,
  downloadName: string,
  progress?: number,
): Promise<ModelDto> {
  if (rec.options.productType === "quadro") return { status: "none" };
  const dto: ModelDto = {
    status: rec.modelStatus,
    errorMessage: rec.modelError,
    provider: rec.modelProvider,
    costCents: rec.modelCostCents,
  };
  if (progress !== undefined) dto.progress = progress;
  if (rec.modelStatus === "ready" && rec.stlPath) {
    dto.stlUrl = await ctx.files.signedUrl(rec.stlPath, URL_TTL_SECONDS, { downloadName });
    const name = nameDtoOf(rec);
    if (name) dto.name = name;
  }
  return dto;
}

export const downloadNameOf = (code: string, petName?: string) =>
  `${code}-${petName ?? "escultura"}.stl`.replace(/\s+/g, "-");

/**
 * Pede a geração do arquivo 3D. Pode ser repetido se tiver falhado, e com
 * `regenerate` também se já estiver pronto (gera outro, que substitui o atual;
 * cada geração tem custo, por isso o painel pede confirmação).
 */
export async function startModel(
  ctx: Ctx,
  orderId: string,
  itemId: string,
  opts: { regenerate?: boolean } = {},
): Promise<ModelDto> {
  const { order, item, preview } = await loadItem(ctx, orderId, itemId);
  const busy = preview.modelStatus === "processing" || preview.modelStatus === "queued";
  const ready = preview.modelStatus === "ready";
  if (busy || (ready && !opts.regenerate)) {
    return modelDtoOf(ctx, preview, downloadNameOf(order.code, item.petName));
  }
  if (order.status === "canceled") {
    throw new HttpError(409, "order_canceled", "Este pedido está cancelado. Reabra o pedido antes de gerar o arquivo 3D.");
  }

  const image = await ctx.files.get(preview.imagePath!);
  if (!image) throw new HttpError(409, "image_missing", "A imagem da prévia não foi encontrada.");

  const size = sculptureSize(item.sizeId, item.catalogVersion);
  const job = await ctx.providers.model.submit({
    image: {
      url: await ctx.files.signedUrl(preview.imagePath!, URL_TTL_SECONDS),
      bytes: image.bytes,
      contentType: image.contentType,
    },
    heightMm: size?.cm ? size.cm * 10 : null,
    options: statueOptions(preview),
  });

  const updated = await ctx.store.updatePreview(preview.publicId, {
    modelStatus: "processing",
    modelProvider: ctx.providers.model.name,
    modelJobId: job.jobId,
    modelCostCents: preview.modelCostCents + (job.costCents ?? 0),
    modelError: undefined,
    // gerar de novo: o arquivo atual deixa de valer (o novo o substitui quando ficar pronto)
    ...(ready ? { stlPath: undefined, glbPath: undefined } : {}),
  });
  if (ready) {
    await discard(ctx, preview.stlPath);
    await discard(ctx, preview.glbPath);
  }
  await ctx.store.addOrderEvent(order.id, {
    status: order.status,
    note: `[interno] Arquivo 3D ${ready ? "solicitado de novo" : "solicitado"} (${item.petName ?? "escultura"}).`,
  });
  return modelDtoOf(ctx, updated, downloadNameOf(order.code, item.petName));
}

/** A anotação interna sobre o nome, para a linha do tempo do pedido. */
function nameNote(rec: PreviewRecord, result: ReturnType<typeof engraveName> | undefined): string {
  if (!result) return "";
  if (!result.ok) return ` O nome não foi gravado: ${PROBLEMS[result.reason]} Acrescente no fatiador.`;
  const lines = result.lines > 1 ? ", em duas linhas" : "";
  return ` Nome "${result.text}" gravado na base: ${NAME_SIDE_LABEL[result.side].toLowerCase()}; letras de ${String(result.letterMm).replace(".", ",")} mm${lines}.`;
}

/** Consulta o andamento (o servidor pergunta ao provedor) e guarda o STL quando pronto. */
export async function getModel(ctx: Ctx, orderId: string, itemId: string): Promise<ModelDto> {
  const { order, item, preview } = await loadItem(ctx, orderId, itemId);
  let rec = preview;
  let progress: number | undefined;

  if (rec.modelStatus === "processing" && rec.modelJobId) {
    const result = await ctx.providers.model.poll(rec.modelJobId);
    if (result.status === "processing") progress = result.progress;
    if (result.status === "succeeded") {
      const stl = await resolveFile(result.stl);
      // o nome em relevo na base; STL que não dá para ler fica como veio
      let file: ReturnType<typeof withName>;
      try {
        file = withName(rec, stl, "auto");
      } catch {
        file = { bytes: stl, path: stlPathOf(rec.id) };
      }
      await ctx.files.put(file.path, file.bytes, "model/stl");
      // o GLB do provedor não tem o nome: o painel entrega só o STL
      rec = await ctx.store.updatePreview(rec.publicId, {
        modelStatus: "ready",
        stlPath: file.path,
        glbPath: undefined,
        modelCostCents: rec.modelCostCents + (result.costCents ?? 0),
      });
      await ctx.store.addOrderEvent(order.id, {
        status: order.status,
        note: `[interno] Arquivo 3D pronto (${item.petName ?? "escultura"}).${nameNote(rec, file.result)}`,
      });
    } else if (result.status === "failed") {
      rec = await ctx.store.updatePreview(rec.publicId, {
        modelStatus: "failed",
        modelError: result.message,
      });
    }
  }
  return modelDtoOf(ctx, rec, downloadNameOf(order.code, item.petName), progress);
}

/**
 * O dono troca o nome de lugar, tira, ou grava num arquivo antigo. Não chama o
 * Meshy: tira o nome que estava (o cabeçalho do STL marca onde a escultura
 * termina) e grava de novo.
 */
export async function setModelName(
  ctx: Ctx,
  orderId: string,
  itemId: string,
  choice: NameSide | "auto" | "nenhum",
): Promise<ModelDto> {
  const { order, item, preview } = await loadItem(ctx, orderId, itemId);
  if (preview.modelStatus !== "ready" || !preview.stlPath) {
    throw new HttpError(409, "model_not_ready", "O arquivo 3D ainda não está pronto.");
  }
  if (!petNameOf(preview)) throw new HttpError(409, "no_pet_name", "Esta escultura não tem nome para gravar.");
  const current = await ctx.files.get(preview.stlPath);
  if (!current) throw new HttpError(409, "model_missing", "O arquivo 3D não foi encontrado. Gere de novo.");

  let bytes: Uint8Array, path: string, note: string;
  try {
    if (choice === "nenhum") {
      bytes = withoutName(current.bytes);
      path = stlPathOf(preview.id, { kind: "nenhum" });
      note = " Nome tirado da base.";
    } else {
      const file = withName(preview, current.bytes, choice);
      // lado escolhido pelo dono que não deu certo: avisa e deixa o arquivo como está
      if (choice !== "auto" && file.result && !file.result.ok) {
        throw new HttpError(409, "name_not_placed", `${PROBLEMS[file.result.reason]} Escolha outro lado.`);
      }
      ({ bytes, path } = file);
      note = nameNote(preview, file.result);
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(409, "model_unreadable", "Não deu para ler este arquivo 3D. Gere de novo.");
  }

  await ctx.files.put(path, bytes, "model/stl");
  const rec = await ctx.store.updatePreview(preview.publicId, { stlPath: path });
  await discard(ctx, preview.stlPath, path);
  await ctx.store.addOrderEvent(order.id, { status: order.status, note: `[interno] Arquivo 3D (${item.petName ?? "escultura"}):${note}` });
  return modelDtoOf(ctx, rec, downloadNameOf(order.code, item.petName));
}
