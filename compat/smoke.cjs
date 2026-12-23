const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const paths = readFileSync("/compat-manifests", "utf8").trim();
assert(paths, "Missing canvas wrapper");
for (const manifest of paths.split("\n")) {
  assert.equal(require(manifest).version, "0.1.83");
  const local = createRequire(manifest);
  const binary = local.resolve("@napi-rs/canvas-linux-x64-musl");
  const { createCanvas } = local("./");
  assert(require.cache[binary], "Wrapper did not load musl binding");
  const canvas = createCanvas(256, 128);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#2266ee";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "white";
  ctx.fillText("Documenso", 30, 60);
  assert.deepEqual([...ctx.getImageData(4, 4, 1, 1).data], [34, 102, 238, 255]);
  const png = canvas.toBuffer("image/png");
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 256);
  console.log("PASS", process.version, binary, png.length);
}
