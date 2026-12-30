"""The places the bookcase stands in (#1393). python place.py <folder> tower|wheel|orrery 1600 1200 40, with bpy installed."""
import bpy, math, sys, random
which, W, H, SPP = sys.argv[-4], int(sys.argv[-3]), int(sys.argv[-2]), int(sys.argv[-1])
random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; C=bpy.context.collection
def mat(n,col,rough=.5,metal=0,emit=0,noise=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*col,1); b.inputs['Emission Strength'].default_value=emit
    if noise:
        N=m.node_tree.nodes; L=m.node_tree.links; t=N.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=noise; t.inputs['Detail'].default_value=8
        r=N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color=(*[c*.45 for c in col],1); r.color_ramp.elements[1].color=(*[c*1.4 for c in col],1)
        co=N.new('ShaderNodeTexCoord'); L.new(co.outputs['Object'],t.inputs['Vector']); L.new(t.outputs['Fac'],r.inputs['Fac']); L.new(r.outputs['Color'],b.inputs['Base Color'])
        bu=N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.25; L.new(t.outputs['Fac'],bu.inputs['Height']); L.new(bu.outputs['Normal'],b.inputs['Normal'])
    return m
wood=mat('wood',(.09,.04,.018),.38,noise=3); stone=mat('stone',(.12,.1,.085),.6,noise=2); brass=mat('brass',(.75,.45,.16),.25,1)
lamp=mat('lamp',(1,.6,.25),emit=28); dark=mat('dark',(.02,.02,.025),.35); steel=mat('steel',(.07,.075,.09),.45,.8,noise=4)
def box(p,s,m,r=0,bev=.02):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p,rotation=(0,0,r)); o=bpy.context.object; o.scale=s; o.data.materials.append(m)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=2
    return o
def lathe(prof,m,seg=128,a0=0,a1=2*math.pi):
    vs=[];fs=[];n=len(prof)
    for i in range(seg+1):
        a=a0+(a1-a0)*i/seg
        for r,z in prof: vs.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(seg):
        for j in range(n-1): k=i*n+j; fs.append((k,k+1,k+n+1,k+n))
    me=bpy.data.meshes.new('l'); me.from_pydata(vs,[],fs); me.polygons.foreach_set('use_smooth',[False]*len(fs)); o=bpy.data.objects.new('l',me); me.materials.append(m); C.objects.link(o); return o
def light(kind,p,e,col,size=1,rot=(0,0,0)):
    d=bpy.data.lights.new('x',kind); d.energy=e; d.color=col
    if kind=='AREA': d.size=size
    if kind=='SPOT': d.spot_size=size; d.spot_blend=.5
    if kind=='POINT': d.shadow_soft_size=size
    o=bpy.data.objects.new('x',d); o.location=p; o.rotation_euler=rot; C.objects.link(o); return o
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); C.objects.link(co); S.camera=co
def look(p,t,lens,f=None,ap=1.4):
    from mathutils import Vector
    co.location=p; co.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler(); cam.lens=lens
    if f: cam.dof.use_dof=True; cam.dof.focus_distance=f; cam.dof.aperture_fstop=ap
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(.05,.09,.2,1); bg.inputs[1].default_value=.25
def fog(d,size=80,z=0):
    m=bpy.data.materials.new('fog'); m.use_nodes=True; N=m.node_tree.nodes; N.remove(N['Principled BSDF']); v=N.new('ShaderNodeVolumeScatter'); v.inputs['Density'].default_value=d; v.inputs['Anisotropy'].default_value=.45
    m.node_tree.links.new(v.outputs[0],N['Material Output'].inputs['Volume']); o=box((0,0,z),(size,size,size),m,bev=0); return o
