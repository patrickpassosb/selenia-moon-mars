extends "res://scripts/core/SimCore.gd"

# The mission shares placement, the build queue and rover kinematics with
# the walkthrough. It has its own resource model and terminating conditions.
var rules = JSON.parse_string(FileAccess.get_file_as_string("res://data/engineering.json"))
var planet = "moon"
var storm_blackout_sols = 0.0
var remaining_t = 0.0
var passed = false
var reserve_lock = false
var solar_kw = 0.0
var water_feed = 0.0
var energy = 0.0
var ore_processed = 0.0
var extracted = {}
var collected = 0.0
var split = 0.0
var lab_days = 0.0
var history = []
var ready = false

var supply

func _init(industry=false, body="moon"):
	super("engineering")
	planet = body
	if planet=="mars":
		rules = JSON.parse_string(FileAccess.get_file_as_string("res://data/mars.json"))
		stock.cash_m_usd = rules.starting_cash_m_usd
		data.site.solar_constant_w_m2 = rules.solar_constant_w_m2
	stock.water_kg = rules.starting_water_kg
	stock.oxygen_kg = rules.starting_air_kg
	data.site.synodic_cycle_days = rules.lunar_cycle_days
	remaining_t = rules.manifest_t
	specs[2] = rules.process_modules[0]
	specs.append(rules.process_modules[1])
	specs.append(rules.process_modules[2])
	specs[6].power_kw = data.site.solar_constant_w_m2*rules.solar_area_m2*rules.cell_efficiency*rules.delivery_efficiency/1000.0
	specs[1].heat_kw = 2.0
	if industry and planet=="moon":
		supply = preload("res://scripts/core/Supply.gd").new(specs)
		rules.duration_days = supply.rules.duration_days
	ready = true
	resolve()

func is_mars() -> bool:
	return planet=="mars"

func is_dust_storm(day = -1.0) -> bool:
	if not is_mars():
		return false
	var d = stock.day if day<0 else day
	return d>=rules.dust_storm_start and d<rules.dust_storm_end

func dust_transmission(day = -1.0) -> float:
	return rules.dust_storm_transmission if is_dust_storm(day) else 1.0

func mars_ecc_factor(day = -1.0) -> float:
	var d = stock.day if day<0 else day
	var e = rules.mars_eccentricity
	return pow(1.0 + e * cos(TAU * (d - 1.0) / rules.mars_year_sols), 2.0)

func solar_output_at(c, day = -1.0) -> float:
	if not illuminated(c):
		return 0.0
	if not is_mars():
		return specs[6].power_kw
	var horizon = 1.0 if zone(c)=="peak" else rules.sunlit_fraction.rim / rules.sunlit_fraction.peak
	return specs[6].power_kw * mars_ecc_factor(day) * dust_transmission(day) * horizon

func check(i,c) -> String:
	if result!="":
		return "Mission ended"
	if supply and supply.kits[i]<=0:
		return "No kit in depot. Open Freight."
	if not supply and remaining_t<specs[i].earth_mass_t:
		return "Fixed loadout full. Reclaim a kit."
	var error = super(i,c)
	if error=="" and i==2 and left_kg(c)<0.000001:
		return "Deposit spent"
	return error

func order(i,c) -> bool:
	if not super(i,c):
		return false
	if supply:
		supply.kits[i] -= 1
	else:
		remaining_t -= specs[i].earth_mass_t
	return true

func refund(c):
	return specs[buildings[c].index].cost_m_usd*rules.salvage_fraction

func reclaim(c):
	if supply:
		supply.kits[buildings[c].index] += 1
	else:
		remaining_t += specs[buildings[c].index].earth_mass_t
	stock.cash_m_usd += refund(c)
	buildings.erase(c)
	resolve()

func install(i,c):
	super(i,c)
	var b = buildings[c]
	b.setting = 1.0
	b.rate = 0.0

