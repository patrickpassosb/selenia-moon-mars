extends Control

const Sim = preload("res://scripts/core/SimCore.gd")
const C = Color("62e4ff")
const W = Color("f1f7fc")
const SUB = Color("adbfd0")
const DIM = Color("8199ad")
const GOLD = Color("ffbd61")
const GREEN = Color("75efbe")
const INK = Color("07111df7")
const LINE = Color("324758")
const NAMES = ["Reactor","Radiator","Ice drill","Habitat","Science lab"]
const DESC = ["Steady power","Vents heat","Water & fuel","Shelters crew","Earth contracts"]
const WHY = [
	"Splitting heavy atoms keeps the lights on through lunar night. Built-in cooling alone supports only a quarter of full power.",
	"There's no air to carry heat away. Panels turn edge-on to sunlight and radiate heat into space. Orange shows rising load.",
	"Electricity splits melted ice into oxygen and hydrogen. The crew gets oxygen first. The rest is chilled into rocket propellant.",
	"An airtight home lets the landing crew move out of Starship and work in the lab. Thick cave rock shields them from solar storms.",
	"Four astronauts use low gravity to make specialty glass fiber and run experiments for paying customers on Earth."
]
const RULES = [
	"Heat = 3 × electric output",
	"Heat radiated = ε × σ × area × temperature⁴",
	"9 kg water → 8 kg oxygen + 1 kg hydrogen",
	"Net water = gross use × (1 − recycling rate)",
	"Gravity here = 1.62 m/s², about ⅙ of Earth's"
]
const Guide = preload("res://scripts/core/OutpostGuide.gd")
const MILESTONES = ["Power","Ice","Crew","Lab","Fuel"]
var pins = {}
var recommendation = {}
var reserved = []
const FONT = preload("res://assets/fonts/AdwaitaSans-Regular.ttf")
const MONO = preload("res://assets/fonts/AdwaitaMono-Regular.ttf")
var bold = FontVariation.new()
var app
var s
var regions = {}
var hover = ""
var styles = {}
var fade = GradientTexture2D.new()

func _ready():
	fade.gradient = Gradient.new()
	fade.width = 512
	fade.gradient.colors = PackedColorArray([Color("030914fc"),Color("040d19e9"),Color("07132100")])
	fade.gradient.offsets = PackedFloat32Array([0,.43,1])
	bold.base_font = FONT
	bold.variation_opentype = {TextServerManager.get_primary_interface().name_to_tag("wght"):650}
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func hit(p):
	var ids = regions.keys()
	ids.reverse()
	for id in ids:
		if regions[id].has_point(p):
			return id
	return ""

func text(x,y,value,px=14,color=W,font=FONT):
	draw_string(font,Vector2(x,y+font.get_ascent(px)),str(value),HORIZONTAL_ALIGNMENT_LEFT,-1,px,color)

func paragraph(x,y,width,value,px=15,color=SUB):
	draw_multiline_string(FONT,Vector2(x,y+FONT.get_ascent(px)),value,HORIZONTAL_ALIGNMENT_LEFT,width,px,-1,color)

func line(x,y,x2,y2,color=LINE,width=1.0):
	draw_line(Vector2(x,y),Vector2(x2,y2),color,width,true)

func panel(r,fill=INK,stroke=LINE,rad=7):
	var k = [fill,stroke,rad]
	if not k in styles:
		var style = StyleBoxFlat.new()
		style.bg_color = fill
		style.set_corner_radius_all(rad)
		style.set_border_width_all(1)
		style.border_color = stroke
		styles[k] = style
	draw_style_box(styles[k],r)

func button(id,r,label,on=false,px=13):
	regions[id] = r
	var hot = hover==id
	panel(r,Color("16384b") if on or hot else Color("0b1927f5"),C if on or hot else LINE,5)
	var w = bold.get_string_size(label,HORIZONTAL_ALIGNMENT_LEFT,-1,px).x
	text(r.get_center().x-w*.5,r.get_center().y-px*.66,label,px,C if on else W,bold)

func bar(id,r,value):
	regions[id] = r
	var y = r.get_center().y
	var x = r.position.x+r.size.x*value
	line(r.position.x,y,r.end.x,y,LINE,4)
	line(r.position.x,y,x,y,C,4)
	draw_circle(Vector2(x,y),6,W,true,-1,true)

func path_icon(p,coords,col,width=1.7):
	var pts = PackedVector2Array()
	for v in coords:
		pts.append(p+Vector2(v[0],v[1]))
	draw_polyline(pts,col,width,true)

func icon(p,i,col):
	match i:
		0:
			draw_arc(p,10,0,TAU,40,col,1.7,true)
			draw_circle(p,2.5,col)
			for j in 3:
				draw_arc(p,6,j*TAU/3,j*TAU/3+1.1,10,col,3,true)
		1:
			for j in [-1,1]:
				draw_rect(Rect2(p+Vector2(j*6-4,-9),Vector2(8,16)),col,false,1.5)
				for h in [-5,-1,3]:
					draw_line(p+Vector2(j*6-4,h),p+Vector2(j*6+4,h),col,1)
			path_icon(p,[[0,0],[0,10],[-5,10],[5,10]],col)
		2:
			path_icon(p,[[-10,10],[-4,-10],[4,-10],[10,10]],col)
			path_icon(p,[[0,-10],[0,10]],col)
			for h in [-5,0,5]:
				path_icon(p,[[-3,h+2],[3,h]],col)
		3:
			draw_arc(p+Vector2(0,5),10,PI,TAU,32,col,1.8,true)
			path_icon(p,[[-12,6],[12,6]],col)
			path_icon(p,[[-3,6],[-3,0],[3,0],[3,6]],col)
			path_icon(p,[[0,-5],[0,-10],[6,-10]],col)
		4:
			path_icon(p,[[-5,-10],[5,-10],[3,-10],[3,-3],[10,8],[8,10],[-8,10],[-10,8],[-3,-3],[-3,-10]],col)
			path_icon(p,[[-6,2],[6,2]],col)

