extends RefCounted

# Plan from the actual outpost, so a manual placement or a disabled machine
# changes the recommendation without relying on scripted click history.
const Sim = preload("res://scripts/core/SimCore.gd")
const NONE = Vector2i(99,99)
const PLAN = [0,1,2,1,0,3,4]
const SITES = [Vector2i(0,0),Vector2i(1,0),Vector2i(2,0),Vector2i(-3,-1),Vector2i(-2,-1),Vector2i(0,-2),Vector2i(0,1)]
const HEADINGS = ["Power the outpost","Cool the reactor","Turn ice into fuel","Expand cooling","Power the crew quarters","Shelter the crew","Earn your first contract"]
const REASONS = [
	"Four astronauts have landed. Your first job is to power the drill that will make water and rocket fuel.",
	"The reactor limits its output to avoid overheating. A radiator lets it run at full power.",
	"Your power is ready. The drill melts ice for drinking water and splits some into rocket fuel.",
	"The drill is running. Add cooling before the next reactor so the drill can stay on.",
	"The crew needs more power. A second reactor can run a habitat and a lab alongside the drill.",
	"Move the crew out of Starship. A home in the lava tube puts solid rock between them and solar storms.",
	"The crew has shelter. A science lab lets them make glass fiber and earn money from Earth."
]

static func site(s,i,preferred):
	if s.check(i,preferred)=="":
		return preferred
	var nearest = NONE
	for x in range(-3,4):
		for y in range(-2,3):
			var cell = Vector2i(x,y)
			if i==3 and s.zone(cell)!="lava_tube":
				continue
			if s.check(i,cell)=="" and preferred.distance_squared_to(cell)<preferred.distance_squared_to(nearest):
				nearest = cell
	return nearest

static func next(s):
	if not s.jobs.is_empty():
		var job = s.jobs[0]
		return {"action":"wait","index":job.index,"cell":job.cell}
	if s.stage>=4:
		return {"action":"done" if s.stage==5 else "fuel","index":-1,"cell":NONE}
	var extras = []
	for c in s.buildings:
		extras.append(c)
	var missing = -1
	for n in PLAN.size():
		var i = PLAN[n]
		var match_cell = NONE
		for c in extras:
			var b = s.buildings[c]
			if b.index!=i or (i==3 and s.zone(c)!="lava_tube"):
				continue
			match_cell = c
			if b.enabled:
				break
		if match_cell==NONE:
			if missing<0:
				missing = n
			continue
		extras.erase(match_cell)
		if not s.buildings[match_cell].enabled and missing<0:
			return {"action":"restart","index":i,"cell":match_cell}
	if missing>=0:
		var i = PLAN[missing]
		var c = site(s,i,SITES[missing])
		if c!=NONE:
			return {"action":"build","index":i,"cell":c,"step":missing}
	# A spare drill or a habitat outside the cave can consume the power or
	# budget required for the mission. Point to a specific recoverable module.
	if not extras.is_empty():
		var c = extras.back()
		return {"action":"review","index":s.buildings[c].index,"cell":c}
	return {"action":"recover","index":-1,"cell":NONE}
