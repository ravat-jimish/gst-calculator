import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createCanvas, Path2D } from "@napi-rs/canvas";
import { brandLeaves } from "../lib/brand-mark.ts";
import { palette } from "../lib/palette.ts";

function drawBrandMark(context) {
  for (const [leaf, colour] of Object.entries({
    foundation: palette.ivory,
    growth: palette.brandLightJade,
    prosperity: palette.gold,
  })) {
    context.fillStyle = colour;
    context.fill(new Path2D(brandLeaves[leaf]));
  }
}

for (const [name, size, maskable] of [
  ["favicon-16.png", 16],
  ["favicon-32.png", 32],
  ["favicon.png", 96],
  ["apple-touch-icon.png", 180],
  ["app-icon-192.png", 192],
  ["app-icon-512.png", 512],
  ["app-icon-maskable.png", 512, true],
]) {
  const canvas = createCanvas(size, size);
  const context = canvas.getContext("2d");
  context.scale(size / 112, size / 112);
  context.fillStyle = palette.forest;
  context.beginPath();
  context.roundRect(0, 0, 112, 112, maskable ? 0 : 24);
  context.fill();
  context.translate(maskable ? 15.68 : 8.4, maskable ? 20.72 : 14.35);
  context.scale(maskable ? 0.72 : 0.85, maskable ? 0.72 : 0.85);
  drawBrandMark(context);
  await writeFile(
    new URL("../public/" + name, import.meta.url),
    canvas.toBuffer("image/png"),
  );
}

const launchDirectory = new URL("../public/launch/", import.meta.url);
await mkdir(launchDirectory, { recursive: true });
const launchSizes = JSON.parse(await readFile(new URL("../lib/apple-launch-sizes.json", import.meta.url), "utf8"));

for (const [width, height, ratio] of launchSizes) {
  for (const [imageWidth, imageHeight] of [[width * ratio, height * ratio], [height * ratio, width * ratio]]) {
    const canvas = createCanvas(imageWidth, imageHeight);
    const context = canvas.getContext("2d");
    context.fillStyle = palette.forest;
    context.fillRect(0, 0, imageWidth, imageHeight);

    const logoScale = (64 * ratio) / 112;
    context.translate(imageWidth / 2 - 56 * logoScale, imageHeight / 2 - 49 * logoScale);
    context.scale(logoScale, logoScale);
    drawBrandMark(context);
    await writeFile(new URL(`${imageWidth}x${imageHeight}.png`, launchDirectory), canvas.toBuffer("image/png"));
  }
}