func engineering_console():
	pass

func engineering_pin(_b):
	pass

func _draw():
	s = app.sim
	hover = hit(get_local_mouse_position())
	regions.clear()
	pins.clear()
	if app.title:
		title_screen()
	else:
		console()
	if app.modal!="":
		regions.clear()
		draw_rect(Rect2(Vector2.ZERO,size),Color("020813b9"))
		if app.modal=="ledger":
			ledger()
		else:
			dialog()

func title_screen():
	var x = round(size.x*.073)
	var y = round(size.y*.5-300)
	draw_texture_rect(fade,Rect2(0,0,size.x*.68,size.y),false)
	var logo = Vector2(x+18,y+16)
	draw_arc(logo,16,.3,TAU-.36,60,C,2,true)
	path_icon(logo,[[-21,9],[-1,-8],[10,1],[25,-5]],W,2.4)
	draw_circle(logo+Vector2(14,-8),3,W)
	text(x+58,y+8,"MOON & MARS    /    SHACKLETON  ·  ARCADIA",14,C,MONO)
	text(x-5,y+46,"SELENIA",83,W,bold)
	text(x+2,y+147,"M O O N  &  M A R S   S U S T A I N A B L E   B A S E   //   v0.2",14,SUB,MONO)
	var list = [
		["mars","Mars base · Arcadia Planitia","780 sols  /  Global dust storm & Sabatier ISRU"],
		["industry","Lunar industry · Shackleton","60 days  /  Earth freight or local paving"],
		["engineering","Moon engineering · Shackleton","30 days  /  Fixed loadout  /  Your design"],
		["guided","Assisted walkthrough","Simplified Moon model with one-click guide"],
		["explore","Explore working base","Inspect a running lunar demonstration"],
		["sandbox","Free sandbox","Simplified Moon model with unlimited funds"]]
	for i in list.size():
		var row = list[i]
		var r = Rect2(x,y+186+i*60,420,54)
		regions[row[0]] = r
		var hot = hover==row[0]
		var primary = i==0
		var accent = Color("ff9e64") if primary else C
		panel(r,(Color("ffb482") if hot else accent) if primary else Color("102236ec"),accent if primary or hot else LINE)
		text(x+19,r.position.y+5,row[1],18,INK if primary else W,bold)
		text(x+19,r.position.y+30,row[2],13,Color("3b1808") if primary else SUB)
		path_icon(Vector2(x+392,r.position.y+28),[[-5,-6],[1,0],[-5,6]],INK if primary else accent,2)
	button("menu",Rect2(x,y+559,124,40),"Options",false,15)
	button("moon",Rect2(x+134,y+559,144,40),"Offworld 101",false,15)
	button("quit",Rect2(x+288,y+559,132,40),"Quit",false,15)
	var p = Vector2(size.x-338,size.y-66)
	panel(Rect2(p,Vector2(304,36)),Color("050d17bd"),Color("426078"))
	draw_circle(p+Vector2(17,18),3,GREEN)
	text(p.x+30,p.y+10,"SHACKLETON & ARCADIA  /  READY",12,W,MONO)

func num(v):
	if abs(v)>=1000000:
		return "%.2fM"%(v/1000000)
	if abs(v)>=100000:
		return "%.1fk"%(v/1000)
	return str(int(v)) if is_equal_approx(float(int(v)),float(v)) else String.num(v,2)

func metric(x,width,label,amount,produced,used,tint):
	text(x,9,label,11,tint,MONO)
	text(x,25,amount,17,W,bold)
	text(x,49,"+"+num(produced)+" / −"+num(used),12,SUB,MONO)
	line(x+width-14,15,x+width-14,61)

