extends "res://scripts/ui/Hud.gd"

const MODULE = ["Reactor","Radiator","Ice mine","Habitat","Lab","Splitter","Solar","Paver"]
const TINT = [GOLD,Color("ff9871"),C,Color("c8a9ff"),GREEN,C,GOLD,Color("ffb797")]
const NOTES = [
	"Fission works in darkness. For each kW of electricity, the reactor releases 3 kW of heat. Its own fins can remove 30 kW.",
	"Radiation carries heat away in vacuum. A colder view of the surroundings lets the same panels reject more heat.",
	"The mine processes 3,200 kg of soil a day and captures 75% of its ice. Rich deposits can run out quickly.",
	"Four beds let the crew work outside Starship. The contract requires a powered habitat inside the cave at the deadline.",
	"Four housed crew earn 10 science points and $4.8M per day. The lab loses power first when the grid is overloaded.",
	"Electricity splits 9 kg of water into about 1 kg of hydrogen and 8 kg of oxygen. Breathing air gets first claim on oxygen.",
	"Tracking panels supply power only in sunlight. High sites have shorter nights. Surplus generation cannot be stored.",
	"Heat joins grains of dry Moon soil into paving material. The plant uses its own soil supply and runs after the lab."
]

func mod_name(i):
	if s.mode=="engineering" and s.is_mars():
		if i==2: return "Trencher"
		if i==5: return "Sabatier"
	return MODULE[i]

func zone_name(z):
	if s.mode=="engineering" and s.is_mars():
		return {"rim":"Arcadia plain","peak":"High ridge","ice_crater":"Buried ice trench","lava_tube":"Lava tube"}.get(z,z)
	return Sim.ZONES[z]

func note(i):
	if i==4 and s.supply:
		return "Four housed crew test construction materials for 10 science points per day. Research uses power and earns no cash."
	if s.mode=="engineering" and s.is_mars():
		match i:
			0: return "40 kWe NASA FSP reactor runs through Martian nights and the 60-sol global dust storm. Emits 120 kWth waste heat."
			2: return "Excavates shallow buried Arcadia ice (400 kg/sol, 75% recovery, ~22–44 wt% water ice per MRO/SHARAD)."
			5: return "Sabatier ISRU turns Martian CO₂ + buried water ice into CH₄ + LOX return propellant (61.9 kWh/kg CH₄, DRA 5.0)."
			6: return "200 m² array averages 589 W/m² on Mars (43% of lunar sunlight) and drops to 15% during the 60-sol global dust storm."
	return NOTES[i]

