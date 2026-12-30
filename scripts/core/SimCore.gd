extends RefCounted

# Grid keys are survey cells. Construction time is in seconds, flows in Earth days.
const CELL = 12.0
const LANDER = Vector2i(-1, 0)
const IDS = ["nuclear_reactor", "vacuum_radiator", "ice_electrolysis", "pressurized_habitat", "low_g_lab"]
const ZONES = {"rim":"Landing bench", "peak":"Sunlit peak", "ice_crater":"Ice crater", "lava_tube":"Lava tube"}
const DEMO = [Vector2i(-2,-1), Vector2i(-3,-1), Vector2i(2,0), Vector2i(0,-2), Vector2i(0,1), Vector2i(1,-1), Vector2i(2,-2)]
const TARGET = 10000.0
const DAY_SECONDS = 12.0
var data = JSON.parse_string(FileAccess.get_file_as_string("res://data/economy_specs.json"))
var specs = []
var stock: Dictionary
var buildings = {}
var jobs = []
var rover = Vector2(-6,6)
var direction = Vector2.RIGHT
var mode: String
var time = 0.0
var sun_offset = 0.0
var power = 0.0
var used = 0.0
var heat = 0.0
var cooling = 0.0
var beds = 0
var staffed = 0
var income = {}
var demand = {}
var stage = 0
var result = ""
var distance = 0.0
var leg_remaining = 0.0

func _init(kind = "guided"):
	mode = kind
	stock = data.starting_state.duplicate(true)
	for id in IDS:
		for item in data.v01_core_buildings:
			if item.id == id:
				specs.append(item)
	if mode == "explore":
		for i in DEMO.size():
			var index = i % 5
			stock.cash_m_usd -= specs[index].cost_m_usd
			install(index, DEMO[i])
	resolve()

func zone(c: Vector2i) -> String:
	if abs(c.x) > 3 or c.y < -2 or c.y > 2:
		return ""
	if c.y == -2 and abs(c.x) <= 1:
		return "lava_tube"
	if c.x >= 2 and abs(c.y) <= 1:
		return "ice_crater"
	if c.x <= -2 and c.y < 0:
		return "peak"
	return "rim"

func check(i, c) -> String:
	if zone(c) == "":
		return "Outside the survey grid"
	if c == LANDER or buildings.has(c):
		return "Site occupied"
	for job in jobs:
		if job.cell == c:
			return "Site reserved"
	if not zone(c) in specs[i].allowed_zones:
		return "Wrong terrain"
	if mode != "sandbox" and stock.cash_m_usd < specs[i].cost_m_usd:
		return "Insufficient funds"
	return ""

func order(i, c) -> bool:
	if check(i,c) != "":
		return false
	if mode != "sandbox":
		stock.cash_m_usd -= specs[i].cost_m_usd
	# Travel on the lanes between pads, approaching the nearest service corner.
	var start = rover if jobs.is_empty() or jobs.back().path.is_empty() else jobs.back().path.back()
	var end = Vector2(c)*CELL
	var corner = (start-end).sign()*CELL*0.5
	end += corner
	if end == start:
		end.x -= 2*corner.x
	jobs.append({"index":i,"cell":c,"elapsed":0.0,"path":[Vector2(end.x,start.y), end]})
	return true

func install(i,c):
	buildings[c] = {"index":i,"cell":c,"enabled":true,"load":0.0,"reason":""}

func reclaim(c):
	if mode != "sandbox":
		stock.cash_m_usd += specs[buildings[c].index].cost_m_usd
	buildings.erase(c)
	resolve()

func toggle(c):
	buildings[c].enabled = not buildings[c].enabled
	resolve()

func angle() -> float:
	return fposmod(sun_offset + (stock.day-1)*360.0/data.site.synodic_cycle_days,360.0)

func radiator_kelvin() -> float:
	# Both faces of two 4.15 × 4.86 m panels, sharing the network load.
	var emitting_area = 2 * 2 * 4.15 * 4.86
	var watts = 1000 * specs[1].heat_reject_kw * heat / maxf(1,cooling)
	var p = data.physics_constants
	return pow(watts / (emitting_area*p.stefan_boltzmann*p.radiator_emissivity),.25)

func fuel() -> float:
	return stock.lox_kg + stock.lh2_kg

func active(i) -> int:
	var n = 0
	for b in buildings.values():
		if b.index == i and b.load == 1.0:
			n += 1
	return n

