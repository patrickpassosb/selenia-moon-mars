extends Node3D
const Sim = preload("res://scripts/core/SimCore.gd")
const PAINT = {"Ceramic_White":"f5f6f6","Steel_Hull":"ced7dd","Steel_Dark":"586574","TPS_Black":"202730","MLI_Gold":"ffba48","SpaceX_Orange":"ff6023","Cryo_Blue":"308fff","Plant_Green":"1a475f","Solar_Cell":"132748"}
const LAMPS = {"Glow_Rad":"ff7326","Glow_Hydro":"52efff","Glow_Warm":"ffd697","Glow_Cyan":"74edff"}
var materials = {}
var crafts = {}
var world
var sim
var truck
var wheels = []
var dust
var sparks
var light
var welding
var ship
var boom = []
var wired = []
var links = Node3D.new()
var cable = ShaderMaterial.new()
var focus
var beacon
var target = Vector2i(99,99)

func mount(parent,node,p):
	parent.add_child(node)
	node.position = p
	return node

func plain(color,energy=0.0):
	var mat = StandardMaterial3D.new()
	mat.albedo_color = Color(color)
	mat.emission_enabled = energy>0
	mat.emission = Color(color)
	mat.emission_energy_multiplier = energy
	return mat

func coating(id):
	if not id in materials:
		if id in LAMPS:
			materials[id] = plain(LAMPS[id],1.5)
		else:
			var mat = ShaderMaterial.new()
			mat.shader = preload("res://scripts/world/Hull.gdshader")
			var path = "res://assets/textures/"+("gold_foil" if id=="MLI_Gold" else "metal_steel")+"/"
			mat.set_shader_parameter("paint",load(path+"albedo.jpg"))
			mat.set_shader_parameter("grain",load(path+"normal_gl.jpg"))
			mat.set_shader_parameter("wear",load(path+"roughness.jpg"))
			mat.set_shader_parameter("tint",Color(PAINT.get(id,"798696")))
			mat.set_shader_parameter("shine",.24 if id in ["TPS_Black","Ceramic_White"] else .51)
			materials[id] = mat
	return materials[id]

func imported(parent,path,size,p=Vector3.ZERO):
	var model = mount(parent,load(path).instantiate(),p)
	model.scale = Vector3.ONE*size
	var meshes = model.find_children("*","MeshInstance3D",true,false)
	if model is MeshInstance3D:
		meshes.append(model)
	for mesh in meshes:
		if mesh.name.begins_with("Wheel"):
			wheels.append(mesh)
		for i in mesh.mesh.get_surface_count():
			mesh.set_surface_override_material(i,coating(mesh.mesh.surface_get_material(i).resource_name))
	return model

func part(parent,mesh,p,mat):
	var m = mount(parent,MeshInstance3D.new(),p)
	m.mesh = mesh
	m.material_override = mat
	return m

func box(parent,p,size,mat):
	var mesh = BoxMesh.new()
	mesh.size = size
	return part(parent,mesh,p,mat)

func disc(parent,p,r,h,mat):
	var mesh = CylinderMesh.new()
	mesh.top_radius = r
	mesh.bottom_radius = r
	mesh.height = h
	return part(parent,mesh,p,mat)

func ring(parent,p,r,width,mat):
	var mesh = TorusMesh.new()
	mesh.inner_radius = r-width
	mesh.outer_radius = r+width
	mesh.ring_segments = 6
	return part(parent,mesh,p,mat)

func particles(parent,color,is_dust):
	var fx = mount(parent,CPUParticles3D.new(),Vector3.ZERO)
	fx.amount = 68 if is_dust else 42
	fx.lifetime = 1.45 if is_dust else .73
	fx.direction = Vector3(-.6,1,0) if is_dust else Vector3.UP
	fx.spread = 66
	fx.gravity = Vector3.DOWN*sim.data.site.gravity_m_s2
	fx.initial_velocity_min = 1
	fx.initial_velocity_max = 1.8 if is_dust else 3.2
	fx.mesh = SphereMesh.new()
	fx.mesh.radial_segments = 5
	fx.mesh.rings = 3
	var mat = plain(color,0 if is_dust else 4)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.vertex_color_use_as_albedo = true
	fx.mesh.material = mat
	fx.scale_amount_min = .045
	fx.scale_amount_max = .24 if is_dust else .108
	fx.color_ramp = Gradient.new()
	fx.color_ramp.colors = PackedColorArray([Color(1,1,1,.63),Color(1,1,1,0)])
	fx.emitting = false
	return fx