func engineering_console():
	var y = size.y-87
	var cw = floor((size.x-368)/s.specs.size())
	for i in s.specs.size():
		var id = "build"+str(i)
		var x = 16+i*cw
		var spec = s.specs[i]
		var r = Rect2(x,y,cw-5,70)
		regions[id] = r
		var on = app.tool==i or hover==id
		panel(r,Color("103249") if on else INK,TINT[i] if on else LINE)
		if i<5:
			icon(Vector2(x+21,y+22),i,TINT[i])
		elif i==5:
			path_icon(Vector2(x+21,y+23),[[-9,-7],[-9,8],[9,8],[9,-7]],C)
			line(x+18,y+12,x+18,y+24,C,2)
			line(x+24,y+12,x+24,y+24,C,2)
		elif i==7:
			for dy in [0,7]:
				for dx in [0,11]:
					draw_rect(Rect2(x+11+dx,y+15+dy,9,5),TINT[i])
		else:
			draw_arc(Vector2(x+20,y+23),6,0,TAU,25,GOLD,2,true)
			for j in 8:
				var v = Vector2.RIGHT.rotated(j*TAU/8)
				draw_line(Vector2(x+20,y+23)+v*9,Vector2(x+20,y+23)+v*12,GOLD,1.5)
		text(x+39,y+12,mod_name(i),15,W,bold)
		text(x+9,y+44,("×%d"%s.supply.kits[i] if s.supply.kits[i] else "Order") if s.supply else "$%dM"%spec.cost_m_usd,13,TINT[i],bold)
		text(x+cw-72,y+44,("%+.1f"%spec.power_kw if i==6 else "%+.0f"%spec.power_kw)+" kW",12,SUB,MONO)
	var start = size.x-329
	panel(Rect2(start,y,313,70))
	regions["_controls"] = Rect2(start,y,313,70)
	button("grid",Rect2(start+10,y+14,55,42),"Grid",app.grid or app.tool>=0)
	for i in 4:
		var rate = [0,1,5,20][i]
		button("speed"+str(rate),Rect2(start+74+57*i,y+14,53,42),"Ⅱ" if not rate else str(rate)+"×",app.speed==rate,15)
	if app.selected==app.NONE:
		button("map",Rect2(size.x-213,94,94,36),"Map",app.overview)
		button("horizon",Rect2(size.x-117,94,100,36),"Horizon",not app.overview)
	if app.tool>=0:
		placement()
	else:
		mission()
	if app.overview or app.tool>=0:
		map_labels()
	if app.selected!=app.NONE:
		details()
	if app.message!="":
		panel(Rect2(size.x*.5-178,y-53,356,40),INK,GOLD)
		text(size.x*.5-160,y-43,app.message,15,GOLD,bold)

func metric_line(x,y,label,value,color=W):
	text(x,y,label,14,SUB)
	text(x+145,y,value,14,color,bold)

func mission():
	var r = Rect2(18,94,313,390)
	regions["_guide"] = r
	panel(r)
	var mars = s.is_mars()
	var unit = "sols" if mars else "days"
	text(34,109,"03    /    MARS  ·  ARCADIA PLANITIA" if mars else ("02    /    LUNAR INDUSTRY" if s.supply else "01    /    POLAR RESUPPLY"),12,Color("ff9e64") if mars else C,MONO)
	text(34,133,"%.1f %s left"%[s.days_left(),unit],22,W,bold)
	text(34,167,"Global dust storm (15% sun)!" if s.is_dust_storm() else ("780-sol cycle · No Earth resupply." if mars else "Meet all three goals at the deadline."),14,Color("ff7a45") if s.is_dust_storm() else SUB)
	var fuel = s.supply.paving() if s.supply else s.usable()
	var target = s.supply.rules.target_kg if s.supply else s.rules.target_kg
	metric_line(34,199,"Methalox" if mars else ("Paving" if s.supply else "Matched fuel"),"%d / %d kg"%[floor(fuel+.000001),target],GREEN if fuel>=target-.000001 else W)
	metric_line(34,224,"Research","%d / %d pts"%[floor(s.stock.science_pts),s.rules.science_goal],GREEN if s.stock.science_pts>=s.rules.science_goal else W)
	metric_line(34,249,"Crew in cave","4 / 4" if s.sheltered() else "0 / 4",GREEN if s.sheltered() else W)
	line(34,281,315,281)
	text(34,294,"LIFE SUPPORT    /    AT CURRENT RATES",11,C,MONO)
	for j in 2:
		var days = s.margin_days(["oxygen_kg","water_kg"][j])
		metric_line(34,318+j*24,["Oxygen left","Water left"][j],"Stable" if is_inf(days) else "%.1f days"%days,GREEN if is_inf(days) else GOLD)
	if s.supply:
		var f = s.supply
		metric_line(34,366,"Next delivery","%.1f days"%(f.eta-s.stock.day) if f.inbound else "None booked")
		button("brief",Rect2(34,397,72,37),"Brief")
		button("freight",Rect2(112,397,94,37),"Freight",true)
		button("costs",Rect2(212,397,103,37),"Economics")
	else:
		metric_line(34,366,"Loadout free","%s / %d t"%[num(s.remaining_t),s.rules.manifest_t])
		button("brief",Rect2(34,397,102,37),"Mission brief",true,13)
		button("history",Rect2(142,397,81,37),"Flight log")
		button("science",Rect2(229,397,86,37),"Model notes",false,12)
	text(34,448,"Paused  ·  Space to run" if not app.speed else "Running at %d×  ·  Space to pause"%app.speed,14,GOLD if not app.speed else C,bold)
	var tip = "Inspect a site or choose a module to compare its costs and requirements."
	if s.supply:
		tip = "Use landed kits. Open Freight to order a paving plant or finished tiles."
	if app.grid:
		tip = "Gold peaks · Blue ice · Purple shelter\nWhite sites are on the rim."
	if not s.jobs.is_empty():
		var job = s.jobs[0]
		tip = "%s  /  %s  ·  %d queued"%[MODULE[job.index],"Driving" if job.path.size() else "Welding %d%%"%int(100*job.elapsed/s.specs[job.index].build_time_s),s.jobs.size()-1]
	else:
		for b in s.buildings.values():
			if b.enabled and b.reason!="Online" and b.index!=6:
				tip = mod_name(b.index)+"  /  "+b.reason+". Click the module for operating data."
				break
	if hover.begins_with("build"):
		var i = hover.right(1).to_int()
		tip = mod_name(i)+"  /  %s t  ·  %d s to build\n"%[num(s.specs[i].earth_mass_t),s.specs[i].build_time_s]+design(i)
	regions["status"] = Rect2(18,494,313,62)
	panel(regions.status)
	paragraph(33,505,286,tip,14,C)

