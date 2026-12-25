// 用 macOS 自带的文字识别读图片或 PDF，全程在本机。输出每个词的 [文字, 左, 上, 宽, 高]，单位是页宽
// osascript -l JavaScript ocr.js 谱子.png
ObjC.import('Vision')
ObjC.import('Quartz')
ObjC.import('AppKit')

function run(argv) {
	const url = $.NSURL.fileURLWithPath(argv[0])
	const pages = []
	if (/\.pdf$/i.test(argv[0])) {
		const doc = $.PDFDocument.alloc.initWithURL(url)
		for (let i = 0; i < (doc.isNil() ? 0 : Math.min(doc.pageCount, 6)); i++)
			pages.push($.CIImage.imageWithData(doc.pageAtIndex(i).thumbnailOfSizeForBox($.NSMakeSize(2400, 3400), 1).TIFFRepresentation))
	} else {
		const pic = $.CIImage.imageWithContentsOfURL(url)
		if (!pic.isNil()) {
			const turn = pic.properties.objectForKey('Orientation') // 手机照片要按拍摄方向转正
			pages.push(turn.isNil() ? pic : pic.imageByApplyingOrientation(turn.intValue))
		}
	}
	const out = []
	let top = 0
	for (let pic of pages) {
		if (pic.isNil()) continue
		const k = 2400 / pic.extent.size.width
		if (k > 1) pic = pic.imageByApplyingTransform($.CGAffineTransformMakeScale(k, k)) // 小图放大了才认得清
		const tall = pic.extent.size.height / pic.extent.size.width
		const req = $.VNRecognizeTextRequest.alloc.init
		req.recognitionLevel = 0 // 精确模式
		req.recognitionLanguages = $(['zh-Hans', 'en-US'])
		req.usesLanguageCorrection = false // 和弦名不是单词，纠错会改坏
		req.minimumTextHeight = 0.005
		$.VNImageRequestHandler.alloc.initWithCIImageOptions(pic, $({})).performRequestsError($([req]), null)
		const res = req.results
		for (let i = 0; i < (res.isNil() ? 0 : res.count); i++) {
			const best = res.objectAtIndex(i).topCandidates(1).objectAtIndex(0)
			for (const m of best.string.js.matchAll(/\S+/g)) {
				const box = best.boundingBoxForRangeError($.NSMakeRange(m.index, m[0].length), null)
				const b = (box.isNil() ? res.objectAtIndex(i) : box).boundingBox
				out.push([m[0], b.origin.x, top + (1 - b.origin.y - b.size.height) * tall, b.size.width, b.size.height * tall])
			}
		}
		top += tall
	}
	return JSON.stringify(out)
}
