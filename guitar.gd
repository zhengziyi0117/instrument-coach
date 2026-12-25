extends "res://instrument.gd"
## 民谣吉他（D 型，钢弦，有效弦长 64.5 厘米）。尺寸按真琴的米数写，整体缩到 0.55，和尤克里里共用灯光、桌子。
## 局部坐标：原点在琴桥，x 指向琴头，y 指向 6 弦（抱琴时朝上），z 从面板朝外。

const L := 0.645
const K := 0.55
const TOP := 0.0075 ## 指板表面 z
const HOLE := 0.149
const JOIN := 0.287 ## 琴颈和琴身接在第 14 品
const STAR_G := "[G] G3=一 G3=闪 D4=一 D4=闪 [C] E4=亮 E4=晶 [G] D4=晶/2 [C] C4=满 C4=天 [G] B3=都 B3=是 [D] A3=小 A3=星 [G] G3=星/2 "
const STAR_D := "[G] D4=挂 D4=在 [C] C4=天 C4=上 [G] B3=放 B3=光 [D] A3=明/2 [G] D4=好 D4=像 [C] C4=许 C4=多 [G] B3=小 B3=眼 [D] A3=睛/2 "
## 能整个往上挪的按法，食指横按。写的是挪之前的样子和那时的名字；减和弦、增和弦隔几格就重复，所以同一个样子有几个名字
const MOVE := {
	"E": ["022100", "134211"], "A": ["x02220", "012341"], "Em": ["022000", "134111"], "Am": ["x02210", "013421"],
	"E7": ["020100", "131211"], "A7": ["x02020", "013141"], "Em7": ["020000", "131111"], "Am7": ["x02010", "013121"],
	"Emaj7": ["021100", "142311"], "Amaj7": ["x02120", "013241"], "F6": ["1x021x", "201430"], "Bb6": ["x13333", "013333"],
	"Fm6": ["1x011x", "201330"], "Bm6": ["x20102", "031214"], "Esus4": ["022200", "123411"], "Asus4": ["x02230", "012341"],
	"Asus2": ["x02200", "013411"], "Dsus2": ["xx0230", "001341"], "E7sus4": ["020200", "131411"], "A7sus4": ["x02030", "013141"],
	"Cadd9": ["x32030", "032141"], "Eadd9": ["xx2102", "003214"], "E9": ["020102", "131214"], "B9": ["x21222", "021333"],
	"Adim": ["x0121x", "012430"], "Ddim": ["xx0131", "001243"], "Am7b5": ["x0101x", "013240"], "Fm7b5": ["1x110x", "203410"],
	"Bdim7": ["xx0101", "001324"], "Ddim7": ["xx0101", "001324"], "Fdim7": ["xx0101", "001324"], "Abdim7": ["xx0101", "001324"],
	"Eaug": ["xx2110", "004231"], "Abaug": ["xx2110", "004231"], "Caug": ["xx2110", "004231"],
}