func throttle(c,setting):
	var b = buildings[c]
	if b.index in [0,2,5,7] and setting in [0.5,1.0]:
		b.setting = setting
		resolve()

func days_left():
	return maxf(0.0,1.0+rules.duration_days-stock.day)

func usable():
	# Only propellant in the contracted mixture counts. Leave excess oxidizer.
	var ratio = rules.oxygen_per_hydrogen
	return (1+ratio)*minf(stock.lh2_kg,stock.lox_kg/ratio)

func grade(c):
	return rules.ice_by_row_pct[c.y+1][c.x-2] if zone(c)=="ice_crater" else 0

func left_kg(c):
	if grade(c)==0:
		return 0.0
	return maxf(0,rules.accessible_soil_t[c.y+1][c.x-2]*1000-extracted.get(c,0.0))

func yield_at(c):
	return grade(c)*0.01*rules.soil_kg_day*rules.recovery

func sun_hours(c):
	return rules.sunlit_fraction.get(zone(c),0)*data.site.synodic_cycle_days*24

func illuminated(c):
	if is_mars():
		return fposmod(stock.day-1.0+1e-7,1.0)<0.5
	# Sun centered at azimuth zero. Sample each simulated hour at its midpoint.
	var period = data.site.synodic_cycle_days*24
	var hour = floor((stock.day-1)*24+0.0000001)+0.5
	return absf(fposmod(hour+period*.5,period)-period*.5)<sun_hours(c)*.5

func sun_change(c):
	if is_mars():
		var p = fposmod(stock.day-1.0,1.0)
		return 0.5-p if p<0.5 else 1.0-p
	var phase = fposmod(stock.day-1,data.site.synodic_cycle_days)
	var half = sun_hours(c)/48
	if phase<half:
		return half-phase
	if phase<data.site.synodic_cycle_days-half:
		return data.site.synodic_cycle_days-half-phase
	return data.site.synodic_cycle_days+half-phase

func reject_at(c):
	var p = data.physics_constants
	var sink = rules.sink_k[zone(c)]
	return p.radiator_emissivity*p.stefan_boltzmann*rules.radiator_area_m2*(pow(rules.loop_limit_k,4)-pow(sink,4))/1000

func hydrogen_rate():
	if is_mars():
		return 24*absf(specs[5].power_kw)/rules.sabatier_kwh_kg_ch4
	return 24*absf(specs[5].power_kw)/(rules.electrolysis_kwh_kg_h2+rules.conditioning_kwh_kg_h2)

func margin_days(key):
	var loss = demand[key]-income[key]
	return stock[key]/loss if loss>0.000001 else INF

