// Takes one screenshot of a running page, for the screenshots skill.
//
//   bun -i <this skill's folder>/shoot.ts <url> <file.png|file.jpg>
//     [--select <selector>]  crop to this element, with a margin around it
//     [--click <selector>]   click this first, such as to open a menu; repeatable
//     [--dark]               the dark color scheme
//     [--width <px>]         the viewport's width, 1280 unless given
//     [--full]               the whole page, not only the viewport
//
// Selectors are Playwright's: CSS, text=Save, or role=button[name="Save"].
// `bun -i` fetches Playwright, so the repository needn't have it. Inside a
// repository that has Playwright, the script gets that version.
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

// Only what this script uses: the package is fetched when it runs, so it has no
// types here.
type Box = { x: number; y: number; width: number; height: number };
type Locator = {
	click(): Promise<void>;
	waitFor(): Promise<void>;
	scrollIntoViewIfNeeded(): Promise<void>;
	boundingBox(): Promise<Box | null>;
};
type Page = {
	setDefaultTimeout(milliseconds: number): void;
	goto(url: string): Promise<{ status(): number } | null>;
	locator(selector: string): Locator;
	evaluate(script: string): Promise<unknown>;
	screenshot(options: object): Promise<unknown>;
};
type Playwright = {
	chromium: {
		launch(): Promise<{
			newPage(options: object): Promise<Page>;
			close(): Promise<void>;
		}>;
	};
};

const margin = 16;

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		select: { type: "string" },
		click: { type: "string", multiple: true, default: [] },
		dark: { type: "boolean", default: false },
		width: { type: "string", default: "1280" },
		full: { type: "boolean", default: false },
	},
});
const [url, file, ...extra] = positionals;
const width = Number(values.width);
if (!url || !file || extra.length || !(width > 0)) {
	console.error(
		"Usage: shoot.ts <url> <file> [--select S] [--click S]... [--dark] [--width PX] [--full]",
	);
	process.exit(1);
}

const specifier = "playwright@1.66.1";
const { chromium } = (await import(specifier)) as Playwright;
const browser = await chromium.launch();
try {
	const page = await browser.newPage({
		viewport: { width, height: 800 },
		deviceScaleFactor: 2,
		colorScheme: values.dark ? "dark" : "light",
		reducedMotion: "reduce",
	});
	page.setDefaultTimeout(10_000);
	const response = await page.goto(url);
	// Tabs and responsive layouts keep hidden copies of what's on screen.
	const shown = (selector: string) =>
		page.locator(`${selector} >> visible=true`);
	for (const selector of values.click) await shown(selector).click();
	const target = values.select ? shown(values.select) : null;
	await target?.waitFor();
	// An inner scroll area shows only what it's scrolled to, even in a shot of
	// the whole page.
	await target?.scrollIntoViewIfNeeded();
	// Images below the fold load only once they're near the viewport. Then the
	// page is brought to where the shot has it, for the crop to be measured:
	// at the top, with its animations over.
	const pageWidth = Number(
		await page.evaluate(`(async () => {
			for (const image of document.images) image.loading = "eager";
			await Promise.race([
				Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode().catch(() => {}))]),
				new Promise((_, fail) => setTimeout(() => fail(new Error("an image or font didn't load in 10 seconds")), 10_000)),
			]);
			for (const animation of document.getAnimations())
				if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) animation.finish();
			scrollTo({ top: 0, left: 0, behavior: "instant" });
			return document.documentElement.scrollWidth;
		})()`),
	);
	const box = await target?.boundingBox();
	if (target && !box) throw new Error(`${values.select} isn't visible`);
	const left = box ? Math.max(0, box.x - margin) : 0;
	const top = box ? Math.max(0, box.y - margin) : 0;
	await mkdir(dirname(file), { recursive: true });
	await page.screenshot({
		path: file,
		animations: "disabled",
		// A crop is cut from the whole page, so an element below the fold isn't
		// scrolled under a sticky header.
		fullPage: values.full || Boolean(box),
		...(box && {
			clip: {
				x: left,
				y: top,
				width:
					Math.min(Math.max(width, pageWidth), box.x + box.width + margin) -
					left,
				height: box.y + box.height + margin - top,
			},
		}),
	});
	const status = response?.status();
	console.log(
		`${file}: ${Math.ceil(Bun.file(file).size / 1024)} KB${status && status >= 400 ? `, but the page answered ${status}` : ""}`,
	);
} catch (error) {
	console.error(String(error));
	process.exitCode = 1;
} finally {
	await browser.close();
}
