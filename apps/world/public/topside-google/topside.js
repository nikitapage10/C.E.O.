/* global THREE, SKIPPY */
// Topside on Google's real 3D city. Sample quests, a stand-in home, and the Desk's own room colours. The only map here is Google's.
const $ = (s) => document.querySelector(s),
  V3 = THREE.Vector3,
  still = matchMedia("(prefers-reduced-motion:reduce)").matches;
const ROOM = {
  haven: ["Haven", "#f0c987"],
  relay: ["Relay", "#7d9fe2"],
  green: ["Green", "#acc872"],
  breakroom: ["Break Room", "#e28fb6"],
  workshop: ["Workshop", "#62c4c0"],
  archive: ["Archive", "#a890e2"],
};
// Each place is the middle of its real building, from the public footprints. up is its real ground height, in metres above the 1586 m the city is drawn at (US Geological Survey).
const CITY = {
  pl: {
    home: [-258, 510],
    station: [-845, -130],
    coors: [-334, -433],
    mile: [-2551, 890],
    art: [94, 1737],
    ogden: [1282, 1296],
    city: [3363, 444],
    conf: [-1528, -300],
    shop: [-734, -536],
  },
  up: { home: 5, station: -5, coors: -7, mile: -2, art: 13, ogden: 26, city: 19, conf: -10, shop: -7 },
};
const Q = [
  {
    id: "shop",
    room: "haven",
    by: "The Steward",
    kind: "Errand",
    name: "Pick up the groceries",
    place: "King Soopers",
    day: "Today",
    time: "5:30 PM",
    say: "A hall of food and nobody guarding it. I do not trust it.",
    note: ["Usual order", "Chicken, eggs, sourdough"],
  },
  {
    id: "station",
    room: "relay",
    by: "The Messenger",
    kind: "Errand",
    name: "Meet the 6:15 train",
    place: "Union Station",
    day: "Thu Dec 24",
    time: "6:15 PM",
    say: "A room where people wait to be in other rooms.",
    note: ["Your note", "Meet under the clock"],
  },
  {
    id: "mile",
    room: "green",
    by: "The Commentator",
    kind: "Charter",
    name: "Football with friends",
    place: "Empower Field",
    day: "Sun Dec 27",
    time: "2:00 PM",
    say: "Seventy thousand people have agreed to care about one ball.",
    note: ["Your note", "Tickets are in the group chat"],
  },
  {
    id: "ogden",
    room: "breakroom",
    by: "Life of the Party",
    kind: "Charter",
    name: "Show at the Ogden",
    place: "Ogden Theatre",
    day: "Fri Jan 8",
    time: "8:00 PM",
    say: "They stand in the dark and shout the same words at once. Bring earplugs, for science.",
    note: ["Your note", "Doors an hour before"],
  },
  {
    id: "art",
    room: "workshop",
    by: "The Artiste",
    kind: "Rumour",
    name: "The building that fell over",
    place: "Denver Art Museum",
    day: "Any time",
    time: "",
    say: "It is leaning on purpose, and it is full of pictures of other things.",
    note: ["Why it is here", "Saved for a slow Sunday"],
  },
  {
    id: "conf",
    room: "archive",
    by: "The Historian",
    kind: "Rumour",
    name: "Where the two rivers meet",
    place: "Confluence Park",
    day: "Any time",
    time: "",
    say: "Two rivers agreed to become one. I would like that confirmed.",
    note: ["Why it is here", "Good walk from downtown"],
  },
];
const N = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];
const STYLES = [
  {
    id: "net",
    name: "The Network",
    head: (l, d) => `${N[l]} place${l == 1 ? "" : "s"} lit. <i>${N[d]} still dark.</i>`,
    line: "The real city, held together by nanites. Go somewhere and its lights come up.",
    yaw: 0.78,
    pitch: 0.4,
    fov: 35,
    dist: 2700,
    c: [-520, 330],
    k: 0.7,
    up: 60,
    reveal: 1.05,
    road: 7,
  },
  {
    id: "chamber",
    name: "The Chamber",
    head: (l, d) => (d ? `${N[d]} matter${d == 1 ? "" : "s"} before you, <i>Nikita.</i>` : "Nothing before you, <i>Nikita.</i>"),
    line: "The real city, set down on the Senate floor.",
    yaw: 0.32,
    pitch: 0.4,
    fov: 35,
    dist: 7600,
    c: [-450, 520],
    k: 0.3,
    up: 330,
    reveal: 1.15,
    road: 16,
  },
  {
    id: "wire",
    name: "Gold Wire",
    head: () => `Built <i>as far as you've been.</i>`,
    line: "Where you have been, the real city. Everywhere else is still gold wire.",
    yaw: -0.62,
    pitch: 0.25,
    fov: 42,
    dist: 1800,
    c: [-420, 180],
    k: 0.72,
    up: 40,
    reveal: 0.92,
    road: 6,
  },
  {
    id: "tide",
    name: "Low Tide",
    head: () => `The water goes out <i>where you've been.</i>`,
    line: "The drowned world from the Archive. New places are still under.",
    yaw: 0.42,
    pitch: 0.23,
    fov: 42,
    dist: 3100,
    c: [-560, 330],
    k: 0.55,
    up: 160,
    reveal: 1.25,
    road: 10,
  },
  {
    id: "under",
    name: "The Underside",
    head: () => `Every place up here <i>feeds a room down there.</i>`,
    line: "The street opens over each quest, and the Skippy who asked is waiting below.",
    yaw: 0.3,
    pitch: 0.8,
    fov: 35,
    dist: 2400,
    c: [-520, 400],
    k: 0.8,
    up: 0,
    reveal: 1.0,
    road: 7,
  },
];
// What C.E.O. draws over Google's city. st: 0 network, 1 chamber, 2 gold wire, 3 low tide, 4 underside.
// The city is Google's. Everything here is ours: nanites, light, Skippies, rooms, and six buildings drawn by hand. No other map is used.
const W = { st: 0 },
  ids = ["home", "coors", "shop", "station", "mile", "ogden", "art", "conf", "city"],
  GOLD = [1, 0.78, 0.42];
const rgb = (h) => {
  const c = new THREE.Color();
  c.setStyle(h, THREE.LinearSRGBColorSpace);
  return [c.r, c.g, c.b];
};
const PC = ids.map((k) => {
  const q = Q.find((q) => q.id == k);
  return q ? rgb(ROOM[q.room][1]) : GOLD;
});
const DC = [-450, 520],
  DR = 2560,
  HR = 210,
  HD = 250; // the dais, and the size and depth of a room under the street
