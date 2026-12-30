extends SceneTree

const Mission = preload("res://scripts/core/Engineering.gd")
const SITES = [
	Vector2i(0,0),   # 0: Reactor 1 (plain)
	Vector2i(1,1),   # 1: Radiator 1 (plain)
	Vector2i(3,0),   # 2: Ice trencher (180 t, 22% -> 66 kg/sol, 29.7 t total water)
	Vector2i(1,0),   # 3: Sabatier plant (plain)
	Vector2i(-2,-1), # 4: Reactor 2 (ridge)
	Vector2i(-3,-1), # 5: Radiator 2 (ridge)
	Vector2i(0,-2),  # 6: Habitat (lava tube)
	Vector2i(0,1),   # 7: Lab (plain)
	Vector2i(-2,-2), # 8: Solar array (ridge -> supplements Lab in daytime!)
]
var checks = 0
var failures = 0

func verify(condition, label):
	checks += 1
	if not condition:
		failures += 1
		printerr("FAILED ", label)

func near_val(a, b, label, eps = 0.05):
	verify(absf(a - b) <= eps, "%s expected %s, got %s" % [label, b, a])

func _init():
	# 1. Basic Mars parameters & NASA constants
	var m = Mission.new(false, "mars")
	verify(m.is_mars(), "planet is mars")
	verify(m.rules.duration_days == 780, "780-sol Earth-Mars cycle")
	verify(m.rules.target_kg == 30000, "30 t Methalox target")
	verify(m.rules.manifest_t == 75, "75 t cargo manifest")
	verify(m.stock.cash_m_usd == 320, "Mars starting budget")
	near_val(m.specs[6].power_kw, 25.916, "Mars 200 m2 mean solar peak (589 W/m2)", 0.05)
	near_val(m.hydrogen_rate(), 13.958, "Sabatier 36 kW CH4 rate (DRA 5.0)", 0.05)
	verify(not m.is_dust_storm(319.9) and m.is_dust_storm(320.0) and m.is_dust_storm(379.9) and not m.is_dust_storm(380.0), "60-sol global dust storm window")
	near_val(m.dust_transmission(350.0), 0.15, "dust storm cuts solar to 15%", 0.001)

	# 2. Solar-only Mars base fails during the 60-sol global dust storm (or night/storm blackout)
	var solar = Mission.new(false, "mars")
	# 4x Solar + 1x Trencher + 1x Sabatier + 1x Habitat + 1x Radiator (no FSP!)
	verify(solar.order(6, Vector2i(-2,-1)), "solar 1")
	verify(solar.order(6, Vector2i(-3,-1)), "solar 2")
	verify(solar.order(6, Vector2i(-2,-2)), "solar 3")
	verify(solar.order(6, Vector2i(-3,-2)), "solar 4")
	verify(solar.order(1, Vector2i(1,1)), "radiator")
	verify(solar.order(2, Vector2i(3,0)), "trencher")
	verify(solar.order(5, Vector2i(1,0)), "sabatier")
	verify(solar.order(3, Vector2i(0,-2)), "habitat")
	solar.tick(10000.0) # advance full 780 sols (780 * 12 = 9360s)
	verify(not solar.passed, "solar-only base without nuclear cannot reliably meet Mars 780-sol mission")

	# 3. 2x 40 kWe FSP + 1x Solar Mars base (71 t <= 75 t) survives 780 sols including the 60-sol global dust storm!
	var fsp = Mission.new(false, "mars")
	var plan = [0, 1, 2, 5, 0, 1, 3, 4, 6]
	for i in plan.size():
		verify(fsp.order(plan[i], SITES[i]), "fsp mars reserve module %d" % i)
	# First advance past assembly (~150s)
	fsp.tick(180.0)
	verify(fsp.sheltered(), "crew sheltered in Martian lava tube")
	verify(fsp.power >= 80.0, "2x 40 kWe FSP online")
	# Advance into the middle of the 60-sol global dust storm (sol 350 -> ~4190s)
	fsp.tick(4020.0)
	verify(fsp.is_dust_storm(), "currently inside global dust storm")
	verify(fsp.power >= 80.0, "FSP keeps full 80 kW during global dust storm")
	verify(fsp.storm_blackout_sols == 0.0, "zero blackout sols with FSP")
	# Finish the full 780-sol synodic cycle
	fsp.tick(6000.0)
	verify(fsp.passed, "FSP Mars base passes full 780-sol mission: %s (usable=%.1f kg, sci=%.1f, day=%.1f)" % [fsp.result, fsp.usable(), fsp.stock.science_pts, fsp.stock.day])
	verify(fsp.usable() >= 30000.0, "produced >= 30,000 kg Methalox")
	verify(fsp.stock.science_pts >= 100.0, "earned >= 100 science")
	verify(fsp.storm_blackout_sols == 0.0, "zero critical power shortages across all 60 dust-storm sols")
	verify(fsp.history.size() == 780, "recorded full 780-sol flight log")

	print("test_mars: %d checks, %d failures (FSP Mars Methalox=%.1f t, water left=%.1f kg, energy=%.1f MWh)" % [
		checks, failures, fsp.usable() / 1000.0, fsp.stock.water_kg, fsp.energy / 1000.0
	])
	quit(1 if failures else 0)
