// Read only data from the pinned upstream Swift file. The Default option's
// libghostty built-ins may resolve accents differently from the preview catalog.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const ios = fs.readFileSync(path.join(process.argv[2],
  "Sources/Heeler/Settings/TerminalThemeSettings.swift"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "../../assets/detail.js"), "utf8");
const definitions = js.slice(js.indexOf("const themes ="), js.indexOf("const fontFaces ="));
const { themes, theme } = vm.runInNewContext(definitions + "\n;({ themes, theme })", {});
const labels = new Map(Array.from(ios.slice(ios.indexOf("var title:"), ios.indexOf("var detail:"))
  .matchAll(/case \.(\w+): (?:String\(localized: )?"([^"]+)"/g), m=>[m[1],m[2]]));
const pairs = new Map(Array.from(ios.slice(ios.indexOf("func catalogName"), ios.indexOf("private struct ThemeCacheKey"))
  .matchAll(/case \.(\w+):\s*(?:isDark \? )?"([^"]+)"(?: : "([^"]+)")?/g), m=>[m[1],[m[2],m[3]||m[2]]]));
const catalog = new Map(Array.from(ios.matchAll(/PackedTerminalTheme\(\s*name: "([^"]+)",([^)]+)\)/g), m=>
  [m[1],Object.fromEntries(Array.from(m[2].matchAll(/(\w+): 0x([0-9a-f]{6})/g), x=>[x[1],"#"+x[2]]))]));
assert.equal(labels.size,30);
assert.deepEqual(Object.keys(themes),[...labels.values()]);
const fields = [...Array.from({length:16},(_,i)=>"p"+i),"bg","fg","cursor","cursorText","selBg","selFg"];
const unique = new Set();
for (const [key,label] of labels) {
  for (const light of [false,true]) {
    const expected = pairs.get(key)[+light];
    unique.add(expected);
    const colors = catalog.get(expected);
    assert.ok(colors,expected);
    assert.equal(Object.keys(colors).length,fields.length);
    assert.deepEqual(Object.values(theme(label,light)),fields.map(name=>colors[name]),label+" / "+expected);
  }
}
console.log("PASS", labels.size, "iOS theme options in order,", unique.size,
  "distinct catalog palettes,", labels.size*2*fields.length, "color comparisons including both slots");