W.init = function () {
  const r = (this.r = new THREE.WebGLRenderer({
    canvas: $("#c"),
    antialias: false,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: "high-performance",
  }));
  r.autoClear = false;
  r.setClearColor(0, 0);
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  const S = (this.s = new THREE.Scene()),
    small = innerWidth <= 860;
  const U = (this.u = {
    t: { value: 0 },
    st: { value: 0 },
    rs: { value: 1 },
    hx: { value: 1 },
    vh: { value: 800 },
    px: { value: 1 },
    eye: { value: new V3() },
    sel: { value: new V3(0, 0, -1) },
    sc: { value: new V3(1, 1, 1) },
    rv: { value: ids.map((k) => new THREE.Vector4(...CITY.pl[k], 1, 0)) },
    gy: { value: ids.map((k) => CITY.up[k]) },
    pc: { value: PC.map((c) => new V3(...c)) },
    G: { value: null },
    hot: { value: new V3(0, 0, -9) },
  });
  const C = `precision highp float;uniform float t,rs,hx,vh,px;uniform int st;uniform vec4 rv[9];uniform float gy[9];uniform vec3 pc[9],eye,sel,sc,hot;const vec3 gold=vec3(1.,.76,.40);
 float hs(vec3 p){p=fract(p*vec3(.1031,.1130,.1377));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(vec3(i,1)),hs(vec3(i+vec2(1,0),1)),f.x),mix(hs(vec3(i+vec2(0,1),1)),hs(vec3(i+1.,1)),f.x),f.y);}
 float known(vec2 p){float k=0.;for(int i=0;i<9;i++){float R=rv[i].z*rs;k=max(k,rv[i].w*(1.-smoothstep(R*.5,R,distance(p,rv[i].xy)+nz(p*.01)*170.-85.)));}return k;}
 vec3 region(vec2 p){vec3 c=gold*.12;float w=.12;for(int i=0;i<9;i++){vec2 d=(p-rv[i].xy)/620.;float a=exp(-dot(d,d));c+=pc[i]*a;w+=a;}return c/w;}
 vec3 bg(vec3 d){float h=d.y;if(st==3)return mix(vec3(.050,.056,.066),vec3(.008,.009,.012),smoothstep(-.02,.3,h));if(st==1)return mix(vec3(.030,.032,.048),vec3(.010,.011,.018),smoothstep(-.1,.5,h));if(st==4)return mix(vec3(.006,.006,.010),vec3(.030,.032,.050),smoothstep(-.15,.12,h));return mix(vec3(.034,.034,.050),vec3(.010,.011,.019),smoothstep(-.05,.35,h))+vec3(.036,.028,.022)*pow(max(0.,1.-abs(h)*7.),3.)*(st==2?1.:.5);}
 float haze(vec3 p){float d=distance(p,eye);float s=st==1?11000.:st==4?12000.:st==3?6800.:st==2?3000.:4600.;return exp(-pow(d/s,2.));}
 float lvl(float k){return mix(48.,-26.,smoothstep(.05,.8,k));}
 bool out6(vec3 p,int i){vec3 v=p-eye;vec2 q=(eye+v*((eye.y-gy[i])/max(1.,eye.y-p.y))).xz-rv[i].xy;q=abs(q);return max(q.x*.866025+q.y*.5,q.y)>${HR}.*.866;}
 `;
  const mat = (this.mat = (v, f, o = {}) =>
    new THREE.ShaderMaterial({
      uniforms: { ...U, ...(o.uniforms || {}) },
      vertexShader: C + v,
      fragmentShader: C + f,
      side: THREE.DoubleSide,
      ...Object.fromEntries(Object.entries(o).filter((e) => e[0] != "uniforms")),
    }));
  const ADD = (this.ADD = {
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  // colours come premultiplied: alpha is how much of Google's picture is covered
  const COV = {
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  };
  const put = (o, n = 0, p = S) => {
    o.renderOrder = n;
    o.frustumCulled = false;
    p.add(o);
    return o;
  };
  const geo = (o) => {
    const g = new THREE.BufferGeometry();
    for (const [n, [a, s]] of Object.entries(o)) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    return g;
  };
  let sd = 11;
  const rn = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  // glyphs: code and runes, the stuff Ilyr is made of
  {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    const L = [
      "{",
      "}",
      "<",
      ">",
      "/",
      ";",
      "=",
      "λ",
      "0",
      "∴",
      ":",
      "[",
      "]",
      "#",
      "%",
      "*",
      "~",
      "&",
      "$",
      "1",
      "ᚠ",
      "ᚱ",
      "ᛟ",
      "ᛉ",
      "ᚦ",
      "ᛃ",
      "ᛞ",
      "ᚷ",
      "ᛒ",
      "ᛗ",
      "△",
      "▽",
      "◇",
      "⊕",
      "⊗",
      "∅",
      "∞",
      "Ψ",
      "∇",
      "∂",
      "ᚺ",
      "ᛏ",
      "ᛚ",
      "ᛇ",
      "ᛋ",
      "ᚲ",
      "→",
      "|",
      "+",
      "?",
      "!",
      "^",
      "ᚹ",
      "ᛁ",
      "ᛜ",
      "ᛈ",
      "≠",
      "≡",
      "∫",
      "√",
      "π",
      "Σ",
      "Ω",
      "φ",
    ];
    L.forEach((g, i) => {
      x.font = '500 46px "Noto Sans Runic","JetBrains Mono","Noto Sans Math","Noto Sans Symbols 2",monospace';
      x.fillText(g, 32 + (i % 8) * 64, 34 + (i >> 3) * 64);
    });
    const q = new THREE.CanvasTexture(c);
    q.colorSpace = THREE.NoColorSpace;
    q.generateMipmaps = true;
    U.G.value = q;
    this.glyph = q;
  }
  const DOT = `uniform sampler2D G;varying vec4 vc;varying vec2 vg;void main(){vec2 u=gl_PointCoord;float a;if(vg.y>7.*px&&vg.x>.0){float i=floor(fract(vg.x*13.7)*64.);a=texture2D(G,vec2((mod(i,8.)+u.x)/8.,1.-(floor(i/8.)+u.y)/8.)).a*1.25;}else{float d=length(u-.5)*2.;a=vg.y>3.*px?smoothstep(1.,.0,d)*.55+smoothstep(.45,.2,d):smoothstep(1.,.45,d);}if(a<.02)discard;gl_FragColor=vec4(vc.rgb*vc.a*a,1.);}`;
  const PTS = (g, v, n = 8, o = {}) => put(new THREE.Points(g, mat("varying vec4 vc;varying vec2 vg;" + v, DOT, { ...ADD, ...o })), n);
  const size = `float ps(vec3 p,float m){return projectionMatrix[1][1]*vh*.5*m/max(1.,distance(p,eye));}`;
  // sky
  this.sky = put(
    new THREE.Mesh(
      new THREE.SphereGeometry(50000, 32, 24),
      mat(
        "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+eye,1.);}",
        `varying vec3 d;void main(){vec3 v=normalize(d),c=bg(v);
  if(st==3){vec3 P=normalize(vec3(-.30,.02,-1.));vec3 m=normalize(vec3(-.22,.075,-1.));vec3 q=normalize(cross(m,vec3(0,1,0))),w=cross(q,m);vec2 s=vec2(dot(v,q),dot(v,w))/.17;float R=length(s);if(dot(v,m)>0.){if(R<1.){vec3 n=vec3(s,sqrt(1.-R*R));float l=pow(max(0.,dot(n,normalize(vec3(-.75,-.45,.35)))),1.4);float cl=nz(s*5.+vec2(nz(s*9.)*1.5,0.))*.6+nz(s*18.)*.4;c+=vec3(.70,.76,.85)*l*(.25+.75*cl)*.55;}float rim=exp(-abs(R-1.)*60.)*.9+exp(-abs(R-1.)*11.)*.22;c+=vec3(.72,.80,.92)*rim*smoothstep(-.35,.9,dot(normalize(s),normalize(vec2(-.75,-.45))));}}
  vec3 sv=v*150.,si=floor(sv);float s=step(.992,hs(si))*smoothstep(.13,.03,length(fract(sv)-.5));c+=s*vec3(.5,.48,.44)*(st==3?.7:.35)*smoothstep(.02,.2,v.y);float a=st==1?1.:st==3?1.:.88+.08*smoothstep(.0,.10,v.y);gl_FragColor=vec4(c*a,a);}`,
        { ...COV, side: THREE.BackSide },
      ),
    ),
    1,
  );
  // ground
  const gb = new THREE.PlaneGeometry(1, 1);
  gb.rotateX(-Math.PI / 2);
  this.ground = put(
    new THREE.Mesh(
      gb,
      mat(
        "varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
        `varying vec3 p;void main(){float k=known(p.xz),H=haze(p),a=0.;vec3 c=vec3(0.),V=normalize(p-eye);float R=distance(p.xz,vec2(${DC[0]}.,${DC[1]}.));
  if(st==0){a=mix(.42,.0,k);c=vec3(.010,.011,.022)*a+region(p.xz)*mix(.05,.05,k);}
  else if(st==1){if(R>${DR}.)discard;a=.10;for(int i=0;i<9;i++){vec2 d=(p.xz-rv[i].xy)/230.;c+=pc[i]*exp(-dot(d,d))*(rv[i].w>.5?.22:.13);}}
  else if(st==2){a=mix(.34,.0,k);c=vec3(.012,.011,.018)*a;for(int i=0;i<9;i++){if(rv[i].w<.5&&i!=1){float R2=distance(p.xz,rv[i].xy);vec2 g=abs(fract(p.xz/14.)-.5),w=fwidth(p.xz/14.);float L=max(smoothstep(.5-w.x*1.4,.5,g.x),smoothstep(.5-w.y*1.4,.5,g.y))*(1.-smoothstep(.1,.5,max(w.x,w.y))),m=1.-smoothstep(110.,150.,R2);c+=gold*m*(L*.30+.03);a=mix(a,.8,m*.8);}}}
  else if(st==3){}
  else{a=mix(.40,.10,k);c=vec3(.010,.010,.018)*a;}
  vec3 far=bg(normalize(vec3(V.x,.0,V.z)));if(st!=1){float fa=(1.-H)*.88;c=mix(c,far,fa);a=mix(a,1.,fa);}
  gl_FragColor=vec4(c,a);}`,
        { ...COV, extensions: { derivatives: true } },
      ),
    ),
    2,
  );
  {
    const g = new THREE.CircleGeometry(DR, 96);
    g.rotateX(-Math.PI / 2);
    const m = (this.lid = put(
      new THREE.Mesh(
        g,
        mat("void main(){gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}", "void main(){gl_FragColor=vec4(1.);}", {
          colorWrite: false,
        }),
      ),
      -5,
    ));
    m.position.set(DC[0], 8, DC[1]);
  }
  // roads
  this.vR = "attribute vec3 a;varying vec3 p,q;void main(){q=a;p=position;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}";
  // buildings, their wires, and the nanites that make them
  const near = small ? 52000 : 130000;
  {
    const LP = [],
      LA = [],
      LK = [],
      D = [];
    // one building at a time, in metres, turned to its street and set down on its lot
    const make = (id, rot, sc, fn) => {
      const [cx, cz] = CITY.pl[id],
        up = CITY.up[id],
        C = Math.cos(rot),
        N = Math.sin(rot),
        at = (x, y, z) => [cx + (x * C - z * N) * sc, up + y * sc, cz + (x * N + z * C) * sc];
      let top = 1;
      const seg = [];
      const ln = (a, b) => {
        seg.push([at(...a), at(...b)]);
        top = Math.max(top, a[1] * sc, b[1] * sc);
      };
      const loop = (p, cl = true) => {
          for (let i = 0; i < p.length - (cl ? 0 : 1); i++) ln(p[i], p[(i + 1) % p.length]);
        },
        box = (x, z, w, d, y0, y1, fl = 0, mu = 0) => {
          const q = (y) => [
            [x - w / 2, y, z - d / 2],
            [x + w / 2, y, z - d / 2],
            [x + w / 2, y, z + d / 2],
            [x - w / 2, y, z + d / 2],
          ];
          loop(q(y0));
          loop(q(y1));
          for (let i = 0; i < 4; i++) ln(q(y0)[i], q(y1)[i]);
          for (let f = 1; f <= fl; f++) loop(q(y0 + ((y1 - y0) * f) / (fl + 1)));
          for (let m = 1; m <= mu; m++) {
            const u = x - w / 2 + (w * m) / (mu + 1);
            for (const e of [-1, 1]) ln([u, y0, z + (e * d) / 2], [u, y1, z + (e * d) / 2]);
          }
        };
      const arch = (x, z, w, y0, y1) => {
        const p = [[x - w / 2, y0, z]];
        for (let i = 0; i <= 10; i++) {
          const a = Math.PI * (1 - i / 10);
          p.push([x + (Math.cos(a) * w) / 2, y1 - w / 2 + (Math.sin(a) * w) / 2, z]);
        }
        p.push([x + w / 2, y0, z]);
        loop(p);
      };
      fn({ ln, loop, box, arch });
      for (const [a, b] of seg) {
        LP.push(...a, ...b);
        LA.push(top, 0.5, top, 0.5);
        LK.push(cx, cz, cx, cz);
        const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        for (let o = 0; o < l / (small ? 5 : 2.6); o++) {
          const u = rn();
          D.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, top, 3, cx, cz]);
        }
      }
    };
    make("station", -Math.PI / 4, 1, ({ ln, loop, box, arch }) => {
      box(0, 0, 53, 45, 0, 24, 1);
      box(0, 0, 56, 48, 22, 24);
      for (const e of [-1, 1]) {
        box(e * 52, 0, 52, 22, 0, 14, 1, 7);
      }
      for (const x of [-15, 0, 15]) arch(x, 22.7, 11, 1.5, 17);
      loop([
        [-18, 24, 23],
        [-18, 31, 23],
        [18, 31, 23],
        [18, 24, 23],
      ]);
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * 6.283,
          b = ((i + 1) / 28) * 6.283;
        ln([Math.cos(a) * 3.6, 28 + Math.sin(a) * 3.6, 23.2], [Math.cos(b) * 3.6, 28 + Math.sin(b) * 3.6, 23.2]);
      }
      // the white canopy over the platforms, behind the hall
      for (let k = 0; k < 13; k++) {
        const m = Math.abs(k - 6) / 6,
          h = 8 + 10 * m * m,
          w = 18 + 9 * m,
          p = [];
        for (let i = 0; i <= 12; i++) {
          const a = (i / 12) * Math.PI;
          p.push([4 - 57 + k * 9.5, Math.sin(a) * h + 2, -71 + Math.cos(a) * w]);
        }
        loop(p, false);
      }
    });
    make("mile", Math.PI / 2, 1.02, ({ ln }) => {
      const P = (a, t) => {
          const rx = 128 - 66 * t,
            rz = 116 - 72 * t,
            rim = 36 - 7 * Math.cos(2 * a);
          return [Math.cos(a) * rx, Math.max(1, t < 0.02 ? 0 : rim * (1 - (t - 0.05) * 1.03)), Math.sin(a) * rz];
        },
        n = 72;
      for (const t of [0, 0.05, 0.2, 0.36, 0.52, 0.7, 0.88, 0.98]) for (let i = 0; i < n; i++) ln(P((i / n) * 6.2832, t), P(((i + 1) / n) * 6.2832, t));
      for (let i = 0; i < n; i += 2)
        for (const [a, b] of [
          [0, 0.05],
          [0.05, 0.52],
          [0.52, 0.98],
        ])
          ln(P((i / n) * 6.2832, a), P((i / n) * 6.2832, b));
      for (const x of [-45, -22, 0, 22, 45]) ln([x, 1, -24], [x, 1, 24]);
      ln([-50, 1, -24], [50, 1, -24]);
      ln([-50, 1, 24], [50, 1, 24]);
    });
    make("art", -Math.PI / 2, 1, ({ ln, loop }) => {
      const S = [
        [
          [-30, 0, -18],
          [14, 0, -24],
          [26, 0, 14],
          [-22, 0, 22],
          [-40, 26, -26],
          [24, 38, -30],
          [34, 30, 20],
          [-18, 22, 30],
        ],
        [
          [4, 8, -10],
          [30, 8, -12],
          [30, 8, 8],
          [6, 8, 10],
          [30, 34, -16],
          [74, 46, -30],
          [52, 30, 4],
          [34, 24, 12],
        ],
      ];
      for (const s of S) {
        const p = s.map((v) => [(v[0] - 17) * 1.46, v[1] * 0.8, (v[2] + 4) * 0.85]);
        loop(p.slice(0, 4));
        loop(p.slice(4));
        for (let i = 0; i < 4; i++) {
          ln(p[i], p[i + 4]);
          ln(p[i], p[((i + 1) % 4) + 4]);
          for (let k = 1; k < 4; k++) {
            const m = (a, b) => a.map((v, j) => v + ((b[j] - v) * k) / 4);
            ln(m(p[i], p[i + 4]), m(p[(i + 1) % 4], p[((i + 1) % 4) + 4]));
          }
        }
        ln(p[4], p[6]);
      }
    });
    make("ogden", 0, 0.93, ({ loop, box, arch }) => {
      box(0, 0, 26, 44, 0, 15, 1, 2);
      for (const x of [-7, 0, 7]) arch(x, 22.3, 5.4, 6, 13);
      box(0, 25, 20, 6, 5, 7);
      box(0, 24, 3, 2, 8, 24, 3);
      for (let i = 0; i < 8; i++) {
        const p = [];
        for (let k = 0; k <= 8; k++) {
          const a = (k / 8) * Math.PI;
          p.push([Math.cos(a) * 13, 15 + Math.sin(a) * 4, -20 + i * 5]);
        }
        loop(p, false);
      }
    });
    make("shop", -Math.PI / 4, 1, ({ box }) => {
      box(0, 0, 124, 78, 0, 7, 1, 12);
      box(0, 0, 124, 78, 7, 26, 4, 12);
      for (const x of [-27, 27]) box(x, 0, 32, 30, 7, 26, 2, 2);
      box(0, 41, 60, 4, 4, 6);
    });
    // the South Platte, and Cherry Creek coming in from the south
    make("conf", 0, 1, ({ ln }) => {
      for (const [r, y] of [
        [16, 0],
        [24, 0],
        [34, 0],
        [16, 5],
      ])
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * 6.2832,
            b = ((i + 1) / 48) * 6.2832;
          ln([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(b) * r, y, Math.sin(b) * r]);
        }
      for (const [way, wide] of [
        [
          [
            [-122, 94],
            [-43, 39],
            [0, -12],
            [71, -108],
          ],
          5,
        ],
        [
          [
            [71, 179],
            [21, 116],
            [-5, 10],
            [0, -12],
          ],
          2.2,
        ],
      ])
        for (let k = -3; k <= 3; k++)
          for (let i = 1; i < way.length; i++) {
            const [a, b] = [way[i - 1], way[i]],
              L = Math.hypot(b[0] - a[0], b[1] - a[1]),
              nx = (-(b[1] - a[1]) / L) * k * wide,
              nz = ((b[0] - a[0]) / L) * k * wide;
            ln([a[0] + nx, 1, a[1] + nz], [b[0] + nx, 1, b[1] + nz]);
          }
    });
    make("home", -Math.PI / 4, 1.3, ({ box, ln }) => {
      for (let f = 0; f < 9; f++) {
        const w = 34 - f * 1.2;
        box(0, 0, w, w, f * 13, f * 13 + 9);
      }
      ln([0, 117, 0], [0, 190, 0]);
    });
    // loose nanites, thickest over the places
    const free = small ? 30000 : 80000;
    for (let i = 0; i < free; i++) {
      const k = ids[Math.floor(rn() * ids.length)],
        far = rn() < 0.3,
        p = far ? [-500 + (rn() - 0.5) * 7000, 300 + (rn() - 0.5) * 5200] : CITY.pl[k],
        g = () => (rn() + rn() + rn() - 1.5) * (far ? 200 : 900),
        x = p[0] + g(),
        z = p[1] + g();
      D.push([x, rn() * rn() * 120 + 8, z, 120, 0, x, z]);
    }
    for (let i = D.length - 1; i > 0; i--) {
      const j = Math.floor(rn() * (i + 1));
      [D[i], D[j]] = [D[j], D[i]];
    }
    const M = Math.min(near, D.length);
    const dp = new Float32Array(M * 3),
      da = new Float32Array(M * 3),
      dk = new Float32Array(M * 2);
    for (let i = 0; i < M; i++) {
      const d = D[i];
      dp.set(d.slice(0, 3), i * 3);
      da.set([d[3], rn(), d[4]], i * 3);
      dk.set(d.slice(5), i * 2);
    }
    const lg = geo({ position: [LP, 3], a: [LA, 2], ctr: [LK, 2] }),
      dg = geo({ position: [dp, 3], a: [da, 3], ctr: [dk, 2] });

    this.wire = put(
      new THREE.LineSegments(
        lg,
        mat(
          "attribute vec2 a,ctr;varying vec3 p;varying vec4 q;varying float k;void main(){k=known(ctr);p=position;q=vec4(ctr,a);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
          `varying vec3 p;varying vec4 q;varying float k;void main(){float Y=p.y/q.z,is=1.-step(1.,distance(q.xy,sel.xy));vec3 rc=gold;float on=0.;for(int i=0;i<9;i++)if(distance(rv[i].xy,q.xy)<1.){rc=pc[i];on=rv[i].w;}
   vec3 c;float scan=smoothstep(.0,.06,abs(fract(Y*.5-t*.12)-.5)*2.-.88);
   if(st==2){c=gold*(.34+.3*is)*(1.-on);c+=gold*scan*.8*(1.-on);}else if(st==3)c=vec3(.72,.82,1.)*(.10+.30*is);else if(st==1)c=rc*(.10+.30*is);else if(st==4)c=vec3(0.);else c=mix(gold,rc,.75)*(.14+.10*on+.26*is)+rc*scan*.35;
   gl_FragColor=vec4(c,1.);}`,
          ADD,
        ),
      ),
      4,
    );
    this.dust = PTS(
      dg,
      size +
        `attribute vec3 a;attribute vec2 ctr;void main(){float k=known(ctr),s=a.y,h=a.x*hx;vec3 p=position;p.y*=hx;vec3 c=gold;float A=1.,z=2.4;
   float bl=step(2.5,a.z),mine=1.-step(1.,distance(ctr,sel.xy));vec3 dr=vec3(sin(t*.21+s*90.),sin(t*.17+s*170.),cos(t*.19+s*130.));
   if(st==0){float un=(1.-smoothstep(0.,.7,k))*(1.-bl*.94);float wv=sin(ctr.x*.0021+t*.12)*cos(ctr.y*.0019-t*.1);p+=dr*(1.2+un*(26.+70.*fract(s*7.)));p.y+=un*(18.+wv*46.+fract(s*31.)*fract(s*17.)*150.);vec3 rg=region(p.xz);c=mix(rg,vec3(1.,.93,.80),k*step(.86,fract(s*23.))*.8);A=mix(.52,.55,k)*(.35+.9*fract(s*41.))*(.75+.25*sin(t*.6+s*200.));z=mix(4.2,3.4,k)+5.*step(.985,fract(s*57.));A*=mix(.75,.42+mine*.35,bl);float hd=distance(p.xz,hot.xy);A+=exp(-hd*hd/28000.)*hot.z;}
   else if(st==1){if(a.z<.5)A=0.;A*=(1.+2.*bl)*(.06+.25*k)*(.3+.9*fract(s*41.));c=mix(gold,region(p.xz),.35);z=5.;p+=dr*.8;if(distance(p.xz,vec2(${DC[0]}.,${DC[1]}.))>${DR - 40}.)A=0.;}
   else if(st==2){float fill=smoothstep(.04,.72,k),part=smoothstep(.02,.2,k)*(1.-smoothstep(.75,1.,k));float u=fract(s*3.+t*(.03+.05*fract(s*9.)));if(bl>.5){p.y+=step(.82,fract(s*29.))*u*u*110.;p+=dr*(.4+step(.82,fract(s*29.))*u*20.);A=(1.-smoothstep(.3,.7,k))*(.22+mine*.22)*(1.-step(.82,fract(s*29.))*u);}else{p+=dr*30.;A=.10+.10*k;}c=mix(gold,vec3(1.,.95,.84),step(.8,fract(s*23.)));z=2.6+1.6*fract(s*19.);}
   else if(st==3){float lv=lvl(k);if(bl>.5)A=.12+.25*mine;else if(a.z<1.5){A=(1.-k)*.35*step(.6,fract(s*11.));p.y=max(p.y,lv)+fract(s*5.+t*.01)*60.;p+=dr*8.;}else A=k*.45;c=vec3(.78,.86,1.);z=4.2;}
   else{A=bl>.5?0.:.5*(.08+.22*k)*(.3+.9*fract(s*41.));z=6.;if(distance(p.xz,vec2(${DC[0]}.,${DC[1]}.))>${DR - 40}.)A=0.;}
   float S=ps(p,z);float m=min(1.,S/(1.15*px));A*=m*m*haze(p);S=clamp(S,1.15*px,13.*px);if(A<.012){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=1.;return;}vc=vec4(c,A);vg=vec2(fract(s*61.)>.72?s:-1.,S);gl_PointSize=S;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      8,
    );
  }
  // Skippy, as nanites
  const SK = Uint8Array.from(atob(SKIPPY), (c) => c.charCodeAt(0)),
    sn = SK.length / 4;
  const crew = (list, o, cl) => {
    const P = [],
      A = [],
      K = [];
    for (const m of list) {
      const n = Math.min(sn, m.n),
        cy = Math.cos(m.yaw || 0),
        sy = Math.sin(m.yaw || 0);
      for (let j = 0; j < n; j++) {
        const i = Math.floor((j * sn) / n) * 4,
          x = ((SK[i] / 255) * 1.2 - 0.6) * m.h,
          y = (SK[i + 1] / 255) * m.h,
          z = ((SK[i + 2] / 255) * 1.2 - 0.6) * m.h,
          l = SK[i + 3] / 255;
        P.push(m.p[0] + x * cy + z * sy, m.p[1] + y, m.p[2] - x * sy + z * cy);
        A.push(l, rn(), m.b, m.i ?? -1);
        K.push(...m.c);
      }
    }
    return PTS(
      geo({ position: [P, 3], a: [A, 4], col: [K, 3] }),
      size +
        `attribute vec4 a;attribute vec3 col;void main(){vec3 p=position;p.y+=sin(t*.5+a.w*2.+float(st))*6.;p+=vec3(sin(t*.7+a.y*80.),cos(t*.6+a.y*50.),sin(t*.8+a.y*30.))*1.6;float on=a.w<0.?1.:(rv[int(a.w)].w>.5||distance(rv[int(a.w)].xy,sel.xy)<1.?1.:.35);vc=vec4(mix(col,vec3(1.,.95,.86),smoothstep(.3,.9,a.x)*.7),a.z*on*(.35+1.1*a.x)*(.8+.2*sin(t*1.3+a.y*99.)));float S=ps(p,${o});vc.a*=min(1.,pow(S/(1.1*px),1.5));S=clamp(S,1.1*px,9.*px);vg=vec2(a.y>.93?a.y:-1.,S);gl_PointSize=S;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);${cl ? "if(p.y<gy[int(a.w)]&&out6(p,int(a.w)))gl_Position=vec4(9.,9.,9.,1.);" : ""}}`,
      cl ? 11 : 9,
      cl ? { depthTest: false } : {},
    );
  };
  const grp = () => {
      const g = new THREE.Group();
      S.add(g);
      return g;
    },
    into = (g, ...o) => {
      for (const x of o) g.add(x);
    };
  // generic trail of nanites: position, a = (phase, seed, side drift, place index), col
  const trail = (P, A, K, m, flow) =>
    PTS(
      geo({ position: [P, 3], a: [A, 4], col: [K, 3] }),
      size +
        `attribute vec4 a;attribute vec3 col;void main(){vec3 p=position;float r=a.y*90.;p+=vec3(sin(t*.3+r),cos(t*.26+r*1.7),sin(t*.33+r*2.3))*a.z;float on=a.w<0.?1.:rv[int(a.w)].w;float is=a.w<0.?0.:1.-step(1.,distance(rv[int(a.w)].xy,sel.xy));float pu=smoothstep(.93,1.,fract(a.x*2.-t*${flow}+a.y*.02));${o4()}
  vc=vec4(mix(col,vec3(1.,.96,.88),step(.9,a.y)*.6),A);float S=ps(p,${m});vc.a*=min(1.,pow(S/(1.1*px),1.5))*haze(p);S=clamp(S,1.1*px,11.*px);vg=vec2(fract(a.y*37.)>.8?a.y:-1.,S);gl_PointSize=S;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      8,
    );
  function o4() {
    return `float A=(.25+.8*fract(a.y*13.))*(on>.5?1.:.4+.0*on)+pu*(on+is)*1.4+is*.5;if(st==4)A*=(1.-a.x)*(on+is>.5?1.:.12);`;
  }
  // 0: long filaments between places
  {
    const P = [],
      A = [],
      K = [],
      L = [
        ["home", "shop"],
        ["home", "station"],
        ["home", "coors"],
        ["home", "art"],
        ["art", "ogden"],
        ["shop", "conf"],
        ["station", "conf"],
        ["conf", "mile"],
        ["ogden", "city"],
        ["home", "ogden"],
        ["mile", "home"],
        ["coors", "shop"],
      ];
    for (const [a, b] of L)
      for (let v = 0; v < 3; v++) {
        const p = CITY.pl[a],
          q = CITY.pl[b],
          d = Math.hypot(p[0] - q[0], p[1] - q[1]),
          ox = (rn() - 0.5) * d * 0.4,
          oz = (rn() - 0.5) * d * 0.4,
          hh = d * (0.1 + 0.16 * rn()),
          n = Math.round(d / (small ? 9 : 5));
        for (let i = 0; i < n; i++) {
          const u = (i + rn()) / n,
            b2 = 4 * u * (1 - u),
            i1 = ids.indexOf(a),
            i2 = ids.indexOf(b),
            c = PC[i1].map((x, j) => x + (PC[i2][j] - x) * u);
          P.push(p[0] + (q[0] - p[0]) * u + ox * b2, 30 + CITY.up[a] * (1 - u) + CITY.up[b] * u + hh * b2, p[1] + (q[1] - p[1]) * u + oz * b2);
          A.push(u, rn(), 4 + b2 * 10, ids.indexOf(u < 0.5 ? a : b));
          K.push(...c);
        }
      }
    this.net = grp();
    into(this.net, trail(P, A, K, "5.", ".11"));
  }
  // 1: the Senate: dais, rays, pods, the chair
  {
    const g = (this.chamber = grp()),
      P = [],
      A = [],
      K = [];
    const dot = (x, y, z, c, b = 2) => {
      P.push(x, y, z);
      A.push(rn(), rn(), b, -1);
      K.push(...c);
    };
    const bk = mat(
      "varying vec3 p,n;void main(){p=(modelMatrix*vec4(position,1.)).xyz;n=normal;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
      "varying vec3 p,n;void main(){vec3 V=normalize(p-eye);float f=pow(max(0.,1.-abs(dot(V,normalize(n+vec3(0.,.0001,0.))))),4.);gl_FragColor=vec4(vec3(.009,.009,.012)+gold*f*.10+vec3(.03,.026,.028)*max(0.,normalize(n+vec3(0.,.0001,0.)).y),1.);}",
      { ...COV, depthWrite: true },
    );
    const tier = [
      [DR + 40, -10, 150],
      [DR + 420, -160, 170],
      [DR + 900, -330, 190],
    ];
    for (const [R, y, h] of tier) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R + 30, h, 128), bk);
      m.position.set(DC[0], y - h / 2 + (y == -10 ? 8 : 0), DC[1]);
      put(m, 3, g);
      const n = small ? 900 : 2200;
      for (let i = 0; i < n; i++) {
        const a = rn() * 6.2832,
          j = (rn() + rn() - 1) * 26;
        dot(DC[0] + Math.cos(a) * (R + j), y + 12 + rn() * 12, DC[1] + Math.sin(a) * (R + j), GOLD, 3);
      }
    }
    const F = -520,
      fl = new THREE.Mesh(new THREE.CircleGeometry(30000, 64), bk);
    fl.rotation.x = -Math.PI / 2;
    fl.position.y = F - 6;
    put(fl, 2, g);
    const n = small ? 9000 : 26000;
    for (let i = 0; i < n; i++) {
      const ray = (Math.floor(rn() * 22) / 22) * 6.2832,
        on = rn() < 0.62,
        a = on ? ray + (rn() + rn() + rn() - 1.5) * 0.06 : rn() * 6.2832,
        R = DR + 950 + Math.pow(rn(), 1.7) * 7200;
      dot(DC[0] + Math.cos(a) * R, F + rn() * rn() * 60, DC[1] + Math.sin(a) * R, GOLD, 8);
    }
    into(g, trail(P, A, K, "13.", ".05"));
    // pods and their beams
    const gal = [],
      pod = new THREE.LatheGeometry(
        [
          [0, -70],
          [60, -66],
          [130, -36],
          [172, 0],
          [178, 8],
          [160, 10],
          [120, -14],
          [0, -24],
        ].map((a) => new THREE.Vector2(...a)),
        40,
      ),
      list = [],
      bm = [];
    this.pods = {};
    for (const q of Q) {
      const i = ids.indexOf(q.id),
        p = CITY.pl[q.id],
        c = PC[i],
        y = 760 + ((i * 131) % 5) * 55;
      this.pods[q.id] = y;
      const m = new THREE.Mesh(pod, bk);
      m.position.set(p[0], y, p[1]);
      put(m, 5, g);
      list.push({ n: small ? 1500 : 3000, h: 330, p: [p[0], y - 6, p[1]], yaw: 0.32, c, b: 0.85, i });
      const cg = new THREE.CylinderGeometry(60, 210, y - 40, 40, 1, true);
      const u = { c: { value: new V3(...c) }, w: { value: i } };
      const b = new THREE.Mesh(
        cg,
        mat(
          "varying vec3 p,n;varying float v;void main(){p=(modelMatrix*vec4(position,1.)).xyz;n=normal;v=uv.y;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
          "uniform vec3 c;uniform int w;varying vec3 p,n;varying float v;void main(){vec3 V=normalize(p-eye);float f=pow(abs(dot(V,normalize(n))),2.);float is=1.-step(1.,distance(rv[w].xy,sel.xy));gl_FragColor=vec4(c*f*(.05+.12*is)*(.35+v),1.);}",
          { ...ADD, uniforms: u },
        ),
      );
      b.position.set(p[0], (y - 40) / 2, p[1]);
      put(b, 7, g);
      const P = [],
        A = [],
        K = [];
      for (let k = 0; k < (small ? 160 : 420); k++) {
        const u = rn();
        P.push(p[0] + (rn() - 0.5) * 24, 20 + u * (y - 110), p[1] + (rn() - 0.5) * 24);
        A.push(u, rn(), 5, i);
        K.push(...c);
      }
      bm.push([P, A, K]);
    }
    into(
      g,
      trail(
        bm.flatMap((x) => x[0]),
        bm.flatMap((x) => x[1]),
        bm.flatMap((x) => x[2]),
        "10.",
        ".12",
      ),
    );
    list.push({ n: 7000, h: 980, p: [DC[0] + 60, 1060, DC[1] - 1500], yaw: 0.2, c: GOLD, b: 1 });
    // the gallery, rows of dim ones
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < (small ? 16 : 34); i++) {
        const a = -Math.PI / 2 + 0.32 * -1 + (i / (small ? 15 : 33) - 0.5) * 3.0,
          R = 7600 + r * 800;
        gal.push({
          n: small ? 120 : 260,
          h: 760,
          p: [DC[0] + Math.cos(a) * R, 120 + r * 620, DC[1] + Math.sin(a) * R],
          yaw: Math.PI / 2 - a + Math.PI,
          c: [0.62, 0.6, 0.7],
          b: 0.42 - 0.06 * r,
        });
      }
    into(g, crew(list, "5.5"), crew(gal, "17."));
  }
  // 3: the water
  {
    const g = (this.tide = grp());
    const P = [],
      A = [],
      K = [];
    for (let v = 0; v < (small ? 14 : 26); v++) {
      const z0 = -5200 + rn() * 9000,
        x0 = -6500,
        y0 = 30 + rn() * 520,
        am = 200 + rn() * 600,
        ph = rn() * 6;
      const n = small ? 160 : 420;
      for (let i = 0; i < n; i++) {
        const u = (i + rn()) / n;
        P.push(x0 + u * 13000, y0 + Math.sin(u * 5 + ph) * am * 0.35, z0 + Math.sin(u * 4 + ph * 2) * am);
        A.push(u, rn(), 7, -1);
        K.push(0.66, 0.76, 0.95);
      }
    }
    into(g, trail(P, A, K, "5.", ".06"));
  }
  // 4: the street opens over each place, and the room that asked is down there
  {
    const g = (this.under = grp()),
      P = [],
      A = [],
      K = [],
      LP = [],
      LK = [],
      list = [],
      wp = [],
      wn = [],
      wi = [];
    const hx = (p, k, y, R = HR) => [p[0] + Math.cos((k * Math.PI) / 3) * R, up + y, p[1] + Math.sin((k * Math.PI) / 3) * R];
    let up = 0;
    for (const q of Q) {
      up = CITY.up[q.id];
      const id = ids.indexOf(q.id),
        c = PC[id],
        p = CITY.pl[q.id],
        quad = (a, b, d, e, n) => {
          for (const v of [a, b, d, a, d, e]) {
            wp.push(...v);
            wn.push(...n);
            wi.push(id);
          }
        };
      for (let k = 0; k < 6; k++) {
        const a = ((k + 0.5) * Math.PI) / 3;
        quad(hx(p, k, 0), hx(p, k + 1, 0), hx(p, k + 1, -HD), hx(p, k, -HD), [-Math.cos(a), 0, -Math.sin(a)]);
        for (const v of [[p[0], up - HD, p[1]], hx(p, k, -HD), hx(p, k + 1, -HD)]) {
          wp.push(...v);
          wn.push(0, 1, 0);
          wi.push(id);
        }
        const L = (a, b, m) => {
          LP.push(...a, ...b);
          LK.push(...c.map((x) => x * m), id, ...c.map((x) => x * m), id);
        };
        L(hx(p, k, 0), hx(p, k + 1, 0), 1.5);
        for (const [y, m] of [
          [-60, 0.35],
          [-130, 0.25],
          [-HD, 0.9],
        ])
          L(hx(p, k, y), hx(p, k + 1, y), m);
        L(hx(p, k, 0), hx(p, k, -HD), 0.6);
        for (let r = 1; r < 4; r++) L(hx(p, k, -HD, (HR * r) / 4), hx(p, k + 1, -HD, (HR * r) / 4), 0.3);
        L(hx(p, k, -HD), [p[0], up - HD, p[1]], 0.22);
      }
      for (let k = 0; k < (small ? 260 : 700); k++) {
        const u = rn(),
          a = rn() * 6.2832,
          d = Math.sqrt(rn()) * HR * 0.7 * (1 - u * 0.5);
        P.push(p[0] + Math.cos(a) * d, up + 8 + u * u * 520, p[1] + Math.sin(a) * d);
        A.push(u, rn(), 9, id);
        K.push(...c);
      }
      list.push({ n: small ? 1800 : 3600, h: 225, p: [p[0], up - HD + 6, p[1]], yaw: 0.3, c, b: 0.9, i: id });
    }
    // the lines between the rooms, run under the streets once a place is visited
    put(
      new THREE.Mesh(
        geo({ position: [wp, 3], normal: [wn, 3], w: [wi, 1] }),
        mat(
          "attribute float w;varying vec3 p,n;varying float i;void main(){p=position;n=normal;i=w;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
          `varying vec3 p,n;varying float i;void main(){int I=int(i+.5);if(out6(p,I)||dot(n,eye-p)<0.)discard;float on=max(rv[I].w,1.-step(1.,distance(rv[I].xy,sel.xy)));float d=(gy[I]-p.y)/${HD}.,g=nz(vec2(p.x+p.z,p.y*3.)*.05),st1=step(.86,fract(p.y/17.));vec3 c=vec3(.022,.020,.020)*(.5+.8*g)+gold*.07*st1*step(.4,g)*(1.-d);c+=pc[I]*(n.y>.5?.10+.22*exp(-pow(distance(p.xz,rv[I].xy)/90.,2.)):.02+.16*d*d)*(.35+.9*on);gl_FragColor=vec4(c,1.);}`,
          { ...COV, depthTest: false },
        ),
      ),
      7,
      g,
    );
    put(
      new THREE.LineSegments(
        geo({ position: [LP, 3], col: [LK, 4] }),
        mat(
          "attribute vec4 col;varying vec4 c;varying float on;varying vec3 p;void main(){c=col;p=position;int i=int(col.w+.5);on=max(rv[i].w,1.-step(1.,distance(rv[i].xy,sel.xy)));gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}",
          "varying vec4 c;varying float on;varying vec3 p;void main(){if(p.y<gy[int(c.w+.5)]-1.&&out6(p,int(c.w+.5)))discard;gl_FragColor=vec4(c.rgb*(.35+.65*on),1.);}",
          { ...ADD, depthTest: false },
        ),
      ),
      8,
      g,
    );
    into(g, trail(P, A, K, "5.", ".22"), crew(list, "3.6", 1));
  }
  // finish: bloom and a soft edge
  this.rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  this.pu = { T: { value: null }, st: U.st, R: { value: new THREE.Vector2() } };
  this.ps = new THREE.Scene();
  this.pc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  this.ps.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.pu,
        depthTest: false,
        depthWrite: false,
        vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}",
        blending: THREE.NoBlending,
        fragmentShader: `precision highp float;varying vec2 u;uniform sampler2D T;uniform vec2 R;uniform int st;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}void main(){vec4 T0=texture2D(T,u);vec3 c=T0.rgb,g=vec3(0.);for(int i=2;i<7;i++){vec2 e=exp2(float(i))/R*.5;vec3 q=(min(vec3(4.),textureLod(T,u+e*vec2(1,1),float(i)).rgb)+textureLod(T,u+e*vec2(-1,1),float(i)).rgb+textureLod(T,u+e*vec2(1,-1),float(i)).rgb+textureLod(T,u-e,float(i)).rgb)*.25;g+=max(q-.05,0.)*.30;}c+=g;c=1.-exp(-c*1.55);float v=.5*pow(min(1.,length((u-.5)*vec2(1.05,.95))*1.35),3.);c+=(h(u*R)-.5)*.010*T0.a;c*=1.-v;gl_FragColor=vec4(max(c,0.),1.-(1.-T0.a)*(1.-v));}`,
      }),
    ),
  );
};
W.arc = function (a, b, w, ya = 0, yb = 0) {
  const P = [],
    A = [],
    I = [],
    n = 90,
    L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    h = Math.min(520, L * 0.24);
  let d = 0,
    p0 = null;
  const nx = (-(b[1] - a[1]) / L) * w,
    nz = ((b[0] - a[0]) / L) * w;
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      p = [a[0] + (b[0] - a[0]) * u, 6 + ya + (yb - ya) * u + 4 * h * u * (1 - u), a[1] + (b[1] - a[1]) * u];
    if (p0) d += Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]);
    p0 = p;
    P.push(p[0] + nx, p[1], p[2] + nz, p[0] - nx, p[1], p[2] - nz, p[0], p[1] + w, p[2], p[0], p[1] - w, p[2]);
    A.push(d, 0, 1, d, 0, -1, d, 0, 1, d, 0, -1);
    if (i) {
      const k = i * 4;
      for (const o of [0, 2]) I.push(k - 4 + o, k - 3 + o, k + o, k - 3 + o, k + 1 + o, k + o);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("a", new THREE.Float32BufferAttribute(A, 3));
  g.setIndex(I);
  g.userData.L = d;
  return g;
};
W.style = function (i) {
  this.st = i;
  const U = this.u;
  U.st.value = i;
  U.rs.value = STYLES[i].reveal;
  this.ground.scale.set(130000, 1, 130000);
  this.net.visible = i == 0;
  this.chamber.visible = this.lid.visible = i == 1;
  this.tide.visible = i == 3;
  this.under.visible = i == 4;
};
W.render = function (cam, w, h) {
  const r = this.r,
    U = this.u;
  r.setSize(w, h, false);
  const D = r.getPixelRatio(),
    a = (w * D) | 0,
    b = (h * D) | 0;
  U.px.value = D;
  U.vh.value = b;
  U.eye.value.copy(cam.position);
  if (this.rt.width != a || this.rt.height != b) this.rt.setSize(a, b);
  r.setRenderTarget(this.rt);
  r.clear();
  r.render(this.s, cam);
  r.setRenderTarget(null);
  r.clear();
  this.pu.T.value = this.rt.texture;
  this.pu.R.value.set(a, b);
  r.render(this.ps, this.pc);
};
const main = $("#ov"),
  been = new Set();