func resolve():
	if not ready:
		return
	var p = data.physics_constants
	var air = stock.crew*p.crew_o2_kg_per_day
	var drink = stock.crew*p.crew_h2o_gross_kg_per_day*(1-p.base_water_recycle_pct)
	income = {"water_kg":0.0,"oxygen_kg":0.0,"lox_kg":0.0,"lh2_kg":0.0,"science_pts":0.0,"cash_m_usd":0.0,"zblan_kg":0.0}
	demand = {"oxygen_kg":air,"water_kg":drink,"lox_kg":0.0}
	solar_kw = 0.0
	power = 0.0
	heat = 0.0
	cooling = 0.0
	used = 0.0
	staffed = 0
	beds = 0
	water_feed = 0.0
	var groups = [[],[],[],[],[],[],[],[]]
	if supply:
		supply.draw = 0.0
	for b in buildings.values():
		b.load = 0.0
		b.rate = 0.0
		b.reason = "Switched off"
		if b.enabled:
			groups[b.index].append(b)
	for b in groups[6]:
		var out_kw = solar_output_at(b.cell)
		if out_kw>0.0:
			b.load = out_kw/maxf(0.001,specs[6].power_kw)
			b.rate = out_kw
			b.reason = "Dust storm (15%)" if is_dust_storm() else "Tracking sun"
			solar_kw += out_kw
		else:
			b.reason = "Night" if is_mars() else "In shadow"
	var reactor = specs[0]
	var requested = 0.0
	for b in groups[0]:
		cooling += reactor.heat_reject_kw
		requested += b.setting
	# Passive fins or sunlight must bootstrap the pumps. Each pump adds
	# its own heat, which must fit even before the first customer comes on.
	for b in groups[1]:
		var bootstrap = solar_kw+minf(requested,(cooling-heat)/reactor.heat_kw)*reactor.power_kw
		if used-specs[1].power_kw>bootstrap:
			b.reason = "Needs pump power"
			continue
		b.load = 1
		b.reason = "Online"
		b.rate = reject_at(b.cell)
		cooling += b.rate
		heat += specs[1].heat_kw
		used -= specs[1].power_kw
	var fraction = minf(1,(cooling-heat)/maxf(1,requested*reactor.heat_kw))
	power = solar_kw
	for b in groups[0]:
		b.load = b.setting*fraction
		power += reactor.power_kw*b.load
		heat += reactor.heat_kw*b.load
		b.reason = "Cooling limited" if fraction<1 else "Online"
	# A four-day drinking reserve trips a latched cutoff. Restart with
	# another 20 kg available so the plant does not cycle every frame.
	if stock.water_kg<=rules.protected_water_kg+0.000001:
		reserve_lock = true
	elif stock.water_kg>=rules.protected_water_kg+20-0.000001:
		reserve_lock = false
	for index in [3,2,5,4,7]:
		if groups[index].is_empty():
			continue
		var spec = specs[index]
		for b in groups[index]:
			var draw = -spec.power_kw*b.setting
			var waste = spec.heat_kw*b.setting
			if index==7 and supply.available_feed()<.000001:
				b.reason = "Order filled" if supply.complete() else "No soil left"
			elif index==2 and left_kg(b.cell)<.000001:
				b.reason = "Deposit spent"
			elif index==5 and reserve_lock:
				b.reason = "Water reserve"
			elif index==4 and min(stock.crew,beds)-staffed<spec.crew_required:
				b.reason = "Needs housed crew"
			elif used+draw>power+.000001:
				b.reason = "Short %.1f kW"%(used+draw-power)
			elif heat+waste>cooling+.000001:
				b.reason = "Cooling short %.1f"%(heat+waste-cooling)
			else:
				b.load = b.setting
				b.reason = "Online"
				used += draw
				heat += waste
				match index:
					7:
						supply.draw += draw
						b.rate = draw*24/supply.rules.kwh_per_kg_feed*supply.rules.accepted_fraction
					2:
						b.rate = yield_at(b.cell)*b.load
						income.water_kg += b.rate
					3:
						beds += int(spec.crew_beds)
					4:
						staffed += int(spec.crew_required)
						income.science_pts += spec.science_pts_day
						if not is_mars():
							income.cash_m_usd += spec.contract_revenue_m_day
							income.zblan_kg += spec.zblan_kg_day
					5:
						b.rate = hydrogen_rate()*b.load
						if is_mars():
							water_feed += b.rate*rules.water_per_ch4
							income.lh2_kg += b.rate
							income.lox_kg += b.rate*rules.oxygen_per_ch4
						else:
							water_feed += b.rate*9
							income.lh2_kg += b.rate
							income.lox_kg += b.rate*8
	demand.water_kg += water_feed
	var refill = rules.air_top_up_kg_day if stock.oxygen_kg<rules.starting_air_kg-.000001 else 0.0
	income.oxygen_kg = minf(air+refill,income.lox_kg)
	demand.lox_kg = income.oxygen_kg

func sheltered():
	for b in buildings.values():
		if b.index==3 and b.load>0 and zone(b.cell)=="lava_tube":
			return true
	return false