func design(i):
	if s.is_mars():
		return ["40 kW electric  ·  120 kW heat (dust-proof)","Heat removal depends on Mars sink temp","Shallow buried ice (22–44 wt% H₂O)","4 beds  ·  14 kW (lava tube shelter)","4 crew  ·  10 science points/sol","36 kW  ·  14.0 kg CH₄ + 55.7 kg O₂/sol","%.1f kW peak (drops 85%% in dust storm)"%s.specs[6].power_kw,""][i]
	return ["40 kW electric  ·  120 kW heat","Heat removal depends on location","Water yield depends on ice content","4 beds  ·  14 kW","4 crew  ·  10 science points/day","36 kW  ·  111 kg water/day","%.1f kW during sunlight"%s.specs[6].power_kw,"%.1f kg paving/day"%(absf(s.specs[7].power_kw)*24*s.supply.rules.accepted_fraction/s.supply.rules.kwh_per_kg_feed) if s.supply else ""][i]

func placement():
	var i = app.tool
	var spec = s.specs[i]
	regions["_legend"] = Rect2(18,94,313,435)
	panel(regions._legend)
	text(34,112,"SITE SELECTION",12,C,MONO)
	button("close",Rect2(282,106,34,31),"×",false,18)
	text(34,142,MODULE[i],23,W,bold)
	text(34,180,"%d in depot   /   %s t per kit"%[s.supply.kits[i],num(spec.earth_mass_t)] if s.supply else "$%dM   /   %s t   /   %d seconds"%[spec.cost_m_usd,num(spec.earth_mass_t),spec.build_time_s],15,TINT[i],bold)
	paragraph(34,216,279,note(i),15,W)
	line(34,310,315,310)
	text(34,324,"SITE DATA",12,C,MONO)
	var c = app.cursor
	var info = "Hover over a bright square to survey it. Click to commit the build."
	var error = ""
	if c!=app.NONE:
		error = s.check(i,c)
		info = Sim.ZONES[s.zone(c)]+"  /  "+error if error!="" else survey_info(c,i)
	elif s.supply and not s.supply.kits[i]:
		info = "No kit available. Order one in Freight."
	elif s.remaining_t<spec.earth_mass_t or s.stock.cash_m_usd<spec.cost_m_usd:
		info = "Insufficient cargo or funds. Reclaim equipment to free capacity."
	paragraph(34,348,280,info,15,GOLD if error else W)
	line(34,407,315,407)
	text(34,419,"FULL OUTPUT    /    DESIGN LOAD",12,C,MONO)
	text(34,444,"Grid  %+.2f kW    ·    Heat  %.1f kW"%[spec.power_kw,spec.heat_kw],15,W)
	text(34,470,"Assembly  %.2f Earth days + rover travel"%(spec.build_time_s/Sim.DAY_SECONDS),14,SUB)
	text(34,496,"Right-click to cancel",13,SUB)
	if i==2:
		for x in [2,3]:
			for z in range(-1,2):
				var site = Vector2i(x,z)
				var pos = app.world.at(Vector2(site)*Sim.CELL)
				if app.cam.is_position_behind(pos):
					continue
				var point = app.cam.unproject_position(pos)
				if point.y>144 and point.y<size.y-122 and point.x>376 and point.x<size.x-52:
					panel(Rect2(point-Vector2(36,14),Vector2(72,28)),INK,C)
					text(point.x-24,point.y-9,"%d%% ice"%s.grade(site),14,C,bold)