let off = false,
  hud = [],
  S = 0,
  sel = "station",
  tags,
  route,
  rig,
  shown = innerWidth > 860;
const FOOT = 34,
  _p = new V3();
class Rig {
  // pan, zoom, turn; eased
  constructor(el, o) {
    Object.assign(this, { el, yaw: 0, pitch: 0.8, dist: 100, min: 10, max: 1e4, pmin: 0.25, pmax: 1.45, spin: false, t: new V3() }, o);
    this.g = { yaw: this.yaw, pitch: this.pitch, dist: this.dist, t: this.t.clone() };
    this.p = new Map();
    this.keys = new Set();
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("pointerdown", (e) => {
      if (this.live === false) return;
      el.setPointerCapture(e.pointerId);
      this.p.set(e.pointerId, [e.clientX, e.clientY]);
      this.moved = 0;
    });
    el.addEventListener("pointermove", (e) => {
      const a = this.p.get(e.pointerId);
      if (!a) return;
      const dx = e.clientX - a[0],
        dy = e.clientY - a[1];
      this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.p.size == 2) {
        const o = [...this.p].find((q) => q[0] != e.pointerId)[1];
        const d0 = Math.hypot(a[0] - o[0], a[1] - o[1]),
          d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
        this.zoom(d0 / d1);
      } else if (this.spin != (e.buttons == 2 || e.shiftKey)) {
        this.g.yaw -= dx * 0.005;
        this.g.pitch = Math.min(this.pmax, Math.max(this.pmin, this.g.pitch + dy * 0.004));
      } else this.pan(dx, dy);
      this.p.set(e.pointerId, [e.clientX, e.clientY]);
    });
    const up = (e) => {
      if (this.p.delete(e.pointerId) && this.moved < 6 && e.type == "pointerup") this.tap?.(e);
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (this.live !== false) this.zoom(Math.exp(e.deltaY * 0.0012));
      },
      { passive: false },
    );
  }
  pan(dx, dy) {
    const s = this.g.dist * 0.0009,
      c = Math.cos(this.g.yaw),
      n = Math.sin(this.g.yaw);
    this.g.t.x -= (dx * c + dy * n) * s;
    this.g.t.z -= (dy * c - dx * n) * s;
    if (this.box) {
      const b = this.box;
      this.g.t.x = Math.min(b[2], Math.max(b[0], this.g.t.x));
      this.g.t.z = Math.min(b[3], Math.max(b[1], this.g.t.z));
    }
  }
  zoom(k) {
    const w = this.g.dist * k;
    this.g.dist = Math.min(this.max, Math.max(this.min, w));
    this.over?.(w);
  }
  go(x, y, z, d, yaw, pitch) {
    this.g.t.set(x, y, z);
    this.g.dist = d;
    if (yaw != null) this.g.yaw = yaw;
    if (pitch != null) this.g.pitch = pitch;
  }
  snap() {
    this.t.copy(this.g.t);
    this.yaw = this.g.yaw;
    this.pitch = this.g.pitch;
    this.dist = this.g.dist;
  }
  // eased, then handed to both cameras
  step(dt) {
    const k = still ? 1 : 1 - Math.exp(-dt * 3.4);
    this.t.lerp(this.g.t, k);
    for (const a of ["yaw", "pitch", "dist"]) this[a] += (this.g[a] - this[a]) * k;
    if (
      this.t.distanceTo(this.g.t) < 0.3 &&
      Math.abs(this.dist - this.g.dist) < 0.5 &&
      Math.abs(this.yaw - this.g.yaw) + Math.abs(this.pitch - this.g.pitch) < 0.0004
    )
      this.snap();
  }
}
class Tags {
  constructor(root) {
    this.root = root;
    this.a = [];
  }
  clear() {
    this.root.textContent = "";
    this.a = [];
  }
  add(html, x, y, z, cls, fn) {
    const e = document.createElement(fn ? "button" : "span");
    e.className = "t " + (cls || "");
    e.innerHTML = html;
    if (fn) e.onclick = fn;
    this.root.append(e);
    const o = { e, x, y, z, on: true };
    this.a.push(o);
    return o;
  }
}

