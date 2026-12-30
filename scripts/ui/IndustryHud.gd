extends "res://scripts/ui/Operations.gd"

func industry_dialog():
	var x = round((size.x-914)/2)
	var y = round((size.y-596)/2)
	panel(Rect2(x,y,914,596),INK,LINE,12)
	x += 28
	y += 21
	var end = s.result!=""
	text(x,y,"LUNAR INDUSTRY    /    SHACKLETON    /    SCENARIO ESTIMATES",12,C,MONO)
	var title = {"brief":"Supply a lunar road project","freight":"Earth freight","costs":"Is local paving cheaper?","postflight":s.result}
	text(x,y+24,title[app.modal],26,W,bold)
	if app.modal!="postflight":
		button("postflight" if end else "resume",Rect2(x+815,y+4,42,36),"×",false,20)
	line(x,y+71,x+857,y+71)
	if app.modal=="freight":
		freight(x,y)
		return
	if app.modal=="brief":
		var cards = [
			["01    /    Your contract","In 60 days, supply 18 tonnes of paving, earn 100 research points and power a cave habitat for four. Losing oxygen or water ends the run."],
			["02    /    Your depot","Earlier flights left kits on site. Each card shows the count. A rover assembles one kit per building. Packing it up returns the same kit."],
			["03    /    Buy or make","Book finished tiles, a paving plant or both. One delivery takes 12 days and carries up to 15 tonnes. Arrival pauses the clock."],
			["04    /    Run the base","Keep oxygen and drinking water above zero. Power goes to cooling, homes, mines, splitters, labs and finally paving. Inspect machines to change output."],
			["05    /    Local production","Heat fuses dry soil into paving. This scenario assumes 1.5 kWh per kg of soil and a 90% yield. A 36 kW plant makes 518.4 kg per day at full power."],
			["06    /    Evidence","ESA tested melting simulated Moon soil on Earth. NASA studied 12–15 tonne cargo landers. Prices, flight times and plant output here are hypothetical."]]
		for i in cards.size():
			var tx = x+(i%2)*437
			var ty = y+93+floor(i/2.0)*135
			text(tx,ty,cards[i][0],17,C,bold)
			paragraph(tx,ty+30,391,cards[i][1],16,W)
		button("science",Rect2(x,y+510,154,41),"Model notes")
	else:
		comparison(x,y)
		button("title" if end else "brief",Rect2(x,y+510,154,41),"Return to title" if end else "Mission brief")
	button("history",Rect2(x+166,y+510,144,41),"Flight log")
	if not end:
		button("freight",Rect2(x+320,y+510,132,41),"Freight")
	button("industry" if end else "resume2",Rect2(x+658,y+510,198,41),"Try another design" if end else "Back to map",true)

