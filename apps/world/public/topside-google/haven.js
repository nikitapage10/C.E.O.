/* global THREE, $, calm */
/* exported openHaven */
// Home, with the roof off. A stand-in flat for the demo, drawn in the same gold wire as the city.
function openHaven(back) {
  const el = document.createElement("div");
  el.id = "haven";
  el.innerHTML = `<canvas></canvas><header><h1>The Haven</h1><p>You came in off the street. Same place, seen from inside.</p></header><div class="acts"><button class="b p">Back to the street</button><a class="b" href="https://ceo.nikita.page/haven" target="_blank" rel="noopener">Open the real Haven</a></div>`;
  document.body.append(el);
  const cv = $("canvas", el),
    r = new THREE.WebGLRenderer({ canvas: cv, antialias: true }),
    s = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(34, 1, 0.5, 400),
    gold = 0xf0ca86;
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.setClearColor(0x07090f);
  s.add(new THREE.HemisphereLight(0x9fb4e8, 0x1a1512, 1.1));
  const sun = new THREE.DirectionalLight(0xffd9a0, 1.6);
  sun.position.set(-20, 40, 14);
  s.add(sun);
  const box = (x, z, w, d, y, h, c, edge = 0.5) => {
    const g = new THREE.BoxGeometry(w, h, d),
      m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: c }));
    m.position.set(x, y + h / 2, z);
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: gold, transparent: true, opacity: edge })));
    s.add(m);
    return m;
  };
  const lamp = (x, z, c, y = 2, bare) => {
    const l = new THREE.PointLight(c, 46, 13, 1.8);
    l.position.set(x, y, z);
    s.add(l);
    if (bare) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.5), new THREE.MeshBasicMaterial({ color: c }));
    m.position.set(x, y, z);
    s.add(m);
    box(x, z, 0.1, 0.1, 0, y - 0.35, 0x222222, 0);
  };
  box(0, 0, 26, 17, -0.4, 0.4, 0x3a2f27);
  // the floors below, with some windows lit
  const lit = [],
    dim = [];
  for (let f = 1; f < 8; f++) {
    const y = -0.4 - f * 3.2;
    box(0, 0, 26, 17, y, 2.9, 0x1a2134, 0.4);
    for (let i = 0; i < 9; i++) (Math.sin(f * 37 + i * 91) > 0.1 ? lit : dim).push([-11.6 + i * 2.9, y + 1.45, 8.56, 0]);
    for (let i = 0; i < 6; i++) (Math.sin(f * 53 + i * 71) > 0.2 ? lit : dim).push([13.06, y + 1.45, -7 + i * 2.8, 1]);
  }
  for (const [set, c] of [
    [lit, 0xffc877],
    [dim, 0x33415f],
  ]) {
    const w = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ color: c }), set.length),
      o = new THREE.Object3D();
    set.forEach(([x, y, z, side], i) => {
      o.position.set(x, y, z);
      o.rotation.y = side ? Math.PI / 2 : 0;
      o.updateMatrix();
      w.setMatrixAt(i, o.matrix);
    });
    s.add(w);
  }
  const grid = new THREE.GridHelper(260, 40, 0x6b5a38, 0x232b40);
  grid.position.y = -26;
  s.add(grid);
  for (const w of [
    [0, -8.4, 26, 0.3],
    [-12.9, 0, 0.3, 17],
    [12.9, 0, 0.3, 17],
    [-1, -4.6, 0.25, 7.4],
    [6, 1, 13.6, 0.25],
    [-8.5, 1, 8.6, 0.25],
    [4.6, 5.4, 0.25, 6],
  ])
    box(w[0], w[1], w[2], w[3], 0, 2.4, 0x232a3b, 0.75);
  box(-7, -7.6, 10, 1.2, 0, 1.1, 0x2d3547);
  box(-6.5, -3.6, 5, 1.7, 0, 1.1, 0xd9cdb8);
  box(-9.5, 5.4, 1.6, 4.4, 0, 0.9, 0x4a5570);
  box(-6.4, 5.4, 2, 2, 0, 0.5, 0x6b5a45);
  box(6, -5.6, 4, 4, 0, 0.7, 0xb9c3da);
  box(10.8, -4.6, 1.6, 2.6, 0, 2, 0x343d54);
  box(9.4, 6, 4.4, 1.4, 0, 1, 0x2f3850);
  box(1.6, 7.4, 4, 1, 0, 2.1, 0x3b3340);
  // the smaller things
  for (const x of [-8, -6.5, -5]) box(x, -2, 0.7, 0.7, 0, 0.8, 0x1c2231, 0.4);
  box(-6.4, 5.4, 6.4, 5, 0, 0.05, 0x7a4a38, 0.2);
  box(-7.4, 7.7, 4.6, 1.3, 0, 0.9, 0x4a5570);
  box(-10.5, 5.4, 0.5, 4.4, 0.9, 0.7, 0x56627f, 0.3);
  box(-2.2, 5.6, 0.8, 3.6, 0, 0.6, 0x2a2f3f);
  const glow = (x, z, w, d, y, h, c) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c }));
    m.position.set(x, y + h / 2, z);
    s.add(m);
  };
  glow(-2.2, 5.6, 0.12, 3, 0.8, 1.5, 0x5f7fd0);
  glow(8.6, 6.3, 1.9, 0.1, 1.1, 0.9, 0x7fa8ff);
  glow(10.7, 6.3, 1.7, 0.1, 1.1, 0.9, 0xf0ca86);
  glow(-6.5, -3.6, 4.6, 1.3, -0.02, 0.06, 0x7dffb0);
  box(9.4, 4.4, 1, 1, 0, 1, 0x39435c);
  for (const x of [5, 7]) box(x, -7, 1.5, 0.8, 0.7, 0.35, 0xe9edf6, 0.3);
  box(6, -4.7, 4.05, 2.2, 0.68, 0.12, 0x7d6bb0, 0.2);
  for (const [x, z] of [
    [-11.8, -0.4],
    [2.2, 3.2],
  ]) {
    box(x, z, 0.8, 0.8, 0, 0.7, 0x6e5a44, 0.3);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.6, 4), new THREE.MeshLambertMaterial({ color: 0x4f9a5f }));
      m.position.set(x + Math.cos(i) * 0.35, 1.4, z + Math.sin(i) * 0.35);
      m.rotation.set(Math.sin(i) * 0.5, i, -Math.cos(i) * 0.5);
      s.add(m);
    }
  }
  lamp(-6.5, -3.6, 0x7dffb0, 0.6, 1);
  lamp(-10.5, 3, 0xffc070);
  lamp(3, -6.5, 0xffc070);
  lamp(8, 4, 0x7fa8ff, 2, 1);
  const N = 1600,
    P = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) P.set([(Math.random() - 0.5) * 46, -20 + Math.random() * 36, (Math.random() - 0.5) * 36], i * 3);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(P, 3));
  const dust = new THREE.Points(
    pg,
    new THREE.PointsMaterial({ color: gold, size: 0.13, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  s.add(dust);
  const tags = [
    ["Kitchen", "Chicken tonight", -7, -7.6],
    ["Living room", "Two lamps on", -8, 8],
    ["Bedroom", "Quiet", 9.6, -7],
    ["Studio", "Nothing rendering", 9, 5],
    ["Closet", "Warm coat, by the door", 1, 6],
  ].map(([n, t, x, z]) => {
    const e = document.createElement("div");
    e.className = "rm";
    e.innerHTML = `${n}<small>${t}</small>`;
    el.append(e);
    return { e, v: new THREE.Vector3(x, 2.6, z) };
  });
  let yaw = 0.62,
    want = 0.62,
    drag = null,
    t0 = performance.now(),
    live = true;
  cv.onpointerdown = (e) => {
    drag = e.clientX;
    cv.setPointerCapture(e.pointerId);
  };
  cv.onpointermove = (e) => {
    if (drag === null) return;
    want -= (e.clientX - drag) * 0.006;
    drag = e.clientX;
  };
  cv.onpointerup = cv.onpointercancel = () => (drag = null);
  const v = new THREE.Vector3();
  function tick(n) {
    if (!live) return;
    const w = innerWidth,
      h = innerHeight,
      k = calm ? 1 : Math.min(1, (n - t0) / 1600),
      z = 1 - Math.pow(1 - k, 3),
      d = (w < h ? 84 : 54) + (1 - z) * 60;
    yaw += (want - yaw) * 0.12;
    if (cv.width !== Math.round(w * r.getPixelRatio()) || cam.aspect !== w / h) {
      r.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    cam.position.set(Math.sin(yaw) * d * 0.62, d * 0.74, Math.cos(yaw) * d * 0.62);
    cam.lookAt(0, w < h ? -1 : -3, 0);
    dust.rotation.y = calm ? 0 : n * 0.00004;
    r.render(s, cam);
    for (const t of tags) {
      v.copy(t.v).project(cam);
      t.e.style.transform = `translate(${((v.x + 1) / 2) * w}px,${((1 - v.y) / 2) * h}px) translate(-50%,-100%)`;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  requestAnimationFrame(() => el.classList.add("in"));
  const out = () => {
    el.classList.remove("in");
    back();
    setTimeout(() => {
      live = false;
      r.dispose();
      r.forceContextLoss();
      el.remove();
    }, 700);
  };
  $("button", el).onclick = out;
  $("button", el).focus();
  el.onkeydown = (e) => e.key === "Escape" && out();
}
