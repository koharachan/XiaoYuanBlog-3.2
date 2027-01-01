// 构建前为没有配图的文章生成 1200×630 分享卡片（og:image），输出到 public/og/<slug>.png。
// 字体首次运行时下载并缓存；下载失败就跳过，不影响构建（文章页会自动退回无图分享）。
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";

const root = process.cwd();
const postsDir = path.join(root, "src/content/posts");
const outDir = path.join(root, "public/og");
const cacheDir = path.join(root, "node_modules/.cache/og-font");
const FONT_URL = "https://github.com/notofonts/noto-cjk/raw/main/Sans/SubsetOTF/SC/NotoSansSC-Bold.otf";
const fontFile = path.join(cacheDir, "NotoSansSC-Bold.otf");

async function loadFont() {
	if (fs.existsSync(fontFile)) return fs.readFileSync(fontFile);
	try {
		const res = await fetch(FONT_URL);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const buf = Buffer.from(await res.arrayBuffer());
		fs.mkdirSync(cacheDir, { recursive: true });
		fs.writeFileSync(fontFile, buf);
		return buf;
	} catch (e) {
		console.warn(`[og] 字体下载失败，跳过分享卡片生成：${e.message}`);
		return null;
	}
}

function frontmatter(text) {
	const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
	const fm = {};
	if (!m) return fm;
	for (const line of m[1].split(/\r?\n/)) {
		const kv = /^(\w+):\s*(.*)$/.exec(line);
		if (!kv) continue;
		let v = kv[2].trim();
		if (/^".*"$/.test(v)) {
			try {
				v = JSON.parse(v);
			} catch {
				v = v.slice(1, -1);
			}
		} else if (/^'.*'$/.test(v)) v = v.slice(1, -1);
		fm[kv[1]] = v;
	}
	return fm;
}

const h = (type, style, children) => ({ type, props: { style, children } });

function card({ title, category, date }) {
	const size = title.length > 44 ? 50 : title.length > 28 ? 58 : 68;
	return h(
		"div",
		{
			width: "100%",
			height: "100%",
			display: "flex",
			padding: 28,
			background: "#ffd400",
		},
		[
			h(
				"div",
				{
					flex: 1,
					display: "flex",
					flexDirection: "column",
					justifyContent: "space-between",
					padding: "56px 64px",
					background: "#f5f3ee",
					border: "8px solid #0b0b0b",
					boxShadow: "14px 14px 0 0 #0b0b0b",
					color: "#0b0b0b",
				},
				[
					h("div", { display: "flex" }, [
						h(
							"div",
							{
								display: "flex",
								padding: "6px 18px",
								fontSize: 30,
								color: "#ffffff",
								background: "#d10a0a",
							},
							category || "小原blog",
						),
					]),
					h("div", { display: "flex", fontSize: size, lineHeight: 1.25, letterSpacing: -1 }, title),
					h(
						"div",
						{
							display: "flex",
							justifyContent: "space-between",
							borderTop: "6px solid #0b0b0b",
							paddingTop: 20,
							fontSize: 30,
						},
						[h("div", { display: "flex" }, "小原blog · 66882233.xyz"), h("div", { display: "flex" }, date)],
					),
				],
			),
		],
	);
}

const font = await loadFont();
if (font) {
	fs.mkdirSync(outDir, { recursive: true });
	let made = 0;
	for (const file of fs.readdirSync(postsDir)) {
		if (!/\.mdx?$/.test(file)) continue;
		const src = path.join(postsDir, file);
		const fm = frontmatter(fs.readFileSync(src, "utf8"));
		if (fm.draft === "true" || (fm.image && fm.image.trim())) continue;
		const slug = file.replace(/\.mdx?$/, "");
		const out = path.join(outDir, `${slug}.png`);
		if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) continue;
		const svg = await satori(
			card({ title: fm.title || slug, category: fm.category, date: String(fm.published || "").slice(0, 10) }),
			{ width: 1200, height: 630, fonts: [{ name: "Noto Sans SC", data: font, weight: 700, style: "normal" }] },
		);
		fs.writeFileSync(out, new Resvg(svg).render().asPng());
		made++;
	}
	console.log(`[og] 生成 ${made} 张分享卡片`);
}
