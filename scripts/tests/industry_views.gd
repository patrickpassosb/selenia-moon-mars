extends "res://scripts/tests/views.gd"

func run():
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(path))
	FileAccess.open(path+".gdignore",FileAccess.WRITE).close()
	screen.size = Vector2i(1366,660)
	screen.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(screen)
	game = load("res://scenes/Main.tscn").instantiate()
	screen.add_child(game)
	await shot("industry-title")
	game.choose("industry")
	await shot("industry")
	game.choose("brief")
	await shot("contract")
	game.choose("freight")
	game.choose("add7")
	await shot("freight")
	game.choose("book")
	game.choose("freight")
	await shot("transit")
	game.choose("resume")
	var plan=[0,1,2,5,6,6,3,4,1,0,1,6]
	var sites=[Vector2i(0,0),Vector2i(1,1),Vector2i(2,0),Vector2i(1,0),Vector2i(-2,-1),Vector2i(-3,-1),Vector2i(0,-2),Vector2i(0,1),Vector2i(2,1),Vector2i(-1,1),Vector2i(1,-1),Vector2i(-2,-2)]
	for i in plan.size():
		game.order(plan[i],sites[i])
	game.speed = 1
	game._process(144)
	game.choose("build7")
	await shot("paving-site")
	game.order(7,Vector2i(-2,1))
	game.sim.tick(100)
	game.message = ""
	screen.size = Vector2i(1440,810)
	game.selected = Vector2i(-2,1)
	await shot("paver")
	game.clear()
	game.choose("costs")
	await shot("costs")
	game.choose("resume")
	game.sim.tick(92)
	game.order(2,Vector2i(2,-1))
	game.sim.tick(420)
	game.choose("postflight")
	await shot("economy-report")
	game.choose("history")
	await shot("industrial-log")
	game.audio.shutdown()
	await process_frame
	await process_frame
	quit()