func survey_info(c,i):
	if i==2:
		return "%d%% ice  ·  %.0f kg water/day\n%.1f days of soil at full speed"%[s.grade(c),s.yield_at(c),s.left_kg(c)/s.rules.soil_kg_day]
	if i==1:
		return "Up to %.1f kW of cooling here.\nEffective surroundings  %d K"%[s.reject_at(c),s.rules.sink_k[s.zone(c)]]
	if i==6:
		return "%.0f%% sun  ·  %.1f days until %s\n%.1f kW in sunlight"%[100*s.rules.sunlit_fraction[s.zone(c)],s.sun_change(c),"dark" if s.illuminated(c) else "light",s.specs[6].power_kw]
	return Sim.ZONES[s.zone(c)]+"\n"+design(i)

func output(b):
	if b.load<=0:
		return b.reason
	var kw = b.rate if (b.index==6 and s.is_mars()) else s.specs[b.index].power_kw*b.load
	if s.is_mars():
		return ["+%.1f kW electric"%kw,"%.1f kW cooling"%b.rate,"+%.1f kg water/sol"%b.rate,"4 beds  ·  "+("Cave" if s.zone(b.cell)=="lava_tube" else "Plain"),"+10 pts/sol","+%.1f kg CH₄/sol"%b.rate,"+%.1f kW electric"%kw,""][b.index]
	return ["+%.1f kW electric"%kw,"%.1f kW cooling"%b.rate,"+%.1f kg water/day"%b.rate,"4 beds  ·  "+("Cave" if s.zone(b.cell)=="lava_tube" else "Rim"),"+10 pts/day" if s.supply else "+$%.1fM/day"%s.specs[4].contract_revenue_m_day,"+%.1f kg hydrogen/day"%b.rate,"+%.1f kW electric"%kw,"+%.1f kg paving/day"%b.rate][b.index]

func engineering_pin(b):
	map_pin(b.cell,mod_name(b.index),output(b),GREEN if b.reason in ["Online","Tracking sun"] else GOLD,[7,6,6,5,4,4,10,7][b.index])