/* What the Desk hands out: a key for one map load, or leave to ask for one place card. */
const WHY = {
  "used-up": "That is today's allowance of Google's free demo key. It starts again at 1 AM Mountain.",
  "not-set-up": "The Google key has not reached the Desk yet.",
  "try-again": "The Desk could not count this visit, so it did not load Google. Try again in a minute.",
};
async function ask(use) {
  const r = await fetch("/api/topside-google", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ use }),
  }).catch(() => null);
  if (!r) throw Error("The Desk did not answer. Check the connection.");
  const b = await r.json().catch(() => ({}));
  if (r.status == 401) {
    const e = Error("Sign in to the Desk first, then come back to this page.");
    e.signin = true;
    throw e;
  }
  if (!r.ok) throw Error(WHY[b.error] || "The Desk could not open Google's map.");
  return b;
}

/* Google's city. ALT is how high its streets sit above the sea here, so our light lands on them. */
let ALT = 1586;
const LON0 = -104.9903,
  LAT0 = 39.752,
  KX = 111320 * Math.cos((LAT0 * Math.PI) / 180),
  KY = 110950,
  R2D = 180 / Math.PI;
const Goog = {
  fov: 35,
  async start(key) {
    await new Promise((ok, no) => {
      window.gm_authFailure = () => no(Error("Google refused the key."));
      window.__g = ok;
      const s = document.createElement("script");
      s.src = "https://maps.googleapis.com/maps/api/js?v=weekly&loading=async&libraries=maps3d&callback=__g&key=" + encodeURIComponent(key);
      s.onerror = () => no(Error("Google's map did not load. Check the connection."));
      document.head.append(s);
      setTimeout(() => no(Error("Google did not answer.")), 20000);
    });
    const M = await google.maps.importLibrary("maps3d");
    window.gm_authFailure = () => say("Google refused the key.");
    this.map = new M.Map3DElement({ ...this.google(rig), mode: "SATELLITE", defaultUIHidden: true, gestureHandling: "GREEDY" });
    this.map.addEventListener("gmp-error", () => say("Google could not start its 3D map on this device."));
    $("#stage").replaceChildren(this.map);
  },
  // where the camera goes for this style and quest, in metres east (x) and south (z) of the map's own middle
  cam() {
    const c = STYLES[S],
      p = CITY.pl[sel],
      n = !wide(),
      k = n ? Math.max(c.k, S == 1 ? 0.3 : 0.92) : c.k,
      d = c.dist * (n ? (S == 1 ? 1.75 : 1.35) : 1) * (sel == "mile" && S != 1 ? 1.12 : 1),
      sx = wide() && shown ? [0.075, -0.02, -0.03, 0.085, 0.075][S] * d : 0,
      sy = (n ? (shown ? 0.13 : 0) : S == 2 && shown ? -0.1 : 0) * d,
      C = Math.cos(c.yaw),
      N = Math.sin(c.yaw);
    return { x: c.c[0] + (p[0] - c.c[0]) * k + C * sx - N * sy, z: c.c[1] + (p[1] - c.c[1]) * k - N * sx - C * sy, y: c.up, d, yaw: c.yaw, pitch: c.pitch };
  },
  google(v) {
    return {
      center: { lat: LAT0 - v.t.z / KY, lng: LON0 + v.t.x / KX, altitude: ALT + v.t.y },
      range: v.dist,
      tilt: 90 - v.pitch * R2D,
      heading: (((-v.yaw * R2D) % 360) + 360) % 360,
      fov: this.fov,
    };
  },
  fly() {
    const v = this.cam();
    rig.go(v.x, v.y, v.z, v.d, v.yaw, v.pitch);
    rig.min = 350;
    rig.max = 11000;
    rig.pmin = 0.12;
    rig.pmax = 1.45;
  },
  // only what changed: Google stops loading its city if it is told the same thing every frame
  put(o) {
    this.was ??= {};
    for (const k in o) {
      const s = JSON.stringify(o[k]);
      if (this.was[k] !== s) {
        this.was[k] = s;
        this.map[k] = o[k];
      }
    }
  },
  // one camera, given to Google's map and to ours in the same frame, so our light stays on Google's buildings
  sync(cam, w, h, dt) {
    const f = STYLES[S].fov;
    this.fov += (f - this.fov) * (still ? 1 : 1 - Math.exp(-dt * 3.4));
    if (Math.abs(f - this.fov) < 0.02) this.fov = f;
    const v = rig,
      q = Math.cos(v.pitch);
    this.put(this.google(v));
    cam.position.set(v.t.x + Math.sin(v.yaw) * q * v.dist, v.t.y + Math.sin(v.pitch) * v.dist, v.t.z + Math.cos(v.yaw) * q * v.dist);
    cam.lookAt(v.t);
    cam.fov = this.fov;
    cam.aspect = w / (h + FOOT);
    cam.near = Math.max(5, v.dist * 0.02);
    cam.far = 70000;
    cam.setViewOffset(w, h + FOOT, 0, 0, w, h);
    cam.updateMatrixWorld();
  },
  // what goes inside Google's own scene: lots cleared of their real building, and the water, which Google's towers stand in
  async inside() {
    const M = await google.maps.importLibrary("maps3d");
    for (const e of this.own || []) e.remove();
    this.own = [];
    const add = (e) => {
        this.map.append(e);
        this.own.push(e);
      },
      ll = (x, z, y = 0) => ({ lat: LAT0 - z / KY, lng: LON0 + x / KX, altitude: ALT + y }),
      ring = (p, r, n, y = 0) => Array.from({ length: n + 1 }, (_, i) => ll(p[0] + Math.cos((i / n) * 6.28319) * r, p[1] + Math.sin((i / n) * 6.28319) * r, y)),
      // the lot under one of our buildings: its turn, then its edges either way from the middle, in metres
      lot = (id) => {
        const [t, x0, x1, z0, z1] = {
            station: [-Math.PI / 4, -82, 82, -102, 27],
            shop: [-Math.PI / 4, -65, 65, -42, 44],
            ogden: [0, -13, 13, -22, 24],
            art: [-Math.PI / 2, -88, 88, -33, 33],
          }[id],
          p = CITY.pl[id],
          C = Math.cos(t),
          N = Math.sin(t);
        return [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
          [x0, z0],
        ].map(([x, z]) => ll(p[0] + x * C - z * N, p[1] + x * N + z * C, CITY.up[id]));
      };
    if ((S == 2 || S == 4) && M.FlattenerElement)
      for (const q of Q)
        if (q.id != "conf" && (S == 4 || !lit(q.id)))
          add(
            new M.FlattenerElement({
              path: S == 4 ? ring(CITY.pl[q.id], 205, 6, CITY.up[q.id]) : q.id == "mile" ? ring(CITY.pl.mile, 150, 24, CITY.up.mile) : lot(q.id),
            }),
          );
    if (S == 3) {
      const Y = 40,
        C = CITY.pl.home,
        dry = [["home", 820], ...Q.filter((q) => lit(q.id)).map((q) => [q.id, q.id == "mile" ? 520 : 420])],
        hole = [];
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * 6.28319,
          dx = Math.cos(a),
          dz = Math.sin(a);
        let R = 0;
        for (const [k, r] of dry) {
          const p = CITY.pl[k],
            x = p[0] - C[0],
            z = p[1] - C[1],
            t = x * dx + z * dz,
            o = r * r - (x * x + z * z - t * t);
          if (o > 0 && t + Math.sqrt(o) > 0) R = Math.max(R, t + Math.sqrt(o));
        }
        R *= 1 + 0.05 * Math.sin(a * 9) + 0.04 * Math.sin(a * 17 + 1);
        hole.push(ll(C[0] + dx * R, C[1] + dz * R, Y));
      }
      const B = 14000,
        w = new M.Polygon3DElement({
          fillColor: "#071222e0",
          strokeColor: "#cfe0ffd0",
          strokeWidth: 3,
          altitudeMode: "ABSOLUTE",
          extruded: false,
          drawsOccludedSegments: false,
        });
      w.path = [ll(-B, -B, Y), ll(B, -B, Y), ll(B, B, Y), ll(-B, B, Y), ll(-B, -B, Y)];
      w.innerPaths = [hole];
      add(w);
    }
  },
  async card(q, box) {
    box.textContent = "Asking Google";
    try {
      const { Place } = await google.maps.importLibrary("places");
      await ask("place");
      this.id ??= {};
      this.id[q.id] ??= (await Place.searchByText({ textQuery: q.place + ", Denver", fields: ["id"], maxResultCount: 1 })).places[0].id;
      const c = document.createElement("gmp-place-details-compact"),
        r = document.createElement("gmp-place-details-place-request");
      c.setAttribute("orientation", "vertical");
      r.setAttribute("place", this.id[q.id]);
      c.append(r, document.createElement("gmp-place-standard-content"));
      box.replaceChildren(c);
    } catch (e) {
      box.textContent = e.message || "Google did not return this place.";
    }
  },
};
const cam3 = new THREE.PerspectiveCamera(35, 1, 20, 70000);