func setup(land,core):
	world = land
	sim = core
	add_child(links)
	cable.shader = preload("res://scripts/world/Cable.gdshader")
	for finish in ["SpaceX_Orange","Steel_Hull"]:
		boom.append(box(self,Vector3.ZERO,Vector3.ONE,coating(finish)))
	ship = mount(self,Node3D.new(),world.at(Vector2(Sim.LANDER)*Sim.CELL))
	disc(ship,Vector3(0,-.15,0),5.86,.44,coating("Steel_Dark"))
	ring(ship,Vector3(0,.075,0),5.42,.052,coating("Ceramic_White"))
	for i in 12:
		var a = i*TAU/12
		var mark = box(ship,Vector3(cos(a)*5.34,.1,sin(a)*5.34),Vector3(.66,.055,.14),coating("SpaceX_Orange"))
		mark.rotation.y = -a
	var lander = imported(ship,"res://assets/models/starship_hls.glb",10.65,Vector3.UP*.06)
	lander.rotation.y = -1.05
	beacon = mount(ship,OmniLight3D.new(),Vector3(2,1.5,3))
	beacon.light_color = Color("6ddfff")
	beacon.omni_range = 6
	truck = mount(self,Node3D.new(),Vector3.ZERO)
	imported(truck,"res://assets/models/ltv_rover.glb",6.3)
	light = mount(truck,SpotLight3D.new(),Vector3(1.57,1.18,0))
	light.rotation_degrees = Vector3(-21,-90,0)
	light.light_energy = 9
	light.spot_range = 10
	light.spot_angle = 31
	light.light_color = Color("63eaff")
	dust = particles(truck,"b6aba1",true)
	dust.position = Vector3(-1.2,.28,0)
	sparks = particles(self,"ffbb44",false)
	welding = mount(self,OmniLight3D.new(),Vector3.ZERO)
	welding.omni_range = 6
	welding.light_color = Color("72daff")
	focus = ring(self,Vector3.ZERO,4.25,.064,coating("Glow_Cyan"))
	update(0)