func details():
	var c = app.selected
	var x = size.x-376
	var z = s.zone(c)
	var r = Rect2(x,94,358,456)
	regions["_inspect"] = r
	panel(r)
	x += 18
	button("close",Rect2(x+286,108,37,32),"×",false,18)
	text(x,115,"SITE   /   "+Sim.ZONES[z].to_upper(),12,C,MONO)
	if not c in s.buildings:
		text(x,151,"Survey data" if c!=Sim.LANDER else "Landing supplies",22,W,bold)
		if c==Sim.LANDER:
			paragraph(x,200,312,"Your crew lives aboard Starship until a habitat is ready. Landed supplies cover 10 days of breathing air and 20 days of drinking water at the initial rates. Your construction rover has its own power.")
			button("brief",Rect2(x,405,310,40),"Review mission")
			return
		var info = "Cave shelter qualifies for the crew goal. Sunlight cannot reach a panel here."
		if z=="ice_crater":
			info = survey_info(c,2)+"\nCooling capacity  %.1f kW"%s.reject_at(c)
		elif z!="lava_tube":
			info = survey_info(c,6)+"\nCooling capacity  %.1f kW"%s.reject_at(c)
		paragraph(x,192,315,info,15,W)
		for job in s.jobs:
			if job.cell==c:
				text(x,305,MODULE[job.index]+" reserved",18,C,bold)
				return
		text(x,302,"AVAILABLE MODULES",12,C,MONO)
		var names = []
		for j in s.specs.size():
			if z in s.specs[j].allowed_zones and not (j==2 and s.left_kg(c)<.000001):
				names.append(MODULE[j])
		paragraph(x,330,308,", ".join(names),16,W)
		paragraph(x,411,310,"Choose a module to commit one kit from the depot." if s.supply else "Choose a module below to build here. The cost and cargo are reserved immediately.")
		return
	var b = s.buildings[c]
	var i = b.index
	var spec = s.specs[i]
	text(x,147,spec.name,19,W,bold)
	text(x,182,output(b),16,C if b.load else GOLD,bold)
	text(x,211,"Grid  %+.1f kW   /   Heat  %.1f kW"%[spec.power_kw*b.load,spec.heat_kw*b.load],15,W)
	var info = design(i)
	match i:
		0: info = "Built-in cooling  30 kW  ·  "+b.reason
		1: info = "Panel limit  %d K   /   Surroundings  %d K"%[s.rules.loop_limit_k,s.rules.sink_k[z]]
		2: info = "%.1f t of soil left   /   %d%% ice"%[s.left_kg(c)/1000,s.grade(c)]
		5: info = "Water  −%.1f kg/day  ·  Oxygen  +%.1f kg/day"%[9*b.rate,8*b.rate]
		6: info = "%.1f days to %s"%[s.sun_change(c),"shadow" if s.illuminated(c) else "sunlight"]
	text(x,238,info,14,SUB)
	line(x,270,x+318,270)
	paragraph(x,285,318,note(i),15,W)
	if i in [0,2,5,7]:
		text(x,387,"Output setting",14,SUB)
		button("half",Rect2(x+142,378,82,36),"50%",b.setting==.5)
		button("full",Rect2(x+234,378,84,36),"100%",b.setting==1)
	if i==5:
		text(x,428,"Stops at 18 kg water. Resumes at 38 kg.",14,GOLD)
	else:
		text(x,428,"Packing returns this kit to the depot." if s.supply else "Salvage frees all capacity and refunds 40%.",13,SUB)
	button("toggle",Rect2(x,482,136,44),"Switch off" if b.enabled else "Start up")
	button("refund" if app.confirm else "reclaim",Rect2(x+148,482,170,44),"Confirm removal" if app.confirm else "Pack up" if s.supply else "Salvage  $%sM"%num(s.refund(c)),app.confirm)

func industry_dialog():
	pass

