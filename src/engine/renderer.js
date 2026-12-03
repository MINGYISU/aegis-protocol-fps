import { mat4Identity, mat4Multiply, mat4Perspective } from './math.js';

const LIT_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uModel;
uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec2 vUv;

void main() {
  vec4 worldPos = uModel * vec4(aPosition, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = mat3(uModel) * aNormal;
  vUv = aUv;
  gl_Position = uViewProj * worldPos;
}
`;

const LIT_FRAG = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec2 vUv;

uniform sampler2D uTex;
uniform vec3 uColor;
uniform vec3 uEmissive;
uniform vec3 uFlashColor;
uniform float uFlashAmount;
uniform float uRoughness;
uniform float uAlpha;
uniform float uRimStrength;
uniform vec3 uRimColor;
uniform vec3 uCameraPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform int uUseFog;

uniform int uNumLights;
uniform vec3 uLightPos[8];
uniform vec3 uLightColor[8];
uniform float uLightRadius[8];

out vec4 fragColor;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);

  vec4 texel = texture(uTex, vUv);
  vec3 albedo = texel.rgb * uColor;
  float alpha = texel.a * uAlpha;
  if (alpha < 0.02) discard;

  // Hemisphere ambient (cool sky + warm foundry bounce)
  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.08, 0.09, 0.13), vec3(0.24, 0.30, 0.42), hemi) * albedo;

  // Key directional light + subtle rim directional fill
  vec3 keyDir = normalize(vec3(0.48, 0.78, 0.40));
  vec3 keyColor = vec3(1.05, 1.02, 0.98);
  float ndl = max(dot(N, keyDir), 0.0);
  vec3 H = normalize(keyDir + V);
  float specPow = mix(96.0, 12.0, clamp(uRoughness, 0.05, 1.0));
  float spec = pow(max(dot(N, H), 0.0), specPow) * (1.0 - uRoughness * 0.75) * 0.45;
  vec3 lighting = ambient + (albedo * ndl + vec3(spec)) * keyColor;

  // Secondary cool fill
  vec3 fillDir = normalize(vec3(-0.6, 0.35, -0.55));
  float ndlFill = max(dot(N, fillDir), 0.0);
  lighting += albedo * ndlFill * vec3(0.22, 0.34, 0.48);

  // Dynamic point lights (muzzle flash, explosions, reactor, pickups)
  for (int i = 0; i < 8; i++) {
    if (i >= uNumLights) break;
    vec3 Lvec = uLightPos[i] - vWorldPos;
    float dist = length(Lvec);
    float rad = uLightRadius[i];
    if (dist < rad) {
      vec3 L = Lvec / max(dist, 0.001);
      float att = pow(1.0 - dist / rad, 1.6);
      float diff = max(dot(N, L), 0.0);
      vec3 LH = normalize(L + V);
      float pSpec = pow(max(dot(N, LH), 0.0), 32.0) * 0.25;
      lighting += (albedo * diff + vec3(pSpec)) * uLightColor[i] * att;
    }
  }

  // Rim highlight for silhouette clarity on enemies/pickups
  if (uRimStrength > 0.001) {
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);
    lighting += uRimColor * fresnel * uRimStrength;
  }

  vec3 finalColor = lighting + uEmissive;
  finalColor = mix(finalColor, uFlashColor, uFlashAmount);

  if (uUseFog == 1) {
    float camDist = length(uCameraPos - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 1.45));
    finalColor = mix(finalColor, uFogColor, clamp(fogFactor, 0.0, 1.0));
  }

  // Subtle tone-map compression
  finalColor = finalColor / (finalColor + vec3(0.65));
  finalColor = pow(finalColor, vec3(1.0 / 1.12));

  fragColor = vec4(finalColor, alpha);
}
`;

const UNLIT_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
uniform mat4 uModel;
uniform mat4 uViewProj;

void main() {
  gl_Position = uViewProj * uModel * vec4(aPosition, 1.0);
}
`;

const UNLIT_FRAG = `#version 300 es
precision highp float;

uniform vec4 uColor;
out vec4 fragColor;

void main() {
  fragColor = uColor;
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

export class WebGLRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is required to run Aegis Protocol.');
    }
    this.gl = gl;

    this.litProg = createProgram(gl, LIT_VERT, LIT_FRAG);
    this.unlitProg = createProgram(gl, UNLIT_VERT, UNLIT_FRAG);

    this.litLocs = this._getUniforms(this.litProg, [
      'uModel', 'uViewProj', 'uTex', 'uColor', 'uEmissive',
      'uFlashColor', 'uFlashAmount', 'uRoughness', 'uAlpha',
      'uRimStrength', 'uRimColor', 'uCameraPos', 'uFogColor', 'uFogDensity', 'uUseFog',
      'uNumLights',
      ...Array.from({ length: 8 }, (_, i) => `uLightPos[${i}]`),
      ...Array.from({ length: 8 }, (_, i) => `uLightColor[${i}]`),
      ...Array.from({ length: 8 }, (_, i) => `uLightRadius[${i}]`),
    ]);

    this.unlitLocs = this._getUniforms(this.unlitProg, ['uModel', 'uViewProj', 'uColor']);

    this.proj = mat4Identity();
    this.viewProj = mat4Identity();
    this.vmProj = mat4Identity();

    this.fogColor = [0.045, 0.062, 0.095];
    this.fogDensity = 0.0175;

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(this.fogColor[0], this.fogColor[1], this.fogColor[2], 1.0);
  }

  _getUniforms(prog, names) {
    const out = {};
    for (const n of names) out[n] = this.gl.getUniformLocation(prog, n);
    return out;
  }

  resize(width, height, dpr = Math.min(window.devicePixelRatio || 1, 2)) {
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    this.aspect = w / h;
  }

  createMesh(geom) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const vboPos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vboPos);
    gl.bufferData(gl.ARRAY_BUFFER, geom.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const vboNorm = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vboNorm);
    gl.bufferData(gl.ARRAY_BUFFER, geom.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const vboUv = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vboUv);
    gl.bufferData(gl.ARRAY_BUFFER, geom.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, count: geom.indices.length };
  }

  createTexture(canvasSource, repeat = true) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasSource);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  beginFrame(viewMatrix, cameraPos, fovDeg, lights = []) {
    const gl = this.gl;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    mat4Perspective((fovDeg * Math.PI) / 180, this.aspect || 16 / 9, 0.08, 160, this.proj);
    mat4Multiply(this.proj, viewMatrix, this.viewProj);

    gl.useProgram(this.litProg);
    const L = this.litLocs;
    gl.uniformMatrix4fv(L.uViewProj, false, this.viewProj);
    gl.uniform3f(L.uCameraPos, cameraPos.x, cameraPos.y, cameraPos.z);
    gl.uniform3fv(L.uFogColor, this.fogColor);
    gl.uniform1f(L.uFogDensity, this.fogDensity);
    gl.uniform1i(L.uUseFog, 1);
    gl.uniform1i(L.uTex, 0);

    const nLights = Math.min(8, lights.length);
    gl.uniform1i(L.uNumLights, nLights);
    for (let i = 0; i < nLights; i++) {
      const lt = lights[i];
      gl.uniform3f(L[`uLightPos[${i}]`], lt.x, lt.y, lt.z);
      gl.uniform3f(L[`uLightColor[${i}]`], lt.r, lt.g, lt.b);
      gl.uniform1f(L[`uLightRadius[${i}]`], lt.radius);
    }
  }

  drawLit(mesh, modelMatrix, opts) {
    const gl = this.gl;
    const L = this.litLocs;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, opts.texture);

    gl.uniformMatrix4fv(L.uModel, false, modelMatrix);
    const c = opts.color || [1, 1, 1];
    const e = opts.emissive || [0, 0, 0];
    const fc = opts.flashColor || [1, 1, 1];
    const rc = opts.rimColor || [0.2, 0.8, 1.0];

    gl.uniform3f(L.uColor, c[0], c[1], c[2]);
    gl.uniform3f(L.uEmissive, e[0], e[1], e[2]);
    gl.uniform3f(L.uFlashColor, fc[0], fc[1], fc[2]);
    gl.uniform1f(L.uFlashAmount, opts.flashAmount || 0);
    gl.uniform1f(L.uRoughness, opts.roughness ?? 0.55);
    gl.uniform1f(L.uAlpha, opts.alpha ?? 1.0);
    gl.uniform1f(L.uRimStrength, opts.rimStrength || 0);
    gl.uniform3f(L.uRimColor, rc[0], rc[1], rc[2]);

    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  beginTransparentPass() {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.litProg);
  }

  beginAdditiveUnlitPass() {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(this.unlitProg);
    gl.uniformMatrix4fv(this.unlitLocs.uViewProj, false, this.viewProj);
  }

  drawUnlit(mesh, modelMatrix, colorRGBA) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.unlitLocs.uModel, false, modelMatrix);
    gl.uniform4f(this.unlitLocs.uColor, colorRGBA[0], colorRGBA[1], colorRGBA[2], colorRGBA[3]);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  beginViewmodelPass(fovDeg = 60) {
    const gl = this.gl;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);

    mat4Perspective((fovDeg * Math.PI) / 180, this.aspect || 16 / 9, 0.02, 10, this.vmProj);
    gl.useProgram(this.litProg);
    const L = this.litLocs;
    gl.uniformMatrix4fv(L.uViewProj, false, this.vmProj);
    gl.uniform3f(L.uCameraPos, 0, 0, 0);
    gl.uniform1i(L.uUseFog, 0);
  }

  endFrame() {
    const gl = this.gl;
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