func machine(cell,i,blue):
	var root = mount(self,Node3D.new(),world.at(Vector2(cell)*Sim.CELL))
	var platform = disc(root,Vector3.DOWN*.22,4.05,.54,coating("Steel_Dark"))
	platform.mesh.radial_segments = 12
	ring(root,Vector3.UP*.062,3.83,.04,coating("Steel_Hull"))
	var spec = sim.specs[i]
	var body = imported(root,spec.glb,[7.8,8.2,8 if sim.mode=="engineering" else 5.5,9.0,8.7,8.3,8.5,8.6][i],Vector3.UP*.05)
	var pivot = mount(root,Node3D.new(),Vector3.ZERO)
	var radiator = plain("9e3520",1)
	match i:
		1:
			pivot.position.y = 4.1
			for side in [-1,1]:
				box(pivot,Vector3(side*2.4,0,0),Vector3(4.15,4.86,.21),coating("Steel_Hull"))
				for j in 7:
					box(pivot,Vector3(side*2.4,-1.98+j*.66,0),Vector3(3.92,.56,.25),radiator)
				for j in [1.4,3.4]:
					box(pivot,Vector3(side*j,0,0),Vector3(.052,4.68,.29),coating("Steel_Dark"))
		2:
			if sim.mode!="engineering":
				body.position.x = -1.76
				body.rotation.y = -PI/2
				imported(root,spec.drill_glb,6.6,Vector3(1.64,.06,0))
				pivot.position.x = 1.64
			else:
				pivot.scale = Vector3.ONE*1.22
			disc(pivot,Vector3.UP*2.36,.32,4.6,coating("Steel_Hull"))
			for k in 40:
				var a = k*.54
				var tooth = box(pivot,Vector3(.37*cos(a),.42+k*.1,.37*sin(a)),Vector3(.4,.135,.37),coating("SpaceX_Orange"))
				tooth.rotation.y = -a
		6:
			disc(root,Vector3.UP*3.1,.26,6.2,coating("Steel_Hull"))
			pivot.position.y = 5.7
			box(pivot,Vector3.ZERO,Vector3(10.6,.31,.43),coating("MLI_Gold"))
			for side in [-1,1]:
				var wing = Vector3(2.78*side,0,0)
				box(pivot,wing,Vector3(5.15,10.15,.1),coating("Steel_Hull"))
				box(pivot,wing,Vector3(5,10,.14),coating("Solar_Cell"))
				for j in range(-4,5):
					box(pivot,wing+Vector3.UP*j,Vector3(5,.035,.18),coating("Steel_Hull"))
				for j in range(-2,3):
					box(pivot,wing+Vector3.RIGHT*j,Vector3(.035,10,.18),coating("Steel_Hull"))
		3:
			body.rotation.y = -.92
		4:
			body.rotation.y = -.44
			var dome = SphereMesh.new()
			dome.radius = 1
			dome.height = 2
			var glass = plain("5096bc",.095)
			glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
			glass.albedo_color.a = .47
			glass.roughness = .16
			part(root,dome,Vector3.UP*.8,glass).scale = Vector3(3.34,2.56,2.95)
	var lamp = mount(root,OmniLight3D.new(),Vector3(0,2.8,2.6))
	lamp.light_color = Color("ffa14d" if i in [0,1,3] else "4de6ff")
	lamp.omni_range = 6.5
	var holo
	if blue:
		holo = ShaderMaterial.new()
		holo.shader = preload("res://scripts/world/Blueprint.gdshader")
		holo.set_shader_parameter("paint",preload("res://assets/textures/metal_steel/albedo.jpg"))
		for m in root.find_children("*","MeshInstance3D",true,false):
			m.material_override = holo
			m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return {"blueprint":holo,"root":root,"pivot":pivot,"blue":blue,"lamp":lamp,"radiator":radiator,"index":i}

func update(dt):
	var moving = not sim.jobs.is_empty() and not sim.jobs[0].path.is_empty()
	var welding_now = not moving and not sim.jobs.is_empty()
	dust.emitting = moving and dt>0
	sparks.emitting = welding_now and dt>0
	welding.visible = welding_now
	truck.position = world.at(sim.rover,.06)
	var axis = sim.direction
	if welding_now:
		axis = (Vector2(sim.jobs[0].cell)*Sim.CELL-sim.rover).normalized()
		welding.light_energy = 3+sin(sim.time*40)*1.9
	var dx = world.at(sim.rover+Vector2.RIGHT)-world.at(sim.rover-Vector2.RIGHT)
	var dz = world.at(sim.rover+Vector2.DOWN)-world.at(sim.rover-Vector2.DOWN)
	var up = dz.cross(dx).normalized()
	var right = Vector3(axis.x,0,axis.y)
	var back = right.cross(up).normalized()
	var wanted = Basis(up.cross(back),up,back)
	truck.basis = truck.basis.slerp(wanted,minf(1,dt*9)).orthonormalized()
	for wheel in wheels:
		wheel.rotation.z = -sim.distance/.47
	beacon.light_energy = 1.3+.55*sin(sim.time*2)
	var planned = {}
	for job in sim.jobs:
		planned[job.cell] = job
	for c in crafts.keys():
		if (not sim.buildings.has(c) and not planned.has(c)) or (crafts[c].blue and sim.buildings.has(c)):
			crafts[c].root.queue_free()
			crafts.erase(c)
	for c in planned:
		if not crafts.has(c):
			crafts[c] = machine(c,planned[c].index,true)
		crafts[c].lamp.light_color = Color("2bbaff")
		crafts[c].lamp.light_energy = 1.8+sin(sim.time*4)
	for c in sim.buildings:
		var b = sim.buildings[c]
		if not crafts.has(c):
			crafts[c] = machine(c,b.index,false)
		var item = crafts[c]
		item.lamp.light_energy = b.load*(1.8+.21*sin(sim.time*3+c.x))
		if b.index == 1:
			item.pivot.rotation.y = world.sun.rotation.y+PI/2
			item.radiator.emission_energy_multiplier = pow(sim.heat/maxf(1,sim.cooling),4)*b.load*3.1
			item.radiator.albedo_color = Color("3b2c33").lerp(Color("ff6423"),b.load*sim.heat/maxf(1,sim.cooling))
			item.radiator.emission = item.radiator.albedo_color
		if b.index == 6:
			item.pivot.rotation = world.sun.rotation
		if b.index == 2:
			item.pivot.rotation.y += dt*b.load*3.5
	for segment in boom:
		segment.visible = welding_now
	if welding_now:
		weld_arm()
	connect_sites()
	cable.set_shader_parameter("online",float(sim.power>0))
	focus.visible = target in crafts or target == Sim.LANDER
	if focus.visible:
		focus.position = world.at(Vector2(target)*Sim.CELL,.16)
		focus.scale = Vector3.ONE*(1.4 if target == Sim.LANDER else 1.0)

