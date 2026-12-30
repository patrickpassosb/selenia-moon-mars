shader_type sky;
uniform sampler2D clouds : repeat_enable, filter_linear_mipmap;
uniform float mars = 0.0;
uniform float dust = 0.0;
float hash(vec2 p){
	vec3 p3=fract(vec3(p.xyx)*.1031);
	p3+=dot(p3,p3.yzx+33.33);
	return fract((p3.x+p3.y)*p3.z);
}
void sky(){
	vec3 d=EYEDIR;
	vec2 uv=vec2(atan(d.x,-d.z),asin(d.y));
	if(mars > 0.5){
		float h = clamp(d.y, 0.0, 1.0);
		vec3 clear_horizon = vec3(0.76, 0.44, 0.27);
		vec3 clear_mid = vec3(0.45, 0.23, 0.16);
		vec3 clear_zenith = vec3(0.14, 0.08, 0.08);
		vec3 clear_sky = mix(clear_horizon, clear_mid, smoothstep(0.0, 0.28, h));
		clear_sky = mix(clear_sky, clear_zenith, smoothstep(0.22, 0.85, h));
		// Subtle wispy CO2 dust bands near the horizon
		float wisp = texture(clouds, vec2(uv.x * 0.25, h * 1.4)).r;
		clear_sky += vec3(0.11, 0.05, 0.025) * wisp * (1.0 - smoothstep(0.0, 0.45, h));
		// Pale Martian sun halo
		vec3 sun_dir = normalize(vec3(0.42, 0.28, -0.86));
		float sun_dot = max(0.0, dot(normalize(d), sun_dir));
		clear_sky += vec3(0.95, 0.84, 0.72) * (pow(sun_dot, 220.0) * 1.6 + pow(sun_dot, 14.0) * 0.18) * (1.0 - dust * 0.75);
		// Enveloping global dust storm sky (tau 0.5 -> 6.5)
		vec3 storm_sky = mix(vec3(0.68, 0.34, 0.15), vec3(0.36, 0.16, 0.08), smoothstep(0.0, 0.7, h));
		storm_sky += vec3(0.08, 0.035, 0.015) * wisp;
		COLOR = mix(clear_sky, storm_sky, clamp(dust, 0.0, 1.0));
	}else{
		vec3 col=vec3(.001,.002,.006)+vec3(.009,.017,.032)*exp(-abs(d.y)*9.);
		for(int i=0;i<2;i++){
			vec2 q=uv*(i==0?210.:340.);
			float n=hash(floor(q));
			float star=1.-smoothstep(.01,.12+.1*fract(n*704.),length(fract(q)-.5));
			col+=vec3(.78,.87,1.)*star*step(.993,n)*(.16+pow(fract(n*150.),5.)*2.);
		}
		vec2 v=(uv-vec2(.365,.080))/.057;
		float r=length(v);
		col+=vec3(.023,.089,.23)*exp(-abs(r-1.)*5.);
		if(r<1.){
			vec3 norm=vec3(v,sqrt(1.-r*r));
			float light=dot(norm,normalize(vec3(-.85,.53,.32)));
			vec2 t=vec2(atan(norm.x,norm.z),asin(norm.y))*.36;
			float land=texture(clouds,t*.62+.23).r;
			float cloud=texture(clouds,t*.93+vec2(sin(t.y*38.+t.x*13.)*.024,0.)).r;
			vec3 earth=mix(vec3(.012,.084,.29),mix(vec3(.09,.18,.096),vec3(.55,.41,.23),smoothstep(.55,.69,land)),smoothstep(.52,.56,land));
			earth=mix(earth,vec3(1.),smoothstep(.498,.71,cloud));
			earth+=vec3(.28,.62,1.)*pow(1.-norm.z,2.)*2.;
			col=earth*(.025+max(0.,light)*1.18)+vec3(.004,.011,.03);
		}
		COLOR=col;
	}
}
