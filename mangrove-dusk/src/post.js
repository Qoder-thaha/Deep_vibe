import * as THREE from 'three';

const VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAGMENT = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;
  void main() {
    vec3 color = texture2D(tDiffuse, vUv).rgb;
    float luminance = max(color.r, max(color.g, color.b));
    float soft = clamp(luminance - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-5);
    float contribution = max(soft, luminance - uThreshold) / max(luminance, 1e-5);
    gl_FragColor = vec4(color * clamp(contribution, 0.0, 1.0), 1.0);
  }
`;

const BLUR_FRAGMENT = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform vec2 uDirection;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
    sum += texture2D(tDiffuse, vUv + uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tDiffuse, vUv - uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tDiffuse, vUv + uDirection * 3.230769).rgb * 0.070270;
    sum += texture2D(tDiffuse, vUv - uDirection * 3.230769).rgb * 0.070270;
    sum += texture2D(tDiffuse, vUv + uDirection * 5.176470).rgb * 0.012926;
    sum += texture2D(tDiffuse, vUv - uDirection * 5.176470).rgb * 0.012926;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const COMPOSITE_FRAGMENT = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform sampler2D tBloom;
  uniform float uBloomStrength;
  uniform float uExposure;
  uniform float uTime;
  uniform vec2 uResolution;
  varying vec2 vUv;

  vec3 ACESFilm(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  float hash(vec2 p) {
    p = fract(p * vec2(443.897, 441.423));
    p += dot(p, p + 19.19);
    return fract((p.x + p.y) * p.x);
  }

  vec3 linearToSRGB(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float radius = dot(centered, centered);
    vec2 aberration = centered * radius * 0.0032;
    vec3 color;
    color.r = texture2D(tDiffuse, vUv + aberration).r;
    color.g = texture2D(tDiffuse, vUv).g;
    color.b = texture2D(tDiffuse, vUv - aberration).b;

    vec3 bloom = texture2D(tBloom, vUv).rgb;
    color += bloom * uBloomStrength;
    color *= uExposure;
    color = ACESFilm(color);

    // Warm highlights, cool green shadows, and a little editorial contrast.
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color += vec3(-0.012, 0.006, 0.008) * (1.0 - smoothstep(0.0, 0.42, luma));
    color += vec3(0.020, 0.006, -0.012) * smoothstep(0.5, 1.0, luma);
    color = mix(vec3(luma), color, 1.065);
    color = clamp(color, 0.0, 1.0);

    float vignette = smoothstep(0.85, 0.24, radius);
    color *= mix(0.76, 1.0, vignette);

    float grain = hash(gl_FragCoord.xy + floor(uTime * 24.0) * 17.13) - 0.5;
    color += grain * 0.014;

    color = linearToSRGB(color);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export class PostPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);

    this.sceneRT = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      samples: 4,
    });
    this.sceneRT.texture.name = 'HDR scene';

    this.brightRT = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.blurRT = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });

    this.brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 1.0 },
        uKnee: { value: .45 },
      },
      vertexShader: VERTEX,
      fragmentShader: BRIGHT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDirection: { value: new THREE.Vector2(1, 0) },
      },
      vertexShader: VERTEX,
      fragmentShader: BLUR_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tBloom: { value: null },
        uBloomStrength: { value: .42 },
        uExposure: { value: 1.02 },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });

    this.resize();
  }

  resize() {
    const drawing = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const width = Math.max(1, Math.floor(drawing.x));
    const height = Math.max(1, Math.floor(drawing.y));
    this.sceneRT.setSize(width, height);
    const bw = Math.max(1, Math.floor(width / 4));
    const bh = Math.max(1, Math.floor(height / 4));
    this.brightRT.setSize(bw, bh);
    this.blurRT.setSize(bw, bh);
    this.compositeMat.uniforms.uResolution.value.set(width, height);
  }

  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
  }

  render(scene, camera, time) {
    const renderer = this.renderer;
    renderer.setRenderTarget(this.sceneRT);
    renderer.clear();
    renderer.render(scene, camera);

    this.brightMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this.pass(this.brightMat, this.brightRT);

    this.blurMat.uniforms.tDiffuse.value = this.brightRT.texture;
    this.blurMat.uniforms.uDirection.value.set(1.0 / (this.brightRT.width || 1), 0);
    this.pass(this.blurMat, this.blurRT);

    this.blurMat.uniforms.tDiffuse.value = this.blurRT.texture;
    this.blurMat.uniforms.uDirection.value.set(0, 1.0 / (this.blurRT.height || 1));
    this.pass(this.blurMat, this.brightRT);

    this.compositeMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this.compositeMat.uniforms.tBloom.value = this.brightRT.texture;
    this.compositeMat.uniforms.uTime.value = time;
    this.blurMat.uniforms.uDirection.value.set(0, 0);
    this.pass(this.compositeMat, null);
  }
}
