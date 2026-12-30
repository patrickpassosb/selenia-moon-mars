extends SceneTree
var screen = SubViewport.new()
var game
var path = "res://qa-screenshots/"
func _initialize():
	call_deferred("run")

func shot(label):
	game.camera(2)
	for i in 4:
		await RenderingServer.frame_post_draw
	var img = screen.get_texture().get_image()
	if img.save_png(path+label+".png") != OK:
		printerr("Capture failed ",label)
		quit(1)
	print(label," ",img.get_size())

func run():
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(path))
	FileAccess.open(path+".gdignore",FileAccess.WRITE).close()
	screen.size = Vector2i(1440,810)
	screen.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	screen.msaa_3d = Viewport.MSAA_2X
	screen.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA
	root.add_child(screen)
	game = load("res://scenes/Main.tscn").instantiate()
	screen.add_child(game)
	await shot("title")
	game.choose("guided")
	await shot("guided")
	game.choose("build0")
	await shot("survey")
	game.order(0,Vector2i(0,0))
	game.sim.tick(1)
	await shot("drive")
	game.sim.tick(5)
	await shot("construction")
	game.sim.tick(15)
	await shot("cooling")
	for step in range(1,7):
		game.choose("recommend")
		game.sim.tick(30)
		await shot(["","ice","expansion","power","crew","science","fuel"][step])
	game.sim.tick(65*game.Sim.DAY_SECONDS)
	await shot("complete")
	screen.size = Vector2i(1366,768)
	game.choose("explore")
	await shot("day")
	game.selected = game.Sim.LANDER
	await shot("ship")
	game.selected = game.Sim.DEMO[3]
	await shot("habitat")
	game.selected = game.Sim.DEMO[0]
	await shot("reactor")
	game.clear()
	game.choose("ledger")
	await shot("balance")
	game.choose("resume")
	game.selected = game.Sim.DEMO[1]
	await shot("inspector")
	game.clear()
	game.sim.sun_offset = 180
	await shot("night")
	game.choose("horizon")
	await shot("horizon")
	game.choose("menu")
	await shot("options")
	game.choose("moon")
	await shot("moon")
	game.choose("resume")
	game.sim.tick(364*game.Sim.DAY_SECONDS)
	game.sim.sun_offset = 0
	game.selected = game.Sim.DEMO[4]
	screen.size = Vector2i(1366,660)
	await shot("year")
	game.selected = game.Sim.DEMO[2]
	game.center = Vector2(game.selected)*game.Sim.CELL
	game.radius = 22
	game.pitch = 32
	await shot("drill")
	game.clear()
	game.reset()
	game.choose("sandbox")
	screen.size = Vector2i(1366,768)
	game.selected = Vector2i(2,1)
	await shot("sandbox")
	game.clear()
	game.choose("grid")
	await shot("grid")
	game.choose("title")
	screen.size = Vector2i(1440,1579)
	await shot("portrait")
	quit()
