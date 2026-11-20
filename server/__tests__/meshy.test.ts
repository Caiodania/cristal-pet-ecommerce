import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig } from "../env";
import { HttpError } from "../http";
import { resolveProviders } from "../providers";
import { createMeshyProvider, fitStlToHeight } from "../providers/meshy";
import type { PrintModelProvider } from "../providers/types";
import { fakeJpeg } from "./helpers";

const config = (env: Record<string, string> = {}) => loadConfig({
  NODE_ENV: "test", STORE: "memory", AUTH_PROVIDER: "memory", MODEL_PROVIDER: "meshy",
  MESHY_API_KEY: "msy_test-never-real", MESHY_CREDIT_COST_CENTS: "11", ...env,
});
const options = { sizeId: "pequena", poseId: "sentado", colorId: "branco", petName: "Luna", poseLabel: "Sentado", colorLabel: "Branco", colorHex: "#f3f0e8" };
const input = (heightMm: number | null = 150): Parameters<PrintModelProvider["submit"]>[0] => ({
  image: { url: "https://private.example/img?token=secret", bytes: fakeJpeg(), contentType: "image/jpeg" },
  heightMm,
  options,
});

/** STL binário com os triângulos dados (cada um: 3 vértices [x, y, z]). */
function stlOf(triangles: number[][][]): Uint8Array {
  const out = new Uint8Array(84 + triangles.length * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, triangles.length, true);
  triangles.forEach((tri, t) => {
    view.setFloat32(84 + t * 50 + 8, 1, true); // normal (0, 0, 1)
    tri.forEach((vertex, v) => vertex.forEach((x, a) => view.setFloat32(84 + t * 50 + 12 + v * 12 + a * 4, x, true)));
  });
  return out;
}
/** Uma "peça" de 40 unidades de altura (Z de -10 a 30), fora do centro em X/Y. */
const meshyStl = stlOf([
  [[-5, -2, -10], [5, -2, -10], [5, 8, -10]],
  [[-5, 8, -10], [0, 3, 30], [5, 8, -10]],
]);
const bounds = (stl: Uint8Array) => {
  const view = new DataView(stl.buffer, stl.byteOffset);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < view.getUint32(80, true); t++) for (let v = 0; v < 3; v++) for (let a = 0; a < 3; a++) {
    const x = view.getFloat32(84 + t * 50 + 12 + v * 12 + a * 4, true);
    min[a] = Math.min(min[a], x);
    max[a] = Math.max(max[a], x);
  }
  return { min, max };
};

