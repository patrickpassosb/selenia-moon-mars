extends SceneTree
const Sim = preload("res://scripts/core/SimCore.gd")
var failures = 0
var checks = 0

func verify(condition, what):
	checks += 1
	if not condition:
		printerr("FAILED ",what)
		failures += 1

func _init():
	var s = Sim.new()
	verify(s.stock.crew == 4 and s.stock.cash_m_usd == 280 and s.buildings.is_empty(),"starter")
	verify(not s.order(0,Sim.LANDER) and not s.order(0,Vector2i(2,0)) and not s.order(4,Vector2i(99,2)),"zone constraints")
	var start = s.rover
	var site = Sim.DEMO[0]
	verify(s.order(0,site) and not s.order(2,site) and s.stock.cash_m_usd == 235,"reserve once")
	s.tick(0.2)
	verify(s.rover != start and s.jobs[0].elapsed == 0 and s.power == 0,"drive before welding")
	s.tick(5)
	verify(s.jobs[0].elapsed > 0 and s.power == 0,"weld before production")
	s.tick(8)
	verify(s.power == 10 and s.heat == s.cooling,"passive cooling")
	for i in range(1,7):
		verify(s.order(i%5,Sim.DEMO[i]),"queue %d"%i)
	s.tick(110)
	verify(s.stage == 4 and s.buildings.size()==7 and s.stock.cash_m_usd >= 46,"commission sequence")
	s = Sim.new("explore")
	verify(s.stock.cash_m_usd == 46 and s.power == 80 and s.used == 72,"budget and dispatch")
	verify(s.heat == 304 and s.cooling == 380 and s.staffed == 4,"thermal and staffing")
	s.tick(Sim.DAY_SECONDS)
	verify(is_equal_approx(s.fuel(),154.14) and s.stock.oxygen_kg == 360,"oxygen conserved")
	verify(s.stock.water_kg == 1115.5 and s.stock.zblan_kg == 1.2 and s.stock.science_pts == 10 and s.stock.cash_m_usd == 50.8,"daily stocks")
	s.toggle(Sim.DEMO[3])
	verify(s.income.cash_m_usd == 0 and not s.staffed,"crew requirement")
	s.toggle(Sim.DEMO[3])
	s.toggle(Sim.DEMO[1])
	verify(s.heat <= s.cooling and s.income.cash_m_usd == 0,"thermal interlock")
	s.toggle(Sim.DEMO[1])
	s.tick(64*Sim.DAY_SECONDS)
	verify(s.stage == 5,"self-sustaining")
	s.reclaim(site)
	verify(s.power == 40 and s.used <= s.power,"shed load")
	s = Sim.new("sandbox")
	s.stock.cash_m_usd = 0
	verify(s.order(0,site) and s.stock.cash_m_usd == 0 and not s.buildings.size(),"sandbox")
	s.tick(300*Sim.DAY_SECONDS)
	verify(s.stock.water_kg==0 and s.stock.oxygen_kg==0,"depleted reserves")
	s = Sim.new("explore")
	verify(s.radiator_kelvin()>410 and s.radiator_kelvin()<430,"radiating area and temperature")
	s.toggle(Sim.DEMO[2])
	s.stock.water_kg = 4.5
	s.tick(Sim.DAY_SECONDS*50)
	verify(is_equal_approx(s.stock.cash_m_usd,50.8) and not s.active(4),"no contracts after water depletion")
	s.toggle(Sim.DEMO[2])
	s.tick(Sim.DAY_SECONDS)
	verify(s.active(4) and s.stock.water_kg>210,"recovery")
	s = Sim.new("explore")
	s.stock.cash_m_usd = 0
	verify(not s.order(0,Vector2i(0,0)),"no overdraft")
	for i in 128:
		for j in 7:
			s.buildings[Sim.DEMO[j]].enabled = bool(i & (1<<j))
		s.resolve()
		verify(s.heat<=s.cooling+.0001 and s.used<=s.power+.0001 and s.staffed<=s.stock.crew,"dispatch mask %d"%i)
	s = Sim.new("explore")
	s.tick(364*Sim.DAY_SECONDS)
	verify(s.stage==5 and is_equal_approx(s.stock.cash_m_usd,1793.2) and is_equal_approx(s.fuel(),56106.96),"day 365")
	print(checks," checks, ",failures," failures")
	quit(int(failures > 0))