func console():
	var w = size.x
	var h = size.y
	var a = s.income
	var d = s.demand
	var st = s.stock
	recommendation = Guide.next(s) if s.mode=="guided" else {}
	var suggested = recommendation.get("index",-1) if recommendation.get("action")=="build" else -1
	regions["_top"] = Rect2(0,0,w,76)
	draw_rect(regions._top,INK)
	line(0,75,w,75,LINE)
	var is_mars = s.mode=="engineering" and s.is_mars()
	var calendar_day = int(st.day) if s.mode!="engineering" else mini(int(st.day),int(s.rules.duration_days))
	text(21,11,("SOL %03d" if is_mars else "DAY %03d")%calendar_day,20,W,bold)
	if is_mars:
		var storm = s.is_dust_storm()
		text(21,36,"STORM · 15% SUN" if storm else ("DAYLIGHT" if s.illuminated(Vector2i(-3,-1)) else "MARS NIGHT"),11,Color("ff7a45") if storm else GOLD,MONO)
	else:
		text(21,36,"SUN  %03d°"%int(s.angle()),12,GOLD,MONO)
	text(21,53,"+ Made / − Used",11,C,bold)
	regions["ledger"] = Rect2(0,0,w-244,75)
	if hover=="ledger":
		line(0,75,w-244,75,C,2)
	var stats = [
		["FUNDS  $M/d","$"+num(st.cash_m_usd)+"M",a.cash_m_usd,0,GREEN],
		["POWER  kW",num(s.power-s.used)+" free",s.power,s.used,GOLD],
		["HEAT  kW","%d%% load"%round(100*s.heat/maxf(1,s.cooling)),s.heat,s.cooling,Color("ff926d")],
		["WATER  kg/d",num(st.water_kg)+" kg",a.water_kg,d.water_kg,C],
		["OXYGEN  kg/d",num(st.oxygen_kg)+" kg",a.oxygen_kg,d.oxygen_kg,C],
		["METHALOX  kg" if is_mars else ("TANKS  kg/d" if s.mode=="engineering" else "FUEL  kg/d"),num(s.fuel())+" kg",a.lox_kg+a.lh2_kg,d.lox_kg,C],
		["CREW","%d aboard"%st.crew,st.crew,s.staffed,GREEN],
		["SCIENCE  /d",num(st.science_pts)+" pts",a.science_pts,0,Color("c6adff")]]
	if s.mode=="engineering" and s.supply:
		stats[5] = ["PAVING  kg/d",num(s.supply.paving())+" kg",s.supply.rate(),0,C]
	var width = (w-371)/8
	for i in 8:
		var row = stats[i]
		metric(132+i*width,width,row[0],row[1],row[2],row[3],row[4])
	button("moon",Rect2(w-237,19,86,37),"Mars 101" if is_mars else "Moon 101")
	button("mute",Rect2(w-144,19,65,37),"Sound" if not app.audio.muted else "Muted",app.audio.muted)
	button("menu",Rect2(w-72,19,57,37),"Menu")
	world_marks()
	var left = 18
	var y = h-87
	var cw = minf(183,(w-505)/5)
	if s.mode=="engineering":
		engineering_console()
		return
	for i in 5:
		var id = "build"+str(i)
		var x = left+i*(cw+5)
		var r = Rect2(x,y,cw,70)
		regions[id] = r
		var active = app.tool==i or id==hover or (app.tool<0 and i==suggested)
		var col = [GOLD,Color("ff9065"),C,Color("cdacff"),GREEN][i]
		panel(r,Color("102a3cee") if active else INK,col if active else LINE)
		if i==suggested and app.tool<0:
			line(x+8,y+1,x+cw-8,y+1,C,3)
		icon(Vector2(x+23,y+23),i,col)
		text(x+44,y+11,NAMES[i],16,W,bold)
		text(x+14,y+44,DESC[i],12,SUB)
		text(x+cw-51,y+44,"FREE" if s.mode=="sandbox" else "$%dM"%s.specs[i].cost_m_usd,12,col,MONO)
	var start = w-444
	panel(Rect2(start,y,426,70))
	regions["_controls"] = Rect2(start,y,426,70)
	button("grid",Rect2(start+12,y+13,63,44),"Grid",app.grid or app.tool>=0,14)
	text(start+92,y+11,"POLAR SUN",12,SUB,MONO)
	bar("sun",Rect2(start+92,y+32,108,25),s.angle()/360)
	for j in 4:
		var rate = [0,1,5,20][j]
		button("speed"+str(rate),Rect2(start+218+49*j,y+15,45,40),"Ⅱ" if j==0 else str(rate)+"×",app.speed==rate,15)
	if app.selected==app.NONE:
		button("map",Rect2(w-219,94,95,37),"Map",app.overview,15)
		button("horizon",Rect2(w-123,94,105,37),"Horizon",not app.overview,15)
	if app.tool>=0 or app.grid:
		build_help()
	elif s.mode=="guided":
		guide()
	elif app.overview:
		overview_help()
	if app.overview or app.tool>=0:
		map_labels()
	if app.selected!=app.NONE:
		inspector()
	if app.message!="" or app.speed==0 or st.oxygen_kg<=0 or st.water_kg<=0:
		var msg = app.message
		if msg=="":
			msg = "Paused  /  Space to resume" if app.speed==0 else "Reserves empty  /  Start an ice drill"
		panel(Rect2(w*.5-170,h-139,340,38),INK,GOLD)
		text(w*.5-153,h-131,msg,14,GOLD,bold)

func build_help():
	var r = Rect2(18,94,335,147)
	regions["_legend"] = r
	panel(r)
	var i = app.tool
	text(34,107,"Place "+NAMES[i] if i>=0 else "Surface survey",18,W,bold)
	button("close" if i>=0 else "grid",Rect2(305,104,36,29),"×",false,18)
	for j in 4:
		var z = Sim.ZONES.keys()[j]
		var x = 35+j%2*157
		var y = 147+floor(j/2.0)*25
		var enabled = i<0 or z in s.specs[i].allowed_zones
		draw_circle(Vector2(x+4,y+8),4,Color(app.world.COLORS[z]) if enabled else LINE)
		text(x+17,y,Sim.ZONES[z],14,W if enabled else DIM)
	var c = app.cursor
	var hint = "Select a lit cell  /  Right-click cancels" if i>=0 else "Click any site to inspect"
	if c!=app.NONE:
		hint = Sim.ZONES[s.zone(c)]
		if i>=0:
			hint += "   /   "+(s.check(i,c) if s.check(i,c)!="" else "Ready to build")
	text(34,207,hint,14,C)