const miles = (id) => {
    const p = CITY.pl[id],
      h = CITY.pl.home;
    return Math.hypot(p[0] - h[0], p[1] - h[1]) / 1609;
  },
  wide = () => innerWidth > 860;
const lit = (k) => (k == "shop" ? !off : been.has(k)),
  dueOf = (q) => q.day + (q.time ? ", " + q.time : "");
Tags.prototype.place = function (cam, w, h, hud) {
  const used = hud.slice();
  for (const t of this.a) {
    _p.set(t.x, t.y, t.z).project(cam);
    let x = ((_p.x + 1) / 2) * w,
      y = ((1 - _p.y) / 2) * h;
    t.w ??= t.e.offsetWidth;
    t.h ??= t.e.offsetHeight;
    let b;
    const fit = (X) => {
      b = [X - 4, y - t.h, X + t.w + 8, y + 4];
      return _p.z < 1 && X > 4 && X + t.w < w - 4 && y - t.h > 4 && y < h - 30 && !used.some((u) => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]);
    };
    let ok = fit(x),
      L = false;
    if (!ok && t.must && fit(x - t.w)) {
      ok = L = true;
      x -= t.w;
    }
    t.e.classList.toggle("left", L);
    if (ok) used.push(b);
    t.e.style.visibility = ok ? "" : "hidden";
    if (ok) t.e.style.transform = `translate(${x.toFixed(1)}px,${(y - t.h).toFixed(1)}px)`;
  }
};
function boxes() {
  const m = main.getBoundingClientRect();
  hud = ["#ti", "#cal", "#card"]
    .map($)
    .filter((e) => !e.hidden && e.offsetWidth)
    .map((e) => {
      const r = e.getBoundingClientRect();
      return [r.left - m.left - 8, r.top - m.top - 8, r.right - m.left + 8, r.bottom - m.top + 8];
    });
}
function ui() {
  const c = STYLES[S],
    n = Q.filter((q) => lit(q.id)).length,
    q = Q.find((q) => q.id == sel);
  document.body.dataset.s = c.id;
  $("#bar").innerHTML = STYLES.map((s, i) => `<button data-i="${i}" aria-pressed="${i == S}">${s.name}</button>`).join("");
  $("#ti .e").textContent = "Topside · " + c.name;
  $("#ti h1").innerHTML = c.head(n, Q.length - n);
  $("#ti .l").textContent = c.line;
  $("#cal").innerHTML =
    (c.id == "chamber" ? "<h3>Order of business</h3>" : "") +
    Q.map(
      (q) =>
        `<button style="--rc:${ROOM[q.room][1]}" class="${lit(q.id) ? "lit" : ""}" data-q="${q.id}" aria-pressed="${q.id == sel}"><small>${dueOf(q)}</small><b>${q.name}</b><em>${q.place}</em><i></i></button>`,
    ).join("");
  const k = $("#card");
  k.hidden = !shown;
  k.style.setProperty("--rc", ROOM[q.room][1]);
  k.innerHTML = `<p class="k">${q.by} · ${ROOM[q.room][0]}</p><h2>${q.name}</h2><p class="say">${q.say}</p><dl><div><dt>${q.kind}</dt><dd>${dueOf(q)}</dd></div><div><dt>Where</dt><dd>${q.place}</dd></div><div><dt>From home</dt><dd>${miles(q.id).toFixed(1)} miles</dd></div><div><dt>${q.note[0]}</dt><dd>${q.note[1]}</dd></div></dl><details><summary>Google's card for this place</summary><div class="g"></div></details><div class="acts"><button class="b p" id="bt">${lit(q.id) ? "Not yet after all" : "Been there"}</button><a class="b" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q.place + " Denver")}">Directions</a></div><button id="cl">Close</button>`;
  {
    const d = $("#card details");
    d.ontoggle = () => {
      if (d.open && !d.dataset.on) {
        d.dataset.on = 1;
        Goog.card(q, $("#card .g"));
      }
    };
  }
  $("#bt").onclick = () => {
    if (q.id == "shop") off = !off;
    else if (!been.delete(q.id)) been.add(q.id);
    ui();
    Goog.inside();
  };
  $("#cl").onclick = () => {
    shown = false;
    ui();
  };
  tags.clear();
  const H = (id) => (S == 1 ? W.pods[id] + 345 : S == 4 ? 30 : { mile: 55, ogden: 40, art: 60, conf: 20, shop: 40, station: 50, home: 150 }[id] || 60),
    T = (o, cl) => {
      const r = ROOM[o.room],
        p = CITY.pl[o.id],
        t = tags.add(
          `<small>${r[0]}</small><b>${o.place}</b><em>${o.name}, ${dueOf(o)}</em>`,
          p[0],
          H(o.id) + (S == 1 ? 0 : CITY.up[o.id]),
          p[1],
          cl + (lit(o.id) ? " lit" : ""),
          () => pick(o.id),
        );
      t.e.style.setProperty("--rc", r[1]);
      return t;
    };
  T(q, "sel").must = 1;
  tags.add("<b>Home</b>", CITY.pl.home[0], S == 1 ? 170 : H("home") + CITY.up.home, CITY.pl.home[1], "home");
  for (const o of Q) if (o != q) T(o, "");
  boxes();
  const y = $("#cal"),
    b = $("#cal [aria-pressed=true]");
  if (y.scrollWidth > y.clientWidth) y.scrollLeft = b.offsetLeft - 16;
}

