extends Node3D
const Sim = preload("res://scripts/core/SimCore.gd")
var noise = FastNoiseLite.new()
var ground = ShaderMaterial.new()
var sky_mat = ShaderMaterial.new()
var cliff = StandardMaterial3D.new()
var sun = DirectionalLight3D.new()
var fill = DirectionalLight3D.new()
var env = Environment.new()
var is_mars = false
var storm_level = 0.0
var rng = RandomNumberGenerator.new()
var survey = Image.create(7,5,false,Image.FORMAT_RGBA8)
var chart: ImageTexture
const COLORS = {"peak":"ffbf50","rim":"c5e2ef","ice_crater":"329cff","lava_tube":"c78aff"}

func _ready():
	rng.seed = 89
	noise.seed = 78
	noise.frequency = .047
	noise.fractal_octaves = 5
	sky()
	terrain()
	cave()
	scatter()

func sky():
	sky_mat.shader = preload("res://scripts/world/Sky.gdshader")
	var cloud = FastNoiseLite.new()
	cloud.frequency = .027
	cloud.fractal_octaves = 7
	sky_mat.set_shader_parameter("clouds",ImageTexture.create_from_image(cloud.get_image(512,512)))
	env.sky = Sky.new()
	env.sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("a3bde3")
	env.ambient_light_energy = .43
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.ssao_enabled = true
	env.ssao_radius = 1.5
	env.ssao_intensity = 2
	env.glow_enabled = true
	env.glow_hdr_threshold = 1.2
	env.glow_intensity = .55
	var w = WorldEnvironment.new()
	w.environment = env
	add_child(w)
	add_child(sun)
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_max_distance = 148
	sun.directional_shadow_blend_splits = false
	sun.shadow_bias = .025
	sun.shadow_normal_bias = .65
	sun.light_color = Color("fff1dc")
	fill.rotation_degrees = Vector3(-32,145,0)
	fill.light_color = Color("91bbff")
	fill.light_energy = .24
	add_child(fill)

func set_planet(mars_mode: bool, storm: float = 0.0):
	is_mars = mars_mode
	storm_level = clampf(storm, 0.0, 1.0)
	var m = 1.0 if is_mars else 0.0
	sky_mat.set_shader_parameter("mars", m)
	sky_mat.set_shader_parameter("dust", storm_level if is_mars else 0.0)
	ground.set_shader_parameter("mars", m)
	ground.set_shader_parameter("storm", storm_level if is_mars else 0.0)
	if is_mars:
		cliff.albedo_color = Color("914e36").lerp(Color("783c26"), storm_level * 0.5)
		sun.light_color = Color("ffd5ad").lerp(Color("c96a35"), storm_level * 0.72)
		fill.light_color = Color("e0966b")
		fill.light_energy = lerpf(0.32, 0.18, storm_level)
		env.ambient_light_color = Color("d98a5f").lerp(Color("a34e26"), storm_level * 0.65)
		env.ambient_light_energy = lerpf(0.56, 0.38, storm_level)
		env.fog_enabled = true
		env.fog_mode = Environment.FOG_MODE_EXPONENTIAL
		env.fog_light_color = Color("be6538")
		env.fog_light_energy = lerpf(0.45, 0.75, storm_level)
		env.fog_density = lerpf(0.0022, 0.0155, storm_level)
	else:
		cliff.albedo_color = Color("b6bddd")
		sun.light_color = Color("fff1dc")
		fill.light_color = Color("91bbff")
		fill.light_energy = 0.24
		env.ambient_light_color = Color("a3bde3")
		env.ambient_light_energy = 0.43
		env.fog_enabled = false

func light(angle):
	sun.rotation_degrees = Vector3(-14.0-6.0*cos(deg_to_rad(angle)),angle-62,0)
	sun.light_energy = 2.12*smoothstep(-.94,-.3,cos(deg_to_rad(angle)))

func ice(x,z):
	return Vector2((x-30)*1.13,z).length()+noise.get_noise_2d(x,z)*2

func height(x,z):
	var d = Vector2(x,z).length()
	var n = noise.get_noise_2d(x,z)
	var rim = smoothstep(38,71,d+n*8)
	var hills = 4+noise.get_noise_2d(x*.49,z*.49)*13+n*6
	var h = rim*hills*.54 + 6*smoothstep(70,160,d)*absf(noise.get_noise_2d(x*.32,z*.32))
	var bowl = ice(x,z)
	h += -5.1+smoothstep(11,22,bowl)*5.1+1.45*exp(-pow((bowl-22)/3.,2))
	h += 6*smoothstep(14,35,-x+n*3)*smoothstep(0,17,-z)
	h += 8*smoothstep(31,44,-z)*exp(-pow(x/27.,2))
	h += n*.6 + noise.get_noise_2d(x*5,z*5)*(.16+rim*.6)
	# Flatten the last few metres under each foundation with a continuous shoulder.
	var local = Vector2(x,z).snapped(Vector2.ONE*Sim.CELL)
	if abs(local.x)<=36 and abs(local.y)<=24:
		var dist = Vector2(x,z).distance_to(local)
		var flat = smoothstep(3.9,6.2,dist)
		if flat < 1.0:
			var cx = local.x
			var cz = local.y
			var b = ice(cx,cz)
			var level = -5.1+smoothstep(11,22,b)*5.1+1.45*exp(-pow((b-22)/3.,2))
			level += 6*smoothstep(14,35,-cx)*smoothstep(0,17,-cz)
			h = lerpf(level,h,flat)
	return h*(smoothstep(5.7,6.6,Vector2(x+12,z).length()))