func world_marks():
	var cam = app.cam
	for key in app.fleet.crafts:
		var unit = app.fleet.crafts[key]
		var pos = unit.root.position+Vector3.UP*8
		if cam.is_position_behind(pos):
			continue
		var p = cam.unproject_position(pos)
		if p.y<110 or p.y>size.y-123:
			continue
		if unit.blue:
			var j = s.jobs[0]
			if j.cell==key:
				var t = j.elapsed/s.specs[j.index].build_time_s
				draw_circle(p,25,INK)
				draw_arc(p,22,-PI/2,TAU*t-PI/2,48,C,3,true)
				text(p.x-14,p.y-8,"%d%%"%int(100*t) if j.elapsed else "→",13,W,bold)
		elif s.buildings[key].load<s.buildings[key].get("setting",1.0):
			draw_circle(p,12+sin(app.clock*4),INK)
			text(p.x-3,p.y-11,"!",17,GOLD,bold)
	if not s.jobs.is_empty() and s.mode!="engineering" and (s.mode!="guided" or app.grid or app.tool>=0):
		var job = s.jobs[0]
		var line1 = "Driving" if job.path.size() else "Welding"
		var y = size.y-140
		panel(Rect2(18,y,326,40))
		text(34,y+10,"%s   /   %s   /   %d queued"%[line1,NAMES[job.index],s.jobs.size()-1],14,C,bold)

func inspector():
	var c = app.selected
	var x = size.x-376
	var z = s.zone(c)
	var built = c in s.buildings
	var lander = c==Sim.LANDER
	var b = s.buildings.get(c,{})
	var i = b.get("index",-1)
	var r = Rect2(x,94,358,456 if built else 330)
	regions["_inspect"] = r
	panel(r)
	x += 19
	text(x,113,"SITE    /    "+Sim.ZONES[z].to_upper(),12,C,MONO)
	button("close",Rect2(x+286,107,37,31),"×",false,20)
	line(x,179,x+318,179)
	if not built:
		text(x,140,"Starship lander" if lander else "Survey report",23,W,bold)
		if lander:
			text(x,198,"Landing crew     %d astronauts"%s.stock.crew,16,W,bold)
			text(x,232,"Autonomous construction rover",15,C,bold)
			text(x,255,"Ready for orders" if s.jobs.is_empty() else "Dispatched to "+NAMES[s.jobs[0].index],15,SUB)
			paragraph(x,301,310,"Select a module below, then click a bright survey cell. The rover drives to each site in order. Right-click to cancel selection.")
		else:
			var terrain = {"peak":"High sunlight  /  Exposed ridge","rim":"Variable sunlight  /  Open terrain","ice_crater":"Deep shadow  /  Ice at −230°C","lava_tube":"Rock shelter  /  −20°C"}
			text(x,197,terrain[z],16,W,bold)
			var choices = []
			for j in 5:
				if z in s.specs[j].allowed_zones:
					choices.append(NAMES[j])
			text(x,237,"SUITABLE MODULES",12,C,MONO)
			paragraph(x,261,309,", ".join(choices),16,W)
			paragraph(x,332,310,"Choose a card below to send the rover here. Bright cells show valid sites.")
			for job in s.jobs:
				if job.cell==c:
					panel(Rect2(x-4,317,324,90),INK,LINE)
					text(x+7,332,NAMES[job.index]+" reserved",16,C,bold)
					text(x+7,360,"In the rover's work queue",14,SUB)
		return
	var spec = s.specs[i]
	var k = b.load
	text(x,139,["Nuclear reactor","Vacuum radiator","Ice drill & water splitter","Crew habitat","Low-gravity lab"][i],21,W,bold)
	text(x,192,b.reason+"   /   %d%%"%round(k*100),15,GREEN if k==1 else GOLD,bold)
	var watts = num(abs(spec.power_kw)*k)
	var first = ("Produces " if i==0 else "Uses ")+watts+" kW   ·   "+num(spec.heat_kw*k)+" kW heat"
	text(x,223,first,14,W)
	var extra = [
		"%s kW built-in cooling"%num(spec.get("heat_reject_kw",0)*float(b.enabled)),
		"%s kW cooling capacity"%num(spec.get("heat_reject_kw",0)*k),
		"%s kg water  ·  %s kg propellant daily"%[num(spec.get("water_kg_day",0)*k),num((spec.get("lh2_kg_day",0)+spec.get("lox_kg_day",0))*k)],
		"%d beds   ·   "%(spec.get("crew_beds",0)*k)+("Rock shielded" if z=="lava_tube" else "Exposed to storms"),
		"%d crew   ·   +%s points   ·   +$%sM/day"%[spec.get("crew_required",0)*k,num(spec.get("science_pts_day",0)*k),num(spec.get("contract_revenue_m_day",0)*k)]]
	text(x,246,extra[i],14,W)
	text(x,272,["",("Panel temperature  %d K"%round(s.radiator_kelvin()) if k>0 and s.heat>0 else "No heat flow"),"%s kg oxygen + %s kg hydrogen/day"%[num(spec.get("lox_kg_day",0)*k),num(spec.get("lh2_kg_day",0)*k)],"","Specialty fiber   +%s kg/day"%num(spec.get("zblan_kg_day",0)*k)][i],13,C)
	text(x,310,"WHY IT MATTERS",12,C,MONO)
	paragraph(x,333,316,WHY[i],15,W)
	paragraph(x,421,317,RULES[i],14,SUB)
	if i==1:
		text(x,448,"ε is efficiency, σ a constant. K means kelvin.",13,SUB)
	button("toggle",Rect2(x,489,144,40),"Switch off" if b.enabled else "Start up")
	button("refund" if app.confirm else "reclaim",Rect2(x+153,489,165,40),"Confirm removal" if app.confirm else "Reclaim  $%dM"%spec.cost_m_usd,app.confirm)