function path() {
  if (route) {
    W.s.remove(route);
    route.geometry.dispose();
    route.material.dispose();
  }
  const geo = W.arc(CITY.pl.home, CITY.pl[sel], STYLES[S].road, CITY.up.home, CITY.up[sel]),
    s = 0,
    L = geo.userData.L,
    c = ROOM[Q.find((q) => q.id == sel).room][1];
  W.u.sc.value.set(...rgb(c));
  route = new THREE.Mesh(
    geo,
    W.mat(
      W.vR,
      `uniform float s,L,t0;varying vec3 p,q;void main(){float d=q.x-s,h=clamp((t-t0)/2.,0.,1.)*L;if(d>h)discard;float e=max(0.,1.-abs(q.z)),pu=smoothstep(.86,1.,fract(d/330.-t*.35)),hd=exp(-(h-d)/40.);vec3 g=st==3?vec3(.85,.93,1.):mix(gold,sc,smoothstep(.2,1.,d/L));gl_FragColor=vec4(g*(pow(e,2.)*.75+pow(e,8.)*1.2)*(.75+1.6*pu+2.*hd),1.);}`,
      { ...W.ADD, depthTest: false, uniforms: { s: { value: s }, L: { value: L }, t0: { value: W.u.t.value } } },
    ),
  );
  route.renderOrder = 6;
  route.frustumCulled = false;
  W.s.add(route);
  const p = CITY.pl[sel];
  W.u.sel.value.set(p[0], p[1], sel == "mile" ? 140 : sel == "conf" ? 1 : 55);
}
function style(i) {
  S = i;
  W.style(i);
  path();
  ui();
  Goog.fly();
  Goog.inside();
  $("#bar").children[i].scrollIntoView({ block: "nearest", inline: "nearest" });
}
function pick(id) {
  sel = id;
  shown = true;
  path();
  ui();
  Goog.fly();
}
$("#bar").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) style(+b.dataset.i);
};
$("#cal").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) pick(b.dataset.q);
};
$("#raw").onclick = () => {
  const r = document.body.classList.toggle("raw");
  $("#raw").textContent = r ? "Put ours back" : "Show only Google's part";
  $("#raw").setAttribute("aria-pressed", r);
};
addEventListener("keydown", (e) => {
  if (!tags || e.metaKey || e.ctrlKey) return;
  if (/^[1-5]$/.test(e.key)) style(e.key - 1);
});
addEventListener("resize", () => requestAnimationFrame(boxes));
const ray = new THREE.Raycaster(),
  pl = new THREE.Plane(new V3(0, 1, 0), 0),
  hit = new V3();