func freight(x,y):
	var f = s.supply
	var cart = f.inbound if f.inbound else f.cart
	for col in [["CARGO",0],["DEPOT",166],["EACH",238],["COST",317],["ON BOARD" if f.inbound else "MANIFEST",421]]:
		text(x+col[1],y+89,col[0],12,C,MONO)
	for i in cart.size():
		var top = y+117+42*i
		line(x,top-4,x+535,top-4,LINE)
		text(x,top+5,MODULE[i] if i<8 else "Tiles  ·  1 tonne",15,W,bold)
		text(x+170,top+5,str(int(f.kits[i])) if i<8 else "%s t"%num(f.imported/1000),15,SUB)
		text(x+238,top+5,num(f.masses[i])+" t",15,SUB)
		text(x+317,top+5,"$%sM"%num(f.prices[i]),15,SUB)
		if not f.inbound:
			button("sub"+str(i),Rect2(x+407,top,35,31),"−",false,18)
			button("add"+str(i),Rect2(x+494,top,35,31),"+",false,18)
		text(x+459,top+5,str(cart[i]),15,C if cart[i] else SUB,bold)
	var mass = f.total(cart,f.masses)
	var total = f.total(cart,f.prices)
	var dx = x+565
	text(dx,y+91,"IN TRANSIT" if f.inbound else "BOOK ONE FLIGHT",13,C,MONO)
	text(dx,y+122,"%s / %d tonnes"%[num(mass),f.rules.payload_t],22,W,bold)
	draw_rect(Rect2(dx,y+161,285,6),LINE)
	draw_rect(Rect2(dx,y+161,285*mass/f.rules.payload_t,6),C)
	var list = [["Equipment","$%sM"%num(total)],["Transport","$%sM"%num(f.rules.flight_m)],["Paid" if f.inbound else "Total","$%sM"%num(total+f.rules.flight_m)],["Funds left" if f.inbound else "Cash on hand","$%sM"%num(s.stock.cash_m_usd)]]
	for i in list.size():
		metric_line(dx,y+190+i*30,list[i][0],list[i][1])
	line(dx,y+320,dx+285,y+320)
	text(dx,y+341,"Arrival in %.1f days"%(f.eta-s.stock.day) if f.inbound else "Delivery takes %d days"%f.rules.delivery_days,17,GOLD,bold)
	paragraph(dx,y+380,279,"Kits become available on arrival. Finished tiles count toward the road contract as soon as they land.",15,SUB)
	button("brief",Rect2(x,y+510,145,41),"Mission brief")
	button("costs",Rect2(x+155,y+510,145,41),"Economics")
	if f.blocker(s)=="":
		button("book",Rect2(dx,y+510,285,41),"Book flight  ·  $%sM"%num(f.quote()),true,15)
	else:
		button("resume2",Rect2(dx,y+510,285,41),"Back to map" if f.inbound else "Close  /  "+f.blocker(s))

func comparison(x,y):
	var f = s.supply
	var fee = f.rules.flight_m
	var done = f.complete()
	var rows = [
		["Supply at site","%.2f / %.0f t"%[f.paving()/1000,f.rules.target_kg/1000]],
		["Local / imported","%.2f / %.2f t"%[f.made()/1000,f.imported/1000]],
		["Soil used","%.2f / %.0f t"%[f.feed/1000,f.rules.soil_kg/1000]],
		["Paving energy","%.0f kWh"%f.energy()],
		["Flight payloads","%.1f t booked"%f.booked_t],
		["Research","%.1f / 100 pts"%s.stock.science_pts],
		["Cave shelter","4 / 4" if s.sheltered() else "0 / 4"]]
	text(x,y+92,"YOUR OUTPOST",13,C,MONO)
	for i in rows.size():
		metric_line(x,y+122+i*31,rows[i][0],rows[i][1])
	var dx = x+378
	text(dx,y+92,"COST TO DATE    /    MILLIONS OF DOLLARS",13,C,MONO)
	var costs = [["All new goods",f.purchases],["Freight  × %d"%f.flights,f.flights*fee],["Power value",f.energy()*f.rules.power_usd_kwh/1e6],["Total",f.cost(fee)]]
	for j in costs.size():
		var top = y+122+j*31
		metric_line(dx,top,costs[j][0],"$%.2fM"%costs[j][1],C if j==3 else W)
	text(dx,y+255,"Importing 18 t of tiles takes two flights.",16,W,bold)
	paragraph(dx,y+284,460,"At $%.0fM per flight the reference costs $%.1fM. It uses the same starting depot and buys no extra hardware."%[fee,f.baseline(fee)],15,SUB)
	line(x,y+348,x+855,y+348)
	for j in 3:
		var price = [15.0,fee,120.0][j]
		var gap = f.baseline(price)-f.cost(price)
		var tx = x+j*290
		text(tx,y+368,"$%dM PER FLIGHT"%price,12,C,MONO)
		var label = "$%.1fM import cost"%f.baseline(price)
		if done:
			label = "Equal cost" if absf(gap)<.00001 else "$%.1fM %s"%[absf(gap),"saved" if gap>0 else "extra"]
		text(tx,y+392,label,19,GREEN if done and gap>0 else GOLD if done and gap<0 else W,bold)
	paragraph(x,y+436,844,("Comparison covers paving only. " if done else "Savings appear only after 18 t arrive. ")+"Power is valued at $100 per kWh without a cash charge. All prices are assumptions. Earlier deliveries, maintenance and time costs are excluded.",15,SUB)
