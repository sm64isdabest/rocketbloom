const retainedImages = new Map();

export function getProjectImage(url) {
  if (typeof Image === "undefined") return null;
  if (!retainedImages.has(url)) {
    const image = new Image();
    retainedImages.set(url, image);
    image.addEventListener?.("error", () => {
      if (retainedImages.get(url) === image) retainedImages.delete(url);
    }, { once: true });
    image.src = url;
  }
  return retainedImages.get(url);
}

export function hasLoadedAllImages(result) {
  return result.completed === result.total
    && result.loaded === result.total
    && result.failed === 0;
}

export function preloadImages(urls, { ImageConstructor = globalThis.Image, onProgress = () => {}, concurrency = Infinity, signal, retain = false } = {}) {
  const uniqueUrls = [...new Set(urls)];
  const result = { total: uniqueUrls.length, loaded: 0, failed: 0, completed: 0 };

  if (!uniqueUrls.length || signal?.aborted) return Promise.resolve(result);

  return new Promise((resolve) => {
    let next = 0;
    let pending = 0;
    const parallel = Math.max(1, Math.floor(concurrency) || 1);
    const complete = () => {
      signal?.removeEventListener("abort", complete);
      resolve({ ...result });
    };
    const finish = (loaded) => {
      if (signal?.aborted) return;
      pending -= 1;
      if (loaded) result.loaded += 1;
      else result.failed += 1;
      result.completed += 1;
      onProgress({ ...result });
      if (result.completed === result.total) complete();
      else pump();
    };

    function pump() {
      while (!signal?.aborted && pending < parallel && next < uniqueUrls.length) {
        const url = uniqueUrls[next++];
        pending += 1;
        if (retain && retainedImages.get(url)?.naturalWidth > 0) {
          queueMicrotask(() => finish(true));
          continue;
        }
        const image = new ImageConstructor();
        let settled = false;
        const settle = (loaded) => {
          if (settled) return;
          settled = true;
          if (loaded && retain && !signal?.aborted) retainedImages.set(url, image);
          finish(loaded);
        };
        image.onload = () => {
          if (retain && typeof image.decode === "function") {
            image.decode().then(() => settle(true), () => settle(false));
          } else settle(true);
        };
        image.onerror = () => settle(false);
        image.src = url;
      }
    }
    signal?.addEventListener("abort", complete, { once: true });
    pump();
  });
}
