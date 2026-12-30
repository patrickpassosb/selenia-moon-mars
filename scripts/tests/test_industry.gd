extends "res://scripts/tests/test_session.gd"

const M = preload("res://scripts/core/Engineering.gd")
const PLAN = [0,1,2,5,6,6,3,4,1,0,1,6]
const SITES = [Vector2i(0,0),Vector2i(1,1),Vector2i(2,0),Vector2i(1,0),Vector2i(-2,-1),Vector2i(-3,-1),Vector2i(0,-2),Vector2i(0,1),Vector2i(2,1),Vector2i(-1,1),Vector2i(1,-1),Vector2i(-2,-2)]
const PLANT = Vector2i(-2,1)

func build(s):
	for i in PLAN.size():
		verify(s.order(PLAN[i],SITES[i]),"kit %d"%i)

func wait_for(s,seconds,fine):
	if fine:
		for j in int(seconds*4):
			s.tick(.25)
	else:
		s.tick(seconds)

func scenario(local,fine=false):
	var s = M.new(true)
	var f = s.supply
	build(s)
	if local:
		f.change(7,1)
	else:
		for i in 15:
			f.change(8,1)
	verify(f.book(s),"first booking")
	wait_for(s,144,fine)
	verify(f.delivered==1 and f.inbound.is_empty(),"delivery")
	if local:
		verify(s.order(7,PLANT),"plant available")
	else:
		verify(f.imported==15000 and not f.complete(),"first delivery insufficient")
		for i in 3:
			f.change(8,1)
		verify(f.book(s),"second booking")
	wait_for(s,192,fine)
	verify(s.order(2,Vector2i(2,-1)),"second deposit")
	wait_for(s,384,fine)
	verify(s.passed and s.history.size()==60,"completed with crew and research")
	verify(is_equal_approx(f.paving(),18000.0),"meet exact order")
	verify(is_equal_approx(s.stock.cash_m_usd,280-f.flights*60-f.purchases),"cash reconciliation")
	verify(s.income.cash_m_usd==0 and s.stock.zblan_kg==0,"no passive income or free glass")
	return s

func run():
	var s = M.new(true)
	var f = s.supply
	verify(not f.book(s),"empty flight")
	verify(not s.order(7,PLANT),"missing plant")
	f.change(7,1)
	f.change(4,1)
	f.change(8,1)
	verify(f.cart[8]==0 and f.total(f.cart,f.masses)==15,"payload hard cap")
	f.change(4,-1)
	f.change(4,-1)
	verify(f.cart[4]==0,"no negative quantities")
	s.stock.cash_m_usd = 87
	verify(not f.book(s) and f.flights==0,"no borrowing")
	s.stock.cash_m_usd = 280
	verify(f.book(s) and not f.book(s) and s.stock.cash_m_usd==192,"no duplicate booking")
	s.tick(120)
	verify(s.result!="" and f.delivered==0 and f.kits[7]==0,"cannot use pending supplies to survive")
	s = M.new(true)
	f = s.supply
	f.kits[7] = 1
	verify(s.order(7,PLANT) and not s.order(7,Vector2i(-3,1)),"reserve exactly once")
	s.tick(25)
	verify(f.draw==0 and f.feed==0,"no energy no output")
	s.reclaim(PLANT)
	verify(f.kits[7]==1 and s.stock.cash_m_usd==280,"recover exact kit without income")
	var local = scenario(true)
	var fine = scenario(true,true)
	var imported = scenario(false)
	verify(is_equal_approx(local.supply.energy(),30000.0) and is_equal_approx(local.supply.feed,20000.0),"mass and energy")
	verify(is_equal_approx(local.supply.energy(),fine.supply.energy()) and is_equal_approx(local.stock.water_kg,fine.stock.water_kg),"time step independence")
	verify(is_equal_approx(imported.supply.baseline(60),imported.supply.cost(60)),"reference reconciles")
	verify(local.supply.cost(60)<imported.supply.cost(60) and local.supply.cost(15)>imported.supply.cost(15),"freight assumption changes outcome")
	verify(local.supply.booked_t==3 and imported.supply.booked_t==18,"delivered mass")
	verify(local.supply.draw==0,"stops on fulfillment")
	game = load("res://scenes/Main.tscn").instantiate()
	root.add_child(game)
	await refresh()
	tap("industry")
	await refresh()
	tap("brief")
	await refresh()
	tap("freight")
	await refresh()
	tap("add7")
	await refresh()
	tap("book")
	await refresh()
	verify(game.sim.supply.flights==1 and game.sim.supply.kits[7]==0,"pending")
	build(game.sim)
	game.sim.tick(143.9)
	verify(game.sim.supply.kits[7]==0,"no early access")
	game.speed = 20
	game._process(.1)
	verify(game.speed==0 and game.sim.supply.kits[7]==1,"pause on delivery")
	await refresh()
	tap("build7")
	await refresh()
	click(game.cam.unproject_position(game.world.at(Vector2(PLANT)*M.CELL)))
	await refresh()
	verify(game.sim.jobs.back().index==7 and game.sim.supply.kits[7]==0,"deploy on map")
	game.sim.tick(120)
	await refresh()
	tap("costs")
	await refresh()
	tap("history")
	await refresh()
	verify(game.modal=="history","review production")
	print(checks," industry checks, ",failures," failures")
	quit(int(failures>0))
