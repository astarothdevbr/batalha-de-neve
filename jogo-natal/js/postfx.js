/* Pós-processamento WebGL sobre o canvas 2D: bloom nas luzes, vinheta, grão e leve gradação.
   Usa o canvas do jogo como textura; se WebGL não existir, o jogo segue sem efeito. */
(() => {
  'use strict';
  const src = document.getElementById('canvas');
  if (!src || !src.parentNode) return;

  const glc = document.createElement('canvas');
  glc.id = 'fxcanvas';
  glc.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;';
  src.parentNode.insertBefore(glc, src.nextSibling);

  const gl = glc.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) { glc.remove(); return; }
  glc.addEventListener('webglcontextlost', e => { e.preventDefault(); glc.remove(); window.PostFX = null; });

  const VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*0.5+0.5;gl_Position=vec4(p,0.,1.);}';
  const FS_BRIGHT = 'precision mediump float;varying vec2 v;uniform sampler2D t;void main(){vec3 c=texture2D(t,v).rgb;float l=dot(c,vec3(.2126,.7152,.0722));float k=smoothstep(.52,.88,l);gl_FragColor=vec4(c*k,1.);}';
  const FS_BLUR = 'precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec2 d;void main(){vec3 s=texture2D(t,v).rgb*0.227027; s+=texture2D(t,v+d*1.3846).rgb*0.316216; s+=texture2D(t,v-d*1.3846).rgb*0.316216; s+=texture2D(t,v+d*3.2308).rgb*0.070270; s+=texture2D(t,v-d*3.2308).rgb*0.070270; gl_FragColor=vec4(s,1.);}';
  const FS_FINAL = 'precision mediump float;varying vec2 v;uniform sampler2D t;uniform sampler2D b;uniform vec2 res;uniform float tm;void main(){vec3 c=texture2D(t,v).rgb;vec3 bl=texture2D(b,v).rgb; c+=bl*0.90; float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10); c=(c-0.5)*1.05+0.5; vec2 q=v-0.5; float vg=smoothstep(0.92,0.30,length(q*vec2(1.02,1.22))); c*=mix(0.60,1.0,vg); float g=fract(sin(dot(gl_FragCoord.xy+tm*17.0,vec2(12.9898,78.233)))*43758.5453); c+=(g-0.5)*0.026; gl_FragColor=vec4(clamp(c,0.0,1.0),1.);}';

  function sh(type, code) {
    const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.log('PostFX shader', gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  function prog(fs) {
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.log('PostFX link', gl.getProgramInfoLog(p)); return null; }
    gl.useProgram(p);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    return p;
  }
  const pBright = prog(FS_BRIGHT), pBlur = prog(FS_BLUR), pFinal = prog(FS_FINAL);
  if (!pBright || !pBlur || !pFinal) { glc.remove(); return; }

  let sceneTex, texA, texB, fboA, fboB, wq, hq, ok = false;
  function mkTex() {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function setUp() {
    glc.width = src.width; glc.height = src.height;
    wq = Math.max(2, src.width >> 2); hq = Math.max(2, src.height >> 2);
    sceneTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    texA = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, wq, hq, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    texB = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, wq, hq, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    fboA = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboA); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texA, 0);
    fboB = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texB, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    ok = true;
  }

  function bindTex(unit, tex, loc) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(loc, unit);
  }
  let t0 = 0;
  function render() {
    if (!ok || glc.width !== src.width || glc.height !== src.height) setUp();
    if (gl.isContextLost && gl.isContextLost()) return;
    t0 += 0.016;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);

    gl.useProgram(pBright);
    gl.viewport(0, 0, wq, hq);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
    bindTex(0, sceneTex, gl.getUniformLocation(pBright, 't'));
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.useProgram(pBlur);
    const uD = gl.getUniformLocation(pBlur, 'd'), uT = gl.getUniformLocation(pBlur, 't');
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboB);
    gl.uniform2f(uD, 1 / wq, 0); bindTex(0, texA, uT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
    gl.uniform2f(uD, 0, 1 / hq); bindTex(0, texB, uT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.useProgram(pFinal);
    gl.viewport(0, 0, glc.width, glc.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    bindTex(0, sceneTex, gl.getUniformLocation(pFinal, 't'));
    bindTex(1, texA, gl.getUniformLocation(pFinal, 'b'));
    gl.uniform2f(gl.getUniformLocation(pFinal, 'res'), glc.width, glc.height);
    gl.uniform1f(gl.getUniformLocation(pFinal, 'tm'), t0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  window.PostFX = { render };
})();
