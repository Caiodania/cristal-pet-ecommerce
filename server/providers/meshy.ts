// Meshy: imagem da escultura aprovada → STL pronto para o fatiador.
//
// Contrato REST (docs.meshy.ai, conferido com uma tarefa real em 20/11/2026):
//   POST https://api.meshy.ai/openapi/v1/image-to-3d   → 202 { result: "<task id>" }
//   GET  https://api.meshy.ai/openapi/v1/image-to-3d/ID → { status, progress, model_urls: { stl, glb },
//                                                          consumed_credits, task_error }
// A tarefa leva cerca de 1 minuto. O painel do dono pergunta o andamento (poll) e,
// quando termina, o adaptador baixa o STL e ajusta a escala.
//
// O STL do Meshy vem com Z para cima e base plana, centrado na origem, numa
// unidade arbitrária (a Luna de teste tinha ~1900 unidades de altura). O
// adaptador escala para a altura da peça (heightMm), centraliza em X/Y e apoia
// a base em Z = 0: o arquivo abre no fatiador já em pé e no tamanho certo.
//
// Uma falha do Meshy devolve os créditos (consumed_credits = 0); o custo só é
// contado quando a tarefa termina.

import type { ServerConfig } from "../env";
import { HttpError } from "../http";
import { sniffImage } from "../validate";
import type { Failure, ModelPoll, PrintModelProvider } from "./types";

const API = "https://api.meshy.ai/openapi/v1/image-to-3d";
/** O STL completo (sem simplificar) da tarefa de teste tinha 48 MB; com folga. */
const MAX_STL_BYTES = 80 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const TASK_ID = /^[A-Za-z0-9-]{8,64}$/;

type MeshyTask = {
  status?: "PENDING" | "IN_PROGRESS" | "SUCCEEDED" | "FAILED" | "CANCELED";
  progress?: number;
  model_urls?: { stl?: string; glb?: string };
  consumed_credits?: number;
  task_error?: { type?: string; code?: string; message?: string } | null;
};

const failure = (code: string, message: string): Failure => ({ status: "failed", code, message });

/** A mensagem do Meshy vai só para o painel do dono, curta e sem quebras de linha. */
const short = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 200);

/** O id da tarefa no Meshy e a altura pedida (o poll precisa dela para a escala). */
const encodeJob = (taskId: string, heightMm: number | null) => `meshy:${taskId}:${heightMm ?? 0}`;
function decodeJob(jobId: string): { taskId: string; heightMm: number | null } | null {
  const match = /^meshy:([A-Za-z0-9-]+):(\d+(?:\.\d+)?)$/.exec(jobId);
  if (!match || !TASK_ID.test(match[1])) return null;
  const height = Number(match[2]);
  return { taskId: match[1], heightMm: height > 0 ? height : null };
}

/**
 * Escala um STL binário para a altura pedida (eixo Z), centraliza em X/Y e apoia
 * a base em Z = 0. Escala uniforme: as normais continuam valendo.
 */
export function fitStlToHeight(stl: Uint8Array, heightMm: number): Uint8Array {
  if (stl.byteLength < 84) throw new Error("stl_invalid");
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const count = view.getUint32(80, true);
  if (count === 0 || stl.byteLength !== 84 + count * 50) throw new Error("stl_invalid");

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < count; t++) {
    for (let v = 0; v < 3; v++) {
      for (let a = 0; a < 3; a++) {
        const x = view.getFloat32(84 + t * 50 + 12 + v * 12 + a * 4, true);
        if (x < min[a]) min[a] = x;
        if (x > max[a]) max[a] = x;
      }
    }
  }
  const height = max[2] - min[2];
  if (!Number.isFinite(height) || height <= 0) throw new Error("stl_invalid");
  const scale = heightMm / height;
  const origin = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]];

  const out = new Uint8Array(stl);
  const o = new DataView(out.buffer, out.byteOffset, out.byteLength);
  // cabeçalho de 80 bytes; não pode começar com "solid" (seria lido como STL de texto)
  out.fill(0, 0, 80);
  out.set(new TextEncoder().encode(`AUmor de Patas - ${Math.round(heightMm)} mm de altura, Z para cima`).subarray(0, 80));
  for (let t = 0; t < count; t++) {
    for (let v = 0; v < 3; v++) {
      for (let a = 0; a < 3; a++) {
        const at = 84 + t * 50 + 12 + v * 12 + a * 4;
        o.setFloat32(at, (view.getFloat32(at, true) - origin[a]) * scale, true);
      }
    }
  }
  return out;
}