if which=='tower':
    # A round library hall: galleries on arches, floor on floor, lamps on every pier.
    R=13; B=24; H0=5.2; many={}
    for k in range(-4,5):
        z=k*H0
        lathe([(R-1.6,z-.35),(R-1.6,z-.1),(R-1.75,z-.05),(R-1.75,z+.12),(R-1.6,z+.16),(R+1.2,z+.16)],stone,192)
        lathe([(R-1.6,z-.35),(R+1.2,z-.35)],wood,192)
        lathe([(R-1.68,z+1.22),(R-1.6,z+1.3),(R-1.52,z+1.22),(R-1.6,z+1.14),(R-1.68,z+1.22)],brass,192)
        for i in range(B*6):
            a=i/(B*6)*2*math.pi
            if math.sin(a)<-.2: continue
            many.setdefault('brass',[]).append((((R-1.6)*math.cos(a),(R-1.6)*math.sin(a),z+.68),(.035,.035,1.05),a))
        for i in range(B):
            a=(i+.5)/B*2*math.pi
            if math.sin(a)<-.2: continue
            c,s=math.cos(a),math.sin(a)
            box(((R-.2)*c,(R-.2)*s,z+H0/2),(.7,.5,H0),wood,a,.05)
            box(((R-.75)*c,(R-.75)*s,z+H0/2),(.3,.3,H0-.6),stone,a,.05)
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.13,location=((R-1.05)*c,(R-1.05)*s,z+2.9)); bpy.context.object.data.materials.append(lamp)
            light('POINT',((R-1.3)*c,(R-1.3)*s,z+2.9),34,(1,.58,.26),.2)
            # The bay beyond: shelves in the shade, or a tall window to the night.
            a2=i/B*2*math.pi; c2,s2=math.cos(a2),math.sin(a2)
            for q in range(5): box(((R+1)*c2,(R+1)*s2,z+.6+q*.85),(.5,2.9,.06),wood,a2,0)
            for q in range(4):
                y=-1.35
                while y<1.35:
                    t=random.uniform(.05,.14); h=random.uniform(.45,.7)
                    spines=globals().get('SP')
                    if not spines:
                        SP=spines=[mat('s%d'%j,cl,.5) for j,cl in enumerate([(.13,.03,.025),(.03,.05,.1),(.03,.07,.045),(.12,.075,.03),(.06,.03,.08),(.16,.12,.07)])]
                    m=random.choice(spines)
                    x=(R+.85); px=x*c2-y*s2; py=x*s2+y*c2
                    many.setdefault(m.name,[]).append(((px,py,z+.66+q*.85+h/2),(.35,t*.94,h),a2)); y+=t
    for n,L_ in many.items():
        vs=[];fs=[]
        for (x,y,z),(sx,sy,sz),a in L_:
            k=len(vs); c,sn=math.cos(a),math.sin(a)
            for dx,dy,dz in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]:
                p,q=dx*sx/2,dy*sy/2; vs.append((x+p*c-q*sn,y+p*sn+q*c,z+dz*sz/2))
            fs+=[(k,k+3,k+2,k+1),(k+4,k+5,k+6,k+7),(k,k+1,k+5,k+4),(k+1,k+2,k+6,k+5),(k+2,k+3,k+7,k+6),(k+3,k,k+4,k+7)]
        me=bpy.data.meshes.new(n); me.from_pydata(vs,[],fs); me.materials.append(bpy.data.materials[n]); C.objects.link(bpy.data.objects.new(n,me))
    look((0,-9,0),(0,6,.0),26,17,.5)
    light('AREA',(0,2,19),2600,(.5,.65,1),7)
    fog(.006,50)
elif which=='wheel':
    # A great engine hall at night: riveted ribs, a round window, beams of light through the haze.
    for k in range(9):
        y=k*4.2
        n=26
        for i in range(n):
            a=math.pi*i/(n-1); r=11
            o=box((r*math.cos(a),y,r*math.sin(a)*1.0+2),(1.0,.5,1.5),steel,0,.04); o.rotation_euler=(0,-a+math.pi/2+math.pi/2,0)
            if i%2==0:
                o=box((10.3*math.cos(a),y-.3,10.3*math.sin(a)+2),(.16,.16,.16),brass,0,.05)
        for x in (-11,11): box((x,y,-3),(1.3,.9,10),steel,0,.06)
        for x in (-10.1,10.1):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.2,location=(x,y,1.2)); bpy.context.object.data.materials.append(lamp); light('POINT',(x*.97,y-.2,1.2),130,(1,.55,.22),.25)
    lathe([(11.8,-1)]*1+[(11.8,38)],dark,64).rotation_euler=(-math.pi/2,0,0)
    box((0,18,-6),(24,44,.3),dark,0,0)
    # the window
    y=36; glass=mat('glass',(.25,.42,.9),emit=1.1)
    bpy.ops.mesh.primitive_circle_add(vertices=96,radius=6.4,fill_type='NGON',location=(0,y,3.5),rotation=(math.pi/2,0,0)); bpy.context.object.data.materials.append(glass)
    for rr in (6.5,4.2,1.6):
        bpy.ops.mesh.primitive_torus_add(major_radius=rr,minor_radius=.16,major_segments=96,location=(0,y-.2,3.5),rotation=(math.pi/2,0,0)); bpy.context.object.data.materials.append(steel)
    for i in range(12):
        a=i/12*math.pi; o=box((0,y-.2,3.5),(13,.2,.2),steel,0,0); o.rotation_euler=(0,a,0)
    light("AREA",(0,y-1,3.5),2600,(.35,.55,1),10,(-math.pi/2,0,0))
    for x,yy in ((-6,8),(6,12),(-3,20),(5,26)): light('SPOT',(x,yy,11.5),5200,(1,.7,.4),.55,(math.radians(8),math.radians(-x*2.5),0))
    look((0,-7,1.2),(0,20,2.4),24,20,1)
    fog(.011,90)
