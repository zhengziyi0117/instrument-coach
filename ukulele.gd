extends "res://instrument.gd"
## 尤克里里（音乐会型，有效弦长 38 厘米）。局部坐标：原点在琴桥，
## x 指向琴头，y 指向 4 弦（抱琴时朝上），z 从面板朝外。

const L := 0.380
const TOP := 0.0055 ## 指板表面 z
const HOLE := 0.100


func _init() -> void:
	title = "尤克里里"
	open = [67, 60, 64, 69] # 高音 G 定弦
	names = ["4 弦", "3 弦", "2 弦", "1 弦"]
	tones = ["G", "C", "E", "A"]
	lead = [3, 2, 1] # 4 弦是高音 G，弹旋律容易乱
	tab = "AECG"
	sounds = [["res://assets/uke/067.wav", 66.95], ["res://assets/uke/060.wav", 59.70], ["res://assets/uke/064.wav", 63.70], ["res://assets/uke/069.wav", 68.86]] # 音高是实测的
	table = {
		"C": ["0003", "0003"], "C7": ["0001", "0001"], "Cmaj7": ["0002", "0002"], "Cm": ["0333", "0111"],
		"D": ["2220", "1230"], "Dm": ["2210", "2310"], "D7": ["2223", "1112"], "Dm7": ["2213", "2314"],
		"Eb": ["0331", "0341"], "E": ["4442", "2341"], "Em": ["0432", "0321"], "E7": ["1202", "1203"], "Em7": ["0202", "0102"],
		"F": ["2010", "2010"], "Fm": ["1013", "1024"], "F7": ["2310", "2310"], "Fmaj7": ["2413", "2413"], "F#m": ["2120", "2130"],
		"G": ["0232", "0132"], "Gm": ["0231", "0231"], "G7": ["0212", "0213"], "Gmaj7": ["0222", "0111"],
		"A": ["2100", "2100"], "Am": ["2000", "2000"], "A7": ["0100", "0100"], "Am7": ["0000", "0000"],
		"Bb": ["3211", "3211"], "B": ["4322", "3211"], "Bm": ["4222", "3111"], "B7": ["2322", "1211"],
	}
	lessons = [
		{title = "C 和弦", about = "只按一根手指", bpm = 66, meter = 4, text = "[C] " + COUNT.repeat(4)},
		{title = "两只老虎", about = "从头到尾一个 C 和弦", bpm = 88, meter = 4, text = TIGER},
		{title = "换和弦", about = "C、F、G7 来回换", bpm = 60, meter = 4, text = "[C] " + COUNT + "[F] " + COUNT + "[C] " + COUNT + "[G7] " + COUNT + "[C] " + COUNT},
		{title = "小星星 · 旋律", about = "一根一根弹单音", bpm = 72, meter = 4, melody = true, text = STAR},
		{title = "小星星 · 弹唱", about = "三个和弦的完整歌曲", bpm = 72, meter = 4, text = STAR},
		{title = "生日快乐", about = "三拍子，数 一二三", bpm = 84, meter = 3, text = HAPPY},
	]


## 在前 7 品里找跨度不超过 4 格、最好按的一个
func shape(root: int, kind: Array) -> Dictionary:
	var want: Array = kind.map(func(i): return posmod(root + i, 12))
	var best := []
	var cost := 1e9
	for a in 8: for b in 8: for c in 8: for d in 8:
		var fr := [a, b, c, d]
		var got := {}
		var ok := true
		for i in 4:
			var pc: int = (open[i] + fr[i]) % 12
			ok = ok and pc in want
			got[pc] = true
		if not ok or got.size() < mini(want.size(), 4):
			continue
		var down := fr.filter(func(f): return f > 0)
		var span: int = down.max() - down.min() if down.size() else 0
		if span > 3:
			continue
		var v: float = span * 1.5 + (down.max() if down.size() else 0) + down.size() * 0.6
		if v < cost:
			cost = v
			best = fr
	return {frets = best, fingers = Chords.assign(best)} if best.size() else {}


## 琴颈横在下半屏：琴头在左、1 弦在上，和自己低头看琴一样
func view(where: String, top := 0) -> Array:
	if where == "play":
		return [Transform3D(Basis(Vector3(-1, 0, 0), Vector3(0, -1, 0), Vector3(0, 0, 1)), Vector3(0.310 if top <= 9 else 0.270, -0.0290, 0.266)), 23.5]
	if where == "tune":
		return [Transform3D(Basis(Vector3(-1, 0, 0), Vector3(0, -1, 0), Vector3(0, 0, 1)), Vector3(0.38, -0.040, 0.42)), 30.0]
	var t := Transform3D(Basis(), Vector3(0.10, -0.30, 1.25)).looking_at(Vector3(0.10, 0.0, 0.0), Vector3(0.75, 0.66, 0))
	t.origin -= t.basis.x * 0.27
	return [t, 30.0]


static func fret_x(n: int) -> float:
	return L * pow(2.0, -n / 12.0)


static func string_y(i: int, x: float) -> float:
	return (1.5 - i) * lerpf(0.0135, 0.0092, clampf(x / L, 0.0, 1.0))


## 按弦的位置：贴近品丝但不压在上面
func spot(i: int, f: int) -> Vector3:
	if f <= 0:
		return Vector3(L + 0.006, string_y(i, L), 0.008)
	var x := lerpf(fret_x(f - 1), fret_x(f), 0.60)
	return Vector3(x, string_y(i, x), TOP + 0.001)