let hx = 0,
  hz = 0,
  hp = 0;
addEventListener("pointermove", (e) => {
  if (!tags || e.pointerType != "mouse") return;
  const m = main.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - m.left) / m.width) * 2 - 1, 1 - ((e.clientY - m.top) / m.height) * 2), cam3);
  if (ray.ray.intersectPlane(pl, hit)) {
    hp = Math.min(1, hp + Math.hypot(hit.x - hx, hit.z - hz) / 900);
    hx = hit.x;
    hz = hit.z;
  }
});
function frame(dt, w, h) {
  W.u.t.value += still ? 0 : dt;
  ids.forEach((k, i) => {
    const v = W.u.rv.value[i],
      to = ["home", "coors"].includes(k) || (k == "shop" && !off) || been.has(k) ? 1 : 0,
      d = to - v.w;
    v.w = Math.abs(d) > 0.002 ? v.w + d * Math.min(1, dt * (still ? 99 : 1.1)) : to;
  });
  const o = W.u.hot.value;
  o.x += (hx - o.x) * Math.min(1, dt * 4);
  o.y += (hz - o.y) * Math.min(1, dt * 4);
  hp *= Math.exp(-dt * 1.2);
  o.z = still ? 0 : hp * 1.4;
  rig.step(dt);
  Goog.sync(cam3, w, h, dt);
  W.render(cam3, w, h + 0);
  tags.place(cam3, w, h, hud);
}
let last = 0;
function tick(n) {
  const dt = Math.min(0.05, (n - last) / 1000);
  last = n;
  if (!document.hidden && !window.HOLD && !document.body.classList.contains("raw")) frame(dt, main.clientWidth, main.clientHeight);
  requestAnimationFrame(tick);
}
const say = (t) => {
  const w = $("#wait");
  w.hidden = false;
  w.textContent = t;
};
(async () => {
  let made = false;
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('40px "Noto Sans Runic"', "ᚠᚱᛟ"),
        document.fonts.load('500 40px "JetBrains Mono"', "{}"),
        document.fonts.load('40px "Noto Sans Math"', "∅"),
      ]),
      new Promise((r) => setTimeout(r, 1500)),
    ]).catch(() => {});
    W.init();
    made = true;
    ids.forEach((k, i) => {
      const v = W.u.rv.value[i];
      v.z = { home: 900, coors: 620, shop: 560, station: 520, mile: 820, ogden: 760, art: 760, conf: 620, city: 900 }[k];
      v.w = ["home", "coors", "shop"].includes(k) ? 1 : 0;
    });
    rig = new Rig($("#c"), { box: [-5200, -3800, 5200, 4200] });
    Goog.fly();
    rig.snap();
    await Goog.start((await ask("map")).key);
    tags = new Tags($("#g"));
    W.style(0);
    path();
    ui();
    Goog.inside();
    $("#wait").hidden = true;
    document.fonts.addEventListener("loadingdone", () => {
      for (const t of tags.a) t.w = t.h = null;
      boxes();
    });
    requestAnimationFrame(tick);
  } catch (e) {
    console.error(e);
    say(made ? e.message : "This device could not start the 3D view.");
    if (e.signin) {
      const a = document.createElement("a");
      a.href = "/";
      a.textContent = "Open the Desk";
      $("#wait").append(a);
    }
  }
})();