func _init() -> void:
	scale = Vector3.ONE * K
	title = "吉他"
	open = [40, 45, 50, 55, 59, 64]
	names = ["6 弦", "5 弦", "4 弦", "3 弦", "2 弦", "1 弦"]
	tones = ["E", "A", "D", "G", "B", "E"]
	home = [50, 69] # 4 弦空弦到 1 弦第 5 格：手不用往上挪，也避开笔记本麦克风听不清的低音
	tab = "EBGDAE"
	window = 4096 # 低音弦相邻半音只差 5 Hz
	# 音高是实测的。5、4、2 弦的录音差半个音，放的时候会补上
	sounds = [["res://assets/guitar/040.wav", 39.84], ["res://assets/guitar/046.wav", 45.92], ["res://assets/guitar/049.wav", 48.87], ["res://assets/guitar/055.wav", 54.96], ["res://assets/guitar/058.wav", 57.89], ["res://assets/guitar/064.wav", 63.85]]
	table = {
		"C": ["x32010", "032010"], "C7": ["x32310", "032410"], "Cmaj7": ["x32000", "032000"], "Cadd9": ["x32030", "021030"], "C9": ["x32333", "021333"],
		"Csus2": ["x30013", "030014"], "Csus4": ["x33011", "034011"], "C6": ["x32210", "042310"], "Caug": ["x32110", "032110"], "Cm": ["x35543", "013421"], "C#m": ["x46654", "013421"],
		"D": ["xx0232", "000132"], "Dm": ["xx0231", "000231"], "D7": ["xx0212", "000213"], "Dmaj7": ["xx0222", "000111"], "Dm7": ["xx0211", "000211"],
		"Dsus2": ["xx0230", "000130"], "Dsus4": ["xx0233", "000134"], "Dadd9": ["x54230", "043120"],
		"D6": ["xx0202", "000102"], "Dm6": ["xx0201", "000201"], "D7sus4": ["xx0213", "000213"], "Dm7b5": ["xx0111", "000111"], "Eb": ["x68886", "012341"],
		"E": ["022100", "023100"], "Em": ["022000", "023000"], "E7": ["020100", "020100"], "Em7": ["020000", "020000"], "Emaj7": ["021100", "031200"],
		"Esus4": ["022200", "023400"], "Esus2": ["024400", "013400"], "Eadd9": ["022102", "023104"], "E6": ["022120", "023140"], "Em6": ["022020", "012030"],
		"F": ["133211", "134211"], "Fm": ["133111", "134111"], "F7": ["131211", "131211"], "Fmaj7": ["xx3210", "003210"], "F#m": ["244222", "134111"],
		"G": ["320003", "210003"], "G7": ["320001", "320001"], "Gmaj7": ["320002", "320001"], "G6": ["320000", "210000"], "Gsus4": ["330013", "230014"],
		"Gsus2": ["300033", "200034"], "Gadd9": ["320203", "310204"], "Gm": ["355333", "134111"], "G#m": ["466444", "134111"],
		"A": ["x02220", "001230"], "Am": ["x02210", "002310"], "A7": ["x02020", "002030"], "Am7": ["x02010", "002010"], "Amaj7": ["x02120", "002130"],
		"Asus2": ["x02200", "001200"], "Asus4": ["x02230", "001240"], "Aadd9": ["x02420", "001420"], "A6": ["x02222", "001111"], "Am6": ["x02212", "002314"],
		"Bb": ["x13331", "012341"], "B": ["x24442", "012341"], "Bm": ["x24432", "013421"], "B7": ["x21202", "021304"], "Bm7": ["x20202", "010203"],
	}
	lessons = [
		{title = "Em 和弦", about = "只按两根手指", bpm = 60, meter = 4, text = "[Em] " + COUNT.repeat(4)},
		{title = "Em 换 Am", about = "两根手指一起挪，再加一根", bpm = 54, meter = 4, text = ("[Em] " + COUNT + "[Am] " + COUNT).repeat(3)},
		{title = "两只老虎", about = "从头到尾一个 C 和弦", bpm = 80, meter = 4, text = TIGER},
		{title = "换和弦", about = "G、C、D 来回换", bpm = 54, meter = 4, text = "[G] " + COUNT + "[C] " + COUNT + "[G] " + COUNT + "[D] " + COUNT + "[G] " + COUNT},
		{title = "小星星 · 旋律", about = "只用 1、2、3 弦弹单音", bpm = 72, meter = 4, melody = true, text = STAR_G + STAR_D + STAR_G},
		{title = "小星星 · 弹唱", about = "G、C、D 的完整歌曲", bpm = 66, meter = 4, text = STAR_G + STAR_D + STAR_G},
		{title = "生日快乐", about = "三拍子，多学一个 D7", bpm = 80, meter = 3, text = HAPPY.replace("[C]", "[G]").replace("[F]", "[C]").replace("[G7]", "[D7]")},
		{title = "横按 F", about = "食指压六根弦，最后再练", bpm = 50, meter = 4, text = ("[C] " + COUNT + "[Am] " + COUNT + "[F] " + COUNT + "[G] " + COUNT).repeat(2)},
	]