func dialog():
	if s.mode=="engineering" and s.supply and app.modal in ["freight","costs","brief","postflight"]:
		industry_dialog()
		return
	if app.modal=="history":
		flight_log()
		return
	if not app.modal in ["science","brief","postflight"]:
		super()
		return
	var x = round((size.x-828)*.5)
	var y = round((size.y-558)*.5)
	panel(Rect2(x,y,828,558),INK,LINE,12)
	x += 30
	y += 24
	var end = app.modal=="postflight"
	var science = app.modal=="science"
	var mars = s.is_mars()
	text(x,y,"MARS BASE    /    ARCADIA PLANITIA    /    780 SOLS" if mars else "ENGINEERING    /    SHACKLETON    /    SCENARIO 01",13,Color("ff9e64") if mars else C,MONO)
	text(x,y+29,s.result if end else ("NASA Mars physics & assumptions" if (science and mars) else ("Sustain a Mars base for 780 sols" if mars else ("Physics and assumptions" if science else "Keep the crew alive for 30 days"))),27,W,bold)
	line(x,y+85,x+768,y+85)
	if not end:
		button("resume",Rect2(x+726,y,42,36),"×",false,21)
	var cards = [
		["01   /   Mission contract","At the end of day 30, house all four crew inside the cave, earn 100 science points and hold 1,200 kg of matched propellant."],
		["02   /   Life support","If either water or breathing oxygen reaches zero, the mission ends. At current crew size, each day costs 4.5 kg of water and 3.36 kg of oxygen."],
		["03   /   Cargo and time","The lander carries 70 tonnes of equipment. Orders reserve mass and cash. Salvage frees the slot mass but recovers only 40% of the price."],
		["04   /   Power priorities","Pumps run first, then housing, mines, splitters and labs. A load that cannot fit stays off. Inspect a machine to adjust or stop it."],
		["05   /   Matched fuel","The customer needs six parts oxygen for every part hydrogen by mass. Unpaired gas stays in the tanks and earns no credit."],
		["06   /   Field controls","Select a site to survey it. Choose a module to see valid sites. Click a label to inspect. Space starts or pauses the clock. M changes the view."]]
	if mars and not science and not end:
		cards = [
			["01   /   780-sol cycle","Survive a full 26-month Earth-Mars window with zero Earth resupply. House 4 crew in the lava tube, earn 100 science and make 30 t of Methalox."],
			["02   /   Global dust storm","Between sols 320 and 380, a 60-sol global dust storm (tau 0.5 -> 6.5) cuts solar output by 85%. Solar-only bases face blackout; FSP nuclear endures."],
			["03   /   Sabatier ISRU","CO₂ from the Martian air + melted shallow ice (40 wt% H₂O) yields CH₄ + LOX return fuel for the Mars Ascent Vehicle at 3.5:1 O₂:CH₄."],
			["04   /   Moon to Mars transfer","The exact same 40 kWe Fission Surface Power, radiator loop, cave habitat and ice architecture validated on the Moon transfers directly to Mars."],
			["05   /   Cargo mass","You have 75 tonnes landed capacity. Every tonne of Methalox made on Mars replaces roughly 30 tonnes of launch mass from Earth."],
			["06   /   Controls","Press Space to run. Use 5× or 20× speed to fast-forward through the 780-sol synodic window and inspect the dust storm in the Flight log."]]
	if science and mars:
		cards = [
			["Solar & dust storm","Mean Mars irradiance is 589 W/m² (e=0.0934, 668.6-sol year). A 60-sol global dust storm (MRO/Opportunity) cuts transmission to 15%."],
			["Fission (NASA FSP)","40 kWe continuous, 25% Stirling efficiency (120 kWth waste heat), immune to dust storms and Martian night. Mass and pricing are scenario inputs."],
			["Shallow ice (SHARAD)","Piqueux et al. (GRL 2019) mapped buried water ice within 0.1–1 m in Arcadia Planitia (~40 wt%). Cell grades (22–44 wt%) are illustrative."],
			["Sabatier (DRA 5.0)","CO₂ + 2 H₂O -> CH₄ + 2 O₂ produces 0.445 kg CH₄ + 1.776 kg O₂ per kg water at 61.9 kWh/kg CH₄ (~12.4 kWh/kg propellant, NASA SP-2009-566)."],
			["Life support (BVAD)","NASA TP-2015-218570/REV2: 0.84 kg O₂ and 3.50 kg gross water per crew-day (closed-loop net 4.5 kg/sol for 4 crew)."],
			["Honest limits","Simplified half-sol step model; excludes dust accumulation on panels, cryogenic boil-off, maintenance spares and crew psychology."]]
	elif science:
		cards = [
			["Solar   /   Model","100 m² × 1,361 watts per m² × 25% conversion × 88% delivery gives 29.94 kW. The light windows on the map are assumed."],
			["Fission   /   Design study","NASA studied 40 kW systems. Our mass, cost, 25% conversion efficiency and passive cooling are scenario inputs."],
			["Vacuum   /   Radiation","Cooling follows the fourth power of temperature. Colder surroundings raise the net heat a panel can shed. Orange is a visual indicator."],
			["Ice   /   Hypothetical survey","Daily water equals soil processed × ice fraction × 75% recovery. Deposit depths, grades and the local cave are invented for this mission."],
			["Electrolysis   /   Energy","Splitting water uses 55 kWh per kg of hydrogen, a 2022 US Energy Department benchmark. We allow 15 more for cooling. A kWh is 1 kW for an hour."],
			["Simplifications","One day takes 12 seconds at 1×. Tanks are lossless. Heat loads are cooling allowances. Recycling, prices and contracts are assumptions."]]
	if end and mars:
		cards = [
			["Methalox return fuel","%.1f / %d kg matched (3.5:1 O₂:CH₄). Tanks hold %.1f kg LOX and %.1f kg CH₄."%[s.usable(),s.rules.target_kg,s.stock.lox_kg,s.stock.lh2_kg]],
			["Dust storm survival","60-sol global dust storm (sols 320–380): %.1f sols of critical power shortage recorded."%s.storm_blackout_sols],
			["Crew & science","%d / 4 crew sheltered in lava tube. Lab ran %.1f sols and earned %.1f / %d science points."%[4 if s.sheltered() else 0,s.lab_days,s.stock.science_pts,s.rules.science_goal]],
			["Arcadia ice balance","%.1f t regolith trenched -> %.1f kg water extracted. Sabatier used %.1f kg. %.1f kg water left."%[s.ore_processed/1000,s.collected,s.split,s.stock.water_kg]],
			["Landed mass & power","Used %.1f / %d t cargo and %.0f MWh across %.1f sols. Budget left: $%.1fM."%[s.rules.manifest_t-s.remaining_t,s.rules.manifest_t,s.energy/1000.0,s.stock.day-1,s.stock.cash_m_usd]],
			["Moon -> Mars lesson","Did your power system survive the 60-sol storm without rationing life support or return propellant?"]]
	elif end:
		cards = [
			["Matched propellant","%.1f / %d kg matched. Tanks hold %.1f kg of oxygen and %.1f kg of hydrogen."%[s.usable(),s.rules.target_kg,s.stock.lox_kg,s.stock.lh2_kg]],
			["Crew and research","%d / 4 crew sheltered. The lab ran %.1f days and earned %.1f of %d required points."%[4 if s.sheltered() else 0,s.lab_days,s.stock.science_pts,s.rules.science_goal]],
			["Water balance","%.1f tonnes of soil yielded %.1f kg of water. The splitters used %.1f kg. %.1f kg of drinking water remains."%[s.ore_processed/1000,s.collected,s.split,s.stock.water_kg]],
			["Power and budget","You used %.0f kWh across %.2f days. You have $%.2fM and %.1f tonnes of capacity left."%[s.energy,s.stock.day-1,s.stock.cash_m_usd,s.remaining_t]],
			["Life support","Oxygen left  %.1f kg. Crew demand was %.1f kg. A splitter can replenish air only while water and power are available."%[s.stock.oxygen_kg,(s.stock.day-1)*s.demand.oxygen_kg]],
			["Design review","Compare the operating time of each process with its resource needs. Did the bottleneck come from supply, capacity or timing?"]]
	for j in 6:
		var tx = x+(j%2)*396
		var ty = y+107+floor(j/2.0)*126
		text(tx,ty,cards[j][0],17,Color("ff9e64") if mars else C,bold)
		paragraph(tx,ty+27,358,cards[j][1],15,W)
	if end:
		button("history",Rect2(x+287,y+469,190,41),"Review flight log")
	button("title" if end else ("brief" if science else "science"),Rect2(x,y+469,185,41),"Return to title" if end else ("Mission brief" if science else "Model notes"))
	button(("mars" if mars else "engineering") if end else "resume2",Rect2(x+553,y+469,212,41),"Try another design" if end else "Back to map",true)

