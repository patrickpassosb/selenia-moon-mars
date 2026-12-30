extends SceneTree

var game
var checks = 0
var failures = 0

func _initialize():
	call_deferred("run")

func verify(condition,label):
	checks += 1
	if not condition:
		failures += 1
		printerr("FAILED ",label)

func click(p):
	for pressed in [true,false]:
		var event = InputEventMouseButton.new()
		event.button_index = 1
		event.pressed = pressed
		event.position = p
		game._input(event)

func tap(key):
	verify(key in game.hud.regions,"button exists "+key)
	if key in game.hud.regions:
		click(game.hud.regions[key].get_center())

func refresh():
	game.camera(3)
	game._process(0)
	await process_frame
	await process_frame

func run():
	game = load("res://scenes/Main.tscn").instantiate()
	root.add_child(game)
	await refresh()
	tap("guided")
	await refresh()
	verify(game.sim.mode=="guided","mode")
	tap("speed0")
	for i in 7:
		tap("build"+str(i%5))
		await refresh()
		var c = game.Sim.DEMO[i]
		var at_site = game.world.at(Vector2(c)*game.Sim.CELL)
		var p = game.cam.unproject_position(at_site)
		verify(game.survey(p)==c,"terrain ray %s"%str(c))
		verify(game.hud.hit(p)=="","no overlay on site "+str(c))
		click(p)
		await refresh()
		verify(game.sim.jobs.size()==1,"reserved site "+str(c))
		if game.sim.jobs.is_empty():
			continue
		var distance = game.sim.distance
		while game.sim.jobs[0].path.size():
			game.sim.tick(.125)
			game.fleet.update(.125)
		verify(game.sim.distance>distance and game.fleet.crafts[c].blue,"rover drove to hologram")
		game.sim.tick(3)
		game.fleet.update(.125)
		verify(game.fleet.welding.visible and not c in game.sim.buildings,"under construction")
		game.sim.tick(10)
		await refresh()
		verify(not game.fleet.crafts[c].blue,"commissioned")
	verify(game.sim.stage==4,"working economy")
	game.sim.tick(65*game.Sim.DAY_SECONDS)
	verify(game.sim.stage==5,"milestone")
	var lab = game.Sim.DEMO[4]
	click(game.cam.unproject_position(game.world.at(Vector2(lab)*game.Sim.CELL,2)))
	await refresh()
	verify(game.selected==lab,"click inspector")
	tap("toggle")
	verify(game.sim.income.cash_m_usd==0,"lab disabled")
	tap("toggle")
	verify(game.sim.income.cash_m_usd>0,"lab enabled")
	tap("close")
	tap("menu")
	await refresh()
	tap("mute")
	verify(game.audio.muted,"mute")
	tap("volume")
	verify(game.audio.volume==.5 and not game.audio.muted,"volume")
	tap("resume")
	await refresh()
	tap("ledger")
	verify(game.modal=="ledger","ledger")
	await refresh()
	tap("resume")
	await refresh()
	tap("moon")
	verify(game.modal=="moon","glossary")
	print(checks," session checks, ",failures," failures")
	quit(int(failures>0))
