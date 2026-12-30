extends Node3D

const Sim = preload("res://scripts/core/SimCore.gd")
const Engineering = preload("res://scripts/core/Engineering.gd")
const NONE = Vector2i(99,99)
var world = preload("res://scripts/world/Landscape.gd").new()
var cam = Camera3D.new()
var audio = preload("res://scripts/ui/Audio.gd").new()
var hud = preload("res://scripts/ui/IndustryHud.gd").new()
var sim
var fleet
var title = true
var modal = ""
var selected = NONE
var cursor = NONE
var tool = -1
var overview = false
var default_grid = false
var grid = false
var speed = 1
var slider = ""
var quality = true
var yaw = 0.0
var pitch = 13.0
var radius = 57.0
var center = Vector2.ZERO
var drag = 0
var moved = 0.0
var clock = 0.0
var message = ""
var expires = 0.0
var last_grid = []
var confirm = false

func _ready():
	add_child(world)
	add_child(cam)
	add_child(audio)
	resize_view()
	get_viewport().size_changed.connect(resize_view)
	cam.far = 500
	start("title")
	hud.app = self
	add_child(hud)
	hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

func start(mode):
	title = mode=="title"
	modal = ""
	message = ""
	if fleet:
		remove_child(fleet)
		fleet.queue_free()
	sim = Engineering.new(mode=="industry", "mars" if mode=="mars" else "moon") if mode in ["engineering","industry","mars"] else Sim.new("explore" if title else mode)
	world.set_planet(mode=="mars", 0.0)
	fleet = preload("res://scripts/world/Fleet.gd").new()
	add_child(fleet)
	fleet.setup(world,sim)
	speed = 0 if sim.mode=="engineering" else 1
	clock = 0
	overview = not title
	grid = default_grid
	clear()
	reset()
	last_grid = []
	camera(1.0)

func resize_view():
	var view = get_viewport().get_visible_rect().size
	var aspect = view.x/maxf(1,view.y)
	cam.fov = clampf(rad_to_deg(2*atan(tan(deg_to_rad(24.5))*maxf(1,1.77778/aspect))),49,112)

func reset():
	yaw = 0
	pitch = 46 if overview else 10.8
	radius = 87 if overview else 57
	center = Vector2(-9,0) if overview else Vector2.ZERO

func clear():
	tool = -1
	selected = NONE
	confirm = false

func notice(s):
	message = s
	expires = clock+3.2

func choose(id):
	id = id.trim_prefix("guide_")
	audio.play("click")
	confirm = id=="reclaim"
	match id:
		"mars","industry","engineering","guided","explore","sandbox","title": start(id)
		"brief","science","postflight","history": modal = id
		"freight","costs": modal = id
		"book":
			if sim.supply.book(sim):
				modal = ""
				notice("Flight booked  ·  Cargo due in %d days"%sim.supply.rules.delivery_days)
		"half","full": sim.throttle(selected,.5 if id=="half" else 1.0)
		"quit":
			audio.shutdown()
			get_tree().quit()
		"menu","moon","leave","ledger": modal = id
		"resume","resume2": modal = ""
		"balance","status": modal = "ledger"
		"mute":
			audio.muted = not audio.muted
			audio.apply()
		"volume","sun":
			slider = id
			slide(get_viewport().get_mouse_position())
		"grid":
			grid = not grid
			if modal=="menu":
				default_grid = grid
		"graphics":
			quality = not quality
			world.env.ssao_enabled = quality
			get_viewport().scaling_3d_scale = 1.0 if quality else .72
			get_viewport().msaa_3d = Viewport.MSAA_2X if quality else Viewport.MSAA_DISABLED
		"close": clear()
		"toggle": sim.toggle(selected)
		"refund":
			sim.reclaim(selected)
			clear()
		"pause": speed = 0 if speed else 1
		"home": reset()
		"map","horizon":
			overview = id=="map"
			grid = false
			clear()
			reset()
		"recommend","recommend_pin","target":
			var action = hud.recommendation
			if action.action=="build":
				order(action.index,action.cell)
			elif action.action=="restart" and action.cell in sim.buildings:
				if not sim.buildings[action.cell].enabled:
					sim.toggle(action.cell)
			elif action.action=="review":
				clear()
				selected = action.cell
		"locate":
			clear()
			overview = true
			reset()
		_:
			if id.begins_with("add") or id.begins_with("sub"):
				sim.supply.change(id.right(1).to_int(),1 if id.begins_with("add") else -1)
			if hud.pins.has(id):
				clear()
				selected = hud.pins[id]
			if id.begins_with("speed"):
				speed = id.trim_prefix("speed").to_int()
			if id.begins_with("build"):
				var index = id.right(1).to_int()
				if sim.mode=="engineering" and sim.supply and not sim.supply.kits[index]:
					modal = "freight"
					return
				if selected != NONE and selected != Sim.LANDER and not selected in sim.buildings:
					order(index,selected)
				else:
					selected = NONE
					tool = -1 if tool==index else index

