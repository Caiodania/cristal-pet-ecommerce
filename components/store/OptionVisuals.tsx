import Image from "next/image";
import { SculptureIllustration } from "@/components/ui/illustrations";
import type { Color } from "@/content/estatua";
import { optionImage } from "@/content/opcoes";
import { SculpturePreview } from "./SculpturePreview";

// Imagens dos cartões do configurador. Preenchem o espaço do cartão (position:
// absolute) e são decorativas: o nome e a descrição da opção já dizem tudo.

/** Foto do tipo se existir; senão, a ilustração na cor dada. */
export function OptionVisual({
  id,
  pose,
  tint,
  sizes = "(max-width: 640px) 112px, 280px",
}: {
  /** Id do tipo (a foto é a de public/images/opcoes/tipo-<id>.webp). */
  id: string;
  /** Pose da ilustração de reserva. */
  pose: string;
  tint: string;
  sizes?: string;
}) {
  const photo = optionImage("tipo", id, "");
  if (photo) {
    return (
      <Image
        src={photo.src}
        alt=""
        width={photo.width}
        height={photo.height}
        sizes={sizes}
        className="absolute inset-0 size-full object-contain"
      />
    );
  }
  return <Illustration pose={pose} tint={tint} />;
}

/**
 * Cartão da cor: a escultura do tipo que o cliente escolheu, pintada com a cor e
 * o acabamento do filamento. O cenário da foto não muda (igual à vitrine).
 */
export function ColorVisual({ color, pose }: { color: Color; pose: string }) {
  const photo = optionImage("tipo", pose, "");
  if (!photo) return <Illustration pose={pose} tint={color.swatch} />;
  return <SculpturePreview photo={photo} poseId={pose} tint={color.swatch} finish={color.finish} crop />;
}

function Illustration({ pose, tint }: { pose: string; tint: string }) {
  return (
    <span className="absolute inset-0 grid place-items-end bg-gradient-to-b from-silver-mist to-pearl p-3">
      <SculptureIllustration pose={pose} tint={tint} />
    </span>
  );
}

/**
 * Escala de tamanho: o mesmo cachorrinho em três alturas, apoiado na mesma
 * "prateleira". A altura real em cm entra ao lado quando o dono definir.
 */
export function SizeVisual({ scale, tint }: { scale: number; tint: string }) {
  return (
    <span className="absolute inset-0 flex items-end justify-center bg-gradient-to-b from-silver-mist to-pearl px-3 pb-3">
      <span style={{ width: `${Math.round(scale * 72)}%` }} className="block">
        <SculptureIllustration pose="sentado" tint={tint} />
      </span>
    </span>
  );
}
