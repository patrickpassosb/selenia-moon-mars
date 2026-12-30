shader_type spatial;
uniform sampler2D dust : source_color,filter_linear_mipmap,repeat_enable;
uniform sampler2D detail : hint_normal,filter_linear_mipmap,repeat_enable;
uniform sampler2D rough : filter_linear_mipmap,repeat_enable;
uniform sampler2D stone : source_color,filter_linear_mipmap,repeat_enable;
uniform sampler2D strata : hint_normal,filter_linear_mipmap,repeat_enable;
uniform sampler2D rock_rough : filter_linear_mipmap,repeat_enable;
uniform sampler2D survey : filter_nearest,repeat_disable;
uniform bool grid;
uniform bool overview;
uniform vec2 cursor;
uniform float mars = 0.0;
uniform float storm = 0.0;
varying vec3 pos;
void vertex(){
	pos=VERTEX;
}
void fragment(){
	vec2 p=pos.xz;
	vec2 a=(p+.78*sin(p.yx*.21+sin(p*.38)))/14.;
	vec2 b=mat2(vec2(0.8,0.6),vec2(-0.6,0.8))*p/37.;
	float broad=texture(dust,b*.32).g;
	float grain=mix(texture(dust,a).g,texture(dust,b).g,.45);
	float luma=.046+.78*grain+0.39*broad;
	float cliff=smoothstep(.14,.49,COLOR.r);
	float ice=COLOR.b*(.43+.57*smoothstep(.03,.29,grain));
	vec2 wall=(p+pos.y*vec2(0.56,-.8))*.09;
	vec3 clay=vec3(1.04,1.,.96)*luma;
	vec3 cliff_col=vec3(.048+texture(stone,wall).r*2.);
	vec3 ice_tint=vec3(.24,.58,.97)*(luma+.17);
	vec3 ice_emit=vec3(.028,.15,.34)*ice*(.38+grain);
	if(mars > 0.5){
		// Arcadia Planitia iron-oxide ochre regolith, dark basaltic cliffs, dusty buried water ice
		vec3 ochre=mix(vec3(0.76,0.34,0.18), vec3(0.94,0.52,0.28), broad);
		clay=ochre*(luma*1.12);
		clay=mix(clay, vec3(0.68,0.36,0.18), storm*0.35);
		cliff_col=vec3(0.36,0.17,0.11)*(0.18+texture(stone,wall).r*1.85);
		ice_tint=mix(clay, vec3(0.62,0.78,0.88)*(luma+.22), 0.78);
		ice_emit=vec3(0.03,0.11,0.18)*ice*(.32+grain)*(1.0-storm*0.45);
	}
	clay=mix(clay,ice_tint,ice);
	ALBEDO=mix(clay,cliff_col,cliff)*(1.-COLOR.b*(mars>0.5 ? .25 : .6));
	NORMAL_MAP=mix(mix(texture(detail,a).rgb,texture(detail,b).rgb,.36),texture(strata,wall).rgb,cliff);
	NORMAL_MAP_DEPTH=.94;
	ROUGHNESS=mix(texture(rough,a).r,texture(rock_rough,wall).r,cliff)*.65+.28;
	EMISSION=ice_emit;
	if(grid){
		vec2 g=p/12.;
		vec2 tile=floor(g+.5);
		if(abs(tile.x)<3.5 && abs(tile.y)<2.5){
			vec4 info=texture(survey,(tile+vec2(3.5,2.5))/vec2(7.,5.));
			vec2 d=abs(g-tile);
			float edge=max(d.x,d.y);
			float w=min(.04,fwidth(edge));
			float line=smoothstep(.492-w,.493,edge);
			float corners=step(.415,min(d.x,d.y))*step(.477,edge);
			float selected=1.-step(.1,length(cursor-tile));
			float emphasis=tile.y==-2. && abs(tile.x)<=1. ? .24 : .10;
			float survey_light=overview ? (emphasis+line*.19+corners*.21) : (.18+line*.76+corners+selected*.33);
			EMISSION+=info.rgb*survey_light*info.a;
			ALBEDO*=.74+info.a*.18;
			if(info.a<.2 && selected>.5){EMISSION+=vec3(.55,.05,.015)*(.25+line);}
		}
	}
}
