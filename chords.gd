extends RefCounted
## 和弦的乐理：名字、组成音、升降调。具体怎么按在每件乐器自己的文件里。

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


## 「x02210」→ [-1, 0, 2, 2, 1, 0]
static func digits(s: String) -> Array:
	return Array(s.split("")).map(func(c): return -1 if c == "x" else int(c))


## 和弦名 → [根音, 音程集合]；认不出返回空。斜杠低音（C/E）忽略低音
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


## 给没有现成指法的按法分配手指：从低品到高品依次用食指到小指，同品多根弦时食指横按
static func assign(fr: Array) -> Array:
	var out := fr.map(func(_f): return 0)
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
		for i in fr.size():
			if fr[i] == f:
				out[i] = mini(next, 4)
				if not (f == low and used[f] > 1 and (many >= 4 or used[f] > 2)):
					next += 1
		if f == low and used[f] > 1 and next == 1:
			next = 2
	return out