async function download(fetcher: typeof fetch, url: string, timeoutMs: number): Promise<Uint8Array> {
  if (!/^https:\/\//i.test(url)) throw new Error("download_not_https");
  const response = await fetcher(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`download_${response.status}`);
  if (Number(response.headers.get("content-length") ?? 0) > MAX_STL_BYTES) throw new Error("download_too_large");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_STL_BYTES) throw new Error("download_too_large");
  return bytes;
}

/** Mensagens para o dono quando o Meshy recusa o pedido de criação. */
function createError(status: number, message: string): HttpError {
  const detail = message ? ` (${message})` : "";
  if (status === 401) return new HttpError(502, "model_provider_auth", "A chave do Meshy foi recusada. Confira MESHY_API_KEY.");
  if (status === 402) return new HttpError(502, "model_provider_credits", `O Meshy está sem créditos ou o plano não libera a API${detail}. Recarregue o plano e tente de novo.`);
  if (status === 429) return new HttpError(503, "model_provider_busy", "O Meshy está com muitas tarefas ao mesmo tempo. Aguarde um minuto e tente de novo.");
  if (status === 400 || status === 403 || status === 422) {
    return new HttpError(502, "model_provider_rejected", `O Meshy recusou esta imagem${detail}. Tente de novo ou fale com o cliente para gerar outra prévia.`);
  }
  return new HttpError(502, "model_provider_error", "O Meshy não respondeu. Tente de novo em alguns minutos.");
}

