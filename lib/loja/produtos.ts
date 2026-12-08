import { catalog, type Catalog, type Color } from "../../content/estatua";
import { portraitCatalog } from "../../content/quadros";
import type { ItemConfig, ProductType } from "./tipos";

/** A cor pelo id: uma das à venda ou uma que saiu da loja (prévias e pedidos antigos). */
export function colorOf(colorId: string | undefined, cat: Catalog = catalog): Color | undefined {
  return cat.colors.find((c) => c.id === colorId) ?? cat.retiredColors.find((c) => c.id === colorId);
}

/** A cor da escultura, se ela saiu da loja (o dono não tem mais o filamento). */
export function retiredColor(config: ItemConfig, cat: Catalog = catalog): Color | undefined {
  if (config.productType === "quadro") return undefined;
  return cat.retiredColors.find((c) => c.id === config.colorId);
}

/** O aviso na ficha de produção de um pedido antigo numa cor que saiu da loja. */
export const RETIRED_SPEC_NOTE = "Atenção: cor fora de linha (sem filamento). Combine outra cor com o cliente.";

/** O aviso de uma escultura numa cor que saiu da loja (site e servidor). */
export const retiredColorMessage = (color: Color): string =>
  `A cor ${color.label} saiu da loja: não temos mais esse filamento. Escolha outra cor e gere a prévia de novo.`;

/**
 * Tamanho da escultura pelo id, incluindo a antiga Mini do voucher (pedidos antigos).
 * Com a versão do catálogo gravada no item do pedido, a altura é a da época da
 * venda (`catalog.previousHeights`): um pedido antigo não muda de altura.
 */
export function sculptureSize(
  sizeId: string,
  catalogVersion?: string,
  cat: Catalog = catalog,
): { label: string; cm: number | null } | undefined {
  if (sizeId === cat.legacyVoucherSize.id) return cat.legacyVoucherSize;
  const size = cat.sizes.find((s) => s.id === sizeId);
  if (!size || !catalogVersion) return size;
  const before = cat.previousHeights.find((h) => h.versions.includes(catalogVersion))?.cm[sizeId];
  return before ? { label: size.label, cm: before } : size;
}

/**
 * A escultura de 10 cm que o voucher dava de presente até 07/12/2026. Só existe
 * em pedidos antigos: hoje o voucher é um desconto (`catalog.voucherDiscountPct`).
 */
export const isVoucherGift = (config: ItemConfig): boolean =>
  config.productType !== "quadro" && config.sizeId === catalog.legacyVoucherSize.id;

export const productType = (config: ItemConfig): ProductType => config.productType ?? "escultura";
export const productLabel = (config: ItemConfig): string => config.productType === "quadro" ? "Quadro personalizado" : "Escultura 3D";

/** Copia somente as escolhas, sem dados do pedido ou campos enviados pelo cliente. */
export function itemConfigOf(config: ItemConfig): ItemConfig {
  return config.productType === "quadro" ? {
    productType: "quadro", sizeId: config.sizeId, styleId: config.styleId, frameId: config.frameId, petName: config.petName,
  } : {
    ...(config.productType ? { productType: config.productType } : {}),
    sizeId: config.sizeId, poseId: config.poseId, colorId: config.colorId, petName: config.petName,
  };
}

/** Resumo compartilhado pelo carrinho, pedido, WhatsApp e painel. */
export function productDetails(config: ItemConfig): string {
  if (config.productType === "quadro") {
    return [
      portraitCatalog.sizes.find((s) => s.id === config.sizeId)?.label ?? config.sizeId,
      portraitCatalog.styles.find((s) => s.id === config.styleId)?.label ?? config.styleId,
      `Moldura ${portraitCatalog.frames.find((f) => f.id === config.frameId)?.label.toLowerCase() ?? config.frameId}`,
    ].join(" · ");
  }
  return [
    sculptureSize(config.sizeId)?.label ?? config.sizeId,
    catalog.poses.find((p) => p.id === config.poseId)?.label ?? config.poseId,
    colorOf(config.colorId)?.label ?? config.colorId,
  ].join(" · ");
}

/** O que a oficina precisa para produzir uma escultura (ficha de produção do painel). */
export type SculptureSpec = {
  /** O nome como vai na base, em maiúsculas (vazio = sem nome). */
  name: string;
  colorLabel: string;
  /** O carretel: tipo, linha e marca. */
  filament?: string;
  finish?: "fosco" | "acetinado";
  swatch?: string;
  sizeLabel: string;
  heightCm: number | null;
  poseLabel: string;
  /** A escultura de presente do voucher (Mini). */
  gift: boolean;
  /** Pedido antigo numa cor que saiu da loja: o dono combina outra cor com o cliente. */
  retired: boolean;
};

/**
 * A ficha de uma escultura. Num item de pedido vindo do servidor, `heightCm` é a
 * altura da época da venda e vale sobre a do catálogo atual.
 */
export function sculptureSpec(config: ItemConfig & { heightCm?: number | null }): SculptureSpec {
  const color = colorOf(config.colorId);
  const size = sculptureSize(config.sizeId);
  return {
    name: (config.petName ?? "").replace(/\s+/g, " ").trim().toUpperCase(),
    colorLabel: color?.label ?? config.colorId ?? "—",
    filament: color?.filament,
    finish: color?.finish,
    swatch: color?.swatch,
    retired: !!retiredColor(config),
    sizeLabel: size?.label ?? config.sizeId,
    heightCm: config.heightCm !== undefined ? config.heightCm : (size?.cm ?? null),
    poseLabel: catalog.poses.find((p) => p.id === config.poseId)?.label ?? config.poseId ?? "—",
    gift: isVoucherGift(config),
  };
}

/** A ficha em texto puro, para copiar (WhatsApp, bloco de notas, etiqueta da peça). */
export function sculptureSpecText(spec: SculptureSpec, header: string, notes?: string): string {
  return [
    header,
    `Nome na base: ${spec.name || "sem nome"}`,
    `Cor: ${spec.colorLabel}${spec.filament ? ` (${spec.filament}${spec.finish ? `, ${spec.finish}` : ""})` : ""}`,
    ...(spec.retired ? [RETIRED_SPEC_NOTE] : []),
    `Tamanho: ${spec.sizeLabel}${spec.heightCm && !/cm/.test(spec.sizeLabel) ? `, ${spec.heightCm} cm de altura` : ""}`,
    `Tipo: ${spec.poseLabel}`,
    ...(spec.gift ? ["Presente do voucher (sem custo para o cliente)"] : []),
    ...(notes ? [`Observação do cliente: ${notes}`] : []),
  ].join("\n");
}

export const productCatalogVersion = (config: ItemConfig): string =>
  config.productType === "quadro" ? portraitCatalog.version : catalog.version;
