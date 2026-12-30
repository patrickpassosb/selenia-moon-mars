extends Node
var voices = {}
var muted = false
var volume = .6
var activity = ""

func _ready():
	for key in ["cabin","drive","weld","click","deploy","alert","success"]:
		var player = AudioStreamPlayer.new()
		var wave = load("res://assets/audio/"+key+".wav")
		if key in ["cabin","drive","weld"]:
			wave.loop_mode = AudioStreamWAV.LOOP_FORWARD
			wave.loop_end = wave.get_length()*wave.mix_rate
		player.stream = wave
		voices[key] = player
		add_child(player)
	apply()
	play("cabin")

func apply():
	for key in voices:
		voices[key].volume_db = -80 if muted else linear_to_db(maxf(.0001,volume)) - (6 if key == "cabin" else 0)

func play(key):
	if DisplayServer.get_name()=="headless":
		return
	voices[key].play()

func motor(key):
	if key == activity:
		return
	if activity != "":
		voices[activity].stop()
	activity = key
	if key != "":
		play(key)

func shutdown():
	for player in voices.values():
		player.stop()
		player.stream = null