describe("Meshy: protocolo, escala e falhas sem rede", () => {
  it("exige a chave e valida a configuração", () => {
    assert.throws(() => createMeshyProvider(config({ MESHY_API_KEY: "" })), /MESHY_API_KEY/);
    assert.throws(() => createMeshyProvider(config({ MESHY_TARGET_POLYCOUNT: "50" })), /MESHY_TARGET_POLYCOUNT/);
    assert.throws(() => createMeshyProvider(config({ MESHY_AI_MODEL: "Meshy 7!" })), /MESHY_AI_MODEL/);
    const providers = resolveProviders(config());
    assert.deepEqual([providers.model.name, providers.model.mode], ["meshy", "live"]);
  });

  it("cria a tarefa com a imagem junto (data URI), sem textura, pedindo STL e GLB simplificados", async () => {
    const provider = createMeshyProvider(config(), async (url, init) => {
      assert.equal(url, "https://api.meshy.ai/openapi/v1/image-to-3d");
      assert.equal(init?.method, "POST");
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer msy_test-never-real");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.image_url, `data:image/jpeg;base64,${Buffer.from(fakeJpeg()).toString("base64")}`);
      assert.equal(body.ai_model, "meshy-7.1");
      assert.equal(body.should_texture, false);
      assert.deepEqual(body.target_formats, ["stl", "glb"]);
      assert.deepEqual([body.should_remesh, body.topology, body.target_polycount], [true, "triangle", 300000]);
      // o link privado do nosso armazenamento não sai do servidor
      assert.doesNotMatch(String(init?.body), /private\.example/);
      return Response.json({ result: "01a1f96d-588f-7710-9f11-ad820529f936" }, { status: 202 });
    });
    const job = await provider.submit(input(150));
    assert.equal(job.jobId, "meshy:01a1f96d-588f-7710-9f11-ad820529f936:150");
    assert.equal(job.costCents, 0);
  });

  it("com MESHY_TARGET_POLYCOUNT=0, pede a malha completa", async () => {
    const provider = createMeshyProvider(config({ MESHY_TARGET_POLYCOUNT: "0" }), async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.should_remesh, false);
      assert.equal(body.target_polycount, undefined);
      return Response.json({ result: "task-0001" }, { status: 202 });
    });
    assert.equal((await provider.submit(input(null))).jobId, "meshy:task-0001:0");
  });

  it("recusa na criação vira um aviso claro para o dono (sem créditos, chave, ocupado)", async () => {
    const answer = (status: number) => createMeshyProvider(config(), async () => Response.json({ message: "Insufficient credits" }, { status }));
    const codeOf = async (status: number) => {
      try {
        await answer(status).submit(input());
        return "sem erro";
      } catch (error) {
        assert.ok(error instanceof HttpError);
        assert.doesNotMatch(error.message, /msy_/);
        return error.code;
      }
    };
    assert.equal(await codeOf(402), "model_provider_credits");
    assert.equal(await codeOf(401), "model_provider_auth");
    assert.equal(await codeOf(429), "model_provider_busy");
    assert.equal(await codeOf(400), "model_provider_rejected");
    assert.equal(await codeOf(500), "model_provider_error");
  });

  it("andamento: repassa o progresso e segue esperando em instabilidade", async () => {
    let reply: Response = Response.json({ status: "IN_PROGRESS", progress: 42 });
    const provider = createMeshyProvider(config(), async (url) => {
      assert.equal(url, "https://api.meshy.ai/openapi/v1/image-to-3d/task-0001");
      return reply;
    });
    assert.deepEqual(await provider.poll("meshy:task-0001:150"), { status: "processing", progress: 42 });
    reply = new Response("ocupado", { status: 429 });
    assert.deepEqual(await provider.poll("meshy:task-0001:150"), { status: "processing" });
    reply = new Response("sumiu", { status: 404 });
    assert.equal((await provider.poll("meshy:task-0001:150")).status, "failed");
    assert.equal((await provider.poll("outro-provedor:123")).status, "failed");
  });

  it("pronto: baixa o STL, escala para a altura da peça, apoia a base em Z = 0 e conta o custo", async () => {
    const provider = createMeshyProvider(config(), async (url) => {
      if (String(url).startsWith("https://api.meshy.ai/")) {
        return Response.json({
          status: "SUCCEEDED",
          progress: 100,
          consumed_credits: 20,
          model_urls: { stl: "https://assets.meshy.ai/x/model.stl?Expires=1", glb: "https://assets.meshy.ai/x/model.glb?Expires=1" },
        });
      }
      assert.equal(url, "https://assets.meshy.ai/x/model.stl?Expires=1");
      return new Response(meshyStl as BodyInit);
    });
    const result = await provider.poll("meshy:task-0001:150");
    assert.equal(result.status, "succeeded");
    if (result.status !== "succeeded") return;
    assert.equal(result.costCents, 220);
    assert.deepEqual(result.glb, { url: "https://assets.meshy.ai/x/model.glb?Expires=1", contentType: "model/gltf-binary" });
    const { min, max } = bounds(result.stl.bytes!);
    assert.ok(Math.abs(max[2] - 150) < 1e-3 && Math.abs(min[2]) < 1e-3, `Z de ${min[2]} a ${max[2]}`);
    // centrado em X/Y, na mesma proporção (40 unidades → 150 mm: ×3,75)
    assert.ok(Math.abs(min[0] + 18.75) < 1e-3 && Math.abs(max[0] - 18.75) < 1e-3, `X de ${min[0]} a ${max[0]}`);
    assert.ok(Math.abs(max[1] - min[1] - 37.5) < 1e-3);
  });

  it("falhas da tarefa: imagem que não vira 3D pede outra tentativa; erro do Meshy pode repetir", async () => {
    let task: unknown;
    const provider = createMeshyProvider(config(), async () => Response.json(task));
    task = { status: "FAILED", task_error: { type: "invalid_input", code: "image_too_complex", message: "Image too complex" } };
    const rejected = await provider.poll("meshy:task-0001:150");
    assert.equal(rejected.status === "failed" && rejected.code, "rejected");
    task = { status: "FAILED", task_error: { type: "server_error", message: "boom" } };
    const failed = await provider.poll("meshy:task-0001:150");
    assert.equal(failed.status === "failed" && failed.code, "provider_error");
    task = { status: "SUCCEEDED", model_urls: { glb: "https://assets.meshy.ai/x.glb" } };
    const noStl = await provider.poll("meshy:task-0001:150");
    assert.equal(noStl.status === "failed" && noStl.code, "format_missing");
  });
});

describe("fitStlToHeight", () => {
  it("recusa arquivo que não é STL binário", () => {
    assert.throws(() => fitStlToHeight(new TextEncoder().encode("solid x\nendsolid x\n"), 100), /stl_invalid/);
    assert.throws(() => fitStlToHeight(meshyStl.subarray(0, 120), 100), /stl_invalid/);
  });

  it("não altera o original e o cabeçalho novo não começa com 'solid'", () => {
    const before = new Uint8Array(meshyStl);
    const out = fitStlToHeight(meshyStl, 100);
    assert.deepEqual(meshyStl, before);
    const header = new TextDecoder().decode(out.subarray(0, 80));
    assert.match(header, /^AUmor de Patas - 100 mm/);
    assert.equal(out.byteLength, meshyStl.byteLength);
  });
});