func dialog():
	var moon = app.modal=="moon"
	var leave = app.modal=="leave"
	var w = 840 if moon else 502
	var h = 562 if moon else (232 if leave else 506)
	var x = round((size.x-w)/2)
	var y = round((size.y-h)/2)
	panel(Rect2(x,y,w,h),Color("091523"),Color("476074"),12)
	x += 30
	y += 27
	text(x,y,"SELENIA    /    FLIGHT MANUAL" if moon else "SELENIA    /    SYSTEM",13,C,MONO)
	text(x,y+28,"Moon 101" if moon else ("Leave this outpost?" if leave else "Options"),30,W,bold)
	button("resume",Rect2(x+w-100,y,40,36),"×",false,22)
	line(x,y+84,x+w-60,y+84)
	if moon:
		var topics = [
			["Shackleton Crater","At the south pole, low sunlight grazes the rim. Some pockets stay dark enough to preserve ice. We assume −230°C for this crater floor."],
			["Power and heat","Kilowatts (kW) measure power. No air means no cooling breeze. A radiator sheds heat as invisible light. At 100% heat load, machines slow or stop."],
			["Ice becomes rocket fuel","Electricity splits water into hydrogen and oxygen. Chill hydrogen to −253°C for fuel. Rockets carry liquid oxygen at −183°C because space has no air."],
			["Air and water","In Engineering, a mine extracts water. A separate plant splits it. The crew gets oxygen before the tanks fill. Other modes combine both machines."],
			["Lava tubes","Ancient lava can leave tunnels behind. Thick rock helps shield astronauts from radiation. This cave is hypothetical, as are the ice grades on this map."],
			["Reading the strip","Click the strip for the balance. Heat shows waste versus cooling capacity. Crew shows available versus assigned. /d means per Earth day."]]
		for j in 6:
			var tx = x+j%2*400
			var ty = y+105+floor(j/2.0)*127
			text(tx,ty,topics[j][0],18,C,bold)
			paragraph(tx,ty+29,363,topics[j][1],15,W)
		button("resume2",Rect2(x+624,y+477,155,38),"Back")
		text(x,y+487,("1–8" if s.mode=="engineering" and s.supply else "1–7" if s.mode=="engineering" else "1–5")+"  Build      G  Grid      R  Reset view      Space  Pause",13,SUB,MONO)
	elif leave:
		text(x,y+102,"Returning to the title discards the current run.",16,SUB)
		button("title",Rect2(x,y+140,204,40),"Return to title")
		button("resume2",Rect2(x+216,y+140,226,40),"Keep playing",true)
	else:
		text(x,y+107,"Master volume",16,W,bold)
		text(x+156,y+108,"%d%%"%int(app.audio.volume*100),14,C,MONO)
		bar("volume",Rect2(x,y+137,290,30),app.audio.volume)
		button("mute",Rect2(x+313,y+111,128,44),"Unmute" if app.audio.muted else "Mute",app.audio.muted,15)
		text(x,y+196,"Graphics",16,W,bold)
		button("graphics",Rect2(x+235,y+185,206,40),"High detail" if app.quality else "Performance",false,15)
		text(x,y+252,"Survey grid",16,W,bold)
		button("grid",Rect2(x+235,y+242,206,40),"Visible" if app.grid else "Hidden",app.grid,15)
		line(x,y+303,x+440,y+303)
		text(x,y+325,"WASD or drag to pan    /    Right-drag to orbit",15,W)
		text(x,y+350,"Scroll to zoom   /   R reset   /   M map   /   G grid",15,SUB)
		text(x,y+375,"Space to pause    /    Number keys to build    /    Esc",15,SUB)
		button("resume2",Rect2(x,y+418,209,41),"Back" if app.title else "Resume",true,15)
		button("moon" if app.title else "leave",Rect2(x+219,y+418,222,41),"Moon 101" if app.title else "Return to title",false,15)

