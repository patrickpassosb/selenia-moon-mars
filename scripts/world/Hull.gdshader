shader_type spatial;
uniform sampler2D paint : source_color,filter_linear_mipmap_anisotropic,repeat_enable;
uniform sampler2D grain : hint_normal,filter_linear_mipmap_anisotropic,repeat_enable;
uniform sampler2D wear : filter_linear_mipmap,repeat_enable;
uniform vec3 tint : source_color;
uniform float shine;
void fragment(){
	ALBEDO=tint*(.65+texture(paint,UV).r*2.1);
	METALLIC=shine;
	ROUGHNESS=.21+.48*texture(wear,UV).r;
	NORMAL_MAP=texture(grain,UV).rgb;
	NORMAL_MAP_DEPTH=.52;
}
