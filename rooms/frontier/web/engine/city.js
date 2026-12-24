import * as THREE from "three";
/*
 * Everything that stands in Frontier (#1381), drawn the way Nikita picked it (2026-12-23): the city as a network. Black
 * glass buildings held by gold lines, streets as ribbons of light with little lights running along them, and nanites that
 * settle into walls where he has been and drift loose where he hasn't. Each place tints the city round it in its own
 * colour. The squares come from builder.js. It is drawn in a wide range of light on a picture of its own, bloomed, and
 * laid over the map's ground; the map draws the names on top. Distances are metres from a middle that follows the map:
 * x east, y up, z south.
 */
export const merc = (lng, lat) => [(lng + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const GOLD = "#f2c879";
const MAXP = 12; // the places near enough to light and tint the city; the last slot is wherever he is looking
export const TALL = 1.5; // buildings stand half as tall again, so the city reads from above
const Z0 = 14; // the zoom the squares are cut at
export const SHOW = 13.3; // buildings stand up from here in
const N0 = 2 ** Z0;
// the stuff the nanites are made of, seen close: code and runes
let sheet = null;
function runes() {
  if (sheet) return sheet;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d");
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = '500 46px "Noto Sans Runic","Segoe UI Historic","JetBrains Mono",ui-monospace,monospace';
  [..."{}<>/;=λ0∴:[]#%*~&$1ᚠᚱᛟᛉᚦᛃᛞᚷᛒᛗ△▽◇⊕⊗∅∞Ψ∇∂ᚺᛏᛚᛇᛋᚲ→|+?!^ᚹᛁᛜᛈ≠≡∫√πΣΩφ"].forEach((g, i) => x.fillText(g, 32 + (i % 8) * 64, 34 + (i >> 3) * 64));
  sheet = new THREE.CanvasTexture(c);
  sheet.colorSpace = THREE.NoColorSpace;
  return sheet;
}
/** ctx: small, calm, fog (unvisited places stay wireframe), home (or null) and spots, each { id, lng, lat, up, color, on, n, flat }. */
export function makeCity(ctx) {
  const AT = { x: 0, y: 0, s: 1 }; // the middle, in the map's own 0 to 1 world, and one metre there
  const middle = (lng, lat) => {
    [AT.x, AT.y] = merc(lng, lat);
    AT.s = 1 / (40075016.7 * Math.cos((lat * Math.PI) / 180));
  };
  const toXZ = (p) => {
    const m = merc(p.lng, p.lat);
    return [(m[0] - AT.x) / AT.s, (m[1] - AT.y) / AT.s];
  };
  const { small, calm } = ctx;
  const places = () => (ctx.home ? [ctx.home, ...ctx.spots] : ctx.spots);
  const City = {
    id: "city",
    type: "custom",
    renderingMode: "3d",
    ring: Array.from({ length: MAXP }, () => new THREE.Vector4(0, 0, 0, 0)),
    tiles: new Map(),
    jams: new Map(),
    times: [],
    lite: 0,
    speed: 1,
    fits: new WeakMap(), // which looks the graphics card has ready
    queue: [],
    toXZ,
    make(url, start) {
      this.small = small;
      this.url = url;
      this.start = start;
      this.scene = new THREE.Scene();
      this.cam = new THREE.Camera();
      middle(start[0], start[1]);
      this.hands = Array.from({ length: small ? 2 : 4 }, () => {
        const w = new Worker(new URL("./builder.js", import.meta.url), { type: "module" });
        w.jobs = 0;
        w.onmessage = ({ data }) => this.land(w, data);
        return w;
      });
      this.u = {
        t: { value: 0 },
        ring: { value: this.ring },
        tint: { value: Array.from({ length: MAXP }, () => new THREE.Vector3(1, 0.78, 0.42)) },
        rings: { value: MAXP },
        mid: { value: new THREE.Vector2() },
        eye: { value: new THREE.Vector3() },
        far: { value: 5000 },
        deep: { value: 4600 },
        foc: { value: 1300 },
        px: { value: 1 },
        hot: { value: new THREE.Vector3(0, 0, 0) },
        ping: { value: new THREE.Vector3(0, 0, -1) },
        sel: { value: new THREE.Vector3(0, 0, -1) },
        sc: { value: new THREE.Vector3(1, 1, 1) },
        ride: { value: new THREE.Vector3(0, 0, 0) },
        run: { value: 0 },
        dens: { value: new THREE.Vector4(1, 1, 1, 1) },
        gapk: { value: small ? 1.6 : 1 },
        look: { value: new THREE.Vector2(0, -1) },
        day: { value: 0 },
        dusk: { value: 0 },
        murk: { value: 0 },
        flash: { value: 0 }, // lightning, 0 to 1
        white: { value: 0 },
        sun: { value: new THREE.Vector3(0, 1, 0) }, // where it stands over that place
        noon: { value: 0 }, // how much of its light reaches the city, 0 to 1
        low: { value: 0 }, // how much of that is the low light of dusk and dawn
        inv: { value: new THREE.Matrix4() },
        G: { value: runes() },
      };
      const head = `precision highp float;uniform float t,far,deep,foc,px,day,dusk,murk,white,noon,low,flash;uniform vec3 sun;uniform vec2 mid;uniform vec3 eye,hot,ping,sel,sc,ride;uniform int rings;uniform vec4 ring[${MAXP}];uniform vec3 tint[${MAXP}];
     const vec3 gold=vec3(1.,.76,.40);
     float hs(vec3 p){p=fract(p*vec3(.1031,.1130,.1377));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
     float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(vec3(i,1.)),hs(vec3(i+vec2(1,0),1.)),f.x),mix(hs(vec3(i+vec2(0,1),1.)),hs(vec3(i+1.,1.)),f.x),f.y);}
     // how settled the city is: whole where he has been, loose nanites where he hasn't
     float known(vec2 p){float k=0.,j=nz(p*.01)*170.-85.;for(int i=0;i<rings;i++){float R=ring[i].z;if(R<1.)continue;k=max(k,ring[i].w*(1.-smoothstep(R*.5,R,distance(p,ring[i].xy)+j)));}return k;}
     // the colour of the ground: gold, and each place's own colour round it
     vec3 region(vec2 p){vec3 c=gold*.12;float w=.12;for(int i=0;i<rings-1;i++){if(ring[i].z<1.)continue;vec2 d=(p-ring[i].xy)/620.;float a=exp(-dot(d,d));c+=tint[i]*a;w+=a;}return c/w;}
     vec3 bg(vec3 d){float h=d.y;vec3 c=mix(vec3(.034,.034,.050),vec3(.010,.011,.019),smoothstep(-.05,.35,h))+vec3(.018,.014,.011)*pow(max(0.,1.-abs(h)*7.),3.);
      c+=day*mix(vec3(.150,.150,.175),vec3(.040,.070,.140),smoothstep(-.05,.45,h));c+=dusk*vec3(.17,.070,.028)*pow(max(0.,1.-abs(h)*3.2),2.);c+=noon*vec3(.050,.047,.045)*pow(max(0.,1.-abs(h)*1.5),2.);float az=max(0.,dot(normalize(vec3(d.x,.001,d.z)),normalize(vec3(sun.x,.001,sun.z))));c+=low*vec3(.21,.085,.026)*pow(max(0.,1.-abs(h)*2.6),3.)*(.25+.75*az*az);c+=flash*vec3(.20,.23,.33)*(.35+.65*smoothstep(-.05,.3,h));return mix(c,vec3(.075,.078,.090),murk*.5*(1.-smoothstep(.0,.4,h)));}
     float haze(vec3 p){float d=distance(p,eye)/(deep*(1.-.55*murk));return exp(-d*d)*(1.-smoothstep(far*.72,far,distance(p.xz,mid)));}
     // on a ride, whatever stands between him and the road sinks out of the way
     float sink(vec2 c){if(ride.z<=0.)return 1.;vec2 o=c-mid;float back=-dot(o,ride.xy),side=abs(o.x*ride.y-o.y*ride.x);return 1.-.88*ride.z*smoothstep(-40.,30.,back)*(1.-smoothstep(520.,620.,back))*(1.-smoothstep(48.+back*.14,95.+back*.14,side));}
     float wave(vec2 p){return ping.z<0.?0.:exp(-pow((distance(p,ping.xy)-ping.z)/60.,2.))*(1.-ping.z/1600.);}
     `;
      const mat = (v, f, o) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: head + v, fragmentShader: head + f, side: THREE.DoubleSide, ...o });
      this.mat = mat;
      this.geo = (o) => {
        const g = new THREE.BufferGeometry();
        for (const n in o) g.setAttribute(n, new THREE.Float32BufferAttribute(o[n][0], o[n][1]));
        return g;
      };
      this.add = (m, o) => {
        m.frustumCulled = false;
        m.renderOrder = o;
        this.scene.add(m);
        return m;
      };
      const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
      this.glow = glow;
      // a nanite is a soft point, and close up a few turn out to be runes and code
      this.dotF = `uniform sampler2D G;varying vec4 vc;varying vec2 vg;void main(){vec2 u=gl_PointCoord;float a;if(vg.y>7.*px&&vg.x>0.){float i=floor(fract(vg.x*13.7)*64.);a=texture2D(G,vec2((mod(i,8.)+u.x)/8.,1.-(floor(i/8.)+u.y)/8.)).a*1.25;}else{float d=length(u-.5)*2.;a=vg.y>3.*px?smoothstep(1.,.0,d)*.55+smoothstep(.45,.2,d):smoothstep(1.,.45,d);}if(a<.02)discard;gl_FragColor=vec4(vc.rgb*vc.a*a,1.);}`;
      this.size = `varying vec4 vc;varying vec2 vg;float ps(vec3 p,float m){return foc*m/max(1.,distance(p,eye));}
     void lay(vec3 p,vec3 c,float A,float m,float s,float top){float S=ps(p,m),f=min(1.,S/(1.15*px));A*=f*f*haze(p);S=clamp(S,1.15*px,top*px);if(A<.012){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=1.;return;}vc=vec4(c,A);vg=vec2(s,S);gl_PointSize=S;gl_Position=projectionMatrix*vec4(p,1.);}
     `;
      // each square is placed by its own matrix; the matrix's height slot carries the moment it landed
      const own = `vec3 at(vec3 q){return vec3(modelMatrix[0].x*q.x+modelMatrix[3].x,q.y*${(0.1 * TALL).toFixed(3)},modelMatrix[2].z*q.z+modelMatrix[3].z);}
     vec2 at2(vec2 q){return vec2(modelMatrix[0].x*q.x+modelMatrix[3].x,modelMatrix[2].z*q.y+modelMatrix[3].z);}
     // a square that has just landed is dust first
     float fresh(float s){return smoothstep(0.,1.,(t-modelMatrix[3].y)*.9-s*.5);}
     `;
      this.look = {
        body: mat(
          `${own}attribute vec4 a,b,k;varying vec3 p,A,kk,rg;varying float h,kn,s;void main(){s=b.w/32767.;h=b.z*.1;vec2 c=at2(b.xy);kn=known(c)*fresh(s);rg=region(c);p=at(position);p.y*=sink(c);A=vec3(a.xy*.1,a.z*.001);kk=k.rgb/255.;gl_Position=projectionMatrix*vec4(p,1.);}`,
          `varying vec3 p,A,kk,rg;varying float h,kn,s;
          void main(){bool roof=A.y<0.;float mine=step(.01,dot(kk,vec3(1.))),H=haze(p),Y=clamp(p.y/(h*${TALL.toFixed(1)}),0.,1.);vec3 N=roof?vec3(0.,1.,0.):vec3(cos(A.z),0.,-sin(A.z)),V=normalize(p-eye);float fr=pow(max(0.,1.-abs(dot(V,N))),3.);
           vec3 c=vec3(.007,.008,.013)+rg*(kn*(roof?.050+.030*s:.012+.085*Y*Y)+fr*.06*kn)+day*vec3(.034,.045,.070)*(roof?1.:.4+.5*Y)*(.4+.6*kn);
           // the sun on it: warm silver at noon, ember when it is low, and only on the sides that face it
           {vec3 O=roof?N:N*sign(-dot(V,N)+1e-4);float sl=max(0.,dot(O,sun)),on=.35+.65*kn;c+=noon*vec3(.104,.094,.078)*(.12+sl)*on*(roof?.55:.45+.55*Y)+low*vec3(.25,.098,.028)*sl*on*(roof?.4:.25+.75*Y);}
           if(!roof){
            // floors, every few storeys, and up close the lit windows
            float n=min(6.,floor(h/24.)),y=Y*max(n,1.),fy=fwidth(y),q=abs(fract(y-.5)-.5);if(n>1.&&Y<.97&&Y>.03)c+=rg*(1.-smoothstep(0.,1.3,q/max(fy,1e-4)))*(.02+.10*kn)*(1.-smoothstep(.1,.4,fy));
            vec2 w=vec2(A.x/4.2,h*Y/3.7),f=fract(w),fw=fwidth(w);float nr=1.-smoothstep(.12,.42,max(fw.x,fw.y));float pane=step(.24,f.x)*step(f.x,.76)*step(.3,f.y)*step(f.y,.76),r=hs(vec3(floor(w),floor(s*900.)));
            c+=mix(rg,vec3(1.,.90,.72),.35)*kn*pane*nr*step(mix(.70,.95,noon),r)*(.25+.5*fract(r*31.))*step(6.,h);}
           if(roof)c+=white*vec3(.150,.172,.215)*(.35+.65*smoothstep(.25,.7,nz(p.xz*.05+s*40.)))*(.55+.45*kn);
           c+=kk*mine*(roof?.16:.04+.16*Y);
           float isSel=sel.z>0.?1.-step(sel.z,distance(p.xz,sel.xy)):0.;c+=sc*isSel*(.08+.30*Y);c+=gold*wave(p.xz)*.35;
           gl_FragColor=vec4(mix(bg(V),c,H),1.);}`,
          { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 },
        ),
        wire: mat(
          `${own}attribute vec4 b,k;varying vec3 col,p;varying float Y;void main(){float s=b.w/32767.,h=b.z*.1;vec2 c=at2(b.xy);float kn=known(c)*fresh(s);p=at(position);Y=position.y/max(1.,b.z);p.y*=sink(c);vec3 kk=k.rgb/255.;float mine=step(.01,dot(kk,vec3(1.)));vec3 rg=region(c);float isSel=sel.z>0.?1.-step(sel.z,distance(p.xz,sel.xy)):0.;
          vec3 hi=rg*(.05+.47*kn)*mix(.72,1.,smoothstep(5.,18.,h)),lo=rg*(.02+.12*kn);col=mix(lo,hi,step(.98,Y));col=mix(col,kk*mix(.35,1.,Y),mine);col+=sc*isSel*mix(.2,.9,Y)+gold*wave(p.xz)*.5;gl_Position=projectionMatrix*vec4(p,1.);gl_Position.z-=.00004*gl_Position.w;}`,
          `varying vec3 col,p;varying float Y;void main(){gl_FragColor=vec4(col*haze(p),1.);}`,
          glow,
        ),
        // the streets: ribbons of light, brightest down the middle, the big ones strongest
        ribbon: mat(
          `${own}attribute vec4 w;varying vec3 p,rg;varying vec2 q;varying float kn;void main(){float c=floor(w.w*.5+.01),e=w.w-c*2.;p=vec3(at2(w.xz),0.).xzy;p.y=max(1.5,w.y*.1);q=vec2(c,e*2.-1.);kn=known(p.xz)*fresh(.3);rg=region(p.xz);gl_Position=projectionMatrix*vec4(p,1.);}`,
          `varying vec3 p,rg;varying vec2 q;varying float kn;void main(){float e=max(0.,1.-abs(q.y)),big=q.x<1.5?1.:q.x<2.5?.72:q.x<3.5?.46:.32;
          vec3 c=rg*(.06+.52*kn)*big*e*e+mix(rg,vec3(1.,.92,.78),.5)*(.02+.22*kn)*big*smoothstep(.62,1.,e);
          // live traffic: ember where it is slow, red where it stands
          if(q.x>4.5)c=(q.x>5.5?vec3(1.,.40,.10):vec3(1.,.12,.06))*(.55+.45*kn)*(.30*e*e+.55*smoothstep(.55,1.,e));c+=gold*wave(p.xz)*e;gl_FragColor=vec4(c*haze(p)*(1.-.30*noon),1.);}`,
          glow,
        ),
        // the lights in the streets: warm white coming toward him, ember going away, a cold signal now and then
        road: mat(
          `${this.size}${own}uniform float run,gapk;uniform vec4 dens;uniform vec2 look;attribute vec4 w,a,c;
         void main(){float kind=floor(c.z*.01),seed=c.z-kind*100.;float D=(kind<.5?26.:kind<1.5?30.:kind<2.5?46.:kind<3.5?84.:kind<4.5?11.:17.)*gapk,v=kind<.5?1.9:kind<1.5?1.:kind<2.5?.82:kind<3.5?.6:kind<4.5?.1:.38;
          float P=run*v,J=D*.3,from=a.z-J*2.,x=from+mod(c.x*D+P-from,c.y*D),j=floor((x-P)/D+.5);float h=hs(vec3(j,seed,3.)),h2=hs(vec3(seed,j+7.,5.));
          x+=h*J*2.-c.w;float on=step(a.z,x)*step(x,a.z+a.w)*step(h2,kind<.5?dens.x:kind<1.5?dens.y:kind<2.5?dens.z:kind<3.5?dens.w:.92);
          if(on<.5){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=1.;return;}
          vec2 g=normalize(a.xy);vec3 p=at(vec3(w.x,0.,w.z)+vec3(a.x,0.,a.y)*((x-a.z)/a.w));p.xz+=vec2(-g.y,g.x)*w.w;p.y=w.y+1.5;
          float to=smoothstep(-.25,.25,-dot(g,look)),sig=step(.94,h);vec3 k=mix(vec3(1.,.42,.16),vec3(1.,.90,.70),to);k=mix(k,vec3(.55,.78,1.),sig);if(kind>3.5)k=mix(vec3(1.,.13,.05),vec3(1.,.62,.36),to*.8);
          float A=(kind>3.5?.9*fresh(.5):.30+.95*known(p.xz)*fresh(.5))*(c.w<1.?1.35:c.w<6.?.5:.22)*(kind>2.5&&kind<3.5?.6:1.);lay(p,k,A,kind<1.5?9.:7.,-1.,9.);}`,
          this.dotF,
          glow,
        ),
        // the nanites: settled on the lines of a known city, adrift over an unknown one
        dust: mat(
          `${this.size}${own}attribute vec4 w,b,k;void main(){float sb=b.w/32767.,s=w.w/32767.,kind=k.a;vec2 c0=at2(b.xy);float kn=known(c0)*fresh(sb),mine=step(3.5,kind);vec3 p=at(w.xyz),c;p.y*=sink(c0);
         vec3 dr=vec3(sin(t*.21+s*90.),sin(t*.17+s*170.),cos(t*.19+s*130.));float un=1.-smoothstep(0.,.7,kn);if(mine>.5)un*=.4;float wv=sin(c0.x*.0021+t*.12)*cos(c0.y*.0019-t*.1);
         p+=dr*(1.2+un*(26.+70.*fract(s*7.)));p.y+=un*(18.+wv*46.+fract(s*31.)*fract(s*17.)*150.);p.y=max(p.y,.8);
         // some keep moving: up the walls and along the lines, so the city is always being built
         if(kind<1.5&&fract(s*77.)>.9){float u=fract(s*3.+t*(.04+.05*fract(s*9.)));p.y=mix(1.,b.z*${(0.1 * TALL).toFixed(3)}*1.12,u);}
         vec3 rg=kind>2.5&&kind<3.5?vec3(.42,.72,.40):region(p.xz);c=mix(rg,vec3(1.,.93,.80),kn*step(.86,fract(s*23.))*.8);c=mix(c,k.rgb/255.,mine*.8);
         float A=mix(.82,1.2,kn)*(.35+.9*fract(s*41.))*(.75+.25*sin(t*.6+s*200.));if(kind>1.5&&kind<3.5)A*=kind>2.5?.55:.8;float hd=distance(p.xz,hot.xy);A+=exp(-hd*hd/28000.)*hot.z+wave(p.xz)*1.5;A*=1.-.3*day;
         lay(p,c,A,mix(4.2,3.4,kn)+5.*step(.985,fract(s*57.)),fract(s*61.)>.72?s:-1.,13.);}`,
          this.dotF,
          glow,
        ),
        water: mat(
          `${own}varying vec3 p;varying float kn;void main(){p=at(position);p.y=.4;kn=known(p.xz)*fresh(.1);gl_Position=projectionMatrix*vec4(p,1.);}`,
          `varying vec3 p;varying float kn;void main(){vec3 V=normalize(p-eye);float th=pow(1.-abs(nz(p.xz*.012+vec2(t*.05,t*.03)+nz(p.xz*.004-t*.02)*3.)*2.-1.),14.);vec3 c=vec3(.010,.022,.044)*(1.+day)+vec3(.20,.34,.62)*(.05+.03*kn)+vec3(.40,.60,.95)*th*(.05+.14*kn)*(1.-smoothstep(1200.,5200.,distance(p,eye)));gl_FragColor=vec4(mix(bg(V),c,haze(p)),1.);}`,
          { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 },
        ),
        shore: mat(`${own}varying vec3 p;void main(){p=at(position);p.y=1.;gl_Position=projectionMatrix*vec4(p,1.);}`, `varying vec3 p;void main(){gl_FragColor=vec4(vec3(.36,.54,.92)*(.16+.34*known(p.xz))*haze(p),1.);}`, glow),
        // a square still on its way: a marked-out plot with a line of light passing over it
        plot: mat(
          `varying vec2 q;varying vec3 p;void main(){q=position.xz;p=(modelMatrix*vec4(position.x,0.,position.z,1.)).xyz;p.y=0.;gl_Position=projectionMatrix*vec4(p,1.);}`,
          `varying vec2 q;varying vec3 p;void main(){vec2 g=q*24.,f=fwidth(g),e=abs(fract(g-.5)-.5)/max(f,vec2(1e-4));float l=(1.-min(min(e.x,e.y),1.))*(1.-smoothstep(.2,.6,max(f.x,f.y)));float sw=fract(q.x*.5+q.y*.5-t*.45);gl_FragColor=vec4(gold*(l*.05+l*pow(sw,8.)*.6+pow(sw,30.)*.05)*haze(p),1.);}`,
          { ...glow, depthTest: false },
        ),
      };
      // the dark behind it all: the sky, and ground with the colour of the places nearby
      const full = new THREE.PlaneGeometry(2, 2);
      this.add(
        new THREE.Mesh(
          full,
          mat(
            `uniform mat4 inv;varying vec4 q;void main(){q=inv*vec4(position.xy,.9,1.);gl_Position=vec4(position.xy,0.,1.);}`,
            `varying vec4 q;void main(){vec3 v=normalize(q.xyz/q.w-eye),c=bg(v),sv=v*150.,bv=v*62.;float id=hs(floor(sv)),big=hs(floor(bv)),up=smoothstep(.01,.12,v.y)*(1.-smoothstep(.12,.5,day))*(1.-murk);
             float s=step(.985,id)*smoothstep(.20,.04,length(fract(sv)-.5))*(.35+.65*fract(id*917.)),b=step(.991,big)*smoothstep(.15,.0,length(fract(bv)-.5))*(.7+.3*sin(t*1.7+big*900.));
             c+=(s*vec3(.62,.62,.60)*.8+b*mix(vec3(1.,.86,.66),vec3(.74,.84,1.),fract(big*433.))*1.5)*up;gl_FragColor=vec4(c,1.);}`,
            { depthTest: false, depthWrite: false },
          ),
        ),
        -9,
      );
      const flat = new THREE.PlaneGeometry(2, 2, small ? 40 : 72, small ? 40 : 72);
      flat.rotateX(-Math.PI / 2);
      this.add(
        new THREE.Mesh(
          flat,
          mat(
            `varying vec3 p,lit;void main(){p=vec3(position.x*far*1.3+mid.x,0.,position.z*far*1.3+mid.y);lit=region(p.xz)*known(p.xz);gl_Position=projectionMatrix*vec4(p,1.);}`,
            `varying vec3 p,lit;void main(){vec3 V=normalize(p-eye);gl_FragColor=vec4(mix(bg(V),vec3(.010,.011,.017)+day*vec3(.030,.040,.064)+noon*vec3(.017,.016,.014)+low*vec3(.018,.007,.002)+lit*.05+white*vec3(.026,.031,.041)*(.4+.6*nz(p.xz*.018))+gold*wave(p.xz)*.1,haze(p)),1.);}`,
            { polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 },
          ),
        ),
        -5,
      );
      // the finish: bloom, a soft shoulder on the light, and a darker edge
      this.pu = { T: { value: null }, R: { value: new THREE.Vector2() }, m: { value: 1 } };
      this.finish = new THREE.Scene();
      this.finishCam = new THREE.Camera();
      const quad = new THREE.Mesh(
        full,
        new THREE.ShaderMaterial({
          uniforms: this.pu,
          depthTest: false,
          depthWrite: false,
          transparent: true,
          premultipliedAlpha: true,
          vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`,
          fragmentShader: `precision highp float;varying vec2 u;uniform sampler2D T;uniform vec2 R;uniform float m;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
          void main(){vec3 c=texture2D(T,u).rgb,g=vec3(0.);for(int i=2;i<7;i++){vec2 e=exp2(float(i))/R*.5;vec3 q=(min(vec3(4.),textureLod(T,u+e*vec2(1,1),float(i)).rgb)+textureLod(T,u+e*vec2(-1,1),float(i)).rgb+textureLod(T,u+e*vec2(1,-1),float(i)).rgb+textureLod(T,u-e,float(i)).rgb)*.25;g+=max(q-.05,0.)*.30;}
          c+=g;c=1.-exp(-c*1.55);c*=1.-.42*pow(length((u-.5)*vec2(1.05,.95))*1.35,3.);c+=(h(u*R)-.5)*.012;gl_FragColor=vec4(c*m,m);}`,
        }),
      );
      quad.frustumCulled = false;
      this.finish.add(quad);
      this.plotG = this.geo({ position: [[0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], 3] });
      this.plotG.setIndex([0, 1, 2, 0, 2, 3]);
      let seed = 7;
      this.rn = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);
      this.net();
      this.rings(true);
    },

    /* The squares of the world */
    // where a square sits, seen from the middle in use
    put(q) {
      const N = q.N || N0,
        S = 1 / N / AT.s,
        x = (q.x / N - AT.x) / AT.s,
        z = (q.y / N - AT.y) / AT.s;
      q.cx = x + S / 2;
      q.cz = z + S / 2;
      q.S = S;
      for (const m of q.m || []) m.matrixWorld.set(S / 16384, 0, 0, x, 0, 1, 0, q.born, 0, 0, S / 16384, z, 0, 0, 0, 1);
      q.plot?.matrixWorld.set(S, 0, 0, x, 0, 1, 0, 0, 0, 0, S, z, 0, 0, 0, 1);
    },
    cap() {
      return (this.small ? 11 : 22) - this.lite * 3;
    },
    // ask for the squares in view, nearest first, with a lean toward where the camera looks and is heading
    want(lng, lat, ahead = [0, 0]) {
      const [mx, my] = merc(lng, lat),
        px = mx * N0,
        py = my * N0,
        cx = px + ahead[0],
        cy = py + ahead[1],
        cap = this.cap(),
        R = this.small ? 1.8 : 2.6,
        list = [];
      for (let y = Math.floor(cy - R); y <= cy + R; y++)
        for (let x = Math.floor(cx - R); x <= cx + R; x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
          if (d < R + 0.4 && y >= 0 && y < N0) list.push({ x: ((x % N0) + N0) % N0, y, d: Math.min(d + 0.3, Math.hypot(x + 0.5 - px, y + 0.5 - py)) });
        }
      list.sort((a, b) => a.d - b.d);
      list.length = Math.min(list.length, cap);
      const now = performance.now(),
        wanted = new Set();
      for (const w of list) {
        const id = w.x + "/" + w.y;
        wanted.add(id);
        let q = this.tiles.get(id);
        if (!q) {
          q = { id, x: w.x, y: w.y, state: "new", asked: now, tries: 0 };
          this.tiles.set(id, q);
          this.put(q);
        }
        q.d = w.d;
        q.used = now;
      }
      // squares left behind are let go, oldest first, and ones no longer needed stop loading
      const old = [...this.tiles.values()].filter((q) => !wanted.has(q.id)).sort((a, b) => a.used - b.used);
      for (const q of old) {
        if (q.state === "going") q.w.postMessage({ stop: q.id });
        if (q.state !== "up" || this.tiles.size > cap * 1.7) this.drop(q);
      }
      this.hand();
    },
    hand() {
      const now = performance.now(),
        next = [...this.tiles.values()].filter((q) => q.state === "new" || (q.state === "bad" && now > q.again)).sort((a, b) => a.d - b.d);
      // each builder takes two, so one is loading while the other is being cut
      for (const w of [...this.hands, ...this.hands]) {
        if (!next.length) return;
        if (w.jobs > 1) continue;
        const q = next.shift(),
          at = (p) => {
            const m = merc(p[0], p[1]);
            return [(m[0] * N0 - q.x) * 4096, (m[1] * N0 - q.y) * 4096];
          },
          spots = places()
            .filter((p) => !p.flat && !(p === ctx.home && p.own))
            .flatMap((p) => {
              const m = merc(p.lng, p.lat),
                x = (m[0] * N0 - q.x) * 4096,
                y = (m[1] * N0 - q.y) * 4096;
              return x > -200 && y > -200 && x < 4296 && y < 4296 ? [{ x, y, c: rgb(p.color).map((v) => Math.round(v * 255)) }] : [];
            }),
          mine = ctx.home?.own,
          r = mine?.r.map((o) => o.map(at)),
          own = r?.[0].some((p) => p[0] > -400 && p[1] > -400 && p[0] < 4500 && p[1] < 4500) ? { r, h: mine.h, c: rgb(GOLD).map((v) => Math.round(v * 255)) } : null;
        w.jobs++;
        q.state = "going";
        q.w = w;
        w.postMessage({ id: q.id, url: this.url.replace("{z}", Z0).replace("{x}", q.x).replace("{y}", q.y), z: Z0, x: q.x, y: q.y, spots, own, small });
      }
    },
    land(w, d) {
      w.jobs--;
      const q = this.tiles.get(d.id);
      if (q && q.state === "going" && q.w === w) {
        if (d.bad) {
          const wait = 1500 * 2 ** q.tries++;
          q.state = "bad";
          q.again = q.tries < 6 ? performance.now() + wait : Infinity;
          if (q.tries < 6) setTimeout(() => this.hand(), wait + 50);
          if (q.tries === 3) this.lost?.();
        } else this.stand(q, d);
      }
      this.hand();
      this.map?.triggerRepaint();
    },
    stand(q, { o, load, make }) {
      const at = (a) => new THREE.BufferAttribute(a, 4),
        m = [];
      if (o.verts) {
        // walls, roofs and wires share one set of corners
        const g = new THREE.BufferGeometry(),
          l = new THREE.BufferGeometry(),
          c = { position: at(o.P), a: at(o.A), b: at(o.B), k: at(o.K) };
        for (const n in c) {
          g.setAttribute(n, c[n]);
          l.setAttribute(n, c[n]);
        }
        g.setIndex(new THREE.BufferAttribute(o.I, 1));
        l.setIndex(new THREE.BufferAttribute(o.J, 1));
        m.push(this.add(new THREE.Mesh(g, this.look.body), 2), this.add(new THREE.LineSegments(l, this.look.wire), 4));
      }
      const dust = (c, look) => {
        const g = new THREE.BufferGeometry();
        for (const n in c) g.setAttribute(n, c[n]);
        g.setAttribute("position", c.w);
        m.push(this.thin(this.add(new THREE.Points(g, look), 8)));
      };
      const flat = (pos, name, idx, look, order, Kind) => {
        if (!idx.length) return;
        const g = new THREE.BufferGeometry(),
          p = at(pos);
        g.setAttribute("position", p);
        if (name) g.setAttribute(name, p);
        g.setIndex(new THREE.BufferAttribute(idx, 1));
        m.push(this.add(new Kind(g, look), order));
      };
      flat(o.WP, "", o.WI, this.look.water, 0, THREE.Mesh);
      flat(o.WP, "", o.WL, this.look.shore, 3, THREE.LineSegments);
      flat(o.RP, "w", o.RI, this.look.ribbon, 3, THREE.Mesh);
      if (o.DP.length) dust({ w: at(o.DP), b: at(o.DB), k: at(o.DK) }, this.look.dust);
      if (o.road.length) {
        const g = new THREE.BufferGeometry(),
          b = new THREE.InterleavedBuffer(o.road, 12);
        ["w", "a", "c"].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
        g.setAttribute("position", g.attributes.w);
        g.ends = o.ends;
        m.push(this.thin(this.add(new THREE.Points(g, this.look.road), 6)));
      }
      for (const x of m) x.matrixAutoUpdate = x.matrixWorldAutoUpdate = false;
      q.m = m;
      q.n = o.count;
      q.state = "up";
      q.born = calm ? -99 : this.u.t.value;
      if (q.plot) this.scene.remove(q.plot);
      q.plot = null;
      this.put(q);
      const took = { id: q.id, d: q.d, load: Math.round(load), make: Math.round(make), wait: Math.round(performance.now() - q.asked), n: o.count };
      // readable from the browser's own tools too, so a real computer can be timed
      if (this.times.push(took) > 200) {
        this.times.shift();
        performance.clearMarks("frontier-square");
      }
      performance.mark("frontier-square", { detail: took });
    },
    // on a slow machine each square draws only the front of its list of nanites
    thin(p) {
      const g = p.geometry;
      g.setDrawRange(0, g.ends ? g.ends[[3, 2, 1, 1][this.lite]] : Math.floor(g.attributes.w.count / [1, 2, 4, 8][this.lite]));
      return p;
    },
    // live traffic over the streets, a square at a time: flow.js cuts it, null takes it away
    jam(id, o) {
      const was = this.jams.get(id);
      for (const m of was?.m || []) {
        this.scene.remove(m);
        m.geometry.dispose();
      }
      this.jams.delete(id);
      if (!o?.road.length && !o?.RI.length) return;
      const m = [];
      if (o.RI.length) {
        const g = new THREE.BufferGeometry(),
          p = new THREE.BufferAttribute(o.RP, 4);
        g.setAttribute("position", p);
        g.setAttribute("w", p);
        g.setIndex(new THREE.BufferAttribute(o.RI, 1));
        m.push(this.add(new THREE.Mesh(g, this.look.ribbon), 5));
      }
      if (o.road.length) {
        const g = new THREE.BufferGeometry(),
          b = new THREE.InterleavedBuffer(o.road, 12);
        ["w", "a", "c"].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
        g.setAttribute("position", g.attributes.w);
        m.push(this.add(new THREE.Points(g, this.look.road), 7));
      }
      for (const x of m) x.matrixAutoUpdate = x.matrixWorldAutoUpdate = false;
      // a square that is only brought up to date doesn't settle again
      const q = { id, N: o.N, x: o.x, y: o.y, m, state: "up", born: was ? was.born : calm ? -99 : this.u.t.value };
      this.jams.set(id, q);
      this.put(q);
      this.map?.triggerRepaint();
    },
    drop(q) {
      for (const m of q.m || []) {
        this.scene.remove(m);
        m.geometry.dispose();
      }
      if (q.plot) this.scene.remove(q.plot);
      this.tiles.delete(q.id);
    },
    // a place just saved or removed has to be coloured in or out: its square is cut again
    recut(p) {
      const m = merc(p.lng, p.lat),
        q = this.tiles.get(Math.floor(m[0] * N0) + "/" + Math.floor(m[1] * N0));
      if (q) {
        this.drop(q);
        this.map?.fire("moveend"); // asks for it again
      }
    },
    // far from the old middle numbers lose their fineness, so the middle moves along
    recentre(lng, lat) {
      middle(lng, lat);
      this.base.set(AT.s, 0, 0, AT.x, 0, 0, AT.s, AT.y, 0, AT.s, 0, 0, 0, 0, 0, 1);
      for (const q of [...this.tiles.values(), ...this.jams.values()]) this.put(q);
      for (const r of this.ring) if (r.p) [r.x, r.y] = toXZ(r.p);
      this.u.hot.value.z = 0;
      this.u.ping.value.z = -1;
      if (this.open) this.pick(this.open);
      this.net();
      this.mark();
      if (this.trail) this.road(...this.trail);
    },
    // the nanites let go and settle again, square by square
    again() {
      for (const q of this.tiles.values()) q.born = this.u.t.value + Math.hypot(q.cx, q.cz) / 4600;
      for (const q of this.tiles.values()) this.put(q);
    },
    // a ring of light going out over the city from a place just saved
    ping(p) {
      this.u.ping.value.set(...toXZ(p), 0);
    },
    // the pointer draws the nanites to it
    stir(p, much) {
      const h = this.u.hot.value;
      [h.x, h.y] = toXZ(p);
      h.z = Math.min(1, h.z + much);
    },
    // the open place stands out in its own colour
    pick(p) {
      this.open = p;
      if (!p || p.flat) return void (this.u.sel.value.z = -1);
      this.u.sel.value.set(...toXZ(p), 55);
      this.u.sc.value.set(...rgb(p.color));
    },
    // away from his own places the nanites settle round wherever he is looking: whole when the fog is off, half when it is on
    gaze(lng, lat) {
      const r = this.ring[MAXP - 1];
      r.p = { lng, lat };
      const [x, y] = toXZ(r.p);
      if (r.on === undefined || Math.hypot(r.x - x, r.y - y) > 6000) [r.x, r.y] = [x, y];
      r.gx = x;
      r.gy = y;
      r.on = 1;
      r.to = ctx.fog ? 0.34 : 1;
      r.size = ctx.fog ? 1500 : 3400;
    },

    // the neural network: a living line from home to every place, with signals running along it
    net() {
      for (const m of this.netM || []) {
        this.scene.remove(m);
        m.geometry.dispose();
      }
      const P = [],
        A = [],
        K = [];
      // three strands of nanites from one place to the other, each taking its own way over the roofs
      const link = (p, q, ha, hb, ca, cb, on, id) => {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        for (let v = 0; v < 3; v++) {
          const ox = (this.rn() - 0.5) * d * 0.4,
            oz = (this.rn() - 0.5) * d * 0.4,
            hh = Math.min(1500, d * (0.1 + 0.16 * this.rn())),
            n = Math.min(this.small ? 420 : 1700, Math.round((d / (this.small ? 9 : 5)) * (on ? 1 : 0.4)));
          for (let i = 0; i < n; i++) {
            const u = (i + this.rn()) / n,
              b = 4 * u * (1 - u);
            P.push(p[0] + (q[0] - p[0]) * u + ox * b, 30 + ha + (hb - ha) * u + hh * b, p[1] + (q[1] - p[1]) * u + oz * b);
            A.push(u, this.rn(), 4 + b * 10, on + (id % 1 ? 0 : 2));
            K.push(...ca.map((x, k) => x + (cb[k] - x) * u));
          }
        }
      };
      // from home to every place near it, brightest to where he goes most, and between the places he has been
      const home = ctx.home,
        far = (p, q) => Math.hypot(toXZ(p)[0] - toXZ(q)[0], toXZ(p)[1] - toXZ(q)[1]),
        much = (p) => (p.on ? 0.5 + 0.5 * Math.min(1, (p.n || 1) / 6) : 0);
      if (Math.hypot(...toXZ(home || places()[0] || { lng: 0, lat: 0 })) < 80000)
        ctx.spots.forEach((p, i) => {
          if (home && far(p, home) < 40000) link(toXZ(home), toXZ(p), home.up * TALL, p.up * TALL, rgb(GOLD), rgb(p.color), much(p), i);
          const q = p.on && ctx.spots.filter((x) => x.on && x !== p && far(x, p) < 9000).sort((x, y) => far(x, p) - far(y, p))[0];
          if (q && (ctx.spots.indexOf(q) > i || !home)) link(toXZ(p), toXZ(q), p.up * TALL, q.up * TALL, rgb(p.color), rgb(q.color), 0.35, i + 0.5);
        });
      this.netM = [
        this.add(
          new THREE.Points(
            this.geo({ position: [P, 3], a: [A, 4], c: [K, 3] }),
            this.mat(
              `${this.size}attribute vec4 a;attribute vec3 c;void main(){vec3 p=position;float r=a.y*90.,on=mod(a.w,2.);p+=vec3(sin(t*.3+r),cos(t*.26+r*1.7),sin(t*.33+r*2.3))*a.z;float pu=smoothstep(.93,1.,fract(a.x*2.-t*.11+a.y*.02));lay(p,mix(c,vec3(1.,.96,.88),step(.9,a.y)*.6),(.25+.8*fract(a.y*13.))*mix(.35,1.,on)+pu*(.3+on)*1.4,5.,fract(a.y*37.)>.8?a.y:-1.,11.);}`,
              this.dotF,
              this.glow,
            ),
          ),
          9,
        ),
      ];
    },
    // nanites running the road to the open place
    road(path, hex) {
      this.trail = path && [path, hex];
      if (this.roadM) {
        this.scene.remove(this.roadM);
        this.roadM.geometry.dispose();
        this.roadM = null;
      }
      if (!path) return;
      // a ribbon of light, seen faintly even through the buildings in front of it
      const q = path.map(([a, b]) => toXZ({ lng: a, lat: b })),
        P = [],
        A = [],
        S = [],
        I = [];
      let run = 0;
      for (let i = 1; i < q.length; i++) {
        const [a, b] = [q[i - 1], q[i]],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          x = ((b[0] - a[0]) / l) * 11,
          z = ((b[1] - a[1]) / l) * 11,
          v = P.length / 3;
        P.push(a[0], 5, a[1], a[0], 5, a[1], b[0], 5, b[1], b[0], 5, b[1]);
        S.push(-z - x / 2, x - z / 2, z - x / 2, -x - z / 2, -z + x / 2, x + z / 2, z + x / 2, -x + z / 2);
        A.push(run, 1, run, -1, run + l, 1, run + l, -1);
        I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        run += l;
      }
      const g = this.geo({ position: [P, 3], a: [A, 2], s: [S, 2] }),
        U = { ...this.u, L: { value: run }, c: { value: new THREE.Vector3(...rgb(hex)) }, t0: { value: this.u.t.value } },
        make = (much, depthTest) => {
          const m = this.mat(
            `attribute vec2 a,s;varying vec2 q;varying vec3 p;void main(){q=a;p=position;p.xz+=s*clamp(distance(eye,p)/900.,1.,9.);gl_Position=projectionMatrix*vec4(p,1.);}`,
            `uniform float L,t0;uniform vec3 c;varying vec2 q;varying vec3 p;void main(){float h=clamp((t-t0)/2.,0.,1.)*L;if(q.x>h)discard;float e=max(0.,1.-abs(q.y)),pu=smoothstep(.86,1.,fract(q.x/330.-t*.35)),hd=exp(-(h-q.x)/40.);vec3 g=mix(gold,c,smoothstep(.2,1.,q.x/L));gl_FragColor=vec4(g*(pow(e,2.)*.8+pow(e,8.)*1.9)*(.9+1.6*pu+2.*hd)*max(.75,haze(p))*${much},1.);}`,
            { ...this.glow, depthTest },
          );
          m.uniforms = U;
          return new THREE.Mesh(g, m);
        };
      if (calm) U.t0.value = -9;
      this.roadM = new THREE.Group();
      this.roadM.geometry = g;
      for (const m of [make("1.", true), make(".55", false)]) {
        m.frustumCulled = false;
        m.renderOrder = 7;
        this.roadM.add(m);
      }
      this.scene.add(this.roadM);
    },
    // the nearest places tint the city, and the ones he has been to have settled it round them
    rings(now) {
      const near = places()
        .map((p) => ({ p, at: toXZ(p) }))
        .filter((o) => Math.hypot(...o.at) < 30000)
        .sort((a, b) => +!!b.p.on - +!!a.p.on || Math.hypot(...a.at) - Math.hypot(...b.at))
        .slice(0, MAXP - 1);
      const was = new Map(this.ring.slice(0, MAXP - 1).map((r) => [r.id, r.w]));
      for (let i = 0; i < MAXP - 1; i++) {
        const r = this.ring[i],
          o = near[i];
        r.id = o?.p.id;
        r.p = o?.p;
        r.w = (o && was.get(o.p.id)) || 0;
        r.to = o?.p.on ? 1 : 0;
        r.z = !o ? 0 : o.p === ctx.home ? 900 : 640;
        if (o) {
          [r.x, r.y] = o.at;
          this.u.tint.value[i].set(...rgb(o.p.color));
        }
        if (now || calm) r.w = r.to;
      }
    },
    // his own unit, lit at its true height, and the pool in the courtyard
    mark() {
      for (const m of this.marks || []) {
        this.scene.remove(m);
        m.geometry.dispose();
      }
      this.marks = [];
      const o = ctx.home?.own;
      if (!o || Math.hypot(...toXZ(ctx.home)) > 60000) return;
      const at = (p) => toXZ({ lng: p[0], lat: p[1] });
      if (o.unit) {
        const c = o.unit.map(at),
          P = [],
          W = [],
          [lo, hi] = o.at.map((y) => y * TALL),
          mx = c.reduce((s, p) => s + p[0] / c.length, 0),
          mz = c.reduce((s, p) => s + p[1] / c.length, 0),
          out = c.map((p) => {
            const d = Math.hypot(p[0] - mx, p[1] - mz);
            return [p[0] + ((p[0] - mx) / d) * 0.5, p[1] + ((p[1] - mz) / d) * 0.5];
          });
        out.forEach((a, i) => {
          const b = out[(i + 1) % out.length];
          P.push(a[0], lo, a[1], b[0], lo, b[1], b[0], hi, b[1], a[0], lo, a[1], b[0], hi, b[1], a[0], hi, a[1]);
          W.push(a[0], lo, a[1], b[0], lo, b[1], a[0], hi, a[1], b[0], hi, b[1], a[0], lo, a[1], a[0], hi, a[1]);
        });
        for (let i = 1; i < out.length - 1; i++) P.push(out[0][0], hi, out[0][1], out[i][0], hi, out[i][1], out[i + 1][0], hi, out[i + 1][1]);
        const v = `varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*vec4(p,1.);}`;
        this.marks.push(
          this.add(
            new THREE.Mesh(
              this.geo({ position: [P, 3] }),
              this.mat(v, `varying vec3 p;void main(){float b=.8+.2*sin(t*1.6);gl_FragColor=vec4(vec3(1.6,1.2,.62)*b,1.);}`, {
                polygonOffset: true,
                polygonOffsetFactor: -1,
                polygonOffsetUnits: -1,
              }),
            ),
            3,
          ),
          this.add(new THREE.LineSegments(this.geo({ position: [W, 3] }), this.mat(v, `varying vec3 p;void main(){gl_FragColor=vec4(1.,.96,.86,1.);}`)), 3),
          this.add(
            new THREE.Points(
              this.geo({ position: [[mx, (lo + hi) / 2, mz], 3] }),
              this.mat(
                `varying float A;void main(){A=1.;gl_Position=projectionMatrix*vec4(position,1.);gl_PointSize=clamp(foc*60./gl_Position.w,20.*px,150.*px);}`,
                `varying float A;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(gold*pow(max(0.,1.-d),2.4)*(.55+.15*sin(t*1.6))*A,1.);}`,
                { ...this.glow, depthTest: false },
              ),
            ),
            8,
          ),
        );
      }
      if (o.pool) {
        const c = o.pool.map(at),
          P = [];
        for (let i = 1; i < c.length - 1; i++) for (const p of [c[0], c[i], c[i + 1]]) P.push(p[0], 0.6, p[1]);
        this.marks.push(
          this.add(
            new THREE.Mesh(
              this.geo({ position: [P, 3] }),
              this.mat(
                `varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*vec4(p,1.);}`,
                `varying vec3 p;void main(){float w=sin(p.x*1.7+t*1.3)*sin(p.z*1.9-t);gl_FragColor=vec4(mix(vec3(.05,.24,.42),vec3(.22,.52,.75),.5+.5*w),1.);}`,
              ),
            ),
            3,
          ),
        );
      }
    },
    // the hour and the sky over it. day and dusk run 0 to 1; murk is fog and falling snow, white is snow lying on the roofs
    light({ day, dusk, murk, white = 0, sun, noon = 0, low = 0 }) {
      const U = this.u;
      U.day.value = day;
      U.dusk.value = dusk;
      U.murk.value = murk;
      U.white.value = white;
      if (sun) U.sun.value.set(...sun);
      U.noon.value = noon;
      U.low.value = low;
      this.map?.triggerRepaint();
    },
    // how busy the streets are: the share of cars out on each kind of street, and how fast they go
    streets(dens, speed) {
      this.u.dens.value.set(...dens);
      this.speed = speed;
    },
    // rain or snow falling round wherever he looks
    weather({ rain = 0, snow = 0, storm = false } = {}) {
      this.storm = storm && !calm;
      if (!this.storm) this.u.flash.value = 0;
      if (this.sky3) {
        this.scene.remove(this.sky3);
        this.sky3.geometry.dispose();
        this.sky3 = null;
      }
      if (calm || (rain < 0.03 && snow < 0.03)) return;
      const n = Math.round((small ? 900 : 2600) * Math.max(0.3, snow || rain)),
        P = [],
        A = [];
      for (let i = 0; i < n; i++) {
        const v = [this.rn() - 0.5, this.rn(), this.rn() - 0.5],
          s = this.rn();
        P.push(...v);
        A.push(s, 0);
        if (!snow) {
          P.push(...v);
          A.push(s, 1);
        }
      }
      const g = this.geo({ position: [P, 3], a: [A, 2] }),
        // the box it falls in grows with the view, in steps, so it is there from the rooftops and from over the whole city
        wrap = `float B=900.*exp2(clamp(ceil(log2(distance(eye,vec3(mid.x,0.,mid.y))/800.)),0.,5.)),H=.47*B,k=B/900.;vec3 p=position*vec3(B,H,B);p.xz=mod(p.xz-mid,B)-.5*B+mid;`;
      this.sky3 = this.add(
        snow
          ? new THREE.Points(
              g,
              this.mat(
                `${this.size}attribute vec2 a;void main(){vec4 c;${wrap}p.y=mod(p.y-t*k*(9.+8.*a.x),H);p.xz+=vec2(sin(t*.7+a.x*40.),cos(t*.5+a.x*60.))*7.*k;float e=1.-smoothstep(.37*B,.5*B,distance(p.xz,mid));c=vec4(vec3(.86,.92,1.),e*.8);float S=clamp(foc*2.6*k/max(1.,distance(p,eye)),1.6*px,9.*px);vg=vec2(-1.,S);vc=c;gl_Position=projectionMatrix*vec4(p,1.);gl_PointSize=S;}`,
                this.dotF,
                this.glow,
              ),
            )
          : new THREE.LineSegments(
              g,
              this.mat(
                `attribute vec2 a;varying float A;void main(){${wrap}p.y=mod(p.y-t*k*(150.+60.*a.x),H)+a.y*11.*k;p.x+=a.y*1.6*k;A=(1.-smoothstep(.37*B,.5*B,distance(p.xz,mid)))*(.1+.3*a.y);gl_Position=projectionMatrix*vec4(p,1.);}`,
                `varying float A;void main(){gl_FragColor=vec4(vec3(.62,.72,.92)*A,1.);}`,
                this.glow,
              ),
            ),
        10,
      );
    },
    // places added, taken away or visited: colours, rings and lines follow, and only the squares they stand on are cut again
    spots(was) {
      const key = (p) => (p.flat ? "" : p.color),
        old = new Map(was.map((p) => [p.id, p]));
      for (const p of places()) {
        const q = old.get(p.id);
        if (!q || key(q) !== key(p) || q.lng !== p.lng || q.lat !== p.lat || JSON.stringify(q.own) !== JSON.stringify(p.own)) this.recut(p);
        old.delete(p.id);
      }
      for (const p of old.values()) this.recut(p);
      for (const r of this.ring) if (r.p) r.p = places().find((p) => p.id === r.id) || r.p;
      this.rings();
      this.net();
      this.mark();
      this.map?.triggerRepaint();
    },
    dispose() {
      for (const w of this.hands) w.terminate();
      for (const q of [...this.tiles.values()]) this.drop(q);
      for (const id of [...this.jams.keys()]) this.jam(id);
      this.scene.traverse((o) => o.geometry?.dispose());
      this.rt?.dispose();
      this.r?.dispose();
      this.gone = true;
    },
    // between two frames when nothing is touched: the lights keep running, and a slow machine is left three quarters of its time
    rest(n) {
      const took = performance.now() - n;
      this.cost = (this.cost || took) * 0.8 + took * 0.2;
      return this.lite ? Math.min(200, Math.max(60, this.cost * 3)) : 28;
    },
    // a machine that can't keep up gets a softer picture and fewer nanites, one step at a time
    pace(n, busy) {
      const gap = n - (this.last || n);
      this.last = n;
      if (!busy || gap > 400 || document.hidden) return (this.slow = this.seen = 0);
      this.seen = (this.seen || 0) + 1;
      this.slow = (this.slow || 0) + gap;
      if (this.seen < 45) return;
      const ms = this.slow / this.seen;
      this.slow = this.seen = 0;
      if (ms < 30 || this.lite > 2) return;
      this.lite++;
      const map = this.map;
      setTimeout(() => map.setPixelRatio(Math.min(map.getPixelRatio(), [0, 2, 1.5, 1][this.lite])), 0);
      for (const q of this.tiles.values()) for (const p of q.m || []) if (p.isPoints) this.thin(p);
    },
    onAdd(map, gl) {
      this.map = map;
      this.gl = gl;
      this.r = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      this.r.autoClear = false;
      // asking a program for its errors holds the whole page until it is built: up to a second each on some computers
      this.r.debug.checkShaderErrors = import.meta.env?.DEV ?? false;
      this.base = new THREE.Matrix4();
      this.recentre(...this.start);
      this.was = performance.now();
    },
    /*
     * Each look is built by the graphics card's driver before its first use, and the page would stand still for it. So
     * they are built in the background, one at a time (the map's own wait in the same line), the ones he sees first
     * first, and whatever is still being built is left out of the picture until it is ready.
     */
    fit(o) {
      const m = o.material,
        had = this.fits.get(m);
      if (had !== undefined) return had;
      this.fits.set(m, false);
      this.queue.push(o);
      this.build();
      return false;
    },
    async build() {
      if (this.busy) return;
      this.busy = true;
      const looks = Object.values(this.look),
        turn = (o) => (o.parent === this.finish || o.renderOrder < 0 ? -1 : (looks.indexOf(o.material) + 99) % 99);
      while (this.queue.length && !this.gone) {
        const o = this.queue.sort((a, b) => turn(a) - turn(b)).shift(),
          last = o.parent === this.finish;
        // built for the picture it will be drawn into; put back at once, the map is using the same card
        this.r.setRenderTarget(last ? null : this.rt);
        const done = this.r.compileAsync(o, this.cam, last ? this.finish : this.scene);
        this.r.setRenderTarget(null);
        this.r.resetState();
        await done.catch(() => {});
        this.fits.set(o.material, true);
        this.map?.triggerRepaint();
      }
      this.busy = false;
    },
    // the picture the city is drawn on: sharp enough to read, and no bigger, since the names are drawn on the map's own
    canvas(w, h) {
      const k = Math.min(1, [1.5, 1.25, 1, 0.75][this.lite] / this.map.getPixelRatio()),
        a = Math.max(4, Math.round(w * k)),
        b = Math.max(4, Math.round(h * k)),
        many = this.lite > 1 ? 0 : 4;
      if (!this.rt || this.rt.samples !== many) {
        this.rt?.dispose();
        this.rt = new THREE.WebGLRenderTarget(a, b, { samples: many, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      } else if (this.rt.width !== a || this.rt.height !== b) this.rt.setSize(a, b);
      return [a, b, k];
    },
    render(gl, args) {
      if (this.gone) return;
      const n = performance.now(),
        dt = Math.min(0.2, (n - this.was) / 1000),
        U = this.u,
        map = this.map;
      this.was = n;
      U.t.value += calm ? 0 : dt;
      if (this.storm && ctx.flash) U.flash.value = ctx.flash(Date.now() / 1000);
      U.run.value = (U.run.value + (calm ? 0 : dt * 13 * this.speed)) % 40000;
      let moving = false;
      for (const r of this.ring) {
        const d = (r.to || 0) - r.w;
        if (Math.abs(d) > 0.002) {
          r.w += d * (calm ? 1 : Math.min(1, dt * 1.1));
          moving = true;
        } else r.w = r.to || 0;
        if (r.gx !== undefined) {
          // the settled ground follows his look, a little behind it
          const e = calm ? 1 : Math.min(1, dt * 1.6);
          r.x += (r.gx - r.x) * e;
          r.y += (r.gy - r.y) * e;
          r.z = r.size;
          if (Math.hypot(r.gx - r.x, r.gy - r.y) > 4) moving = true;
        }
      }
      const h = U.hot.value,
        o = U.ping.value;
      h.z = Math.max(0, h.z - dt * 0.6);
      if (o.z >= 0) o.z = o.z > 1600 ? -1 : o.z + dt * 620;
      if (h.z || o.z >= 0) moving = true;
      const c = map.getCenter(),
        z = map.getZoom(),
        shown = Math.max(0, Math.min(1, (z - SHOW + 0.5) / 0.5));
      if (!shown) return;
      let m = toXZ(c);
      if (Math.hypot(...m) > 30000) {
        this.recentre(c.lng, c.lat);
        m = toXZ(c);
      }
      const M = args.defaultProjectionData,
        P = this.cam.projectionMatrix.fromArray(M.projectionTransition ? M.fallbackMatrix : M.mainMatrix).multiply(this.base),
        [w, tall, k] = this.canvas(gl.drawingBufferWidth, gl.drawingBufferHeight);
      U.inv.value.copy(P).invert();
      // where the camera stands: the one point its matrix sends to no depth at all
      const e = P.elements,
        A = (this.A ||= new THREE.Matrix3()).set(e[0], e[4], e[8], e[1], e[5], e[9], e[3], e[7], e[11]);
      U.eye.value.set(-e[12], -e[13], -e[15]).applyMatrix3(A.invert());
      const off = Math.hypot(U.eye.value.x - m[0], U.eye.value.y, U.eye.value.z - m[1]);
      U.mid.value.set(...m);
      U.px.value = map.getPixelRatio() * k;
      U.foc.value = (tall / 2) * 3;
      U.deep.value = Math.max(4600, off * 1.75);
      // never past the squares that are there
      U.far.value = (1 / N0 / AT.s) * (this.small ? 2.1 : 2.9);
      const b = (map.getBearing() * Math.PI) / 180;
      U.look.value.set(Math.sin(b), -Math.cos(b));
      if (this.sky3) this.sky3.visible = z > 14.2;
      const ride = this.riding ? 1 : 0,
        R = U.ride.value;
      R.set(Math.sin(b), -Math.cos(b), calm ? ride : R.z + Math.sign(ride - R.z) * Math.min(Math.abs(ride - R.z), dt * 0.9));
      if (R.z !== ride) moving = true;
      const F = (this.F ||= new THREE.Frustum()).setFromProjectionMatrix(P).planes;
      const ball = (this.ball ||= new THREE.Vector3());
      for (const q of [...this.tiles.values(), ...this.jams.values()]) {
        const r = q.S * 0.72 + 120;
        ball.set(q.cx, 60, q.cz);
        let see = Math.hypot(q.cx - m[0], q.cz - m[1]) < U.far.value + r;
        // the four side planes only: the map's near and far are its own business
        for (let i = 0; i < 4 && see; i++) if (F[i].distanceToPoint(ball) < -r) see = false;
        for (const x of q.m || []) x.visible = see;
        if (q.state !== "up" && !q.plot && n - q.asked > 120) {
          q.plot = this.add(new THREE.Mesh(this.plotG, this.look.plot), 1);
          q.plot.matrixAutoUpdate = q.plot.matrixWorldAutoUpdate = false;
          this.put(q);
        }
        if (q.plot || (q.state === "up" && U.t.value - q.born < 3)) moving = true;
      }
      this.pace(n, moving || map.isMoving());
      const r = this.r;
      r.resetState();
      const [quad] = this.finish.children,
        first = this.fit(quad),
        out = [];
      // the sky and the ground come before the city, and nothing is shown until they stand
      let ground = true;
      for (const x of this.scene.children)
        for (const o of x.isGroup ? x.children : [x]) {
          const ok = this.fit(o);
          if (!ok && o.renderOrder < 0) ground = false;
          if (!ok && o.visible) out.push(o);
        }
      if (!first || !ground) return;
      for (const o of out) o.visible = false;
      r.setRenderTarget(this.rt);
      r.clear();
      r.render(this.scene, this.cam);
      for (const o of out) o.visible = true;
      r.setRenderTarget(null);
      r.setPixelRatio(1);
      r.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      this.pu.T.value = this.rt.texture;
      this.pu.R.value.set(w, tall);
      this.pu.m.value = shown;
      r.render(this.finish, this.finishCam);
      r.resetState();
      if (calm && !moving) return;
      // full speed while something is settling or the map is moving, gentler when it is only idling
      if (moving || map.isMoving()) map.triggerRepaint();
      else if (this.off) return;
      else if (!document.hidden) setTimeout(() => !this.gone && map.triggerRepaint(), this.rest(n));
      else document.addEventListener("visibilitychange", () => map.triggerRepaint(), { once: true });
    },
  };
  return City;
}
