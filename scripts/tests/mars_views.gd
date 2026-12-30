extends "res://scripts/tests/views.gd"

func run():
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(path))
	FileAccess.open(path + ".gdignore", FileAccess.WRITE).close()
	screen.size = Vector2i(1440, 810)
	screen.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	screen.msaa_3d = Viewport.MSAA_2X
	screen.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA
	root.add_child(screen)
	game = load("res://scenes/Main.tscn").instantiate()
	screen.add_child(game)

	# 1. Title screen (Moon & Mars)
	await shot("mars-title")

	# 2. Mars Arcadia Planitia clear-sky overview + Mission brief
	game.choose("mars")
	await shot("mars-overview")
	game.choose("brief")
	await shot("mars-brief")
	game.choose("science")
	await shot("mars-science")
	game.choose("resume")

	# 3. Build full 2x FSP + 1x Solar + Sabatier + Ice Trencher + Cave Habitat + Lab (71 t)
	var sites = [
		Vector2i(0,0), Vector2i(1,1), Vector2i(3,0), Vector2i(1,0),
		Vector2i(-2,-1), Vector2i(-3,-1), Vector2i(0,-2), Vector2i(0,1), Vector2i(-2,-2)
	]
	var plan = [0, 1, 2, 5, 0, 1, 3, 4, 6]
	for i in plan.size():
		game.order(plan[i], sites[i])
	game.sim.tick(180.0)
	game.choose("horizon")
	await shot("mars-base-horizon")

	# 4. Advance into the 60-sol Global Dust Storm (Sol 350)
	game.sim.tick(4020.0)
	await shot("mars-dust-storm")

	# 5. Complete 780 sols -> Postflight report & Flight log
	game.sim.tick(6000.0)
	game.choose("postflight")
	await shot("mars-debrief")
	game.choose("history")
	await shot("mars-history")

	game.audio.shutdown()
	await process_frame
	await process_frame
	quit()