func body_line() -> PackedVector2Array:
	var c := Curve2D.new()
	c.add_point(Vector2(-0.110, 0), Vector2.ZERO, Vector2(0, 0.062))
	c.add_point(Vector2(-0.015, 0.107), Vector2(-0.052, 0), Vector2(0.040, 0))
	c.add_point(Vector2(0.070, 0.066), Vector2(-0.022, 0), Vector2(0.018, 0))
	c.add_point(Vector2(0.120, 0.079), Vector2(-0.018, 0), Vector2(0.032, 0))
	c.add_point(Vector2(0.170, 0), Vector2(0, 0.052))
	return mirror(c.tessellate(5, 2.0))


func build() -> void:
	var koa := wood("body.jpg", Color(0.80, 0.56, 0.38), 0.34, 0.6)
	var dark := wood("board.jpg", Color(0.30, 0.22, 0.19), 0.5, 0.15)
	var cream := mat(Color(0.93, 0.89, 0.78), 0.35)
	var steel := mat(Color(0.82, 0.80, 0.74), 0.28, 1.0)
	loft(body_line(), [[0.005, -0.064], [0.0, -0.058], [0.0, -0.003], [0.0025, 0.0]], koa)
	loft(body_line(), [[-0.0006, -0.0045], [-0.0006, -0.0008], [0.0025, 0.0004]], cream).scale = Vector3(1, 1, 1) # 包边
	loft(body_line(), [[0.0024, -0.001], [0.0025, 0.0006]], koa)
	# 音孔和口轮
	for r in [[0.0365, cream, 0.0009], [0.0350, dark, 0.0011], [0.0305, cream, 0.0013], [0.0290, mat(Color(0.012, 0.008, 0.006), 1.0), 0.0015]]:
		var disc := CylinderMesh.new()
		disc.top_radius = r[0]
		disc.bottom_radius = r[0]
		disc.height = 0.0006
		disc.radial_segments = 64
		add(disc, r[1], Vector3(HOLE, 0, r[2]), Vector3(PI / 2, 0, 0))
	# 琴颈：后背圆，前面贴指板
	var neck := CylinderMesh.new()
	neck.bottom_radius = 0.0205
	neck.top_radius = 0.0180
	neck.height = 0.228
	var nk := add(neck, koa, Vector3(0.272, 0, -0.0068), Vector3(0, 0, -PI / 2))
	nk.scale.z = 0.5
	var heel := SphereMesh.new()
	heel.radius = 0.021
	heel.height = 0.042
	add(heel, koa, Vector3(0.170, 0, -0.022)).scale = Vector3(1.1, 0.95, 0.85)
	var x0 := 0.142
	loft(PackedVector2Array([Vector2(x0, -0.0235), Vector2(L, -0.0182), Vector2(L, 0.0182), Vector2(x0, 0.0235)]), [[0.0, -0.002], [0.0, TOP - 0.0008], [0.0008, TOP]], dark)
	for n in range(1, 16):
		var x := fret_x(n)
		if x > x0 + 0.003:
			box(Vector3(0.0013, lerpf(0.0465, 0.0358, (x - x0) / (L - x0)), 0.0013), steel, Vector3(x, 0, TOP + 0.0004))
	for n in [5, 7, 10, 12]:
		var dot := CylinderMesh.new()
		dot.top_radius = 0.0028
		dot.bottom_radius = 0.0028
		dot.height = 0.0004
		add(dot, cream, Vector3((fret_x(n - 1) + fret_x(n)) / 2, 0, TOP + 0.0002), Vector3(PI / 2, 0, 0))
	box(Vector3(0.0032, 0.0364, 0.0085), cream, Vector3(L + 0.0016, 0, 0.0042)) # 琴枕
	loft(PackedVector2Array([Vector2(-0.013, -0.042), Vector2(0.009, -0.042), Vector2(0.009, 0.042), Vector2(-0.013, 0.042)]), [[0.0, 0.0], [0.0, 0.004], [0.002, 0.0062]], dark)
	box(Vector3(0.0026, 0.050, 0.004), cream, Vector3(0, 0, 0.0078))
	# 琴头略微后仰
	var head := Node3D.new()
	head.position = Vector3(L + 0.003, 0, 0.0)
	head.rotation.y = deg_to_rad(9)
	add_child(head)
	loft(PackedVector2Array([Vector2(-0.004, -0.0180), Vector2(0.018, -0.0215), Vector2(0.035, -0.0300), Vector2(0.105, -0.0285), Vector2(0.116, -0.0200), Vector2(0.120, 0.0), Vector2(0.116, 0.0200), Vector2(0.105, 0.0285), Vector2(0.035, 0.0300), Vector2(0.018, 0.0215), Vector2(-0.004, 0.0180)]),
		[[0.0015, -0.011], [0.0, -0.0095], [0.0, 0.0005], [0.0015, 0.002]], koa, head)
	for i in 4:
		var hx: float = [0.040, 0.082, 0.082, 0.040][i]
		var hy: float = 0.0175 if i < 2 else -0.0175
		var post := head.transform * Vector3(hx, hy, 0.0)
		rod(post, post + head.basis.z * 0.013, 0.003, 0.003, steel)
		rod(Vector3(L + 0.003, string_y(i, L), 0.0080), post + head.basis.z * 0.008, 0.0004, 0.0004, cream)
		var peg := head.transform * Vector3(hx, signf(hy) * 0.030, -0.005)
		var out := head.basis.y * signf(hy)
		rod(peg, peg + out * 0.013, 0.0024, 0.0024, steel)
		var knob := CapsuleMesh.new()
		knob.radius = 0.0075
		knob.height = 0.021
		add(knob, cream, peg + out * 0.019, Vector3(0, 0, PI / 2)).scale = Vector3(1, 1, 0.55)
	for i in 4:
		string(Vector3(0, string_y(i, 0), 0.0100), Vector3(L, string_y(i, L), 0.0084))
