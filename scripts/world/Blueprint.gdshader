shader_type spatial;
render_mode cull_disabled;
varying float altitude;
uniform float line_y = -100.;
uniform sampler2D paint : source_color,repeat_enable,filter_linear_mipmap;
void vertex(){
	altitude=(MODEL_MATRIX*vec4(VERTEX,1.)).y;
}
void fragment(){
	float edge=pow(1.-abs(dot(NORMAL,VIEW)),2.);
	float stripe=step(.8,fract(altitude*2.6-TIME*.84));
	float weld=1.-smoothstep(0.,.11,abs(altitude-line_y));
	float assembled=step(altitude,line_y);
	ALBEDO=vec3(.4,.51,.62)*(.48+texture(paint,UV).r*2.);
	ROUGHNESS=.41;
	METALLIC=.48;
	EMISSION=vec3(.028,.67,1.)*(1.-assembled)+vec3(1.,.6,.19)*weld*2.;
	ALPHA=mix(.19+.48*edge+.25*stripe,1.,assembled);
}