func ledger():
	var x = (size.x-764)*.5
	var y = (size.y-573)*.5
	panel(Rect2(x,y,764,573))
	x += 28
	y += 22
	text(x,y,"Outpost balance",25,W,bold)
	button("resume",Rect2(x+664,y,42,34),"×",false,20)
	text(x,y+46,"Flows per Earth day. Electricity and heat are instantaneous.",15,SUB)
	var labels = ["RESOURCE","STORED / FREE","PRODUCED","USED","NET"]
	var offsets = [0,206,357,482,608]
	for i in 5:
		text(x+offsets[i],y+92,labels[i],12,C,MONO)
	var rows = [
		["Funds  ($M)","cash_m_usd"],["Water  (kg)","water_kg"],["Breathing oxygen  (kg)","oxygen_kg"],
		["Liquid oxygen  (kg)","lox_kg"],["Liquid hydrogen  (kg)","lh2_kg"],
		["Science  (points)","science_pts"],["Glass fiber  (kg)","zblan_kg"]]
	for i in 10:
		var row
		if i<7:
			var key = rows[i][1]
			row = [rows[i][0],s.stock[key],s.income[key],s.demand.get(key,0)]
		elif i==7:
			row = ["Electricity  (kW)",s.power-s.used,s.power,s.used]
		elif i==8:
			row = ["Heat  (kW)",s.cooling-s.heat,s.heat,minf(s.cooling,s.heat)]
		else:
			row = ["Crew  (people)",s.stock.crew-s.staffed,s.stock.crew,s.staffed]
		var ty = y+123+i*35
		line(x,ty-8,x+705,ty-8,LINE)
		text(x,ty,row[0],15,W)
		row.append(row[2]-row[3])
		for j in range(1,5):
			text(x+offsets[j],ty,num(row[j]),14,[W,W,GREEN,GOLD,C][j],MONO)
	if s.mode=="engineering":
		paragraph(x,y+489,690,"The crew uses %.2f kg of water per day. Splitters use %.2f kg. Of all the oxygen produced, %.2f kg goes to life support. Only the surplus enters the liquid tanks."%[s.demand.water_kg-s.water_feed,s.water_feed,s.income.oxygen_kg],14,SUB)
		return
	paragraph(x,y+489,690,"Heat shows free cooling and actual heat vented. The strip shows total cooling capacity. Crew counts available and assigned astronauts. Building costs are one-time purchases.",14,SUB)

func cta(id,y,label):
	if id.begins_with("speed"):
		id = "guide_"+id
	var rect = Rect2(35,y,282,40)
	regions[id] = rect
	panel(rect,Color("b3f4ff") if hover==id else C,C,5)
	text(48,y+10,label,15,INK,bold)
	path_icon(Vector2(298,y+20),[[-4,-5],[1,0],[-4,5]],INK,2)

func guide():
	var n = s.stage
	var g = recommendation
	var i = g.index
	var heading = ""
	var description = ""
	var action = "recommend"
	var label = ""
	var progress = -1.0
	match g.action:
		"build":
			heading = Guide.HEADINGS[g.step]
			description = Guide.REASONS[g.step]
			if g.step==1 and s.power:
				description = "You're making %s kW. The reactor slows down to avoid overheating. A radiator unlocks the full %s kW."%[num(s.power),num(s.specs[0].power_kw)]
			if g.step==2:
				description = "You have %s kW free. The drill needs %s kW to turn crater ice into water and rocket fuel."%[num(s.power-s.used),num(-s.specs[2].power_kw)]
			label = "Build "+NAMES[i].to_lower()+"   ·   $%dM"%s.specs[i].cost_m_usd
		"restart":
			heading = NAMES[i]+" switched off"
			description = "You already have this module. Switch it back on to continue without buying another."
			label = "Restart "+NAMES[i].to_lower()
		"review":
			heading = "Review extra equipment"
			description = "The outpost needs space, funds or power. Inspect this module and use Reclaim to get its full cost back."
			label = "Inspect "+NAMES[i].to_lower()
		"wait":
			var j = s.jobs[0]
			var driving = j.path.size()>0
			heading = "Rover en route" if driving else "Building "+NAMES[i].to_lower()
			progress = j.elapsed/s.specs[i].build_time_s
			description = "The rover is driving to the %s site. You can watch it work or queue another building."%NAMES[i].to_lower() if driving else "The rover is welding the %s. It will start automatically if it has what it needs."%NAMES[i].to_lower()
			if app.speed==0:
				action = "speed1"
				label = "Resume construction"
			elif driving and not app.overview:
				action = "locate"
				label = "Show rover on map"
			else:
				action = "speed5" if app.speed==1 else "speed1"
				label = "Speed up construction   5×" if app.speed==1 else "Watch at normal speed"
		"fuel":
			heading = "Fill the fuel tanks"
			progress = minf(1,s.fuel()/Sim.TARGET)
			var daily = s.income.lox_kg+s.income.lh2_kg-s.demand.lox_kg
			description = "%.2f of 10 tonnes stored. At %s kg a day, you'll reach the target in %d days."%[s.fuel()/1000,num(daily),ceil((Sim.TARGET-s.fuel())/daily)]
			action = "speed20" if app.speed!=20 else "speed1"
			label = "Fast-forward   20×" if app.speed!=20 else "Return to normal speed"
		"done":
			heading = "Outpost self-sustaining"
			description = "You stored 10 tonnes of fuel and the lab earns $%sM a day. Explore the base or keep building."%num(s.income.cash_m_usd)
			action = "balance"
			label = "Review your earnings"
		"recover":
			heading = "Restoring supplies"
			description = "The lab needs drinking water and oxygen. The drill will replenish the crew's reserves."
			action = "speed1"
			label = "Run at normal speed"
	var r = Rect2(18,94,316,246)
	regions["_guide"] = r
	panel(r)
	text(35,109,"GUIDED OUTPOST   /   %d OF 5"%mini(n+1,5),12,C,MONO)
	for j in 5:
		var tint = GREEN if j<n else C if j==n else DIM
		line(36+j*57,139,88+j*57,139,tint if j<=n else LINE,3)
		text(35+j*57,146,MILESTONES[j],12,tint,bold)
	text(35,174,heading,21,W,bold)
	paragraph(35,207,282,description,15,W)
	if progress>=0:
		line(36,272,316,272,LINE,4)
		if progress>0:
			line(36,272,36+280*progress,272,GREEN,4)
	cta(action,285,label)
	if app.overview:
		flow_summary(352)

