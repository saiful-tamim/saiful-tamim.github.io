/* Hero animation: a hemispherical bubble attached beneath the wall (the nav bar).
   Shape: r = 1 + A cos(wt) (2,0) + B sin(wt) (3,1). Above the threshold B > 0 and the
   bubble travels at a speed proportional to A*B. Schematic, not a flow simulation. */
(() => {
  // ---- settings you may want to edit ----
  const THRESHOLD = 0.45;   // slider value at which galloping starts
  const OMEGA = 7.5;        // oscillation rate, rad/s
  const SPEED = 11;          // travel speed factor

  const canvas = document.getElementById('bubble');
  if (!canvas) return;
  const hero = canvas.closest('.hero');
  const drive = document.getElementById('drive');
  const state = document.getElementById('drive-state');
  const toggle = document.getElementById('bubble-toggle');
  const gl = canvas.getContext('webgl', { antialias: false });
  if (!gl) { hero.classList.add('no-gl'); return; }

  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `
precision highp float;
uniform vec2 res; uniform float R, X, A, B;
vec3 light(vec2 s){                       // laboratory backlight, s = screen position 0..1
  float t = clamp(.62*s.x + .55*(1.-s.y) - .08, 0., 1.);
  vec3 c = mix(vec3(.36,.63,.76), vec3(.62,.75,.83), smoothstep(0.,.5,t));
  return mix(c, vec3(.91,.73,.73), smoothstep(.42,1.,t));
}
float sdf(vec3 p){
  float r = max(length(p), 1e-3), c = -p.y/r;
  float s = 1. + A*.5*(3.*c*c-1.) + B*(p.x/r)*.5*(5.*c*c-1.);
  return (r - s)*.75;
}
vec3 normal(vec3 p){
  vec2 e = vec2(.004,0.);
  return normalize(vec3(sdf(p+e.xyy)-sdf(p-e.xyy), sdf(p+e.yxy)-sdf(p-e.yxy), sdf(p+e.yyx)-sdf(p-e.yyx)));
}
vec3 env(vec3 p, vec3 d){                 // where the outgoing ray meets the backlight
  // beyond the backlight: a dark chamber with two soft light strips
  float el = d.y, az = d.x;
  vec3 room = vec3(.05,.08,.11);
  room += vec3(.80,.84,.88)*smoothstep(.10,.0,abs(el+.52+.10*az))*.85;
  room += vec3(.86,.74,.76)*smoothstep(.16,.0,abs(el-.60))*.55;
  room += vec3(.45,.55,.62)*smoothstep(.55,1.,abs(az))*.55;
  if(d.z > -.05) return room;
  vec2 k = d.xy/-d.z;
  vec2 q = p.xy + k*1.6;
  vec2 s = vec2((q.x*R + X)/res.x, 1. + q.y*R/res.y);
  float dark = smoothstep(.38, 1.05, length(k*vec2(.8,1.)));
  return mix(light(s), room, dark);
}
void main(){
  vec2 f = gl_FragCoord.xy;
  vec3 col = light(f/res);
  vec3 p = vec3((f.x-X)/R, (f.y-res.y)/R, 1.9), d = vec3(0.,0.,-1.);
  if(dot(p.xy,p.xy) < 2.6){
    float h = 1.; bool hit = false;
    for(int i=0;i<56;i++){ h = sdf(p); if(h<.002){hit=true;break;} p += d*h; if(p.z<-1.9) break; }
    if(hit){
      vec3 n = normal(p);
      vec3 refl = reflect(d,n);
      vec3 t = refract(d,n,1.333);
      vec3 rc = env(p,refl);
      if(dot(t,t) < .01) col = rc;        // total internal reflection: the dark rim
      else {
        float F = .02 + .98*pow(1.-max(dot(-d,n),0.),4.);
        vec3 q = p + t*.03; float k; bool wall=false;
        for(int i=0;i<40;i++){ k = -sdf(q); if(k<.002) break; q += t*max(k,.006); if(q.y>0.){wall=true;break;} }
        vec3 m;
        if(wall){ m = mix(vec3(.93,.90,.91), vec3(.16,.22,.28), smoothstep(-.9,.9,q.z)); }
        else {
          vec3 n2 = -normal(q);
          m = env(q, refract(t,n2,.75));
          vec3 b = reflect(t,n2);         // faint second reflection off the back face
          m = m*.9 + env(q, vec3(b.xy,-abs(b.z)))*.16;
        }
        col = mix(m, rc, clamp(F,0.,1.));
      }
      float g = pow(max(dot(refl, normalize(vec3(-.35,-.25,.9))),0.), 90.);
      col += g*.75;
    }
  }
  gl_FragColor = vec4(col,1.);
}`;
  const shader = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  try {
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
  } catch (e) { console.error(e); hero.classList.add('no-gl'); return; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(prog, 0, 'a');
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
  const u = {}; for (const n of ['res','R','X','A','B']) u[n] = gl.getUniformLocation(prog, n);

  let w = 0, h = 0, R = 0, x = null, phase = 0.9, asym = null, last = 0, raf = 0;
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, visible = true;

  const target = () => {
    const over = Math.max(0, (+drive.value - THRESHOLD) / (1 - THRESHOLD));
    return 0.27 * Math.sqrt(over);          // amplitude grows as the square root past onset
  };
  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 1.5);
    const old = w;
    w = canvas.width = Math.round(r.width * dpr); h = canvas.height = Math.round(r.height * dpr);
    R = Math.min(r.height * 0.36, r.width * 0.27) * dpr;
    x = x === null ? w * (playing ? 0.4 : 0.66) : x * w / old;
    gl.viewport(0, 0, w, h); draw();
  }
  function draw() {
    const A = 0.04 + 0.13 * +drive.value;
    gl.uniform2f(u.res, w, h); gl.uniform1f(u.R, R); gl.uniform1f(u.X, x);
    gl.uniform1f(u.A, A * Math.cos(phase)); gl.uniform1f(u.B, asym * Math.sin(phase));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    phase += OMEGA * dt;
    asym += (target() - asym) * Math.min(1, dt * 2.2);
    const A = 0.04 + 0.13 * +drive.value;
    x += SPEED * A * asym * R * dt * (1 + 0.5 * Math.sin(2 * phase));
    if (x > w + 1.5 * R) x = -1.5 * R;
    if (target() === 0) {                   // at rest: bring it back into view if it was leaving
      const near = Math.min(w - 1.3 * R, Math.max(1.3 * R, x));
      x += (near - x) * Math.min(1, dt * 1.5);
    }
    draw(); raf = requestAnimationFrame(frame);
  }
  function run() {
    cancelAnimationFrame(raf);
    toggle.textContent = playing ? 'Pause' : 'Play';
    if (playing && visible) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function label() {
    state.textContent = +drive.value > THRESHOLD
      ? 'Above threshold: the shape becomes asymmetric and the bubble gallops along the wall.'
      : 'Below threshold: the bubble oscillates symmetrically and stays in place.';
    if (!playing) { asym = target(); draw(); }
  }
  asym = target();
  drive.addEventListener('input', label);
  toggle.addEventListener('click', () => { playing = !playing; run(); });
  const seen = new IntersectionObserver(e => { visible = e[0].isIntersecting; run(); });
  seen.observe(canvas);
  const size = new ResizeObserver(resize); size.observe(canvas);
  resize(); label(); run();
})();