# Record real operating intervals, including outages inside a fast-forward tick.
# A sample holds daily energy and production plus end-of-interval stocks.
func record(days):
	var index = int(floor(stock.day-1+1e-8))
	if index>=rules.duration_days:
		return
	if history.size()==index:
		history.append({"sun":0.0,"water":0.0,"air":0.0,"hydrogen":0.0,"science":0.0,"mined":0.0,"feed":0.0,"storm":0.0})
	var sample = history[index]
	if is_dust_storm():
		sample.storm = 1.0
	if supply:
		sample.paving = sample.get("paving",0.0)+supply.rate()*days
	sample.sun += solar_kw*days*24
	sample.water = maxf(0,stock.water_kg+(income.water_kg-demand.water_kg)*days)
	sample.air = maxf(0,stock.oxygen_kg+(income.oxygen_kg-demand.oxygen_kg)*days)
	sample.hydrogen += income.lh2_kg*days
	sample.science += income.science_pts*days
	sample.mined += income.water_kg*days
	sample.feed += water_feed*days

func advance(dt):
	# Integrate to the next physical boundary even when fast-forwarding.
	var left = dt/DAY_SECONDS
	while left>1e-10 and result=="":
		var days: float
		if is_mars():
			var half_sol = (stock.day-1.0)*2.0
			days = minf(left,(floor(half_sol+1e-7)+1.0-half_sol)/2.0)
			if stock.day<rules.dust_storm_start:
				days = minf(days,rules.dust_storm_start-stock.day)
			elif stock.day<rules.dust_storm_end:
				days = minf(days,rules.dust_storm_end-stock.day)
		else:
			var hour = (stock.day-1)*24
			days = minf(left,(floor(hour+.0000001)+1-hour)/24.0)
		days = minf(days,days_left())
		var water = income.water_kg-demand.water_kg
		var air = income.oxygen_kg-demand.oxygen_kg
		if water<0:
			var floor_kg = 0.0 if reserve_lock else rules.protected_water_kg
			days = minf(days,maxf(0,(stock.water_kg-floor_kg)/-water))
		elif water>0 and reserve_lock:
			days = minf(days,(rules.protected_water_kg+20-stock.water_kg)/water)
		if air<0:
			days = minf(days,stock.oxygen_kg/-air)
		elif air>0:
			days = minf(days,(rules.starting_air_kg-stock.oxygen_kg)/air)
		for b in buildings.values():
			if b.index==2 and b.load>0:
				days = minf(days,left_kg(b.cell)/(rules.soil_kg_day*b.load))
		if supply:
			if supply.inbound:
				days = minf(days,maxf(0,supply.eta-stock.day))
			if supply.draw>0:
				days = minf(days,supply.available_feed()*supply.rules.kwh_per_kg_feed/(24*supply.draw))
		record(days)
		if supply:
			supply.settle(stock.day+days,days)
		energy += used*days*24
		collected += income.water_kg*days
		split += water_feed*days
		lab_days += days*staffed/stock.crew
		if is_dust_storm():
			for b in buildings.values():
				if b.enabled and b.index in [3,5] and b.load<=0.0 and b.reason.begins_with("Short"):
					storm_blackout_sols += days
					break
		for b in buildings.values():
			if b.index==2:
				var soil = rules.soil_kg_day*days*b.load
				ore_processed += soil
				extracted[b.cell] = extracted.get(b.cell,0.0)+soil
		stock.day += days
		for key in income:
			stock[key] = maxf(0,stock[key]+days*(income[key]-demand.get(key,0)))
		left -= days
		resolve()
		if stock.oxygen_kg<.000001:
			result = "Breathing oxygen exhausted"
		elif stock.water_kg<.000001:
			result = "Drinking water exhausted"
		elif days_left()<.000001:
			var cargo_met = supply.complete() if supply else usable()+.000001>=rules.target_kg
			passed = cargo_met and stock.science_pts+.000001>=rules.science_goal and sheltered()
			result = "Mission accomplished" if passed else "Contract deadline missed"
