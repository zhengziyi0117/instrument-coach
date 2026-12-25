extends RefCounted
## 和弦指法。四位数字依次是 4 3 2 1 弦（G C E A）的品格；手指 1 食 2 中 3 无名 4 小。

const OPEN := [67, 60, 64, 69] ## 空弦 MIDI 音高（高音 G 定弦）
const FINGERS := ["", "食指", "中指", "无名指", "小指"]
const TABLE := {
	"C": ["0003", "0003"], "C7": ["0001", "0001"], "Cmaj7": ["0002", "0002"], "Cm": ["0333", "0111"],
	"D": ["2220", "1230"], "Dm": ["2210", "2310"], "D7": ["2223", "1112"], "Dm7": ["2213", "2314"],
	"Eb": ["0331", "0341"], "E": ["4442", "2341"], "Em": ["0432", "0321"], "E7": ["1202", "1203"], "Em7": ["0202", "0102"],
	"F": ["2010", "2010"], "Fm": ["1013", "1024"], "F7": ["2310", "2310"], "Fmaj7": ["2413", "2413"], "F#m": ["2120", "2130"],
	"G": ["0232", "0132"], "Gm": ["0231", "0231"], "G7": ["0212", "0213"], "Gmaj7": ["0222", "0111"],
	"A": ["2100", "2100"], "Am": ["2000", "2000"], "A7": ["0100", "0100"], "Am7": ["0000", "0000"],
	"Bb": ["3211", "3211"], "B": ["4322", "3211"], "Bm": ["4222", "3111"], "B7": ["2322", "1211"],
}
const ROOT := {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
const KINDS := {
	"": [0, 4, 7], "m": [0, 3, 7], "7": [0, 4, 7, 10], "m7": [0, 3, 7, 10], "maj7": [0, 4, 7, 11], "M7": [0, 4, 7, 11],
	"6": [0, 4, 7, 9], "m6": [0, 3, 7, 9], "sus4": [0, 5, 7], "sus2": [0, 2, 7], "7sus4": [0, 5, 7, 10], "sus": [0, 5, 7],
	"dim": [0, 3, 6], "dim7": [0, 3, 6, 9], "aug": [0, 4, 8], "+": [0, 4, 8], "add9": [0, 2, 4, 7], "9": [2, 4, 7, 10], "m7b5": [0, 3, 6, 10],
}

const ROOTS := ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
## 吉他谱里花样多的后缀 → 最接近的常用后缀，从上往下先中先用
const NEAREST := [["^(maj|M).*\\d|7M", "maj7"], ["^(maj|M)", ""], ["^(min|m|-)(7|9|11|13)", "m7"], ["^(min|m|-)", "m"], ["sus2", "sus2"],
	["sus", "sus4"], ["^dim", "dim"], ["^(aug|\\+)", "aug"], ["^6", "6"], ["^(7|9|11|13)", "7"], ["", ""]]


static func digits(s: String) -> Array:
	return Array(s.split("")).map(func(c): return int(c))


## 和弦名 → [根音, 音程集合]；认不出返回空。斜杠低音（C/E）忽略低音，尤克里里弹不出来
static func spell(name: String) -> Array:
	name = name.replace("♯", "#").replace("♭", "b").strip_edges()
	if "/" in name:
		name = name.get_slice("/", 0)
	if name.is_empty() or not ROOT.has(name[0]):
		return []
	var root: int = ROOT[name[0]]
	var rest := name.substr(1)
	while rest.begins_with("#") or rest.begins_with("b"):
		root += 1 if rest[0] == "#" else -1
		rest = rest.substr(1)
	rest = rest.replace("min", "m").replace("-", "m").replace("Maj", "maj")
	return [posmod(root, 12), KINDS[rest]] if KINDS.has(rest) else []


## 认识的和弦原样返回，太花的换成相近的（Cadd11 → C，Am9 → Am7），不是和弦返回空
static func simple(name: String) -> String:
	if spell(name).size():
		return name
	var m := RegEx.create_from_string("^([A-G][#b♯♭]?)((?:maj|min|dim|aug|sus[24]*|add[#b]?\\d+|no\\d|[#b♯♭+-]?(?:5|6|7|9|11|13)|[mM+(),])+)$").search(name.get_slice("/", 0))
	if m:
		for n in NEAREST:
			if RegEx.create_from_string(n[0]).search(m.get_string(2)):
				return m.get_string(1) + n[1]
	return ""


## 升 n 个半音
static func up(name: String, n: int) -> String:
	return ROOTS[posmod(spell(name)[0] + n, 12)] + name.get_slice("/", 0).substr(1).lstrip("#b♯♭")


## 有多难按：手指越多越难，一根手指压几根弦、按到高处更难。表里没有的都算难
static func hard(name: String) -> int:
	if not TABLE.has(name):
		return 8
	var down := digits(TABLE[name][1]).filter(func(f): return f > 0)
	return down.size() + (3 if down.any(func(f): return down.count(f) > 1) else 0) + maxi(0, digits(TABLE[name][0]).max() - 3)


## 几个音 → 和弦名，先拿最低音当根音试；凑不成和弦返回空
static func named(ps: Array) -> String:
	var has := {}
	for p in ps:
		has[p % 12] = true
	for r in [ps.min()] + range(12):
		for k in KINDS:
			if KINDS[k].size() == has.size() and KINDS[k].all(func(i): return has.has((r + i) % 12)):
				return ROOTS[r % 12] + k
	return ""


## 返回 {frets, fingers}；不认识的名字返回空字典
static func find(name: String) -> Dictionary:
	name = name.replace("♯", "#").replace("♭", "b").strip_edges()
	if TABLE.has(name):
		return {frets = digits(TABLE[name][0]), fingers = digits(TABLE[name][1])}
	var sp := spell(name)
	if sp.is_empty():
		return {}
	var want: Array = sp[1].map(func(i): return posmod(sp[0] + i, 12))
	for t in TABLE: # C# = Db 这类同音异名，直接用表里的
		var o := spell(t)
		if o[0] == sp[0] and o[1] == sp[1]:
			return find(t)
	# 表里没有的和弦：在前 7 品里找跨度不超过 4 格、最好按的一个
	var best := []
	var cost := 1e9
	for a in 8: for b in 8: for c in 8: for d in 8:
		var fr := [a, b, c, d]
		var got := {}
		var ok := true
		for i in 4:
			var pc: int = (OPEN[i] + fr[i]) % 12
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
	return {frets = best, fingers = assign(best)} if best.size() else {}


## 给没有现成指法的按法分配手指：从低品到高品依次用食指到小指，同品多根弦时食指横按
static func assign(fr: Array) -> Array:
	var out := [0, 0, 0, 0]
	var used := {}
	for f in fr:
		if f > 0:
			used[f] = used.get(f, 0) + 1
	if used.is_empty():
		return out
	var low: int = used.keys().min()
	var next := 1
	var many: int = fr.filter(func(f): return f > 0).size()
	for f in range(low, low + 4):
		for i in 4:
			if fr[i] == f:
				out[i] = mini(next, 4)
				if not (f == low and used[f] > 1 and (many == 4 or used[f] > 2)):
					next += 1
		if f == low and used[f] > 1 and next == 1:
			next = 2
	return out


static func pitches(frets: Array) -> Array:
	var out := []
	for i in 4:
		out.append(OPEN[i] + frets[i] if frets[i] >= 0 else -1)
	return out
