"""Original summon rigs. Render with Blender 4.3 in background mode.
blender -b -t 2 -P tools/summons.py -- shark /path/to/frames [single_frame]
montage /path/to/frames/shark??.png -tile 6x4 -geometry +0+0 -background none -quality 90 assets/fx/shark.webp
Repeat for boar and grub. Atlas coordinates are read in src/choreography.js.
Coordinates are in model space. Local +X is the direction of attack.
"""
import bpy
from math import pi, cos, sin, atan2, sqrt
from mathutils import Vector
import random, sys
from pathlib import Path

args = sys.argv[sys.argv.index('--')+1:]
model, dest = args[:2]
dest = Path(dest)
dest.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_x = 384
scene.render.resolution_y = 288
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Sky')
scene.world.color = (.42,.49,.58)

def add(o,p,parent=None):
    scene.collection.objects.link(o)
    o.parent = parent
    o.location = p
    return o

def joint(p,parent=None):
    return add(bpy.data.objects.new('joint',None),p,parent)

def aim(o,p):
    o.rotation_euler = (Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()

def light(p,power,tint,width):
    src = bpy.data.lights.new('studio','AREA')
    src.energy,src.color,src.size = power,tint,width
    aim(add(bpy.data.objects.new('softbox',src),p),(0,0,0))

light((4,-4,6),700,(1,.81,.61),4.5)
light((-3,2,4),1050,(.47,.82,1),3)
light((2,3,-1),760,(1,.59,.22),3)
light((-3,-4,-2),190,(.47,.7,1),3)
cam = bpy.data.cameras.new('Cam')
scene.camera = add(bpy.data.objects.new('Cam',cam),(1.8,-10,1.1))
cam.type = 'ORTHO'
cam.ortho_scale = 6.4
aim(scene.camera,(0,0,0))

def mat(name,color,metal=0,rough=.42,emit=0,grain=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    main = n.get('Principled BSDF')
    main.inputs['Base Color'].default_value = (*color,1)
    main.inputs['Metallic'].default_value = metal
    main.inputs['Roughness'].default_value = rough
    if emit:
        main.inputs['Emission Color'].default_value = (*color,1)
        main.inputs['Emission Strength'].default_value = emit
    if grain:
        tex=n.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = grain
        tex.inputs['Detail'].default_value = 3
        ramp=n.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color=(*(v*.32 for v in color),1)
        ramp.color_ramp.elements[1].color=(*color,1)
        link=m.node_tree.links.new
        link(tex.outputs['Fac'],ramp.inputs[0])
        link(ramp.outputs[0],main.inputs['Base Color'])
        bump=n.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value=.21
        bump.inputs['Distance'].default_value=.04
        link(tex.outputs['Fac'],bump.inputs['Height'])
        link(bump.outputs[0],main.inputs['Normal'])
    return m

bone=mat('Ivory',(.94,.81,.51),.1,.29)
black=mat('Jet',(.007,.004,.01),.2,.23)
eye=mat('Flare',(1,.14,.014),0,.15,3)
gold=mat('Bronze',(.72,.29,.042),.74,.23)
iron=mat('Blued steel',(.12,.16,.19),.8,.23)
ivory=mat('Pearl',(.88,.96,1),.08,.25)
root = joint((0,0,0))

def mesh(verts,faces,m,parent=root,smooth=True):
    geo = bpy.data.meshes.new(m.name)
    geo.from_pydata(verts,[],faces)
    geo.materials.append(m)
    geo.update()
    o = add(bpy.data.objects.new(m.name,geo),(0,0,0),parent)
    for f in geo.polygons: f.use_smooth=smooth
    return o

def orb(p,r,m,parent=root,rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=14)
    o = bpy.context.object
    o.parent=parent
    o.location=p
    o.scale=r
    o.rotation_euler=rot
    o.data.materials.append(m)
    for f in o.data.polygons: f.use_smooth=True
    return o

def rod(a,b,r1,r2,m,parent=root,sides=12):
    A,B=Vector(a),Vector(b)
    bpy.ops.mesh.primitive_cone_add(vertices=sides,radius1=r1,radius2=r2,depth=(B-A).length)
    o=bpy.context.object
    o.parent=parent
    o.location=(A+B)/2
    o.rotation_euler=(B-A).to_track_quat('Z','Y').to_euler()
    o.data.materials.append(m)
    for f in o.data.polygons:f.use_smooth=len(f.vertices)==4
    return o

def ribbon(points,radii,m,parent=root):
    for a,b,r,q in zip(points,points[1:],radii,radii[1:]):
        rod(a,b,r,q,m,parent)
        if q>.01:orb(b,(q,q,q),m,parent)

def hull(sections,m,parent=root,belly=None):
    # Smooth fusiform mesh via elliptical cross sections.
    verts=[]; faces=[]; n=40
    for x,z,w,h in sections:
        for i in range(n):
            a=2*pi*i/n
            verts.append((x,w*cos(a),z+h*sin(a)))
    for j in range(len(sections)-1):
        for i in range(n):
            a=j*n+i; b=j*n+(i+1)%n
            faces.append([a,b,b+n,a+n])
    o=mesh(verts,faces,m,parent)
    if belly:
        o.data.materials.append(belly)
        for i,f in enumerate(o.data.polygons):
            if sin(2*pi*(i+.5)/n) < -.28+.1*sin((i//n)*2.2): f.material_index=1
    mod=o.modifiers.new('Fair surface','SUBSURF')
    mod.levels=mod.render_levels=2
    return o

def fin(outline,m,parent=root,axis=(0,.065,0)):
    ctr=sum((Vector(p) for p in outline),Vector())/len(outline)
    verts=list(outline)+[ctr+Vector(axis),ctr-Vector(axis)]
    n=len(outline)
    fs=[[i,(i+1)%n,n] for i in range(n)]+[[(i+1)%n,i,n+1] for i in range(n)]
    o=mesh(verts,fs,m,parent)
    bevel=o.modifiers.new('Edge','BEVEL')
    bevel.width=.024;bevel.segments=3
    return o

def shark():
    skin=mat('Shark skin',(.076,.218,.32),.24,.32,grain=12)
    slate=mat('Fin tips',(.018,.064,.11),.22)
    pale=mat('Underbelly',(.61,.81,.87),.1)
    gums=mat('Mouth',(.19,.011,.02),.04,.31)
    body=hull([(-2.32,.08,.01,.01),(-2.16,.07,.115,.112),(-1.68,.03,.154,.215),(-1.32,.05,.22,.29),(-.52,.08,.4,.5),(.13,.07,.53,.63),(.71,.06,.61,.68),(1.02,.06,.59,.62),(1.24,.11,.53,.51),(1.49,.195,.49,.32),(1.96,.23,.31,.19),(2.31,.165,.16,.073),(2.43,.131,.01,.008)],skin,belly=pale)
    fin([(-.72,0,.39),(-.42,0,.85),(-.49,0,1.46),(-.19,0,1.26),(.49,0,.52)],skin)
    fin([(-1.79,0,.16),(-1.8,0,.46),(-1.44,0,.2)],slate)
    tail=joint((-2.08,0,.065),root)
    fin([(.16,0,.091),(-.82,0,1.08),(-.61,0,.32),(-.39,0,.02),(-.53,0,-.22),(-.71,0,-.81),(.14,0,-.08)],skin,tail)
    jaw=joint((1.3,0,-.215),root)
    hull([(-.31,.02,.15,.035),(-.06,-.12,.45,.2),(.18,-.092,.45,.18),(.66,-.018,.31,.11),(.87,.018,.11,.045),(.88,.021,.008,.002)],pale,jaw)
    orb((.33,.028,0),(.51,.36,.08),gums,jaw)
    orb((1.72,0,-.002),(.53,.37,.096),gums,root,(0,-.217,0))
    for s in [-1,1]:
        fin([(.9,s*.31,-.19),(.28,s*1.08,-.53),(-.6,s*1.64,-.63),(-.01,s*.63,-.23)],skin,root,(0,0,.08))
        fin([(-.87,s*.13,-.23),(-1.51,s*.54,-.26),(-1.22,s*.16,-.1)],skin,root,(0,0,.044))
        orb((1.63,s*.422,.254),(.142,.058,.096),slate,root,(0,.18,0))
        orb((1.671,s*.461,.224),(.061,.027,.049),eye)
        orb((1.69,s*.486,.226),(.028,.009,.041),black)
        for j in range(5):
            x=1.115-.095*j
            y=.556+.016*j
            ribbon([(x,s*(y-.021),.33),(x-.039,s*y,.174),(x-.045,s*y,-.06),(x,s*(y-.027),-.19)],[.003,.019,.018,.002],slate)
        for j in range(11):
            f=j/10
            x=.11+f*.72
            y=s*(.406-.22*f*f)
            z=-.126+.217*f
            rod((1.3+x,y,z+.045),(1.28+x,y,z-.117),.05,0,ivory)
            rod((x,y,.031),(x-.026,y,.176),.044,0,bone,jaw)
    original=[v.co.copy() for v in body.data.vertices]
    def pose(t):
        root.rotation_euler=(.13+.23*sin(t*2*pi),-.06,-.33+.3*sin(t*2*pi))
        tail.rotation_euler.z=.57*sin(t*4*pi-.3)
        jaw.rotation_euler.y=.09+.63*sin(t*pi)**2
        for v,co in zip(body.data.vertices,original):
            v.co.y=co.y+.12*max(0,-co.x)*sin(4*pi*t+co.x*1.8)
        tail.location.y=.24*sin(4*pi*t-3.74)
    return pose

def grub():
    cam.ortho_scale=5.25
    green=mat('Jade',(.37,.68,.044),.09,.3,grain=13)
    deep=mat('Emerald',(.028,.14,.061),.14,.31)
    peach=mat('Persimmon',(1,.28,.015),.12)
    joints=[]
    for i in range(8):
        r=.59-i*.034
        j=joint((0,0,0),root);joints.append(j)
        orb((0,0,0),(r,r,r),green,j)
        orb((-.1,0,.04),(.2,r*.995,r),deep,j)
        for s in (-1,1):
            if i==0:
                orb((.32,s*.389,.12),(.19,.143,.238),black,j)
                orb((.4,s*.483,.21),(.056,.056,.061),ivory,j)
                orb((.34,s*.411,-.115),(.099,.052,.061),peach,j)
                ribbon([(.14,s*.24,.46),(.2,s*.31,.8),(.38,s*.48,1)],[.047,.033,.024],deep,j)
                orb((.4,s*.49,1),(.119,.119,.12),peach,j)
            else:
                orb((.094,s*r*.91,.11),(.107,.062,.104),bone,j)
                orb((.115,s*.21,-r*.855),(.114,.112,.174),deep,j)
                rod((0,s*r*.37,r*.85),(-.112,s*r*.48,r*1.35),.089,.001,peach,j)
    def pose(t):
        root.rotation_euler.z=-.3+.24*sin(t*2*pi)
        for i,j in enumerate(joints):
            a=t*4*pi-.6*i
            j.location=((3.5-i)*(.438+.045*cos(t*4*pi)),0,.26*sin(a)+.1*(i==0))
            j.rotation_euler.y=.21*cos(a)
    return pose

def boar():
    rng=random.Random(300)
    cam.ortho_scale=5.6
    hide=mat('Umber',(.175,.049,.018),0,.55,grain=31)
    hair=mat('Bristle',(.041,.013,.011),.06,.4,grain=18)
    muzzle=mat('Rust',(.34,.084,.042),0,.44,grain=24)
    body=joint((0,0,0),root)
    hull([(-1.85,.15,.01,.01),(-1.66,.094,.49,.53),(-1,.06,.67,.75),(-.21,.07,.685,.77),(.45,.18,.76,.93),(.98,.16,.65,.81),(1.46,-.012,.33,.52),(1.65,-.11,.035,.23)],hide,body)
    hull([(-1.62,.46,.01,.001),(-.45,.77,.33,.31),(.72,.875,.44,.38),(1.27,.53,.25,.28),(1.44,.285,.03,.01)],hair,body)
    # Mane tapered along the shoulders.
    for i in range(95):
        x=rng.uniform(-1.35,1.32)
        y=rng.uniform(-.29,.29)
        z=.93-.28*(x-.32)**2-.48*abs(y)
        rod((x,y,z),(x-rng.uniform(.15,.51),y*1.32,z+rng.uniform(.25,.54)),.102,.003,hair if i%4 else hide,body,6)
    ribbon([(-1.56,0,.31),(-1.89,0,.45),(-2.07,0,.29),(-2.19,0,.03)],[.044,.036,.025,.099],hair,body)
    head=joint((1,0,.23),body)
    hull([(-.49,0,.13,.35),(-.2,-.015,.61,.69),(.4,-.235,.596,.58),(.82,-.39,.43,.31),(1.21,-.36,.31,.23),(1.26,-.32,.058,.115)],hide,head)
    orb((1.205,0,-.32),(.175,.37,.247),muzzle,head,(0,-.13,0))
    legs=[]
    for s in [-1,1]:
        orb((1.354,.175*s,-.3),(.045,.083,.103),black,head)
        orb((.43,.543*s,-.024),(.135,.049,.094),black,head)
        orb((.46,.575*s,-.029),(.084,.04,.05),eye,head)
        orb((.346,s*.534,.087),(.335,.114,.092),hair,head,(0,.26,0))
        fin([(.18,s*.481,.285),(-.41,s*.809,.888),(-.31,s*.52,.16),(-.16,s*.451,.037)],hide,head,(.11,0,0))
        pts=[(.675,s*.315,-.55),(.909,s*.479,-.523),(1.116,s*.57,-.36),(1.25,s*.61,-.06),(1.22,s*.606,.19)]
        ribbon(pts,[.138,.124,.098,.061,.001],bone,head)
        ribbon([(.38,s*.436,-.57),(.56,s*.633,-.422),(.548,s*.69,-.237)],[.082,.058,.001],bone,head)
        for k in range(5):
            y=s*(.416+k*.06)
            rod((.1,y,.23),(-.29,y*1.26,-.58+rng.random()*.3),.127,.01,hair,head)
        # Riveted shoulder guard
        orb((.59,s*.623,.316),(.5,.177,.599),iron,body,(0,-.29,0))
        orb((.598,s*.67,.298),(.408,.163,.536),gold,body,(0,-.29,0))
        orb((.598,s*.719,.296),(.344,.13,.464),iron,body,(0,-.29,0))
        orb((.598,s*.823,.296),(.166,.09,.171),gold,body)
        for x in [-1.04,.596]:
            thigh=joint((x,s*.4,.074),body)
            shin=joint((0,0,-.704),thigh)
            orb((0,0,-.252),(.35,.27,.551),hide,thigh)
            rod((0,0,-.39),(0,0,-.8),.225,.14,hair,thigh)
            rod((0,0,0),(.06,0,-.48),.153,.105,hair,shin)
            rod((.014,0,-.18),(.036,0,-.28),.157,.153,gold,shin)
            rod((.058,0,-.4),(.121,0,-.598),.104,.172,black,shin)
            legs.append((thigh,shin,(pi if x<0 else 0)+s*.63))
    def pose(t):
        a=t*4*pi
        body.location.z=.09*cos(a)
        root.rotation_euler.z=-.21+.16*sin(a*.5)
        body.rotation_euler.y=.09*sin(a)
        head.rotation_euler.y=.23*cos(a+.7)
        for thigh,shin,d in legs:
            thigh.rotation_euler.y=.85*sin(a+d)
            shin.rotation_euler.y=.5+.71*sin(a+d-1.4)
    return pose

pose={'shark':shark,'grub':grub,'boar':boar}[model]()
for frame in ([int(args[2])] if len(args)>2 else range(24)):
    pose(frame/24)
    scene.render.filepath=str(dest/f'{model}{frame:02d}.png')
    bpy.ops.render.render(write_still=True)
