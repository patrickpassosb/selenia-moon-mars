extends SceneTree

const Mission = preload("res://scripts/core/Engineering.gd")
const SITES = [Vector2i(0,0),Vector2i(1,1),Vector2i(2,0),Vector2i(1,0),Vector2i(-2,-1),Vector2i(-3,-1),Vector2i(0,-2),Vector2i(0,1),Vector2i(2,1)]
const SOLAR = [0,1,2,5,6,6,3,4,1]
const FISSION = [0,1,2,5,1,0,3,4]
var checks = 0
var failures = 0

func verify(condition,label):
	checks += 1
	if not condition:
		failures += 1
		printerr("FAILED ",label)

func near_val(a,b,label):
	verify(absf(a-b)<.0001,"%s expected %s, got %s"%[label,b,a])

func plan(order,site=SITES[2]):
	var m = Mission.new()
	for i in order.size():
		verify(m.order(order[i],site if i==2 else SITES[i]),"reserve module %d"%i)
	return m

func _init():
	var m = Mission.new()
	verify(m.stock.cash_m_usd==280 and m.specs.size()==7 and m.jobs.is_empty(),"manual start")
	near_val(m.margin_days("oxygen_kg"),10,"air")
	near_val(m.margin_days("water_kg"),20,"water")
	near_val(m.hydrogen_rate()*70,864,"electrical energy allocated per day")
	near_val(m.specs[6].power_kw,29.942,"solar conversion")
	verify(m.reject_at(SITES[2])>m.reject_at(SITES[0]),"colder surroundings")
	verify(m.sun_change(SITES[4])>m.sun_change(SITES[0]),"peak lit longer")
	verify(not m.order(2,SITES[0]) and not m.order(6,SITES[2]),"site constraints")
	m.tick(500)
	verify(m.result=="Breathing oxygen exhausted" and not m.passed,"fatal depletion")
	near_val(m.stock.day,11,"halt exactly on depletion")
	verify(not m.order(0,SITES[0]),"no orders after loss")
	m = Mission.new()
	m.order(0,SITES[0])
	m.tick(5)
	verify(m.jobs[0].path.is_empty() and m.jobs[0].elapsed>0,"active welding")
	verify(m.order(1,SITES[1]),"queue from stopped rover")
	m.tick(5)
	near_val(m.power,10,"reactor passive cooling")
	m.tick(15)
	near_val(m.power,40,"pumps online")
	m.reclaim(SITES[1])
	near_val(m.remaining_t,60.5,"cargo released once")
	near_val(m.stock.cash_m_usd,226.6,"salvage loss")
	near_val(m.power,10,"automatic derating")
	m.remaining_t = 3.0
	verify(not m.order(1,SITES[1]) and m.order(6,SITES[1]),"payload constraint")
	m = plan(SOLAR)
	m.tick(120)
	near_val(m.solar_kw,59.884,"peak generation")
	near_val(m.income.water_kg,120,"mine recovery")
	near_val(m.income.lox_kg+m.income.lh2_kg,m.water_feed,"split mass")
	verify(m.staffed==4 and m.sheltered(),"staffed")
	m.tick(48)
	verify(m.solar_kw==0 and m.staffed==0 and m.beds==4,"shadow load shedding")
	verify(m.buildings[SITES[3]].reason.begins_with("Short"),"diagnostic")
	m.tick(240)
	verify(m.passed and m.history.size()==30,"solar contract")
	near_val(m.stock.water_kg,90+m.collected-m.split-30*4.5,"water ledger")
	near_val(m.stock.oxygen_kg+m.stock.lox_kg,33.6+8*m.split/9-30*3.36,"oxygen ledger")
	near_val(m.stock.lh2_kg,m.split/9,"hydrogen ledger")
	near_val(m.usable(),7*m.stock.lh2_kg,"customer mix limits delivery")
	verify(m.history[14].sun==0 and m.history[14].science==0 and m.history[14].air<m.history[13].air,"outage history")
	near_val(m.history.back().water,m.stock.water_kg,"final stock reading")
	var fine = plan(SOLAR)
	for i in 3000:
		fine.tick(.127)
	for key in ["water_kg","oxygen_kg","lox_kg","lh2_kg","science_pts","cash_m_usd"]:
		near_val(fine.stock[key],m.stock[key],"frame independence "+key)
	near_val(fine.energy,m.energy,"load integration")
	verify(fine.history.size()==30 and fine.passed,"small ticks")
	m = plan(FISSION)
	m.tick(360)
	verify(not m.passed and m.result=="Contract deadline missed" and m.stock.science_pts<100,"all loads cannot fit")
	m = plan(FISSION)
	m.tick(120)
	m.throttle(SITES[3],.5)
	verify(m.staffed==4,"power freed")
	m.tick(240)
	verify(m.passed,"managed fission")
	var rich = Vector2i(3,1)
	m = plan(SOLAR,rich)
	m.tick(156)
	near_val(m.left_kg(rich),0,"rich site exhausted")
	near_val(m.collected,1050,"finite recoverable water")
	verify(m.buildings[rich].reason=="Deposit spent","depleted mine")
	m.reclaim(rich)
	verify(not m.order(2,rich),"salvage cannot respawn water")
	m.tick(240)
	verify(m.result=="Drinking water exhausted" and m.reserve_lock,"lost after cutoff")
	m = plan(SOLAR)
	m.tick(120)
	m.stock.water_kg = 18
	m.resolve()
	verify(m.reserve_lock and not m.water_feed,"reserve cutoff")
	m.tick(1)
	verify(m.reserve_lock and not m.water_feed,"hysteresis")
	m.tick(2)
	verify(not m.reserve_lock and m.water_feed>0,"restart")
	print(checks," engineering checks, ",failures," failures")
	quit(int(failures>0))
