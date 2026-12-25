extends SceneTree
## 识别自检：用真实尤克里里录音拼出弹对和弹错的声音，看判得准不准。
## godot --headless --path . --quit-after 60 -s test_ear.gd [-- 种子]

const Chords := preload("res://chords.gd")
var ear
var rng := RandomNumberGenerator.new()
var bank := {}


func _init() -> void:
	run.call_deferred()


func one(frets: Array, before: Array) -> Dictionary:
	# 随机力度、扫弦快慢、每根弦 ±12 音分的走音、环境噪声，前面还留着上一个和弦的余音
	var got := []
	var cb := func(r): got.append(r)
	ear.struck.connect(cb)
	var x := PackedFloat32Array()
	x.resize(int(48000 * 1.05))
	var add := func(fr: Array, at: float, g: float, till: float) -> void:
		var d := []
		var gs := []
		for i in 4:
			d.append(rng.randf_range(-12, 12))
			gs.append(rng.randf_range(0.55, 1.25))
		var s: PackedFloat32Array = ear.render(fr, false, g, rng.randf_range(0.006, 0.020), d, gs)
		var o := int(at * 48000)
		for i in mini(s.size(), x.size() - o):
			var t := i / 48000.0
			x[o + i] += s[i] * (1.0 if t < till else 0.15 * exp(-(t - till) * 6.0))
	add.call(before, 0.12, 0.8, 0.5)
	add.call(frets, 0.62, 1.0, 9.0)
	var noise := rng.randf_range(0.0008, 0.004)
	for i in x.size():
		x[i] += rng.randf_range(-noise, noise)
	for i in range(0, x.size(), 800):
		ear.feed(x.slice(i, i + 800))
	ear.struck.disconnect(cb)
	return got[-1] if got.size() == 2 else {hits = got.size()}