/** fetcher é injetável para testar o protocolo sem rede, chave real ou créditos. */
export function createMeshyProvider(config: ServerConfig, fetcher: typeof fetch = fetch): PrintModelProvider {
  if (!config.meshyApiKey) throw new Error("MODEL_PROVIDER=meshy exige MESHY_API_KEY no servidor.");
  if (!/^[a-z0-9][a-z0-9.-]{1,40}$/.test(config.meshyAiModel)) {
    throw new Error("MESHY_AI_MODEL deve ser um modelo do Meshy (ex.: meshy-7.1).");
  }
  const polycount = config.meshyTargetPolycount;
  if (!Number.isInteger(polycount) || (polycount !== 0 && (polycount < 100 || polycount > 300_000))) {
    throw new Error("MESHY_TARGET_POLYCOUNT deve ser 0 (malha completa) ou de 100 a 300000.");
  }
  if (!Number.isFinite(config.meshyCreditCostCents) || config.meshyCreditCostCents < 0) {
    throw new Error("MESHY_CREDIT_COST_CENTS deve ser um número de centavos por crédito (0 = não contar).");
  }
  const headers = { Authorization: `Bearer ${config.meshyApiKey}`, "Content-Type": "application/json" };

  return {
    name: "meshy",
    mode: "live",

    async submit({ image, heightMm }) {
      const kind = sniffImage(image.bytes);
      if (!kind || image.bytes.byteLength > MAX_IMAGE_BYTES) {
        throw new HttpError(409, "image_invalid", "A imagem da prévia não está num formato que o Meshy aceite.");
      }
      let response: Response;
      try {
        response = await fetcher(API, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(30_000),
          body: JSON.stringify({
            // a imagem vai junto (data URI): não depende de o Meshy alcançar o nosso armazenamento
            image_url: `data:${kind.contentType};base64,${Buffer.from(image.bytes).toString("base64")}`,
            ai_model: config.meshyAiModel,
            // a peça é impressa numa cor só: textura não serve e custaria mais créditos
            should_texture: false,
            target_formats: ["stl", "glb"],
            // malha simplificada (padrão 300 mil triângulos, ~15 MB de STL) cabe no limite
            // de 50 MB por arquivo do Supabase gratuito; 0 = malha completa (~1 milhão, ~48 MB)
            ...(polycount > 0
              ? { should_remesh: true, topology: "triangle", target_polycount: polycount }
              : { should_remesh: false }),
          }),
        });
      } catch {
        throw new HttpError(502, "model_provider_error", "O Meshy não respondeu. Tente de novo em alguns minutos.");
      }
      const body = (await response.json().catch(() => ({}))) as { result?: unknown; message?: unknown };
      if (!response.ok) throw createError(response.status, short(typeof body.message === "string" ? body.message : ""));
      if (typeof body.result !== "string" || !TASK_ID.test(body.result)) {
        throw new HttpError(502, "model_provider_error", "O Meshy respondeu num formato inesperado. Tente de novo.");
      }
      // o custo vem no fim (consumed_credits); se a tarefa falhar, o Meshy devolve os créditos
      return { jobId: encodeJob(body.result, heightMm), costCents: 0 };
    },

    async poll(jobId): Promise<ModelPoll> {
      const job = decodeJob(jobId);
      if (!job) return failure("job_invalid", "Esta geração não é do Meshy. Gere o arquivo 3D de novo.");

      let task: MeshyTask;
      try {
        const response = await fetcher(`${API}/${job.taskId}`, { headers, signal: AbortSignal.timeout(15_000) });
        if (response.status === 404) return failure("job_missing", "O Meshy não encontrou esta tarefa. Gere o arquivo 3D de novo.");
        if (response.status === 401) return failure("provider_unavailable", "A chave do Meshy foi recusada. Confira MESHY_API_KEY.");
        // limite de requisições ou instabilidade: continua esperando (o painel pergunta de novo)
        if (!response.ok) return { status: "processing" };
        task = (await response.json()) as MeshyTask;
      } catch {
        return { status: "processing" };
      }

      if (task.status === "PENDING" || task.status === "IN_PROGRESS") {
        const progress = typeof task.progress === "number" ? Math.max(0, Math.min(99, Math.round(task.progress))) : undefined;
        return { status: "processing", progress };
      }
      if (task.status === "CANCELED") return failure("canceled", "A tarefa foi cancelada no Meshy. Gere o arquivo 3D de novo.");
      if (task.status === "FAILED") {
        const error = task.task_error ?? {};
        const why = short(error.message);
        if (error.type === "invalid_input" || ["image_too_complex", "moderation_blocked", "invalid_input"].includes(error.code ?? "")) {
          return failure("rejected", `O Meshy não conseguiu transformar esta imagem em 3D${why ? ` (${why})` : ""}. Tente de novo; se repetir, gere outra prévia com o cliente.`);
        }
        return failure("provider_error", `O Meshy falhou${why ? ` (${why})` : ""}. Os créditos voltam; gere o arquivo 3D de novo.`);
      }
      if (task.status !== "SUCCEEDED") return { status: "processing" };

      const stlUrl = task.model_urls?.stl;
      if (!stlUrl) return failure("format_missing", "O Meshy terminou sem o arquivo STL. Gere o arquivo 3D de novo.");
      let stl: Uint8Array;
      try {
        stl = await download(fetcher, stlUrl, 45_000);
        if (job.heightMm) stl = fitStlToHeight(stl, job.heightMm);
      } catch (error) {
        if (error instanceof Error && error.message === "stl_invalid") {
          return failure("format_invalid", "O STL do Meshy veio num formato inesperado. Gere o arquivo 3D de novo.");
        }
        // download que falhou (rede, link): continua "gerando" e tenta de novo no próximo poll
        return { status: "processing", progress: 99 };
      }
      const credits = typeof task.consumed_credits === "number" ? task.consumed_credits : 0;
      return {
        status: "succeeded",
        stl: { bytes: stl, contentType: "model/stl" },
        glb: task.model_urls?.glb ? { url: task.model_urls.glb, contentType: "model/gltf-binary" } : undefined,
        costCents: Math.round(credits * config.meshyCreditCostCents),
      };
    },
  };
}
