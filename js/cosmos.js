/*
 * cosmos.js — cena 3D do fundo (planeta com anéis, lua, planeta distante,
 * estrelas, nebulosa e meteoros) feita com Three.js.
 *
 * Por que um <script> clássico com import() dinâmico?
 * Módulos ES carregados de arquivos locais (file://) são bloqueados pelo
 * navegador. Com import() apontando para a CDN, o site funciona tanto
 * abrindo o index.html direto no computador quanto no GitHub Pages.
 * Se o WebGL ou a CDN falharem, a página mostra um fundo em CSS (classe .no-webgl).
 */
(function () {
  'use strict';

  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
  var root = document.documentElement;
  var canvas = document.getElementById('cosmos');
  if (!canvas) return;

  function fallback() { root.classList.add('no-webgl'); }

  function hasWebGL() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }
  if (!hasWebGL()) { fallback(); return; }

  import(THREE_URL).then(function (THREE) {
    try { init(THREE); } catch (err) { console.error(err); fallback(); }
  }).catch(function (err) { console.warn('Three.js indisponível:', err); fallback(); });

  /* ---------------------------------------------------------------- GLSL */

  var NOISE = [
    'float hash(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}',
    'float noise(vec3 x){vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);',
    ' return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),',
    '            mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}',
    'float fbm(vec3 p){float v=0.0,a=0.5;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=0.5;}return v;}'
  ].join('\n');

  // Densidade dos anéis em função da posição radial t (0 = borda interna, 1 = externa).
  var RING_DENSITY = [
    'float ringDensity(float t){',
    '  float d=0.72+0.16*sin(t*38.0)+0.10*sin(t*97.0+1.3)+0.05*sin(t*171.0+0.4);',
    '  d*=smoothstep(0.0,0.05,t)*smoothstep(1.0,0.93,t);',
    '  d*=1.0-0.92*(smoothstep(0.585,0.6,t)-smoothstep(0.645,0.66,t));', // divisão de Cassini
    '  d*=mix(0.35,1.0,smoothstep(0.05,0.32,t));',                         // anel interno mais tênue
    '  return clamp(d,0.0,1.0);}'
  ].join('\n');

  var VERT_COMMON = [
    'varying vec3 vObj; varying vec3 vWN; varying vec3 vWP;',
    'void main(){',
    '  vObj=position;',
    '  vec4 wp=modelMatrix*vec4(position,1.0);',
    '  vWP=wp.xyz;',
    '  vWN=normalize(mat3(modelMatrix)*normal);',
    '  gl_Position=projectionMatrix*viewMatrix*wp;',
    '}'
  ].join('\n');

  var PLANET_FRAG = [
    'uniform float uTime; uniform vec3 uSun; uniform vec3 uCenter; uniform vec3 uRingN;',
    'uniform float uRingIn; uniform float uRingOut;',
    'varying vec3 vObj; varying vec3 vWN; varying vec3 vWP;',
    NOISE, RING_DENSITY,
    'void main(){',
    '  vec3 n=normalize(vWN); vec3 p=normalize(vObj); float lat=p.y;',
    '  float w=fbm(p*vec3(2.4,8.5,2.4)+vec3(uTime*0.015,0.0,0.0));',
    '  float w2=fbm(p*vec3(7.0,26.0,7.0)-vec3(uTime*0.025,0.0,0.0));',
    '  float b=lat*6.5+(w-0.5)*1.5+(w2-0.5)*0.4;',
    '  float bands=sin(b*3.14159)*0.5+0.5;',
    '  float fine=sin(lat*52.0+w*7.0)*0.5+0.5;',
    '  vec3 cream=vec3(0.95,0.84,0.67); vec3 rust=vec3(0.74,0.47,0.29);',
    '  vec3 umber=vec3(0.42,0.28,0.21); vec3 sand=vec3(0.88,0.72,0.52);',
    '  vec3 col=mix(rust,cream,smoothstep(0.15,0.85,bands));',
    '  col=mix(col,umber,smoothstep(0.7,1.0,1.0-bands)*0.55);',
    '  col=mix(col,sand,fine*0.22);',
    '  col=mix(col,vec3(0.42,0.46,0.55),smoothstep(0.62,0.97,abs(lat)));',     // polos azulados
    '  vec3 sp=normalize(vec3(0.62,-0.34,0.70));',                              // grande tempestade
    '  float d=length((p-sp)*vec3(1.0,2.3,1.0))+(w2-0.5)*0.06;',
    '  float storm=smoothstep(0.16,0.0,d); float halo=smoothstep(0.24,0.16,d)-storm;',
    '  col=mix(col,vec3(0.80,0.40,0.24),storm*0.85); col=mix(col,cream,max(halo,0.0)*0.5);',
    '  float ndl=dot(n,uSun);',
    '  float diff=smoothstep(-0.1,0.95,ndl);',
    '  float sh=1.0; float den=dot(uSun,uRingN);',                              // sombra dos anéis
    '  if(abs(den)>1e-4){float t=dot(uCenter-vWP,uRingN)/den;',
    '    if(t>0.0){vec3 h=vWP+uSun*t; float rr=(length(h-uCenter)-uRingIn)/(uRingOut-uRingIn);',
    '      if(rr>0.0&&rr<1.0) sh=1.0-ringDensity(rr)*0.72;}}',
    '  vec3 V=normalize(cameraPosition-vWP);',
    '  float fres=pow(1.0-max(dot(n,V),0.0),3.0);',
    '  vec3 lit=col*diff*sh*1.22;',
    '  float term=smoothstep(-0.22,0.0,ndl)*smoothstep(0.32,0.0,ndl);',
    '  lit+=vec3(0.95,0.45,0.22)*term*0.10;',
    '  lit+=vec3(0.55,0.74,1.0)*fres*smoothstep(-0.25,0.55,ndl)*0.6;',
    '  lit+=col*0.018;',
    '  gl_FragColor=vec4(lit,1.0);',
    '}'
  ].join('\n');

  var RING_FRAG = [
    'uniform vec3 uSun; uniform vec3 uCenter; uniform vec3 uRingN; uniform float uR;',
    'uniform float uRingIn; uniform float uRingOut;',
    'varying vec3 vObj; varying vec3 vWN; varying vec3 vWP;',
    RING_DENSITY,
    'void main(){',
    '  float t=(length(vWP-uCenter)-uRingIn)/(uRingOut-uRingIn);',
    '  float d=ringDensity(t); if(d<0.02) discard;',
    '  vec3 col=mix(vec3(0.70,0.62,0.54),vec3(1.0,0.92,0.80),sin(t*23.0)*0.5+0.5);',
    '  col=mix(col,vec3(0.80,0.70,0.60),smoothstep(0.7,1.0,t)*0.5);',
    '  vec3 oc=vWP-uCenter; float b=dot(oc,uSun); float c=dot(oc,oc)-uR*uR; float h=b*b-c;',
    '  float shadow=(b<0.0&&h>0.0)?smoothstep(0.0,0.12*uR*uR,h):0.0;',      // sombra do planeta
    '  float light=0.45+0.55*abs(dot(uRingN,uSun));',
    '  vec3 lit=col*light*(1.0-shadow*0.93);',
    '  gl_FragColor=vec4(lit*1.1,d*0.9);',
    '}'
  ].join('\n');

  var ATMO_FRAG = [
    'uniform vec3 uSun; uniform vec3 uColor; uniform float uPower; uniform float uStrength; uniform float uBack;',
    'varying vec3 vObj; varying vec3 vWN; varying vec3 vWP;',
    'void main(){',
    '  vec3 n=normalize(vWN); vec3 V=normalize(cameraPosition-vWP); float ndv=dot(n,V);',
    '  float f = uBack>0.5 ? pow(smoothstep(0.0,0.5,-ndv),2.0) : pow(1.0-abs(ndv),uPower);',
    '  float l=smoothstep(-0.4,0.6,dot(n,uSun));',
    '  gl_FragColor=vec4(uColor*f*l*uStrength,1.0);',
    '}'
  ].join('\n');

  // Corpo rochoso/gelado genérico: usado na lua e no planeta distante.
  var BODY_FRAG = [
    'uniform vec3 uSun; uniform vec3 uA; uniform vec3 uB; uniform vec3 uRim; uniform float uFreq; uniform float uBands;',
    'varying vec3 vObj; varying vec3 vWN; varying vec3 vWP;',
    NOISE,
    'void main(){',
    '  vec3 n=normalize(vWN); vec3 p=normalize(vObj);',
    '  float f=fbm(p*uFreq); float g=fbm(p*uFreq*3.7+3.0);',
    '  float m=smoothstep(0.35,0.65,f+sin(p.y*uBands)*0.08);',
    '  vec3 col=mix(uA,uB,m)*(0.85+0.3*g);',
    '  float ndl=dot(n,uSun); float diff=smoothstep(-0.05,0.9,ndl);',
    '  vec3 V=normalize(cameraPosition-vWP); float fres=pow(1.0-max(dot(n,V),0.0),2.5);',
    '  vec3 lit=col*diff+uRim*fres*smoothstep(-0.3,0.6,ndl)+col*0.015;',
    '  gl_FragColor=vec4(lit,1.0);',
    '}'
  ].join('\n');

  var STAR_VERT = [
    'attribute float aSize; attribute float aPhase; attribute vec3 aColor;',
    'uniform float uTime; uniform float uPR;',
    'varying vec3 vColor; varying float vTw;',
    'void main(){',
    '  vColor=aColor;',
    '  vTw=0.72+0.28*sin(uTime*(0.6+aPhase*1.7)+aPhase*40.0);',
    '  vec4 mv=modelViewMatrix*vec4(position,1.0);',
    '  gl_PointSize=aSize*uPR;',
    '  gl_Position=projectionMatrix*mv;',
    '}'
  ].join('\n');

  var STAR_FRAG = [
    'varying vec3 vColor; varying float vTw;',
    'void main(){',
    '  float d=length(gl_PointCoord-0.5);',
    '  float core=smoothstep(0.22,0.0,d); float glow=exp(-d*d*28.0)*0.55;',
    '  float a=(core+glow)*vTw; if(a<0.01) discard;',
    '  gl_FragColor=vec4(vColor*a,1.0);',
    '}'
  ].join('\n');

  var METEOR_FRAG = [
    'uniform float uAlpha; varying vec2 vUv;',
    'void main(){',
    '  float across=1.0-pow(abs(vUv.y-0.5)*2.0,1.4);',
    '  float tail=pow(vUv.x,2.6);',
    '  float head=smoothstep(0.9,1.0,vUv.x)*1.6;',
    '  float a=(tail+head)*across*uAlpha;',
    '  gl_FragColor=vec4(vec3(0.78,0.88,1.0)*a+vec3(1.0)*head*across*uAlpha*0.6,1.0);',
    '}'
  ].join('\n');

  /* ---------------------------------------------------------------- Cena */

  function init(THREE) {
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var coarse = window.matchMedia('(pointer: coarse)').matches;
    var small = Math.min(window.innerWidth, window.innerHeight) < 700;

    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x03040a, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(40, 1, 0.1, 3000);
    var CAM_Z = 14;
    camera.position.set(0, 0, reduceMotion ? CAM_Z : 22);

    var sun = new THREE.Vector3(-0.78, 0.36, 0.52).normalize();
    var clock = new THREE.Clock();

    /* Nebulosa: pintada uma vez num canvas 2D (barato no celular) */
    var neb = document.createElement('canvas');
    neb.width = 1024; neb.height = 512;
    var g = neb.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512);
    g.globalCompositeOperation = 'lighter';
    var palette = [[104, 78, 255], [58, 118, 255], [36, 186, 214], [168, 72, 220], [255, 150, 110]];
    var rnd = mulberry32(7);
    for (var i = 0; i < 46; i++) {
      var t = rnd();
      var x = t * 1024, y = 420 - t * 330 + (rnd() - 0.5) * 170;        // faixa diagonal
      var r = 60 + rnd() * 190;
      var c = palette[i % 5 === 4 && rnd() > 0.5 ? 4 : Math.floor(rnd() * 4)];
      var grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(' + c + ',' + (0.03 + rnd() * 0.1) + ')');
      grad.addColorStop(1, 'rgba(' + c + ',0)');
      g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    var nebTex = new THREE.CanvasTexture(neb);
    nebTex.colorSpace = THREE.SRGBColorSpace;
    var nebula = new THREE.Mesh(
      new THREE.PlaneGeometry(1500, 750),
      new THREE.MeshBasicMaterial({ map: nebTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 })
    );
    nebula.position.z = -520;
    scene.add(nebula);

    /* Estrelas: três camadas para dar profundidade (paralaxe) */
    var starGroup = new THREE.Group();
    scene.add(starGroup);
    var starMats = [];
    var layers = small ? [[1400, 1.1, 2.0], [500, 1.8, 3.2], [70, 3.2, 6.0]] : [[3200, 1.1, 2.2], [1100, 1.8, 3.4], [140, 3.2, 6.5]];
    layers.forEach(function (L, li) {
      var n = L[0], pos = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n), col = new Float32Array(n * 3);
      for (var k = 0; k < n; k++) {
        var u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        var rad = 260 + rnd() * 420 + li * 40;
        pos[k * 3] = s * Math.cos(th) * rad; pos[k * 3 + 1] = u * rad; pos[k * 3 + 2] = s * Math.sin(th) * rad - 60;
        size[k] = L[1] + rnd() * (L[2] - L[1]);
        ph[k] = rnd();
        var temp = rnd();
        var sc = temp < 0.18 ? [1.0, 0.85, 0.7] : temp < 0.55 ? [0.78, 0.86, 1.0] : [0.95, 0.96, 1.0];
        col.set(sc, k * 3);
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      var mat = new THREE.ShaderMaterial({
        vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
        uniforms: { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
      });
      starMats.push(mat);
      starGroup.add(new THREE.Points(geo, mat));
    });

    /* Planeta principal: grupo com inclinação axial + planeta girando + anéis */
    var R = 2.4, RING_IN = R * 1.32, RING_OUT = R * 2.3;
    var system = new THREE.Group();        // posição/escala na tela
    var tilt = new THREE.Group();          // inclinação do eixo
    tilt.rotation.set(0.36, 0, -0.42);
    system.add(tilt);
    scene.add(system);

    var shared = {
      uTime: { value: 0 }, uSun: { value: sun }, uCenter: { value: new THREE.Vector3() },
      uRingN: { value: new THREE.Vector3() }, uRingIn: { value: RING_IN }, uRingOut: { value: RING_OUT }, uR: { value: R }
    };

    var seg = small ? 96 : 160;
    var planet = new THREE.Mesh(
      new THREE.SphereGeometry(R, seg, seg * 0.75),
      new THREE.ShaderMaterial({ vertexShader: VERT_COMMON, fragmentShader: PLANET_FRAG, uniforms: shared })
    );
    tilt.add(planet);

    var ringGeo = new THREE.RingGeometry(RING_IN, RING_OUT, 256, 1);
    var ring = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({
      vertexShader: VERT_COMMON, fragmentShader: RING_FRAG, uniforms: shared,
      transparent: true, side: THREE.DoubleSide, depthWrite: false
    }));
    ring.rotation.x = -Math.PI / 2;
    tilt.add(ring);

    function atmo(scale, color, power, strength, back) {
      return new THREE.Mesh(
        new THREE.SphereGeometry(scale, 64, 48),
        new THREE.ShaderMaterial({
          vertexShader: VERT_COMMON, fragmentShader: ATMO_FRAG,
          uniforms: { uSun: { value: sun }, uColor: { value: new THREE.Color(color) }, uPower: { value: power }, uStrength: { value: strength }, uBack: { value: back ? 1 : 0 } },
          transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: back ? THREE.BackSide : THREE.FrontSide
        })
      );
    }
    tilt.add(atmo(R * 1.02, 0x9cc4ff, 4.0, 0.55, false));
    tilt.add(atmo(R * 1.12, 0x7f9cff, 1, 0.3, true));

    // Brilho difuso atrás do planeta (deixa o céu "brilhante")
    var glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 256;
    var gg = glowCanvas.getContext('2d');
    var rg = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(150,165,255,0.32)'); rg.addColorStop(0.35, 'rgba(110,110,255,0.09)'); rg.addColorStop(1, 'rgba(60,60,180,0)');
    gg.fillStyle = rg; gg.fillRect(0, 0, 256, 256);
    var glowTex = new THREE.CanvasTexture(glowCanvas);
    glowTex.colorSpace = THREE.SRGBColorSpace;
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.set(R * 7, R * 7, 1);
    glow.position.set(0, 0, -R * 1.5);
    system.add(glow);

    function body(radius, a, b, rim, freq, bands) {
      return new THREE.Mesh(
        new THREE.SphereGeometry(radius, 64, 48),
        new THREE.ShaderMaterial({
          vertexShader: VERT_COMMON, fragmentShader: BODY_FRAG,
          uniforms: {
            uSun: { value: sun }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) },
            uRim: { value: new THREE.Color(rim) }, uFreq: { value: freq }, uBands: { value: bands }
          }
        })
      );
    }

    // Lua em órbita levemente inclinada
    var moonOrbit = new THREE.Group();
    moonOrbit.rotation.set(0.12, 0, 0.05);
    tilt.add(moonOrbit);
    var moon = body(R * 0.17, 0x6d6a66, 0xb9b4ac, 0x9fb4d8, 5.0, 0.0);
    moon.position.set(R * 3.25, 0, 0);
    moonOrbit.add(moon);

    // Planeta gelado distante
    var ice = body(0.9, 0x2a4f9e, 0x9fd8ff, 0x7fc4ff, 3.4, 14.0);
    var iceAtmo = atmo(0.9 * 1.04, 0x7fc4ff, 3.0, 0.6, false);
    var iceGroup = new THREE.Group();
    iceGroup.add(ice); iceGroup.add(iceAtmo);
    scene.add(iceGroup);

    /* Meteoros: um pool reaproveitado (evita criar objetos o tempo todo) */
    var meteorGeo = new THREE.PlaneGeometry(1, 1).translate(-0.5, 0, 0);
    var meteorVert = 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
    var meteors = [];
    for (var m = 0; m < 16; m++) {
      var mm = new THREE.Mesh(meteorGeo, new THREE.ShaderMaterial({
        vertexShader: meteorVert, fragmentShader: METEOR_FRAG, uniforms: { uAlpha: { value: 0 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
      }));
      mm.visible = false;
      mm.userData = { v: new THREE.Vector3(), life: 0, max: 1, delay: 0 };
      scene.add(mm);
      meteors.push(mm);
    }

    function launch(from, dir, speed, delay) {
      for (var j = 0; j < meteors.length; j++) {
        var me = meteors[j];
        if (me.visible || me.userData.delay > 0) continue;
        me.position.copy(from);
        me.userData.v.copy(dir).normalize().multiplyScalar(speed);
        me.userData.life = 0;
        me.userData.max = 0.9 + Math.random() * 0.7;
        me.userData.delay = delay || 0;
        me.rotation.z = Math.atan2(dir.y, dir.x);
        var len = 1.8 + Math.random() * 2.4;
        me.scale.set(len, 0.035 + Math.random() * 0.03, 1);
        me.material.uniforms.uAlpha.value = 0;
        me.visible = !(delay > 0);     // com atraso, aparece só quando o atraso acaba
        return;
      }
    }

    var view = { w: 1, h: 1 };          // tamanho visível (em unidades 3D) no plano z = 0
    function randomMeteor() {
      var z = -2 - Math.random() * 14;
      var scale = (CAM_Z - z) / CAM_Z;
      var from = new THREE.Vector3((0.1 + Math.random() * 0.6) * view.w * scale, (0.35 + Math.random() * 0.3) * view.h * scale, z);
      var dir = new THREE.Vector3(-1, -0.42 - Math.random() * 0.3, 0);
      launch(from, dir, 9 + Math.random() * 6, 0);
    }

    var ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 4);
    function burst(clientX, clientY) {
      ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      var hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(plane, hit)) return;
      for (var b = 0; b < 5; b++) {
        var from = hit.clone().add(new THREE.Vector3(1.2 + Math.random() * 1.6, 0.6 + Math.random() * 1.2, -Math.random() * 2));
        var dir = new THREE.Vector3(-1, -0.5 + (Math.random() - 0.5) * 0.25, 0);
        launch(from, dir, 11 + Math.random() * 5, b * 0.09);
      }
    }

    /* Layout: posiciona o sistema conforme a proporção da tela */
    var base = { x: 0, y: 0, s: 1 };
    function layout() {
      var w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      view.h = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      view.w = view.h * camera.aspect;
      var portrait = camera.aspect < 0.9;
      if (portrait) {
        base.s = Math.min(0.85, (1.25 * view.w) / (2 * RING_OUT));
        base.x = view.w * 0.08;
        base.y = view.h * 0.2;
        iceGroup.position.set(-view.w * 1.05, view.h * 0.98, -26);
        iceGroup.scale.setScalar(0.8);
      } else {
        base.s = Math.min(0.92, (0.62 * view.w) / (2 * RING_OUT), (0.9 * view.h) / (2 * RING_OUT * 0.7));
        base.x = view.w * 0.23;
        base.y = view.h * 0.02;
        iceGroup.position.set(-view.w * 0.35, view.h * 0.95, -30);
        iceGroup.scale.setScalar(1);
      }
      system.scale.setScalar(base.s);
      starMats.forEach(function (sm) { sm.uniforms.uPR.value = renderer.getPixelRatio(); });
    }
    layout();
    window.addEventListener('resize', layout);

    /* Interação: paralaxe com mouse/toque, arrastar gira o planeta, clique lança meteoros */
    var pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    var spinVel = 0, drag = null;
    var hero = document.querySelector('[data-cosmos-hero]') || document.body;

    window.addEventListener('pointermove', function (e) {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
      if (drag && e.pointerId === drag.id) {
        spinVel += (e.clientX - drag.lastX) * 0.0016;
        drag.lastX = e.clientX;
      }
    }, { passive: true });

    hero.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || e.target.closest('a, button, input, summary, [data-no-cosmos]')) return;
      drag = { id: e.pointerId, lastX: e.clientX, x: e.clientX, y: e.clientY, t: performance.now() };
    });
    window.addEventListener('pointerup', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
      if (moved < 8 && performance.now() - drag.t < 450) burst(e.clientX, e.clientY);
      drag = null;
    });
    window.addEventListener('pointercancel', function () { drag = null; });

    /* Loop de animação */
    var start = performance.now();
    var nextMeteor = 1.5;
    var spin = 0;
    var tmpN = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

    function frame() {
      var dt = Math.min(clock.getDelta(), 0.05);
      var time = clock.elapsedTime;
      var scrollP = Math.min(window.scrollY / Math.max(window.innerHeight, 1), 3);

      // Entrada: a câmera se aproxima suavemente (o único movimento automático de destaque)
      var intro = reduceMotion ? 1 : Math.min((performance.now() - start) / 2600, 1);
      var ease = 1 - Math.pow(1 - intro, 3);

      var follow = reduceMotion ? 1 : 1 - Math.exp(-dt * 3.2);
      pointer.x += (pointer.tx - pointer.x) * follow;
      pointer.y += (pointer.ty - pointer.y) * follow;

      camera.position.x = pointer.x * 0.9;
      camera.position.y = -pointer.y * 0.55;
      camera.position.z = 22 + (CAM_Z - 22) * ease;
      camera.lookAt(0, 0, 0);

      // Ao rolar, o planeta sobe e se afasta; as estrelas giram de leve
      system.position.set(base.x, base.y + scrollP * view.h * 0.42, -scrollP * 5);
      starGroup.rotation.x = scrollP * 0.12 + pointer.y * 0.02;
      starGroup.rotation.y = pointer.x * 0.03;

      spinVel *= Math.exp(-dt * 1.8);
      spin += ((reduceMotion ? 0.01 : 0.045) + spinVel) * dt;
      planet.rotation.y = spin;
      ice.rotation.y = time * 0.03;
      moonOrbit.rotation.y = reduceMotion ? 1.1 : 1.1 + time * 0.09;
      moon.rotation.y = time * 0.05;

      // Uniforms em espaço de mundo para sombras planeta <-> anéis
      system.updateMatrixWorld(true);
      planet.getWorldPosition(shared.uCenter.value);
      tilt.getWorldQuaternion(tmpQ);
      shared.uRingN.value.copy(tmpN.set(0, 1, 0).applyQuaternion(tmpQ));
      var ws = system.scale.x;
      shared.uR.value = R * ws; shared.uRingIn.value = RING_IN * ws; shared.uRingOut.value = RING_OUT * ws;
      shared.uTime.value = time;
      for (var s = 0; s < starMats.length; s++) starMats[s].uniforms.uTime.value = time;

      // Meteoros
      if (!reduceMotion && !document.hidden) {
        nextMeteor -= dt;
        if (nextMeteor <= 0) { randomMeteor(); nextMeteor = 2.5 + Math.random() * 4.5; }
      }
      for (var j = 0; j < meteors.length; j++) {
        var me = meteors[j], u = me.userData;
        if (u.delay > 0) { u.delay -= dt; if (u.delay <= 0) { u.delay = 0; me.visible = true; } else continue; }
        if (!me.visible) continue;
        u.life += dt;
        me.position.addScaledVector(u.v, dt);
        var k = u.life / u.max;
        me.material.uniforms.uAlpha.value = Math.sin(Math.min(k, 1) * Math.PI);
        if (k >= 1) me.visible = false;
      }

      renderer.render(scene, camera);
    }

    renderer.setAnimationLoop(frame);
    root.classList.add('cosmos-ready');

    // Economiza bateria: pausa quando a aba não está visível
    document.addEventListener('visibilitychange', function () {
      renderer.setAnimationLoop(document.hidden ? null : frame);
      if (!document.hidden) clock.getDelta();
    });

    window.__cosmos = { burst: burst, renderer: renderer };
  }

  // Gerador pseudoaleatório com semente: a nebulosa sai igual em toda visita
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
})();