func overview_help():
	var demo = s.mode=="explore"
	var r = Rect2(18,94,316,185)
	regions["_overview"] = r
	panel(r)
	text(35,109,"WORKING BASE" if demo else "FREE SANDBOX",12,C,MONO)
	text(35,133,"How the base works" if demo else "Build anywhere suitable",20,W,bold)
	var info = "Power runs the drill. Ice supplies the crew and fills the fuel tanks. The lab earns money. Click a label to inspect it."
	if demo:
		for b in s.buildings.values():
			if b.enabled and b.load<1:
				info = NAMES[b.index]+"  /  "+b.reason+". "+("Add a radiator to release trapped heat." if b.reason.contains("cooling") else "Check the reactor and power use below." if b.reason=="Needs power" else "Check the crew and supply numbers above.")
				break
	if not demo:
		info = "Pick a building below, then a lit square. Start with a reactor and radiator. Your budget is unlimited."
	paragraph(35,165,282,info,14,W)
	cta("balance",224,"See production and use")
	flow_summary(291)

func flow_summary(y):
	var r = Rect2(18,y,316,136)
	regions["status"] = r
	panel(r,Color("07111deb"))
	if hover.begins_with("build") and app.modal=="":
		var i = hover.right(1).to_int()
		var spec = s.specs[i]
		var power_text = ("Makes " if spec.power_kw>0 else "Uses ")+num(abs(spec.power_kw))+" kW"
		text(35,y+12,NAMES[i]+"   /   "+power_text,15,C,bold)
		var effects = [
			"Supplies electricity day and night. Add a radiator to run at full power.",
			"Removes up to %s kW of heat so the reactor can run safely."%num(spec.get("heat_reject_kw",0)),
			"Makes water, oxygen and hydrogen from ice. The crew gets oxygen first.",
			"Houses four astronauts. Choose the purple cave for protection from storms.",
			"Needs four housed crew. Earns $%sM a day from Earth contracts."%num(spec.get("contract_revenue_m_day",0))]
		paragraph(35,y+40,282,effects[i],15,W)
		var shortage = -spec.power_kw-(s.power-s.used)
		var note = "Build time   %d seconds"%spec.build_time_s
		if shortage>0:
			note = "Needs %s kW more to start"%num(shortage)
		text(35,y+106,note,14,GOLD if shortage>0 else GREEN,bold)
		return
	text(35,y+13,"BASE STATUS",12,SUB,MONO)
	text(216,y+12,"Full balance  ›",13,C,bold)
	var status = "No electricity" if not s.power else "%s / %s kW used"%[num(s.used),num(s.power)]
	var cooling = "Not needed" if not s.heat else "%s / %s kW used"%[num(s.heat),num(s.cooling)]
	if s.heat and s.heat>=s.cooling:
		cooling = "At capacity"
	var rows = [["Power",status,GREEN if s.power else GOLD],["Cooling",cooling,GOLD if s.heat and s.heat>=s.cooling else W],["Fuel per day","+"+num(s.income.lox_kg+s.income.lh2_kg-s.demand.lox_kg)+" kg",C],["Income per day","+$"+num(s.income.cash_m_usd)+"M",GREEN]]
	for j in 4:
		var ty = y+36+j*22
		text(35,ty,rows[j][0],14,SUB)
		text(172,ty,rows[j][1],14,rows[j][2],bold)