else:
    # An observatory: a ribbed dome, brass meridians, its shutter open on the stars.
    R=14
    prof=[(R*math.cos(t),R*math.sin(t)) for t in [i/28*math.pi/2 for i in range(29)]]
    gap=math.radians(17); shell=mat('shell',(.035,.05,.085),.45,.3,noise=1.5)
    lathe(prof,shell,96,math.pi/2+gap,2*math.pi+math.pi/2-gap)
    for i in range(24):
        a=i/24*2*math.pi+math.pi/24
        if abs(a-math.pi/2)<gap: continue
        lathe([(r*.985,z*.985) for r,z in prof],brass if i%2 else steel,1,a-.008,a+.008)
    for t in (12,28,46,64):
        t=math.radians(t); r,z=R*math.cos(t)*.98,R*math.sin(t)*.98
        lathe([(r,z-.09),(r-.12,z),(r,z+.09)],brass,192,math.pi/2+gap,2*math.pi+math.pi/2-gap)
    for s in (-1,1):
        a=math.pi/2+s*gap; lathe([(r*.97,z*.97) for r,z in prof],brass,2,a-.018,a+.018)
    lathe([(R+.2,-9),(R+.2,0)],stone,96); lathe([(R-.5,-.5),(R-.7,-.3),(R-.7,.1),(R-.1,.25)],wood,192); lathe([(R-.72,-.1),(R-.8,-.02),(R-.72,.06)],brass,192)
    for i in range(36):
        a=i/36*2*math.pi; c,s=math.cos(a),math.sin(a)
        box(((R-.1)*c,(R-.1)*s,-4.6),(.5,.6,8.4),stone,a,.06)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.09,location=((R-.6)*c,(R-.6)*s,-1.3)); bpy.context.object.data.materials.append(lamp); light('POINT',((R-.9)*c,(R-.9)*s,-1.3),16,(1,.55,.24),.15)
    bpy.ops.mesh.primitive_circle_add(vertices=96,radius=R,fill_type='NGON',location=(0,0,-9)); bpy.context.object.data.materials.append(dark)
    light('POINT',(0,0,0),1500,(1,.6,.28),1.6)
    # stars and a faint band of the milky way
    N=w.node_tree.nodes; L=w.node_tree.links; tc=N.new('ShaderNodeTexCoord'); v=N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value=110; L.new(tc.outputs['Generated'],v.inputs['Vector'])
    m1=N.new('ShaderNodeMapRange'); m1.inputs[1].default_value=.0; m1.inputs[2].default_value=.09; m1.inputs[3].default_value=1; m1.inputs[4].default_value=0; L.new(v.outputs['Distance'],m1.inputs[0])
    n=N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=2.2; n.inputs['Detail'].default_value=9; L.new(tc.outputs['Generated'],n.inputs['Vector'])
    r=N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.42; r.color_ramp.elements[0].color=(.004,.008,.025,1); r.color_ramp.elements[1].position=.75; r.color_ramp.elements[1].color=(.09,.13,.3,1); L.new(n.outputs['Fac'],r.inputs['Fac'])
    ad=N.new('ShaderNodeMixRGB'); ad.blend_type='ADD'; ad.inputs[0].default_value=1; L.new(r.outputs[0],ad.inputs[1]); mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; mu.inputs[1].default_value=9; L.new(m1.outputs[0],mu.inputs[0]); L.new(mu.outputs[0],ad.inputs[2]); L.new(ad.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=1
    look((0,-9.5,-1.5),(0,8,4.2),22)
    fog(.004,60)
S.render.engine='CYCLES'; cy=S.cycles; cy.samples=SPP; cy.use_denoising=True; cy.max_bounces=5; cy.volume_bounces=0; cy.volume_step_rate=4 if hasattr(cy,'volume_step_rate') else 1; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.04; cy.sample_clamp_indirect=4
S.render.resolution_x=W; S.render.resolution_y=H; S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.render.image_settings.file_format='PNG'; S.render.filepath=sys.argv[-5]+f"/{which}.png"
bpy.ops.render.render(write_still=True)
