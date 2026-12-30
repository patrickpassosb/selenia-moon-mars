shader_type spatial;
render_mode cull_disabled;
uniform float online;
void fragment(){
	ALBEDO=vec3(.046,.06,.074);
	METALLIC=.43;
	ROUGHNESS=.52;
	EMISSION=vec3(.014,.52,.68)*online*step(abs(UV.x-.5),.1);
}