func map_labels():
	reserved = [Rect2(0,0,size.x,84),Rect2(0,size.y-151,size.x,151)]
	for id in ["_guide","status","_overview","_legend","map","horizon"]:
		if regions.has(id):
			reserved.append(regions[id])
	if app.selected!=app.NONE:
		reserved.append(Rect2(size.x-380,90,380,465))
	# Keep the price tag clear of models. The target ring itself is on empty ground.
	var panels = reserved.size()
	for key in app.fleet.crafts.keys()+[Sim.LANDER,null]:
		var at = s.rover if key==null else Vector2(key)*Sim.CELL
		var ground = app.world.at(at)
		if app.cam.is_position_behind(ground):
			continue
		var high = 3 if key==null else 22 if key==Sim.LANDER else 8
		var top = app.cam.unproject_position(ground+Vector3.UP*high)
		var base = app.cam.unproject_position(ground)
		var margin = 15 if key==null else 25
		reserved.append(Rect2(top,Vector2.ZERO).expand(base).grow(margin))
	var rec = recommendation
	if rec.get("action")=="build" and (app.tool<0 or app.tool==rec.index) and app.selected==app.NONE:
		var cell = rec.cell
		var point = app.world.at(Vector2(cell)*Sim.CELL,.12)
		if not app.cam.is_position_behind(point):
			var pos = app.cam.unproject_position(point)
			if free_label(Rect2(pos-Vector2(26,26),Vector2(52,52)),panels):
				var rad = 24+3*sin(app.clock*3)
				draw_arc(pos,rad,0,TAU,56,INK,6,true)
				draw_arc(pos,rad,0,TAU,56,C,3,true)
				draw_circle(pos,5,C)
				if app.tool<0:
					regions["target"] = Rect2(pos-Vector2(rad,rad),Vector2(rad*2,rad*2))
				for delta in [Vector2(-84,-81),Vector2(40,-18),Vector2(-208,-18),Vector2(-84,48),Vector2(-84,-112),Vector2(-135,-97),Vector2(-28,-124),Vector2(-150,-140),Vector2(-88,103),Vector2(-172,88)]:
					var tag = Rect2(pos+delta,Vector2(168,36))
					if not free_label(tag):
						continue
					var begin = pos+pos.direction_to(tag.get_center())*rad
					var end = pos.clamp(tag.position,tag.end)
					line(begin.x,begin.y,end.x,end.y,C,2)
					button("recommend_pin",tag,"Build %s  ·  $%dM"%[NAMES[rec.index].to_lower(),s.specs[rec.index].cost_m_usd],true,14)
					reserved.append(tag.grow(4))
					break
				reserved.append(Rect2(pos-Vector2(32,32),Vector2(64,64)))
	if app.tool<0 and not app.grid:
		for c in s.buildings:
			var b = s.buildings[c]
			var spec = s.specs[b.index]
			if s.mode=="engineering":
				engineering_pin(b)
				continue
			var rows = ["+%s kW power"%num(spec.power_kw*b.load),"%s kW cooling"%num(spec.get("heat_reject_kw",0)),"+%s kg water/day"%num(spec.get("water_kg_day",0)),"%d beds  ·  "%s.specs[3].crew_beds+("Shielded" if s.zone(c)=="lava_tube" else "Exposed"),"+$%sM per day"%num(spec.get("contract_revenue_m_day",0))]
			map_pin(c,NAMES[b.index],rows[b.index] if b.load==1 else b.reason,GREEN if b.load==1 else GOLD,[7,6,5,5,4][b.index])
		map_pin(Sim.LANDER,"Starship","Landing pad",C,21)
		if not s.jobs.is_empty() or s.buildings.is_empty():
			map_pin(null,"Rover","Ready" if s.jobs.is_empty() else ("Driving" if s.jobs[0].path.size() else "Welding"),C,3)
	if s.mode=="engineering" and app.tool==2:
		return
	var places = [[Vector2(-32,-22),"Sunlit peaks","High ground",GOLD],[Vector2(0,-33),"Lava tube","Radiation shelter",Color("d5acff")],[Vector2(35,7),"Ice crater","Frozen water  ·  −230°C",C]]
	if s.mode=="engineering" and s.is_mars():
		places = [[Vector2(-32,-22),"High ridge","589 W/m² mean solar",GOLD],[Vector2(0,-33),"Lava tube","Radiation & dust shelter",Color("d5acff")],[Vector2(35,7),"Buried ice trench","~40 wt% shallow ice",C]]
	for place in places:
		map_pin(place[0],place[1],place[2],place[3],.8)

func free_label(rect,limit=-1):
	if not Rect2(Vector2(9,9),size-Vector2(18,18)).encloses(rect):
		return false
	for j in (reserved.size() if limit<0 else limit):
		if reserved[j].intersects(rect.grow(5)):
			return false
	return true

func map_pin(key,heading,sub,tint,lift):
	var zone = key is Vector2
	var location = s.rover if key==null else Vector2(key)
	if not zone and key!=null:
		location *= Sim.CELL
	var point = app.world.at(location,lift)
	if app.cam.is_position_behind(point):
		return
	var p = app.cam.unproject_position(point)
	if not Rect2(10,92,size.x-20,size.y-197).has_point(p):
		return
	var width = maxf(110,FONT.get_string_size(sub,HORIZONTAL_ALIGNMENT_LEFT,-1,13).x+24)
	var id = "pin"+str(key)
	var clickable = not zone and key!=null
	var places = [Vector2(-width/2,-83),Vector2(40,-25),Vector2(-width-40,-26),Vector2(-width/2,94),Vector2(42,-68),Vector2(-width-42,-68),Vector2(-width/2,-108)]
	if key==null:
		places.push_front(Vector2(-width*.5,60))
	elif zone:
		places.push_front(Vector2(-width*.5,40) if location.y>0 else Vector2(-width*.5,-61))
	elif key==Sim.LANDER:
		places.push_front(Vector2(-width-45,-13))
	for offset in places:
		var rect = Rect2((p+offset).round(),Vector2(width,48))
		if not free_label(rect):
			continue
		reserved.append(rect)
		if clickable:
			pins[id] = key
			regions[id] = rect
		var end = p.clamp(rect.position+Vector2(5,5),rect.end-Vector2(5,5))
		line(p.x,p.y,end.x,end.y,INK,4)
		line(p.x,p.y,end.x,end.y,tint,1.4)
		draw_circle(p,3,tint)
		panel(rect,Color("071320ed") if not zone else Color("101623de"),tint if zone or hover==id else LINE,5)
		text(rect.position.x+11,rect.position.y+5,heading,14,tint if zone else W,bold)
		text(rect.position.x+11,rect.position.y+25,sub,13,SUB if zone else tint)
		return