func at(v:Vector2, lift=0.0):
	return Vector3(v.x,height(v.x,v.y)+lift,v.y)

func terrain():
	ground.shader = preload("res://scripts/world/Surface.gdshader")
	var maps = ["albedo","normal_gl","roughness"]
	for i in 3:
		var dust = load("res://assets/textures/lunar_regolith/"+maps[i]+".jpg")
		var rock = load("res://assets/textures/lunar_cliff/"+maps[i]+".jpg")
		ground.set_shader_parameter(["dust","detail","rough"][i],dust)
		ground.set_shader_parameter(["stone","strata","rock_rough"][i],rock)
		cliff.set(["albedo_texture","normal_texture","roughness_texture"][i],rock)
	cliff.normal_enabled = true
	cliff.uv1_triplanar = true
	cliff.uv1_world_triplanar = true
	cliff.uv1_scale = Vector3.ONE*.18
	cliff.albedo_color = Color("b6bddd")
	chart = ImageTexture.create_from_image(survey)
	ground.set_shader_parameter("survey",chart)
	var st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var steps = 118
	for j in range(-steps,steps+1):
		var z = coord(j)
		for i in range(-steps,steps+1):
			var x = coord(i)
			var y = height(x,z)
			var slope = Vector2(height(x+.4,z)-y,height(x,z+.4)-y).length()/.6
			st.set_color(Color(minf(slope,1),0,1.-smoothstep(12,21,ice(x,z))))
			st.set_uv(Vector2(x,z))
			st.add_vertex(Vector3(x,y,z))
			if i < steps and j < steps:
				var a = (j+steps)*(2*steps+1)+i+steps
				quad(st,a,a+1,a+2*steps+1,a+2*steps+2)
	st.generate_normals()
	st.generate_tangents()
	instance(st.commit(),ground)

func coord(i):
	return i*.64+sign(i)*pow(maxi(0,absi(i)-80),2)*.15

func quad(st,a,b,c,d):
	for k in [a,b,c,c,b,d]:
		st.add_index(k)

func instance(mesh,mat):
	var m = MeshInstance3D.new()
	m.mesh = mesh
	m.material_override = mat
	add_child(m)
	return m

func cave():
	# Connect an inner vault, broken lip and upper scree slope.
	cliff.cull_mode = BaseMaterial3D.CULL_DISABLED
	var st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var rings = [[-42,10,5],[-35,14,8],[-29,15,8],[-28,16,9],[-30,18,12],[-37,22,14],[-46,26,4]]
	for j in rings.size():
		for i in 33:
			var a = PI*i/32
			var row = rings[j]
			var p = Vector3(cos(a)*row[1],sin(a)*row[2]-.7,row[0])
			p += Vector3(rng.randf_range(-.7,.7),rng.randf_range(-1,.9),rng.randf_range(-1.3,1.3))
			st.set_uv(Vector2(i,j))
			st.add_vertex(p)
			if j>0 and i>0:
				var k = j*33+i
				quad(st,k-34,k-33,k-1,k)
	st.generate_normals()
	st.generate_tangents()
	instance(st.commit(),cliff)
	var dark = StandardMaterial3D.new()
	dark.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	dark.albedo_color = Color("03060c")
	var back = SphereMesh.new()
	back.radius = 1
	back.height = 2
	var m = instance(back,dark)
	m.position = Vector3(0,0,-37)
	m.scale = Vector3(15,8,4)

func scatter():
	var sphere = SphereMesh.new()
	sphere.radial_segments = 7
	sphere.rings = 3
	sphere.radius = 1
	sphere.height = 2
	for variety in 4:
		var arrays = sphere.get_mesh_arrays()
		var verts = arrays[Mesh.ARRAY_VERTEX]
		for i in verts.size():
			var v = verts[i]
			verts[i] *= 1.0+.38*noise.get_noise_2d(v.x*51+v.z*22,v.y*31+variety*41)
		arrays[Mesh.ARRAY_VERTEX] = verts
		var rock = ArrayMesh.new()
		rock.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
		var batch = MultiMesh.new()
		batch.transform_format = MultiMesh.TRANSFORM_3D
		batch.mesh = rock
		batch.instance_count = 640
		for i in batch.instance_count:
			var x = rng.randf_range(-83,83)
			var z = rng.randf_range(-83,83)
			var radius = .055+pow(rng.randf(),5)*(.42 if abs(x)<43 and abs(z)<30 else 1.38)
			if Vector2(x+12,z).length()<7:
				radius = .001
			var basis = Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(1,.63,1.3)*radius)
			batch.set_instance_transform(i,Transform3D(basis,at(Vector2(x,z))))
		var m = MultiMeshInstance3D.new()
		m.multimesh = batch
		m.material_override = cliff
		add_child(m)

func grid(sim, show_grid, index, cursor):
	ground.set_shader_parameter("grid",show_grid)
	ground.set_shader_parameter("cursor",Vector2(cursor))
	if not show_grid:
		return
	for x in range(-3,4):
		for z in range(-2,3):
			var c = Vector2i(x,z)
			var color = Color(COLORS[sim.zone(c)])
			if index>=0 and sim.check(index,c)!="":
				color.a = .09
			survey.set_pixel(x+3,z+2,color)
	chart.update(survey)