## 从 MOVE 里挑挪得最低的一个
func shape(root: int, kind: Array) -> Dictionary:
	var out := {}
	for k in MOVE:
		var sp := Chords.spell(k)
		if sp[1] != kind:
			continue
		var up := posmod(root - sp[0], 12)
		var fr: Array = Chords.digits(MOVE[k][0]).map(func(f): return f + up if f >= 0 else -1)
		if out.is_empty() or fr.max() < out.frets.max():
			var fg: Array = Chords.digits(MOVE[k][1])
			fg = range(6).map(func(i): return fg[i] if fr[i] > 0 else 0)
			var idle: int = fg.filter(func(f): return f > 0).min() - 1 # 没往上挪的，空弦不用按，省下来的手指往前顺
			out = {frets = fr, fingers = fg.map(func(f): return maxi(0, f - idle))}
	return out


## 琴颈横在下半屏：琴头在左、1 弦在上，和自己低头看琴一样
func view(where: String, top := 0) -> Array:
	var flat := Basis(Vector3(-1, 0, 0), Vector3(0, -1, 0), Vector3(0, 0, 1))
	if where == "play": # 拉到刚好看全这首用到的格子，格子少就近一点，弦距大才点得准
		var m := (L - fret_x(maxi(7, top))) / 1090.0 # 一个像素多宽
		return [Transform3D(flat, Vector3(L - 472.0 * m, -184.0 * m, TOP + 360.0 * m / tan(deg_to_rad(11.75))) * K), 23.5]
	if where == "tune":
		return [Transform3D(flat, Vector3(0.59, -0.080, 0.60) * K), 30.0]
	var t := Transform3D(Basis(), Vector3(0.17, -0.26, 1.10)).looking_at(Vector3(0.17, 0.0, 0.0), Vector3(0.86, 0.51, 0))
	t.origin -= t.basis.x * 0.333
	return [t, 30.0]


static func fret_x(n: int) -> float:
	return L * pow(2.0, -n / 12.0)


static func string_y(i: int, x: float) -> float:
	return (2.5 - i) * lerpf(0.0109, 0.0075, clampf(x / L, 0.0, 1.0))


## 指板有多宽：琴枕处 4.45 厘米，越往琴身越宽
static func wide(x: float) -> float:
	return 0.0445 + (L - x) * 0.0355


## 按弦的位置：贴近品丝但不压在上面
func spot(i: int, f: int) -> Vector3:
	if f <= 0:
		return Vector3(L + 0.0085, string_y(i, L), 0.0095)
	var x := lerpf(fret_x(f - 1), fret_x(f), 0.60)
	return Vector3(x, string_y(i, x), TOP + 0.001)


func body_line() -> PackedVector2Array:
	var c := Curve2D.new()
	c.add_point(Vector2(-0.221, 0), Vector2.ZERO, Vector2(0, 0.118))
	c.add_point(Vector2(-0.082, 0.198), Vector2(-0.078, 0), Vector2(0.080, 0))
	c.add_point(Vector2(0.110, 0.1375), Vector2(-0.050, 0), Vector2(0.036, 0))
	c.add_point(Vector2(0.208, 0.146), Vector2(-0.034, 0), Vector2(0.052, 0))
	c.add_point(Vector2(JOIN, 0), Vector2(0, 0.108))
	return mirror(c.tessellate(6, 1.0))


## 平贴在面板上的一圈
func ring(inner: float, outer: float, m: Material) -> void:
	var t := TorusMesh.new()
	t.inner_radius = inner
	t.outer_radius = outer
	t.rings = 96
	t.ring_segments = 12
	add(t, m, Vector3(HOLE, 0, 0.001), Vector3(PI / 2, 0, 0)).scale.y = 0.0006 / (outer - inner)


