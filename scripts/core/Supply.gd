extends RefCounted

# All currency is in millions of scenario dollars unless explicitly marked.
# The starting depot is common to both alternatives and already paid for.
var rules = JSON.parse_string(FileAccess.get_file_as_string("res://data/industry.json"))
var kits = rules.prior_stock.duplicate()
var prices = []
var masses = []
var cart = [0,0,0,0,0,0,0,0,0]
var inbound = []
var eta = 0.0
var flights = 0
var delivered = 0
var booked_t = 0.0
var purchases = 0.0
var imported = 0.0
var feed = 0.0
var draw = 0.0

func _init(specs):
	specs.append(rules.plant.duplicate(true))
	for spec in specs:
		prices.append(spec.cost_m_usd)
		masses.append(spec.earth_mass_t)
		# Dispatch consumes a physical kit. Charge only at booking.
		spec.cost_m_usd = 0.0
	prices.append(rules.tile_m_per_t)
	masses.append(1.0)
	specs[4].contract_revenue_m_day = 0
	specs[4].zblan_kg_day = 0

func total(counts,unit):
	var value = 0.0
	for i in counts.size():
		value += counts[i]*unit[i]
	return value

func change(i,delta):
	if i<0 or i>=cart.size() or not delta in [-1,1] or cart[i]+delta<0:
		return
	if total(cart,masses)+delta*masses[i]<=rules.payload_t:
		cart[i] += delta

func quote():
	return rules.flight_m+total(cart,prices)

func blocker(sim):
	if sim.result!="": return "Mission ended"
	if inbound: return "Landing slot occupied"
	if total(cart,masses)<=0: return "Choose cargo"
	if total(cart,masses)>rules.payload_t: return "Over payload limit"
	if sim.days_left()+1e-8<rules.delivery_days: return "Too late to deliver"
	if sim.stock.cash_m_usd<quote(): return "Over budget"
	return ""

func book(sim):
	if blocker(sim)!="":
		return false
	sim.stock.cash_m_usd -= quote()
	purchases += total(cart,prices)
	booked_t += total(cart,masses)
	flights += 1
	inbound = cart.duplicate()
	cart.fill(0)
	eta = sim.stock.day+rules.delivery_days
	return true

func made():
	return feed*rules.accepted_fraction

func paving():
	return imported+made()

func available_feed():
	return maxf(0,minf(rules.soil_kg-feed,(rules.target_kg-paving())/rules.accepted_fraction))

func rate():
	return draw*24/rules.kwh_per_kg_feed*rules.accepted_fraction

func energy():
	return feed*rules.kwh_per_kg_feed

func cost(fee):
	return purchases+flights*fee+energy()*rules.power_usd_kwh/1e6

func baseline(fee):
	var tonnes = rules.target_kg/1000.0
	return ceil(tonnes/rules.payload_t)*fee+tonnes*rules.tile_m_per_t

func complete():
	return paving()>=rules.target_kg-.000001

func settle(day,days):
	feed += minf(available_feed(),days*draw*24/rules.kwh_per_kg_feed)
	if inbound and day>=eta-1e-9:
		for i in kits.size():
			kits[i] += inbound[i]
		imported += inbound.back()*1000
		inbound.clear()
		delivered += 1
