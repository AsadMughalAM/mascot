import {
  DepthTexture, HalfFloatType, Mesh, OrthographicCamera, PCFShadowMap, PlaneGeometry, PMREMGenerator, Scene,
  ShaderMaterial, Vector2, WebGLRenderTarget,
  type PerspectiveCamera, type Texture, type WebGLRenderer,
} from "three";
import { buildRoom } from "./room";
import { look } from "./settings";
import { buildStudio } from "./studio";

const fullscreen = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }";

/** Extra scenery below the screen on tall displays, where the view can shift up. */
const BELOW = 0.45;

/**
 * Renders the chosen set once per screen size, blurs it by distance like a camera
 * lens, and keeps the result. Per frame it costs a single textured quad.
 */
class Backdrop {
  readonly material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uImage: { value: null as Texture | null }, uFade: { value: 0 }, uDusk: { value: 0 }, uWindow: { value: new Vector2(0, 1) } },
    vertexShader: fullscreen,
    fragmentShader: /* glsl */ `
      uniform sampler2D uImage;
      uniform float uFade, uDusk;
      uniform vec2 uWindow; // bottom and height of the visible part
      varying vec2 vUv;
      void main() {
        vec3 color = texture2D(uImage, vec2(vUv.x, uWindow.x + vUv.y * uWindow.y)).rgb * uFade;
        // The lights go down while he sleeps.
        color *= mix(vec3(1.0), vec3(0.4, 0.42, 0.62), uDusk);
        color *= 1.0 - (0.42 + 0.3 * uDusk) * smoothstep(0.35, 0.95, length(vUv - vec2(0.5, 0.48)));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      }`,
  });
  private image: WebGLRenderTarget | null = null;
  private environment: WebGLRenderTarget | null = null;
  private key = "";
  private wanted = "";
  private steady = 0;

  update(gl: WebGLRenderer, camera: PerspectiveCamera, scene: Scene, delta: number) {
    // Out of focus anyway, so it needn't be redrawn when only the sharpness changes.
    const size = gl.getSize(new Vector2()).multiplyScalar(1.5).round();
    const { place, night } = look.get();
    const key = `${place} ${night} ${size.x}x${size.y}`;
    const { uFade, uWindow } = this.material.uniforms;
    const view = { ...camera.view! };
    const tall = 1 + (size.y > size.x ? BELOW : 0);
    uWindow.value.set((tall - 1 - view.offsetY / view.fullHeight) / tall, 1 / tall);
    uFade.value += (1 - uFade.value) * (1 - Math.exp(-4 * delta)); // settle in after a change
    if (key === this.key || !size.x || !size.y) return;
    if (key !== this.wanted) this.steady = 0;
    this.wanted = key;
    this.steady += delta;
    const sameSet = this.key.startsWith(`${place} ${night} `);
    // A phone's address bar resizes the page as it slides; redraw once it stops.
    if (sameSet && this.steady < 0.25) return;
    if (!sameSet) uFade.value = 0.35;
    this.key = key;
    const set = place === "room" ? buildRoom(night) : buildStudio(night);

    const shrink = Math.min(1, 1920 / Math.max(size.x, size.y));
    const width = Math.round(size.x * shrink);
    const height = Math.round(size.y * shrink * tall);
    const sharp = new WebGLRenderTarget(width, height, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(width, height) });
    this.image?.dispose();
    this.image = new WebGLRenderTarget(width, height, { type: HalfFloatType });

    const lens = new ShaderMaterial({
      depthTest: false,
      uniforms: {
        uImage: { value: sharp.texture },
        uDepth: { value: sharp.depthTexture },
        uAspect: { value: width / height },
        uScale: { value: 1 / tall },
        uRange: { value: new Vector2(camera.near, camera.far) },
        uFocus: { value: camera.position.length() - 0.6 },
      },
      vertexShader: fullscreen,
      fragmentShader: /* glsl */ `
        uniform sampler2D uImage, uDepth;
        uniform float uAspect, uFocus, uScale;
        uniform vec2 uRange;
        varying vec2 vUv;
        float distanceAt(vec2 uv) {
          float d = texture2D(uDepth, uv).x;
          return uRange.x * uRange.y / (uRange.y - (uRange.y - uRange.x) * d);
        }
        float blurAt(float z) { return min(abs(1.0 - uFocus / z) * 0.027, 0.02); }
        void main() {
          float z = distanceAt(vUv);
          float blur = blurAt(z);
          vec3 sum = texture2D(uImage, vUv).rgb;
          float total = 1.0;
          for (int i = 1; i < 160; i++) {
            float radius = 0.02 * sqrt(float(i) / 160.0);
            float angle = float(i) * 2.39996323;
            vec2 uv = vUv + radius * uScale * vec2(cos(angle) / uAspect, sin(angle));
            float sampleZ = distanceAt(uv);
            float sampleBlur = blurAt(sampleZ);
            if (sampleZ > z) sampleBlur = min(sampleBlur, blur * 1.5);
            float weight = smoothstep(radius - 0.0012, radius + 0.0012, sampleBlur);
            sum += texture2D(uImage, uv).rgb * weight;
            total += weight;
          }
          gl_FragColor = vec4(sum / total, 1.0);
        }`,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), lens);
    quad.frustumCulled = false;
    const stage = new Scene().add(quad);

    const shadows = gl.shadowMap.enabled;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFShadowMap;
    gl.setRenderTarget(sharp);
    camera.setViewOffset(view.fullWidth, view.fullHeight, 0, 0, view.fullWidth, view.fullHeight * tall);
    gl.render(set, camera);
    camera.setViewOffset(view.fullWidth, view.fullHeight, 0, view.offsetY, view.fullWidth, view.fullHeight);
    gl.setRenderTarget(this.image);
    gl.render(stage, new OrthographicCamera());
    gl.setRenderTarget(null);
    this.light(gl, scene, set);
    gl.shadowMap.enabled = shadows;
    this.discard(set);
    this.material.uniforms.uImage.value = this.image.texture;

    sharp.depthTexture?.dispose();
    sharp.dispose();
    lens.dispose();
    quad.geometry.dispose();
  }

  /** Lets glossy parts reflect whatever surrounds them. */
  private light(gl: WebGLRenderer, scene: Scene, source: Scene) {
    const generator = new PMREMGenerator(gl);
    this.environment?.dispose();
    this.environment = generator.fromScene(source, 0.03);
    generator.dispose();
    scene.environment = this.environment.texture;
    scene.environmentIntensity = 0.8;
  }

  private discard(scene: Scene) {
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      object.material.map?.dispose();
      object.material.dispose();
    });
  }

  dispose() {
    this.key = "";
    this.image?.dispose();
    this.environment?.dispose();
    this.image = this.environment = null;
  }
}

export const backdrop = new Backdrop();
