"use client";

import { useId } from "react";
import type { Color } from "@/content/estatua";
import type { Img } from "@/content/images";
import { materialRamp } from "@/lib/loja/material";

// Recorte só da peça, para os cartões pequenos (passo da cor): sem o selo da foto
// nem as faixas laterais. viewBox em 640 x 800 e o alinhamento que não corta a cabeça.
const crops: Record<string, { viewBox: string; align: string }> = {
  sentado: { viewBox: "51 115 538 600", align: "xMidYMin slice" },
  busto: { viewBox: "51 135 538 600", align: "xMidYMin slice" },
  "na-pose": { viewBox: "123 175 450 500", align: "xMidYMid slice" },
};

/**
 * A foto original permanece intacta. Uma segunda camada usa a mesma imagem,
 * com a cor do material aplicada apenas dentro da máscara da escultura/base.
 * Cenário, textos da foto e sombras externas nunca passam pelo filtro.
 * Sem `label`, a imagem é decorativa (o texto ao lado já diz a cor).
 */
export function SculpturePreview({
  photo,
  poseId,
  tint,
  finish = "fosco",
  label,
  crop = false,
}: {
  photo: Img;
  poseId: string;
  tint: string;
  finish?: Color["finish"];
  label?: string;
  /** Mostra só a peça, ampliada (cartões pequenos). */
  crop?: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const filterId = `material-${id}`;
  const maskId = `sculpture-${id}`;
  const [red, green, blue] = materialRamp(tint, poseId, finish).map((table) => table.map((v) => v.toFixed(4)).join(" "));
  const framing = crop ? crops[poseId] ?? crops.sentado : { viewBox: "0 0 640 800", align: "xMidYMid meet" };

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      viewBox={framing.viewBox}
      className="absolute inset-0 size-full"
      preserveAspectRatio={framing.align}
    >
      <defs>
        <filter id={filterId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncR type="table" tableValues={red} />
            <feFuncG type="table" tableValues={green} />
            <feFuncB type="table" tableValues={blue} />
            <feFuncA type="identity" />
          </feComponentTransfer>
        </filter>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="640" height="800" style={{ maskType: "alpha" }}>
          <image href={`/images/opcoes/mascaras/tipo-${poseId}.svg?v=20261120`} width="640" height="800" />
        </mask>
      </defs>
      <image href={photo.src} width="640" height="800" />
      <image href={photo.src} width="640" height="800" filter={`url(#${filterId})`} mask={`url(#${maskId})`} />
    </svg>
  );
}