func run() -> void:
	rng.seed = int(OS.get_cmdline_user_args()[0]) if OS.get_cmdline_user_args().size() else 1
	ear = load("res://ear.gd").new()
	ear.offline = true
	var names := ["C", "F", "G7", "Am", "G", "Em", "Dm", "D", "A", "A7", "D7", "E7", "Bb", "C7", "Cmaj7", "Bm"]
	var n := {good = [0, 0], lift = [0, 0], where = [0, 0], slip = [0, 0], other = [0, 0], note = [0, 0], notebad = [0, 0], onset = [0, 0]}
	var tally := func(k: String, ok: bool) -> void:
		n[k][1] += 1
		n[k][0] += int(ok)
	var misses := []
	for name in names:
		var fr := Chords.digits(Chords.TABLE[name][0])
		var prev := Chords.digits(Chords.TABLE[names[rng.randi() % names.size()]][0])
		for rep in 2:
			var h := one(fr, prev)
			tally.call("onset", h.has("peaks"))
			if h.has("peaks"):
				var j: Dictionary = ear.judge(h, fr)
				tally.call("good", j.ok)
				if not j.ok:
					misses.append("弹对却判错 %s %s" % [name, j])
		for i in 4: # 有一根弦没按实
			if fr[i] == 0:
				continue
			var bad := fr.duplicate()
			bad[i] = 0
			var h := one(bad, prev)
			if h.has("peaks"):
				var j: Dictionary = ear.judge(h, fr)
				tally.call("lift", not j.ok)
				tally.call("where", j.strings[i].state == "open")
				if j.ok:
					misses.append("没按实却放过 %s 第%d弦" % [name, 4 - i])
			bad[i] = fr[i] + 1 # 按偏一格
			h = one(bad, prev)
			if h.has("peaks"):
				tally.call("slip", not ear.judge(h, fr).ok)
		var o: String = names[rng.randi() % names.size()]
		if Chords.TABLE[o][0] != Chords.TABLE[name][0]:
			var h := one(Chords.digits(Chords.TABLE[o][0]), prev)
			if h.has("peaks"):
				tally.call("other", not ear.judge(h, fr).ok)
	for rep in 24: # 单音
		var s := rng.randi() % 4
		var f := rng.randi() % 6
		var fr := [-1, -1, -1, -1]
		fr[s] = f
		var s0 := rng.randi() % 4
		var pre := [-1, -1, -1, -1]
		pre[s0] = rng.randi() % 5
		var h := one(fr, pre)
		tally.call("onset", h.has("peaks"))
		if h.has("peaks"):
			var j: Dictionary = ear.judge(h, fr)
			tally.call("note", j.ok)
			if not j.ok:
				misses.append("单音弹对却判错 %s 前音 %s → %s" % [fr, pre, j.heard])
			var want := fr.duplicate()
			want[s] = f + (1 if rng.randf() < 0.5 or f == 0 else -1)
			tally.call("notebad", not ear.judge(h, want).ok)
	# 没人弹的时候不能乱报：10 秒环境噪声加 40 Hz 震动
	ear.set("_env", [])
	var ghost := [0]
	var cb := func(_h): ghost[0] += 1
	ear.struck.connect(cb)
	for k in 600:
		var x := PackedFloat32Array()
		x.resize(800)
		for i in 800:
			x[i] = rng.randf_range(-0.012, 0.012) + 0.02 * sin((k * 800 + i) * TAU * 40.0 / 48000.0) * (0.5 + 0.5 * sin(k * 0.05))
		ear.feed(x)
	print("10 秒噪声误报 %d 次" % ghost[0])
	var quiet_ok: bool = ghost[0] <= 1
	# 调音：准的琴要说准，偏 40 音分要说得出来
	var tune := func(x: PackedFloat32Array) -> Array:
		ear = load("res://ear.gd").new()
		ear.offline = true
		ear.want_tuner = true
		ear.struck.connect(cb)
		var got := []
		for i in range(0, x.size(), 800):
			ear.feed(x.slice(i, i + 800))
			if ear.tuner:
				got.append(ear.tuner.midi)
		return got
	var off_key := 0
	for i in 4:
		for d in [0.0, -40.0]:
			var fr := [-1, -1, -1, -1]
			fr[i] = 0
			var x := PackedFloat32Array()
			x.resize(9600)
			x.append_array(ear.render(fr, false, 1.0, 0.0, [d, d, d, d]))
			for k in x.size():
				x[k] += rng.randf_range(-0.002, 0.002)
			var got: Array = tune.call(x)
			if got.is_empty() or got.any(func(m): return absf((m - Chords.OPEN[i]) * 100.0 - d) > 10.0):
				off_key += 1
	# 说话：音高一直滑的一串谐波，每秒 4 个字，共 10 秒。调音器不该有反应
	ghost[0] = 0
	var talk := PackedFloat32Array()
	talk.resize(480000)
	var ph := 0.0
	for w in 40:
		var f0 := rng.randf_range(110, 260)
		var f1 := f0 * pow(2.0, rng.randf_range(2, 6) * (1 if rng.randf() < 0.5 else -1) / 12.0)
		for i in 12000:
			ph += TAU * lerpf(f0, f1, i / 12000.0) / 48000.0
			var v := 0.0
			for h in range(1, 9):
				v += sin(ph * h) / h
			talk[w * 12000 + i] = v * 0.06 * pow(sin(PI * i / 12000.0), 2.0)
	var said: Array = tune.call(talk)
	print("调音测偏 %d/8  说话时调音器误读 %d 帧，误当拨弦 %d 次" % [off_key, said.size(), ghost[0]])
	var label := {good = "弹对了判对", lift = "有弦没按实能发现", where = "并且指对是哪根弦", slip = "按偏一格能发现", other = "弹成别的和弦能发现", note = "单音弹对判对", notebad = "单音弹错能发现", onset = "听到拨弦"}
	for k in label:
		print("%-14s %d/%d" % [label[k], n[k][0], n[k][1]])
	for m in misses.slice(0, 10):
		print("  ", m)
	var bad := misses.size()
	quit(0 if bad <= 4 and quiet_ok and off_key == 0 and said.size() <= 6 and ghost[0] <= 24 else 1) # 不过滤时 40 个字全会误触发