func build() -> void:
	var spruce := wood("body.jpg", Color(0.95, 0.70, 0.40), 0.36, 0.5)
	spruce.albedo_texture = load("res://assets/guitar/top.jpg")
	var rose := wood("board.jpg", Color(0.52, 0.34, 0.26), 0.35, 0.6)
	var ebony := wood("board.jpg", Color(0.26, 0.20, 0.18), 0.5, 0.15)
	var neck := wood("body.jpg", Color(0.62, 0.40, 0.27), 0.4, 0.4)
	var cream := mat(Color(0.93, 0.89, 0.78), 0.35)
	var black := mat(Color(0.015, 0.012, 0.012), 0.22, 0.0, 0.5)
	var steel := mat(Color(0.82, 0.82, 0.80), 0.22, 1.0)
	var bronze := Color(0.80, 0.60, 0.36)
	# 琴身：玫瑰木背侧，云杉面板，边上一圈包边夹一道黑线
	loft(body_line(), [[0.006, -0.118], [0.0, -0.112], [0.0, -0.003], [0.002, 0.0]], rose)
	for r in [[-0.0006, -0.007, 0.0004, cream], [0.0030, -0.001, 0.0006, black], [0.0042, -0.001, 0.0008, cream], [0.0050, -0.001, 0.0010, spruce]]:
		loft(body_line(), [[r[0], r[1]], [r[0], r[2] - 0.0002], [r[0] + 0.0002, r[2]]], r[3])
	# 音孔和口轮
	var hole := CylinderMesh.new()
	hole.top_radius = 0.0508
	hole.bottom_radius = 0.0508
	hole.height = 0.0006
	add(hole, mat(Color(0.012, 0.008, 0.006), 1.0), Vector3(HOLE, 0, 0.0009), Vector3(PI / 2, 0, 0))
	for r in [[0.0503, 0.0513, black], [0.0545, 0.0555, cream], [0.0555, 0.0625, rose], [0.0625, 0.0635, cream], [0.0672, 0.0680, black]]:
		ring(r[0], r[1], r[2])
	# 护板：贴着音孔下沿的水滴形
	var g := Curve2D.new()
	g.add_point(Vector2(0.2015, -0.0415), Vector2(0.004, 0.010), Vector2(-0.016, -0.026))
	g.add_point(Vector2(0.149, -0.0655), Vector2(0.026, 0), Vector2(-0.024, 0))
	g.add_point(Vector2(0.096, -0.040), Vector2(0.012, -0.016), Vector2(-0.008, 0.010))
	g.add_point(Vector2(0.060, -0.052), Vector2(0.006, 0.016), Vector2(-0.012, -0.030))
	g.add_point(Vector2(0.110, -0.122), Vector2(-0.034, 0.002), Vector2(0.036, -0.002))
	g.add_point(Vector2(0.2015, -0.0415), Vector2(0.016, -0.036))
	var guard := g.tessellate(5, 2.0)
	guard.remove_at(guard.size() - 1)
	loft(guard, [[0.0, 0.0008], [0.0, 0.0016], [0.0006, 0.0021]], black)
	# 琴颈：后背圆，前面贴指板
	var c := CylinderMesh.new()
	c.bottom_radius = 0.0272
	c.top_radius = 0.0216
	c.height = L - JOIN + 0.022
	add(c, neck, Vector3((L + JOIN - 0.008) / 2, 0, -0.006), Vector3(0, 0, -PI / 2)).scale.z = 0.45
	loft(PackedVector2Array([Vector2(JOIN - 0.004, -0.027), Vector2(JOIN + 0.018, -0.024), Vector2(JOIN + 0.034, -0.010), Vector2(JOIN + 0.034, 0.010), Vector2(JOIN + 0.018, 0.024), Vector2(JOIN - 0.004, 0.027)]), [[0.008, -0.100], [0.0, -0.030], [0.0, -0.006]], neck)
	var x0 := fret_x(20) - 0.003
	loft(PackedVector2Array([Vector2(x0, -wide(x0) / 2), Vector2(L, -wide(L) / 2), Vector2(L, wide(L) / 2), Vector2(x0, wide(x0) / 2)]), [[0.0, 0.0008], [0.0, TOP - 0.0008], [0.0008, TOP]], ebony)
	for n in range(1, 21):
		var half := Vector3(0, wide(fret_x(n)) / 2 - 0.0004, 0)
		rod(Vector3(fret_x(n), 0, TOP) - half, Vector3(fret_x(n), 0, TOP) + half, 0.0011, 0.0011, steel)
	for d in [[3, 0.0], [5, 0.0], [7, 0.0], [9, 0.0], [12, 0.0110], [12, -0.0110], [15, 0.0], [17, 0.0]]:
		var dot := CylinderMesh.new()
		dot.top_radius = 0.0030
		dot.bottom_radius = 0.0030
		dot.height = 0.0004
		add(dot, cream, Vector3((fret_x(d[0] - 1) + fret_x(d[0])) / 2, d[1], TOP), Vector3(PI / 2, 0, 0))
	box(Vector3(0.0048, wide(L), 0.0090), cream, Vector3(L + 0.0024, 0, 0.0052)) # 琴枕
	# 琴桥：中间往琴尾鼓出去，六颗弦钉
	loft(PackedVector2Array([Vector2(0.013, -0.076), Vector2(0.013, 0.076), Vector2(-0.014, 0.076), Vector2(-0.018, 0.052), Vector2(-0.026, 0.026), Vector2(-0.028, 0.0), Vector2(-0.026, -0.026), Vector2(-0.018, -0.052), Vector2(-0.014, -0.076)]),
		[[0.0, 0.0008], [0.0, 0.0050], [0.0035, 0.0088]], ebony)
	box(Vector3(0.0030, 0.0730, 0.0060), cream, Vector3(0, 0, 0.0097))
	# 琴头后仰，正面贴玫瑰木
	var head := Node3D.new()
	head.position = Vector3(L + 0.0048, 0, 0.0008)
	head.rotation.y = deg_to_rad(14)
	add_child(head)
	var plate := PackedVector2Array([Vector2(-0.002, -0.0218), Vector2(0.010, -0.0232), Vector2(0.026, -0.0300), Vector2(0.186, -0.0365), Vector2(0.190, -0.0345), Vector2(0.190, 0.0345), Vector2(0.186, 0.0365), Vector2(0.026, 0.0300), Vector2(0.010, 0.0232), Vector2(-0.002, 0.0218)])
	loft(plate, [[0.0015, -0.0160], [0.0, -0.0145], [0.0, -0.0018]], neck, head)
	loft(plate, [[0.0, -0.0018], [0.0, -0.0006], [0.0006, 0.0]], rose, head)
	for i in 6:
		var wound := i < 4
		var tint := bronze if wound else Color(0.86, 0.86, 0.84)
		var thick: float = [0.00080, 0.00068, 0.00056, 0.00046, 0.00038, 0.00034][i] # 比真的粗一点点，不然远看就没了
		var side := 1.0 if i < 3 else -1.0
		var hx: float = [0.046, 0.090, 0.134, 0.134, 0.090, 0.046][i]
		var post := head.transform * Vector3(hx, side * 0.0200, 0.0)
		var up := head.basis.z
		rod(post, post + up * 0.0012, 0.0058, 0.0052, steel)
		rod(post, post + up * 0.0105, 0.0031, 0.0029, steel)
		rod(post + up * 0.0040, post + up * 0.0040 + up * thick * 5.0, 0.0031 + thick * 1.6, 0.0031 + thick * 1.6, mat(tint, 0.35, 0.8))
		var nut := Vector3(L + 0.0024, string_y(i, L), 0.0098)
		string(Vector3(0, string_y(i, 0), 0.0130), Vector3(L + 0.0010, string_y(i, L), 0.0096), thick, tint)
		rod(nut - Vector3(0.0016, 0, 0), nut, thick, thick, mat(tint, 0.35))
		rod(nut, post + up * 0.0048 - head.basis.y * side * 0.0034, thick, thick, mat(tint, 0.35))
		var pin := Vector3(-0.0125, string_y(i, 0), 0.0088)
		rod(Vector3(0, string_y(i, 0), 0.0130), pin + Vector3(0.002, 0, 0), thick, thick, mat(tint, 0.35))
		var knob := SphereMesh.new()
		knob.radius = 0.0040
		knob.height = 0.0064
		add(knob, cream, pin, Vector3(PI / 2, 0, 0))
		# 弦钮：轴从琴头侧面伸出来
		var peg := head.transform * Vector3(hx, side * 0.0290, -0.0085)
		var out := head.basis.y * side
		rod(peg, peg + out * 0.0190, 0.0023, 0.0023, steel)
		var key := CapsuleMesh.new()
		key.radius = 0.0082
		key.height = 0.0215
		add(key, steel, peg + out * 0.0225, Vector3(0, 0, PI / 2)).scale = Vector3(1.0, 1.0, 0.5)