func resolve():
	power = 0.0
	used = 0.0
	heat = 0.0
	cooling = 0.0
	beds = 0
	staffed = 0
	income = {"water_kg":0.0,"oxygen_kg":0.0,"lox_kg":0.0,"lh2_kg":0.0,"science_pts":0.0,"cash_m_usd":0.0,"zblan_kg":0.0}
	var p = data.physics_constants
	demand = {"oxygen_kg":stock.crew*p.crew_o2_kg_per_day,"water_kg":stock.crew*p.crew_h2o_gross_kg_per_day*(1.0-p.base_water_recycle_pct),"lox_kg":0.0}
	var units = [[],[],[],[],[]]
	for b in buildings.values():
		b.load = 0.0
		b.reason = "Switched off"
		if b.enabled:
			units[b.index].append(b)
	var reactor = specs[0]
	var count = units[0].size()
	# Passive cooling starts the pumps. Limit reactor output before shedding loads.
	cooling = count * reactor.heat_reject_kw
	for b in units[1]:
		if used - specs[1].power_kw <= min(count*reactor.power_kw,cooling*reactor.power_kw/reactor.heat_kw):
			b.load = 1.0
			b.reason = "Online"
			used -= specs[1].power_kw
			cooling += specs[1].heat_reject_kw
		else:
			b.reason = "Needs power"
	var fraction = minf(1.0,cooling/maxf(1.0,count*reactor.heat_kw))
	for b in units[0]:
		b.load = fraction
		b.reason = "Online" if fraction == 1.0 else "Limited by cooling"
		power += reactor.power_kw*fraction
		heat += reactor.heat_kw*fraction
	for i in [2,3,4]:
		var s = specs[i]
		for b in units[i]:
			if used - s.power_kw > power:
				b.reason = "Needs power"
			elif heat + s.heat_kw > cooling:
				b.reason = "Needs cooling"
			elif i == 4 and min(stock.crew,beds)-staffed < s.crew_required:
				b.reason = "Needs staffed habitat"
			elif i == 4 and (stock.oxygen_kg <= 0 or stock.water_kg <= 0):
				b.reason = "Needs water and air"
			else:
				b.load = 1.0
				b.reason = "Online"
				used -= s.power_kw
				heat += s.heat_kw
				if i == 3:
					beds += int(s.crew_beds)
				if i == 4:
					staffed += int(s.crew_required)
				for key in income:
					income[key] += s.get("contract_revenue_m_day" if key == "cash_m_usd" else key+"_day",0.0)
	# Divert newly separated oxygen to life support before liquefying the surplus.
	var air = minf(income.lox_kg, demand.oxygen_kg + (1.0 if stock.oxygen_kg < 1.0 else 0.0))
	income.oxygen_kg = air
	demand.lox_kg = air
	stage = 0
	if active(0) and active(1):
		stage = 1
		if active(2):
			stage = 2
			for b in units[3]:
				if b.load and zone(b.cell) == "lava_tube":
					stage = 3
			if stage == 3 and active(4):
				stage = 5 if income.cash_m_usd > 0 and fuel() >= TARGET else 4

func advance(dt):
	var left = dt/DAY_SECONDS
	# An accelerated tick can cross a reserve boundary. Settle flows only
	# until the first crossing, then recompute staffing and oxygen diversion.
	while left > 1e-10:
		var days = left
		for key in ["water_kg","oxygen_kg"]:
			var loss = demand[key]-income[key]
			if stock[key]>0 and loss>0:
				days = minf(days,stock[key]/loss)
			elif stock[key]<1 and loss<0:
				days = minf(days,(1-stock[key])/-loss)
		settle(days)
		left -= days

func settle(days):
	stock.day += days
	for key in income:
		stock[key] = maxf(0, stock[key]+(income[key]-demand.get(key,0.0))*days)
	for key in ["water_kg","oxygen_kg"]:
		if stock[key]<1e-9:
			stock[key] = 0.0
		elif absf(stock[key]-1)<1e-9:
			stock[key] = 1.0
	if stock.oxygen_kg <= 1 or stock.water_kg <= 1 or (income.oxygen_kg > demand.oxygen_kg) or (stage == 4 and fuel() >= TARGET):
		resolve()

func tick(dt):
	time += dt
	while dt > 0.000001 and not jobs.is_empty() and result=="":
		var job = jobs[0]
		if not job.path.is_empty():
			# Keep travel time independent of rounding in rendered Vector2 positions.
			if leg_remaining<=0:
				var diff = job.path[0]-rover
				leg_remaining = diff.length()
				if leg_remaining<=0:
					job.path.pop_front()
					continue
				direction = diff.normalized()
			var travel = minf(dt*6.0,leg_remaining)
			distance += travel
			leg_remaining -= travel
			rover = job.path[0]-direction*leg_remaining
			if leg_remaining<=0:
				job.path.pop_front()
			advance(travel/6.0)
			dt -= travel/6.0
		else:
			var duration = specs[job.index].build_time_s
			var spent = minf(dt,duration-job.elapsed)
			advance(spent)
			if result!="":
				return
			job.elapsed += spent
			dt -= spent
			if job.elapsed >= duration:
				install(job.index,job.cell)
				jobs.pop_front()
				resolve()
	if dt > 0:
		advance(dt)