# Route short umbilicals to the closest existing node. Rebuild only when
# commissioning or reclaiming a pad, including the daisy chain beyond it.
func connect_sites():
	var keys = sim.buildings.keys()
	if wired == keys:
		return
	wired = keys
	for child in links.get_children():
		child.queue_free()
	var hubs = [Sim.LANDER]
	for c in keys:
		var near = hubs[0]
		for hub in hubs:
			if c.distance_squared_to(hub)<c.distance_squared_to(near):
				near = hub
		hubs.append(c)
		var origin = Vector2(c)*Sim.CELL
		var dest = Vector2(near)*Sim.CELL
		var direction = origin.direction_to(dest)
		var side = direction.orthogonal()
		var steps = ceili(origin.distance_to(dest)*2)
		var st = SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for k in steps+1:
			var t = float(k)/steps
			var p = origin.lerp(dest,t)+side*sin(t*PI)*1.06
			for j in 4:
				var offset = [-.15,-.04,.04,.15][j]
				st.set_uv(Vector2(float(j)/3,k))
				st.add_vertex(world.at(p+side*offset,.12))
				if j>0 and k>0:
					var n = k*4+j
					world.quad(st,n-5,n-4,n-1,n)
		st.generate_normals()
		var m = part(links,st.commit(),Vector3.ZERO,cable)
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func beam(m,a,b,width):
	m.position = (a+b)*.5
	m.look_at(b,Vector3.UP)
	m.scale = Vector3(width,width,a.distance_to(b))

func weld_arm():
	var job = sim.jobs[0]
	var pad = world.at(Vector2(job.cell)*Sim.CELL)
	var t = job.elapsed/sim.specs[job.index].build_time_s
	var height = [7,6.6,6.4 if sim.mode=="engineering" else 5.3,6.9,3.4,4.6,10.9,7.2][job.index]
	var delta = truck.position-pad
	var facing = Vector3(delta.x,0,delta.z).normalized()
	var tip = pad+facing*(3.8-2.7*t)+Vector3.UP*height*t
	var shoulder = truck.position+Vector3.UP*1.52
	var elbow = shoulder.lerp(tip,.48)+Vector3.UP*2.4
	beam(boom[0],shoulder,elbow,.19)
	beam(boom[1],elbow,tip,.135)
	sparks.position = tip
	welding.position = tip+Vector3.UP*.35
	crafts[job.cell].blueprint.set_shader_parameter("line_y",tip.y)