func slide(p):
	if slider=="sun" and sim.mode=="engineering":
		return
	if not slider in hud.regions:
		return
	var r = hud.regions[slider]
	var value = clampf((p.x-r.position.x)/r.size.x,0,1)
	if slider=="volume":
		audio.volume = value
		audio.muted = value==0
		audio.apply()
	else:
		sim.sun_offset += value*359.99-sim.angle()

func order(index,c):
	var error = sim.check(index,c)
	if error != "":
		notice(error)
		audio.play("alert")
		return
	sim.order(index,c)
	clear()
	audio.play("click")

func survey(p):
	var dir = cam.project_ray_normal(p)
	if dir.y>=0:
		return NONE
	var point = cam.project_ray_origin(p)
	for i in 280:
		point += dir*.66
		if point.y <= world.height(point.x,point.z):
			var c = Vector2i((Vector2(point.x,point.z)/Sim.CELL).round())
			return NONE if sim.zone(c)=="" else c
	return NONE

func pick(p):
	if tool>=0:
		order(tool,survey(p))
		return
	var c = survey(p)
	var closest = INF
	for key in fleet.crafts.keys()+[Sim.LANDER]:
		var v = world.at(Vector2(key)*Sim.CELL)
		var h = 22 if key==Sim.LANDER else [7,6.7,5.3,6,3.6,4.8,9,7][fleet.crafts[key].index]
		if cam.is_position_behind(v):
			continue
		var a = cam.unproject_position(v)
		var b = cam.unproject_position(v+Vector3.UP*h)
		var width = a.distance_to(cam.unproject_position(v+cam.basis.x*(2.55 if key==Sim.LANDER else 3.8)))
		if Geometry2D.get_closest_point_to_segment(p,a,b).distance_to(p)<width and cam.position.distance_to(v)<closest:
			c = key
			closest = cam.position.distance_to(v)
	clear()
	selected = c
	if c != NONE:
		audio.play("click")

func pan(v):
	center += v.rotated(-yaw)
	center = center.clamp(Vector2(-43,-32),Vector2(43,32))

func _input(event):
	if sim and sim.result!="" and modal=="":
		modal = "postflight"
	if event is InputEventKey and event.pressed and not event.echo:
		if modal in ["history","costs"] and event.keycode==KEY_ESCAPE:
			choose("postflight" if sim.result else "resume")
			return
		if modal=="postflight":
			return
		if event.keycode == KEY_ESCAPE:
			if modal!="":
				choose("resume")
			elif tool>=0 or selected!=NONE:
				clear()
			else:
				choose("menu")
		elif not title and modal=="":
			match event.keycode:
				KEY_M: choose("horizon" if overview else "map")
				KEY_8:
					if sim.mode=="engineering" and sim.supply:
						choose("build7")
				KEY_6,KEY_7:
					if sim.mode=="engineering":
						choose("build"+str(event.keycode-KEY_1))
				KEY_G: choose("grid")
				KEY_R: reset()
				KEY_SPACE: choose("pause")
				KEY_1,KEY_2,KEY_3,KEY_4,KEY_5: choose("build"+str(event.keycode-KEY_1))
	if event is InputEventMouseMotion:
		if slider!="":
			slide(event.position)
		elif drag:
			moved += event.relative.length()
			if drag==2:
				yaw -= event.relative.x*.005
				pitch = clampf(pitch+event.relative.y*.22,6,72)
			elif moved>4:
				pan(-event.relative*radius*.0012)
	if event is InputEventMouseButton:
		var id = hud.hit(event.position)
		if not event.pressed:
			if drag==1 and moved<=4 and id=="" and modal=="" and not title:
				pick(event.position)
			if drag==2 and moved<=4:
				clear()
			drag = 0
			slider = ""
			return
		if id!="" or title or modal!="":
			if event.button_index==1 and id!="" and not id.begins_with("_"):
				choose(id)
				if slider!="":
					slide(event.position)
			return
		match event.button_index:
			1,2,3:
				moved = 0
				drag = event.button_index
			4,5: radius = clampf(radius*(.89 if event.button_index==4 else 1.12),12,102)