func flight_log():
	var x = round((size.x-862)*.5)
	var y = round((size.y-560)*.5)
	panel(Rect2(x,y,862,560),INK,LINE,12)
	x += 28
	y += 24
	text(x,y,"FLIGHT LOG    /    MARTIAN SOLS (DUST STORM SHADED)" if s.is_mars() else "FLIGHT LOG    /    EARTH DAYS",13,Color("ff9e64") if s.is_mars() else C,MONO)
	text(x,y+28,"What changed at the outpost?",25,W,bold)
	var ended = s.result!=""
	button("postflight" if ended else "resume",Rect2(x+639,y+9,165,41),"Back to report" if ended else "Back to map",true)
	if s.history.is_empty():
		paragraph(x,y+117,710,"No readings yet. Press Space on the map to start the clock. Each column will show one day's solar energy, supplies and production.",18,W)
		return
	text(x,y+75,"Hover over a day to compare readings. Each row scales to its own highest value.",15,SUB)
	var left = x+233
	var step = 570.0/s.rules.duration_days
	var mouse = get_local_mouse_position()
	var day = s.history.size()-1
	if Rect2(left,y+109,step*s.history.size(),328).has_point(mouse):
		day = int((mouse.x-left)/step)
	var sample = s.history[day]
	if s.is_mars():
		var sx = left+step*(s.rules.dust_storm_start-1)
		var sw = step*(s.rules.dust_storm_end-s.rules.dust_storm_start)
		draw_rect(Rect2(sx,y+109,sw,326),Color("63281077"))
	draw_rect(Rect2(left+step*day,y+109,maxf(2.0,step),326),Color("193349"))
	var tick_every = 100 if s.is_mars() else 5
	for i in int(s.rules.duration_days):
		if (i+1)%tick_every==0 or i==0:
			text(left+step*i+1,y+110,"%02d"%(i+1),12,C if i==day else SUB,MONO)
	var rows = [
		["sun","Solar energy","kWh",GOLD],
		["water","Water left","kg",C],
		["air","Oxygen left","kg",Color("abc3ff")],
		["hydrogen","Methane made" if s.is_mars() else "Hydrogen made","kg",GREEN],
		["science","Research","pts",Color("ccb0ff")]]
	if s.supply:
		rows[3] = ["paving","Paving made","kg",GREEN]
	for j in rows.size():
		var row = rows[j]
		var key = row[0]
		var peak = 0.000001
		for reading in s.history:
			peak = maxf(peak,reading[key])
		var top = y+139+j*60
		text(x,top+11,row[1],14,SUB)
		text(x+115,top+11,"%.2f %s"%[sample[key],row[2]],14,row[3],bold)
		line(left,top+43,left+570,top+43,LINE)
		for i in s.history.size():
			var h = 40*s.history[i][key]/peak
			var color = row[3] if i==day else row[3].darkened(.35)
			draw_rect(Rect2(left+step*i,top+42-h,maxf(1.0,step-1.0),h),color)
	text(x,y+449,"%s %d    /    %.1f kg water mined    ·    %.1f kg sent to %s"%["Sol" if s.is_mars() else "Day",day+1,sample.mined,sample.feed,"Sabatier" if s.is_mars() else "splitters"],17,W,bold)
	text(x,y+488,"Stocks show the last reading each day. The final column includes only the time elapsed.",14,SUB)
