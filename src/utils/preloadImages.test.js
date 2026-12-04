import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";
import test from "node:test";
import { PROJECT_IMAGES } from "../game/data/projectImages.js";
import { getProjectImage, hasLoadedAllImages, preloadImages } from "./preloadImages.js";

class MockImage {
  static instances = [];

  constructor() {
    MockImage.instances.push(this);
  }

  set src(value) {
    this.url = value;
    queueMicrotask(() => (value.includes("broken") ? this.onerror() : this.onload()));
  }
}

async function findImages(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return findImages(path);
    return /\.(avif|gif|jpe?g|png|svg|webp)$/i.test(entry.name) ? [path] : [];
  }));
  return nested.flat();
}

test("pré-carrega cada imagem única e reporta progresso mesmo em caso de falha", async () => {
  MockImage.instances = [];
  const progress = [];
  const result = await preloadImages(["/rocket.webp", "/broken.webp", "/rocket.webp"], {
    ImageConstructor: MockImage,
    onProgress: (value) => progress.push(value),
  });

  assert.deepEqual(result, { total: 2, loaded: 1, failed: 1, completed: 2 });
  assert.equal(MockImage.instances.length, 2);
  assert.deepEqual(progress.map(({ completed }) => completed), [1, 2]);
});

test("só considera as imagens prontas quando todas carregaram", () => {
  assert.equal(hasLoadedAllImages({ total: 2, loaded: 2, failed: 0, completed: 2 }), true);
  assert.equal(hasLoadedAllImages({ total: 2, loaded: 1, failed: 1, completed: 2 }), false);
  assert.equal(hasLoadedAllImages({ total: 2, loaded: 1, failed: 0, completed: 1 }), false);
});

test("limita downloads simultâneos e para de agendar ao pular", async () => {
  const requests = [];
  const controller = new AbortController();
  const ImageConstructor = class { set src(url) { requests.push({ url, finish: this.onload }); } };
  const loaded = preloadImages(["a", "b", "c", "d"], { ImageConstructor, concurrency: 2, signal: controller.signal });
  assert.deepEqual(requests.map(({ url }) => url), ["a", "b"]);
  requests[0].finish();
  controller.abort();
  requests[1].finish();
  assert.deepEqual(requests.map(({ url }) => url), ["a", "b", "c"]);
  assert.deepEqual(await loaded, { total: 4, loaded: 1, failed: 0, completed: 1 });
});

test("manifesto contém todas as imagens de public/assets", async () => {
  const assetsDirectory = fileURLToPath(new URL("../../public/assets/", import.meta.url));
  const files = await findImages(assetsDirectory);
  const expected = files.map((file) => `/assets/${relative(assetsDirectory, file).replaceAll("\\", "/")}`).sort();

  assert.deepEqual([...PROJECT_IMAGES].sort(), expected);
});

test("o voo reutiliza a imagem decodificada no carregamento inicial", async () => {
  const url = "/rocketbloom/assets/preload-check.webp";
  class DecodedImage extends MockImage {
    async decode() { this.decoded = true; }
  }
  const original = globalThis.Image;
  globalThis.Image = DecodedImage;
  try {
    const result = await preloadImages([url], { retain: true });
    assert.equal(hasLoadedAllImages(result), true);
    const image = getProjectImage(url);
    assert.equal(image, MockImage.instances.at(-1));
    assert.equal(image.decoded, true);
  } finally {
    globalThis.Image = original;
  }
});
