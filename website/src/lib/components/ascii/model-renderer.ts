import { AmbientLight, Box3, DirectionalLight, Group, Mesh, OrthographicCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer, WebGLRenderTarget, type Material, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createAsciiRasterConverter, type AsciiRasterOptions } from "./raster";
import type { AsciiArtwork } from "./image";
import { snapModelPose } from "./model-pose";

/** Releases geometry and materials belonging exclusively to a downloaded, untextured logo. */
function disposeModel(model: Object3D) {
  const geometries = new Set<Mesh["geometry"]>();
  const materials = new Set<Material>();
  model.traverse((object) => {
    if (object instanceof Mesh) {
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

/**
 * Owns one hidden WebGL context and at most three cached, untextured logo models.
 * Callers serialize render requests. Disposal aborts downloads and invalidates late results.
 */
export class AsciiModelRenderer {
  #renderer: WebGLRenderer;
  #target: WebGLRenderTarget;
  #scene = new Scene();
  #camera: OrthographicCamera;
  #pivot = new Group();
  #models = new Map<string, Promise<Object3D>>();
  #lifetime = new AbortController();
  #converter: Awaited<ReturnType<typeof createAsciiRasterConverter>>;
  #pixels: Uint8Array;
  #raster: ImageData;
  #disposed = false;
  #onContextLost: (event: Event) => void;

  /** Loads the shared font atlas before allocating the live graphics context. */
  static async create(options: AsciiRasterOptions, signal: AbortSignal, onFailure: () => void = () => {}) {
    const converter = await createAsciiRasterConverter(options, 1);
    signal.throwIfAborted();
    return new AsciiModelRenderer(converter, onFailure);
  }

  constructor(converter: Awaited<ReturnType<typeof createAsciiRasterConverter>>, onFailure: () => void) {
    this.#converter = converter;
    this.#renderer = new WebGLRenderer({ alpha: true, antialias: false, premultipliedAlpha: false });
    this.#renderer.setPixelRatio(1);
    this.#renderer.setSize(converter.sampleWidth, converter.sampleHeight, false);
    this.#renderer.setClearColor(0x000000, 0);
    this.#renderer.outputColorSpace = SRGBColorSpace;
    this.#target = new WebGLRenderTarget(converter.sampleWidth, converter.sampleHeight, { samples: 4 });
    this.#target.texture.colorSpace = SRGBColorSpace;
    const aspect = converter.columns * converter.cellAspectRatio / converter.rows;
    this.#camera = new OrthographicCamera(-1.16 * aspect, 1.16 * aspect, 1.16, -1.16, 0.1, 20);
    this.#camera.position.set(0, 0, 5);
    this.#scene.add(new AmbientLight(0xffffff, 0.65));
    const key = new DirectionalLight(0xffffff, 2.7);
    key.position.set(-3, 4, 5);
    const fill = new DirectionalLight(0xffffff, 0.45);
    fill.position.set(3, -1, 2);
    this.#scene.add(key, fill, this.#pivot);
    this.#pixels = new Uint8Array(converter.sampleWidth * converter.sampleHeight * 4);
    this.#raster = new ImageData(converter.sampleWidth, converter.sampleHeight);
    this.#onContextLost = (event) => { event.preventDefault(); onFailure(); this.dispose(); };
    this.#renderer.domElement.addEventListener("webglcontextlost", this.#onContextLost);
  }

  /** Fetches each embedded GLB once, discarding allocations that finish after teardown. */
  async #load(url: string): Promise<Object3D> {
    let pending = this.#models.get(url);
    if (pending) {
      this.#models.delete(url);
      this.#models.set(url, pending);
    }
    if (!pending) {
      if (this.#models.size >= 3) {
        const oldest = this.#models.keys().next().value!;
        void this.#models.get(oldest)!.then((model) => { model.removeFromParent(); disposeModel(model); }, () => {});
        this.#models.delete(oldest);
      }
      pending = (async () => {
        const response = await fetch(url, { signal: this.#lifetime.signal });
        if (!response.ok) throw new Error(`Unable to load logo (${response.status})`);
        const bytes = await response.arrayBuffer();
        this.#lifetime.signal.throwIfAborted();
        const gltf = await new GLTFLoader().parseAsync(bytes, "");
        const model = gltf.scene;
        if (this.#disposed) { disposeModel(model); throw new DOMException("Model renderer disposed", "AbortError"); }
        const bounds = new Box3().setFromObject(model);
        const center = bounds.getCenter(new Vector3());
        const radius = bounds.getSize(new Vector3()).length() / 2;
        if (!Number.isFinite(radius) || radius <= 0) { disposeModel(model); throw new Error("Empty model bounds"); }
        model.position.sub(center);
        const normalized = new Group();
        normalized.add(model);
        normalized.scale.setScalar(1 / radius);
        return normalized;
      })();
      this.#models.set(url, pending);
    }
    return pending;
  }

  /** Renders one quantized pose into a straight-alpha sRGB raster and converts it to text. */
  async render(url: string, yaw: number, pitch: number, signal: AbortSignal): Promise<AsciiArtwork> {
    const model = await this.#load(url);
    signal.throwIfAborted();
    this.#lifetime.signal.throwIfAborted();
    this.#pivot.clear();
    this.#pivot.add(model);
    const pose = snapModelPose(yaw, pitch);
    this.#pivot.rotation.set(pose.pitch * Math.PI / 180, pose.yaw * Math.PI / 180, 0, "YXZ");
    this.#renderer.setRenderTarget(this.#target);
    this.#renderer.render(this.#scene, this.#camera);
    await this.#renderer.readRenderTargetPixelsAsync(this.#target, 0, 0, this.#target.width, this.#target.height, this.#pixels);
    signal.throwIfAborted();
    this.#lifetime.signal.throwIfAborted();
    const { width, height } = this.#target;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const source = ((height - y - 1) * width + x) * 4;
        const target = (y * width + x) * 4;
        const alpha = this.#pixels[source + 3] / 255;
        for (let channel = 0; channel < 3; channel++) this.#raster.data[target + channel] = alpha > 0 ? Math.min(255, this.#pixels[source + channel] / alpha) : 0;
        this.#raster.data[target + 3] = this.#pixels[source + 3];
      }
    }
    return this.#converter.convert(this.#raster, signal);
  }

  /** Idempotently releases this instance's downloads, cached meshes, render target, and context. */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#lifetime.abort();
    for (const pending of this.#models.values()) void pending.then(disposeModel, () => {});
    this.#models.clear();
    this.#renderer.domElement.removeEventListener("webglcontextlost", this.#onContextLost);
    this.#target.dispose();
    this.#renderer.dispose();
    this.#renderer.forceContextLoss();
  }
}
