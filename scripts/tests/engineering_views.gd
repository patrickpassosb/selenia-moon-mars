extends "res://scripts/tests/views.gd"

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
	await shot("engineering-title")
	game.choose("engineering")
	await shot("engineering")
	game.choose("brief")
	await shot("brief")
	game.choose("science")
	await shot("science-model")
	game.choose("resume")
	game.choose("build2")
	await shot("prospect")
	game.clear()
	screen.size = Vector2i(1366,768)
	game.selected = Vector2i(3,1)
	await shot("deposit")
	game.clear()
	var cells = [Vector2i(0,0),Vector2i(1,1),Vector2i(2,0),Vector2i(1,0),Vector2i(-2,-1),Vector2i(-3,-1),Vector2i(0,-2),Vector2i(0,1),Vector2i(2,1)]
	var plan = [0,1,2,5,6,6,3,4,1]
	for i in plan.size():
		game.order(plan[i],cells[i])
	game.sim.tick(118)
	await shot("hybrid")
	game.choose("ledger")
	await shot("engineering-ledger")
	game.choose("resume")
	game.selected = cells[3]
	await shot("splitter")
	game.selected = cells[4]
	await shot("solar")
	game.clear()
	game.sim.tick(50)
	await shot("shadow")
	game.sim.tick(240)
	game.choose("postflight")
	await shot("debrief")
	game.choose("history")
	await shot("history")
	game.choose("engineering")
	screen.size = Vector2i(1366,660)
	game.sim.tick(121)
	game.choose("postflight")
	await shot("failure")
	game.audio.shutdown()
	await process_frame
	await process_frame
	quit()
