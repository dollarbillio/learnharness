// Poker plugin build: plain JS already, so the build is a validated copy to dist/.
import * as fs from "node:fs";
import * as path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
if (fs.existsSync(dist)) {
  if (fs.lstatSync(dist).isSymbolicLink()) throw new Error("Refusing symlinked dist/");
  fs.rmSync(dist, { recursive: true, force: true });
}
fs.mkdirSync(dist);
for (const file of ["manifest.json", "main.js", "backend.cjs", "styles.css"]) {
  fs.copyFileSync(path.join(root, file), path.join(dist, file));
}
console.log("poker dist staged:", fs.readdirSync(dist).join(", "));