func camera(dt):
	var distance = radius
	var angle = pitch
	var focus = center
	if title:
		yaw = .14+.09*sin(clock*.079)
		distance = 43.0
		angle = 9
		focus = Vector2(-21.8,0)
	elif tool>=0 or grid:
		angle = maxf(47,pitch)
		distance = maxf(91,radius)
		focus = Vector2(-9,0) if overview else center*.25
	var look = Basis(Vector3.UP,yaw)*Basis(Vector3.RIGHT,-deg_to_rad(angle))
	var high = lerpf(7.2,1.5,smoothstep(16,36,angle))
	var surface = world.height(focus.x,focus.y)+2.4
	var height = lerpf(surface,high,smoothstep(15,53,distance))
	if title:
		height = 7.8
	var position_goal = Vector3(focus.x,height,focus.y)+look.z*distance
	position_goal.y = maxf(position_goal.y,world.height(position_goal.x,position_goal.z)+3)
	var w = 1.0-exp(-dt*9)
	cam.transform = cam.transform.interpolate_with(Transform3D(look,position_goal),w)

func _process(dt):
	clock += dt
	if clock>expires:
		message = ""
	var elapsed = 0.0
	if modal=="":
		if not title:
			var v = Vector2(int(Input.is_key_pressed(KEY_D))-int(Input.is_key_pressed(KEY_A)),int(Input.is_key_pressed(KEY_S))-int(Input.is_key_pressed(KEY_W)))
			pan(v*radius*dt*.51)
			elapsed = dt*speed
			if sim.mode=="engineering" and sim.is_mars() and speed>=5:
				elapsed *= 6.0
			var n = sim.jobs.size()
			var step = sim.stage
			var delivery = sim.supply.delivered if sim.mode=="engineering" and sim.supply else 0
			if sim.mode=="engineering" and sim.supply and sim.supply.inbound:
				elapsed = minf(elapsed,maxf(0,(sim.supply.eta-sim.stock.day)*Sim.DAY_SECONDS))
			sim.tick(elapsed)
			if sim.mode=="engineering" and sim.supply and sim.supply.delivered>delivery:
				notice("Delivery unloaded  ·  Depot updated")
				audio.play("deploy")
				speed = 0
			if sim.result!="":
				speed = 0
				modal = "postflight"
				audio.play("success" if sim.passed else "alert")
			elif sim.stage>step:
				audio.play("success")
			elif n>sim.jobs.size():
				audio.play("deploy")
			if n>sim.jobs.size() and sim.heat>=sim.cooling:
				audio.play("alert")
		else:
			elapsed = dt
			sim.time += dt
		camera(dt)
	world.light(sim.angle())
	if sim.mode=="engineering":
		if sim.is_mars():
			var storm = 1.0 if sim.is_dust_storm() else 0.0
			world.set_planet(true, storm)
			world.sun.light_energy = (1.95 * sim.dust_transmission()) if sim.illuminated(Vector2i(-3,-1)) else 0.14
		else:
			world.sun.light_energy = 2.12 if sim.illuminated(Vector2i(-3,-1)) else 0.0
	fleet.target = selected
	fleet.update(elapsed)
	audio.motor("" if elapsed==0 or sim.jobs.is_empty() else ("weld" if sim.jobs[0].path.is_empty() else "drive"))
	var p = get_viewport().get_mouse_position()
	cursor = survey(p) if (grid or tool>=0) and hud.hit(p)=="" else NONE
	var state = [cursor,grid,tool,sim.jobs.size(),sim.buildings.size(),overview]
	if state != last_grid:
		last_grid = state
		world.ground.set_shader_parameter("overview",overview and not grid and tool<0)
		world.grid(sim,grid or tool>=0 or overview,tool,cursor)
	hud.queue_redraw()

func _notification(what):
	if what == NOTIFICATION_WM_CLOSE_REQUEST or what == NOTIFICATION_EXIT_TREE:
		audio.shutdown()
