extends SceneTree

var game
var fails = 0
var checks = 0

func _initialize():
	call_deferred("run")

func check(ok,why):
	checks += 1
	if not ok:
		printerr("Failed ",why)
		fails += 1

func settle():
	game.camera(3)
	await process_frame
	await process_frame

func press(id):
	check(game.hud.regions.has(id),"visible "+id)
	if game.hud.regions.has(id):
		var point = game.hud.regions[id].get_center()
		check(game.hud.hit(point)==id,"unobstructed "+id)
		for down in [true,false]:
			var event = InputEventMouseButton.new()
			event.button_index = 1
			event.pressed = down
			event.position = point
			game._input(event)
	await settle()

func run():
	game = load("res://scenes/Main.tscn").instantiate()
	root.add_child(game)
	await settle()
	await press("guided")
	var s = game.sim
	check(game.overview,"map start")
	await press("horizon")
	check(not game.overview,"horizon")
	await press("map")
	check(game.overview,"map")
	for step in 7:
		var hint = game.hud.recommendation
		check(hint.action=="build" and hint.get("step")==step,"step "+str(step))
		if hint.action!="build":
			break
		check(s.check(hint.index,hint.cell)=="","valid suggestion")
		check(game.hud.regions.has("target"),"target on map "+str(step))
		check(game.hud.regions.has("recommend_pin"),"price on map "+str(step))
		await press("target" if step==0 else "recommend")
		check(game.hud.recommendation.action=="wait","do not repeat order")
		s.tick(26)
		await settle()
		check(s.buildings.has(hint.cell),"commissioned")
		if step==1:
			s.toggle(hint.cell)
			await settle()
			check(game.hud.recommendation.action=="restart","recover instead of buying duplicate")
			await press("recommend")
			check(s.active(1)==1,"restored")
	check(s.stage==4 and game.hud.recommendation.action=="fuel","fuel objective")
	await press("guide_speed20")
	s.tick(65*s.DAY_SECONDS)
	await settle()
	check(s.stage==5 and game.hud.recommendation.action=="done","won")
	await press("balance")
	check(game.modal=="ledger","final balance")
	game.start("explore")
	await settle()
	check(game.hud.pins.size()>=6,"live labels")
	for id in game.hud.pins:
		var cell = game.hud.pins[id]
		await press(id)
		check(game.selected==cell,"inspect through label")
		await press("close")
		break
	print(checks," guide checks, ",fails," failures")
	quit(int(fails>0))
