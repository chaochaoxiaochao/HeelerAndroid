"use strict";
let terminal,
  fit,
  watch,
  tid = "",
  poller,
  mode = "",
  ctrl = false,
  more = false,
  scrollTop = 0;
const drafts = new Map();
const draftSelections = new Map();
function rememberDraftSelection(p) {
  const editor = $("#draft");
  if (!editor?.value || !p) return;
  const id = targetID(p);
  if (drafts.get(id) === editor.value)
    draftSelections.set(id, [editor.selectionStart, editor.selectionEnd, editor.selectionDirection]);
}
/*
Palette data from https://github.com/mbadolato/iTerm2-Color-Schemes
fc1d21af4bdca222fcff1ec7f0e65c97094edd4e
MIT License

Copyright (c) 2011 to Present Mark Badolato

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

This license covers the iTerm-Color-Schemes repository collection of themes. 

The copyright/license for each individual theme belongs to the author of that theme.
*/
const themes = {
  Default: [
    "#151515 #ac4142 #7e8e50 #e5b567 #6c99bb #9f4e85 #7dd6cf #d0d0d0 #505050 #ac4142 #7e8e50 #e5b567 #6c99bb #9f4e85 #7dd6cf #f5f5f5 #212121 #d0d0d0 #d0d0d0 #151515 #303030 #d0d0d0",
    "#000000 #aa3731 #448c27 #cb9000 #325cc0 #7a3e9d #0083b2 #b7b7b7 #777777 #f05050 #60cb00 #f2af50 #007acc #e64ce6 #00aacb #f7f7f7 #f7f7f7 #000000 #007acc #bfdbfe #bfdbfe #000000",
  ],
  Vesper: [
    "#101010 #f5a191 #90b99f #e6b99d #aca1cf #e29eca #ea83a5 #a0a0a0 #7e7e7e #ff8080 #99ffe4 #ffc799 #b9aeda #ecaad6 #f591b2 #ffffff #101010 #ffffff #acb1ab #ffffff #988049 #b9beb8",
  ],
  "Apple System Colors": [
    "#1a1a1a #cc372e #26a439 #cdac08 #0869cb #9647bf #479ec2 #98989d #464646 #ff453a #32d74b #ffd60a #0a84ff #bf5af2 #76d6ff #ffffff #1e1e1e #ffffff #98989d #ffffff #3f638b #ffffff",
    "#1a1a1a #cc372e #26a439 #cdac08 #0869cb #9647bf #479ec2 #98989d #464646 #ff453a #32d74b #e5bc00 #0a84ff #bf5af2 #69c9f2 #ffffff #feffff #000000 #98989d #ffffff #abd8ff #000000",
  ],
  Dracula: [
    "#21222c #ff5555 #50fa7b #f1fa8c #bd93f9 #ff79c6 #8be9fd #f8f8f2 #6272a4 #ff6e6e #69ff94 #ffffa5 #d6acff #ff92df #a4ffff #ffffff #282a36 #f8f8f2 #f8f8f2 #282a36 #44475a #ffffff",
  ],
  Solarized: [
    "#073642 #dc322f #859900 #b58900 #268bd2 #d33682 #2aa198 #eee8d5 #335e69 #cb4b16 #586e75 #657b83 #839496 #6c71c4 #93a1a1 #fdf6e3 #002b36 #839496 #839496 #073642 #073642 #93a1a1",
    "#073642 #dc322f #859900 #b58900 #268bd2 #d33682 #2aa198 #bbb5a2 #002b36 #cb4b16 #586e75 #657b83 #839496 #6c71c4 #93a1a1 #fdf6e3 #fdf6e3 #657b83 #657b83 #eee8d5 #eee8d5 #586e75",
  ],
  Catppuccin: [
    "#45475a #f38ba8 #a6e3a1 #f9e2af #89b4fa #f5c2e7 #94e2d5 #a6adc8 #585b70 #f37799 #89d88b #ebd391 #74a8fc #f2aede #6bd7ca #bac2de #1e1e2e #cdd6f4 #f5e0dc #1e1e2e #585b70 #cdd6f4",
    "#5c5f77 #d20f39 #40a02b #df8e1d #1e66f5 #ea76cb #179299 #acb0be #6c6f85 #de293e #49af3d #eea02d #456eff #fe85d8 #2d9fa8 #bcc0cc #eff1f5 #4c4f69 #dc8a78 #eff1f5 #acb0be #4c4f69",
  ],
  "Tokyo Night": [
    "#15161e #f7768e #9ece6a #e0af68 #7aa2f7 #bb9af7 #7dcfff #a9b1d6 #414868 #f7768e #9ece6a #e0af68 #7aa2f7 #bb9af7 #7dcfff #c0caf5 #1a1b26 #c0caf5 #c0caf5 #1a1b26 #283457 #c0caf5",
    "#e9e9ed #f52a65 #587539 #8c6c3e #2e7de9 #9854f1 #007197 #6172b0 #a1a6c5 #f52a65 #587539 #8c6c3e #2e7de9 #9854f1 #007197 #3760bf #e1e2e7 #3760bf #3760bf #e1e2e7 #99a7df #3760bf",
  ],
  Gruvbox: [
    "#282828 #cc241d #98971a #d79921 #458588 #b16286 #689d6a #a89984 #928374 #fb4934 #b8bb26 #fabd2f #83a598 #d3869b #8ec07c #ebdbb2 #282828 #ebdbb2 #ebdbb2 #282828 #665c54 #ebdbb2",
    "#fbf1c7 #cc241d #98971a #d79921 #458588 #b16286 #689d6a #7c6f64 #928374 #9d0006 #79740e #b57614 #076678 #8f3f71 #427b58 #3c3836 #fbf1c7 #3c3836 #3c3836 #fbf1c7 #3c3836 #fbf1c7",
  ],
  Nord: [
    "#3b4252 #bf616a #a3be8c #ebcb8b #81a1c1 #b48ead #88c0d0 #e5e9f0 #596377 #bf616a #a3be8c #ebcb8b #81a1c1 #b48ead #8fbcbb #eceff4 #2e3440 #d8dee9 #eceff4 #282828 #eceff4 #4c566a",
    "#3b4252 #bf616a #96b17f #c5a565 #81a1c1 #b48ead #7bb3c3 #a5abb6 #4c566a #bf616a #96b17f #c5a565 #81a1c1 #b48ead #82afae #eceff4 #e5e9f0 #414858 #7bb3c3 #3b4252 #d8dee9 #4c556a",
  ],
  "Monokai Pro": [
    "#2d2a2e #ff6188 #a9dc76 #ffd866 #fc9867 #ab9df2 #78dce8 #fcfcfa #727072 #ff6188 #a9dc76 #ffd866 #fc9867 #ab9df2 #78dce8 #fcfcfa #2d2a2e #fcfcfa #c1c0c0 #8e8d8d #5b595c #fcfcfa",
    "#faf4f2 #e14775 #269d69 #cc7a0a #e16032 #7058be #1c8ca8 #29242a #a59fa0 #e14775 #269d69 #cc7a0a #e16032 #7058be #1c8ca8 #29242a #faf4f2 #29242a #706b6e #a39ea1 #bfb9ba #29242a",
  ],
  "Rosé Pine": [
    "#26233a #eb6f92 #31748f #f6c177 #9ccfd8 #c4a7e7 #ebbcba #e0def4 #6e6a86 #eb6f92 #31748f #f6c177 #9ccfd8 #c4a7e7 #ebbcba #e0def4 #191724 #e0def4 #e0def4 #191724 #403d52 #e0def4",
    "#f2e9e1 #b4637a #286983 #ea9d34 #56949f #907aa9 #d7827e #575279 #9893a5 #b4637a #286983 #ea9d34 #56949f #907aa9 #d7827e #575279 #faf4ed #575279 #575279 #faf4ed #dfdad9 #575279",
  ],
  Ayu: [
    "#11151c #ea6c73 #7fd962 #f9af4f #53bdfa #cda1fa #90e1c6 #c7c7c7 #686868 #f07178 #aad94c #ffb454 #59c2ff #d2a6ff #95e6cb #ffffff #0b0e14 #bfbdb6 #e6b450 #0b0e14 #409fff #0b0e14",
    "#000000 #ea6c6d #6cbf43 #eca944 #3199e1 #9e75c7 #46ba94 #bababa #686868 #f07171 #86b300 #f2ae49 #399ee6 #a37acc #4cbf99 #d1d1d1 #f8f9fa #5c6166 #ffaa33 #f8f9fa #035bd6 #f8f9fa",
  ],
  "One Half": [
    "#282c34 #e06c75 #98c379 #e5c07b #61afef #c678dd #56b6c2 #dcdfe4 #5d677a #e06c75 #98c379 #e5c07b #61afef #c678dd #56b6c2 #dcdfe4 #282c34 #dcdfe4 #a3b3cc #e9ecf1 #474e5d #dcdfe4",
    "#383a42 #e45649 #50a14f #c18401 #0184bc #a626a4 #0997b3 #bababa #4f525e #e06c75 #98c379 #d8b36e #61afef #c678dd #56b6c2 #ffffff #fafafa #383a42 #a5b4e5 #383a42 #bfceff #383a42",
  ],
  Kanagawa: [
    "#090618 #c34043 #76946a #c0a36e #7e9cd8 #957fb8 #6a9589 #c8c093 #727169 #e82424 #98bb6c #e6c384 #7fb4ca #938aa9 #7aa89f #dcd7ba #1f1f28 #dcd7ba #dcd7ba #1f1f28 #dcd7ba #1f1f28",
    "#1f1f28 #c84053 #6f894e #77713f #4d699b #b35b79 #597b75 #545464 #8a8980 #d7474b #6e915f #836f4a #6693bf #624c83 #5e857a #43436c #f2ecbc #545464 #43436c #f2ecbc #545464 #f2ecbc",
  ],
  Everforest: [
    "#7a8478 #e67e80 #a7c080 #dbbc7f #7fbbb3 #d699b6 #83c092 #f2efdf #a6b0a0 #f85552 #8da101 #dfa000 #3a94c5 #df69ba #35a77c #fffbef #1e2326 #d3c6aa #e69875 #4c3743 #4c3743 #d3c6aa",
    "#7a8478 #e67e80 #9ab373 #c1a266 #7fbbb3 #d699b6 #83c092 #b2af9f #a6b0a0 #f85552 #8da101 #dfa000 #3a94c5 #df69ba #35a77c #fffbef #efebd4 #5c6a72 #f57d26 #eaedc8 #eaedc8 #5c6a72",
  ],
  GitHub: [
    "#484f58 #ff7b72 #3fb950 #d29922 #58a6ff #bc8cff #39c5cf #b1bac4 #6e7681 #ffa198 #56d364 #e3b341 #79c0ff #d2a8ff #56d4dd #ffffff #0d1117 #e6edf3 #2f81f7 #6fc1ff #e6edf3 #0d1117",
    "#24292f #cf222e #116329 #4d2d00 #0969da #8250df #1b7c83 #6e7781 #57606a #a40e26 #1a7f37 #633c01 #218bff #a475f9 #3192aa #8c959f #ffffff #1f2328 #0969da #3c9cff #1f2328 #ffffff",
  ],
  "Night Owl": [
    "#011627 #ef5350 #22da6e #addb67 #82aaff #c792ea #21c7a8 #ffffff #575656 #ef5350 #22da6e #ffeb95 #82aaff #c792ea #7fdbca #ffffff #011627 #d6deeb #7e57c2 #ffffff #5f7e97 #dfe5ee",
    "#011627 #d3423e #2aa298 #daaa01 #4876d6 #403f53 #08916a #7a8181 #7a8181 #f76e6e #49d0c5 #dac26b #5ca7e4 #697098 #00c990 #989fb1 #ffffff #403f53 #403f53 #fbfbfb #f2f2f2 #403f53",
  ],
  Iceberg: [
    "#1e2132 #e27878 #b4be82 #e2a478 #84a0c6 #a093c7 #89b8c2 #c6c8d1 #6b7089 #e98989 #c0ca8e #e9b189 #91acd1 #ada0d3 #95c4ce #d2d4de #161821 #c6c8d1 #c6c8d1 #161821 #c6c8d1 #161821",
    "#dcdfe7 #cc517a #668e3d #c57339 #2d539e #7759b4 #3f83a6 #33374c #8389a3 #cc3768 #598030 #b6662d #22478e #6845ad #327698 #262a3f #e8e9ec #33374c #33374c #e8e9ec #33374c #e8e9ec",
  ],
  Flexoki: [
    "#100f0f #d14d41 #879a39 #d0a215 #4385be #ce5d97 #3aa99f #878580 #575653 #af3029 #66800b #ad8301 #205ea6 #a02f6f #24837b #cecdc3 #100f0f #cecdc3 #cecdc3 #100f0f #403e3c #cecdc3",
    "#100f0f #af3029 #66800b #ad8301 #205ea6 #a02f6f #24837b #6f6e69 #b7b5ac #d14d41 #879a39 #d0a215 #4385be #ce5d97 #3aa99f #cecdc3 #fffcf0 #100f0f #100f0f #fffcf0 #cecdc3 #100f0f",
  ],
  Selenized: [
    "#184956 #fa5750 #75b938 #dbb32d #4695f7 #f275be #41c7b9 #adbcbc #72898f #ff665c #84c747 #ebc13d #58a3ff #ff84cd #53d6c7 #cad8d9 #103c48 #adbcbc #adbcbc #103c48 #184956 #53d6c7",
    "#ece3cc #d2212d #489100 #ad8900 #0072d4 #ca4898 #009c8f #53676d #909995 #cc1729 #428b00 #a78300 #006dce #c44392 #00978a #3a4d53 #fbf3db #53676d #53676d #fbf3db #ece3cc #00978a",
  ],
  Modus: [
    "#000000 #ff5f59 #44bc44 #d0bc00 #2fafff #feacd0 #00d3d0 #a6a6a6 #595959 #ff7f9f #00c06f #fec43f #79a8ff #b6a0ff #6ae4b9 #ffffff #000000 #ffffff #ffffff #000000 #5a5a5a #ffffff",
    "#000000 #a60000 #006800 #6f5500 #0031a9 #721045 #005e8b #a6a6a6 #595959 #972500 #00663f #884900 #3548cf #531ab6 #005f5f #595959 #ffffff #000000 #000000 #ffffff #bdbdbd #000000",
  ],
  Tomorrow: [
    "#000000 #cc6666 #b5bd68 #f0c674 #81a2be #b294bb #8abeb7 #ffffff #4c4c4c #cc6666 #b5bd68 #f0c674 #81a2be #b294bb #8abeb7 #ffffff #1d1f21 #c5c8c6 #c5c8c6 #1d1f21 #373b41 #c5c8c6",
    "#000000 #c82829 #718c00 #eab700 #4271ae #8959a8 #3e999f #bfbfbf #000000 #c82829 #718c00 #eab700 #4271ae #8959a8 #3e999f #ffffff #ffffff #4d4d4c #4d4d4c #ffffff #d6d6d6 #4d4d4c",
  ],
  Melange: [
    "#34302c #bd8183 #78997a #e49b5d #7f91b2 #b380b0 #7b9695 #c1a78e #867462 #d47766 #85b695 #ebc06d #a3a9ce #cf9bc2 #89b3b6 #ece1d7 #292522 #ece1d7 #ece1d7 #292522 #ece1d7 #403a36",
    "#e9e1db #c77b8b #6e9b72 #bc5c00 #7892bd #be79bb #739797 #7d6658 #a98a78 #bf0021 #3a684a #a06d00 #465aa4 #904180 #3d6568 #54433a #f1f1f1 #54433a #54433a #f1f1f1 #54433a #d9d3ce",
  ],
  Zenbones: [
    "#1c1917 #de6e7c #819b69 #b77e64 #6099c0 #b279a7 #66a5ad #b4bdc3 #4d4540 #e8838f #8bae68 #d68c67 #61abda #cf86c1 #65b8c1 #888f94 #1c1917 #b4bdc3 #c4cacf #1c1917 #3d4042 #b4bdc3",
    "#f0edec #a8334c #4f6c31 #944927 #286486 #88507d #3b8992 #2c363c #b5a7a0 #94253e #3f5a22 #803d1c #1d5573 #7b3b70 #2b747c #4f5e68 #f0edec #2c363c #2c363c #f0edec #cbd9e3 #2c363c",
  ],
  "One Dark": [
    "#21252b #e06c75 #98c379 #e5c07b #61afef #c678dd #56b6c2 #abb2bf #767676 #e06c75 #98c379 #e5c07b #61afef #c678dd #56b6c2 #abb2bf #21252b #abb2bf #abb2bf #21252b #323844 #abb2bf",
  ],
  Snazzy: [
    "#000000 #fc4346 #50fb7c #f0fb8c #49baff #fc4cb4 #8be9fe #ededec #555555 #fc4346 #50fb7c #f0fb8c #49baff #fc4cb4 #8be9fe #ededec #1e1f29 #ebece6 #e4e4e4 #a9a9a9 #81aec6 #000000",
  ],
  "Oceanic Next": [
    "#162c35 #ec5f67 #99c794 #fac863 #6699cc #c594c5 #5fb3b3 #ffffff #65737e #ec5f67 #99c794 #fac863 #6699cc #c594c5 #5fb3b3 #ffffff #162c35 #c0c5ce #c0c5ce #1b2b34 #4f5b66 #c0c5ce",
  ],
  Poimandres: [
    "#1a1e28 #d0679d #5de4c7 #fffac2 #89ddff #fcc5e9 #add7ff #ffffff #a6accd #d0679d #5de4c7 #fffac2 #add7ff #fae4fc #89ddff #ffffff #1a1e28 #a6accd #ffffff #1a1e29 #a6accd #ffffff",
  ],
  Horizon: [
    "#000000 #e95678 #29d398 #fab795 #26bbd9 #ee64ac #59e1e3 #e5e5e5 #666666 #ec6a88 #3fdaa4 #fbc3a7 #3fc4de #f075b5 #6be4e6 #e5e5e5 #1c1e26 #d5d8da #6c6f93 #9fa2c6 #6c6f93 #1c1e26",
  ],
  Zenburn: [
    "#4d4d4d #7d5d5d #60b48a #f0dfaf #5d6d7d #dc8cc3 #8cd0d3 #dcdccc #709080 #dca3a3 #c3bf9f #e0cf9f #94bff3 #ec93d3 #93e0e3 #ffffff #3f3f3f #dcdccc #73635a #000000 #21322f #c2d87a",
  ],
};
const colorNames =
  "black red green yellow blue magenta cyan white brightBlack brightRed brightGreen brightYellow brightBlue brightMagenta brightCyan brightWhite background foreground cursor cursorAccent selectionBackground selectionForeground".split(
    " ",
  );
function appearanceTheme(light) {
  const saved = localStorage[light ? "lightPalette" : "darkPalette"];
  return Object.prototype.hasOwnProperty.call(themes, saved) ? saved : light ? "Default" : "Vesper";
}
const themeName = () => appearanceTheme(localStorage.themeLight === "1");
function theme(name = themeName(), light = localStorage.themeLight === "1") {
  const palette = (themes[name][+light] || themes[name][0]).split(" ");
  return Object.fromEntries(colorNames.map((key, i) => [key, palette[i]]));
}
const fontFaces = ["JetBrains Mono", "IBM Plex Mono", "monospace"];
const face = () => (fontFaces.includes(localStorage.face) ? localStorage.face : fontFaces[0]);
const terminalPointSize = (value = localStorage.size) => Math.round(Math.max(4, Math.min(32, +value || 8)));
const loadedFaces = new Set();
function preloadFace(family = face()) {
  if (family === "monospace" || loadedFaces.has(family) || !document.fonts?.load) return Promise.resolve();
  const size = terminalPixels(terminalPointSize());
  return Promise.all([400, 700].map((weight) => document.fonts.load(weight + " " + size + 'px "' + family + '"')))
    .then(() => { loadedFaces.add(family); })
    .catch(() => {});
}
setTimeout(() => preloadFace(), 0);
function setFace(t) {
  const family = face();
  if (family === "monospace") {
    t.options.fontFamily = "monospace";
    return Promise.resolve();
  }
  if (loadedFaces.has(family)) {
    t.options.fontFamily = '"' + family + '", monospace';
    return Promise.resolve();
  }
  t.options.fontFamily = family + ", monospace";
  const size = t.options.fontSize;
  return Promise.all([400, 700].map((weight) => document.fonts.load(weight + " " + size + 'px "' + family + '"')))
    .then(() => {
      loadedFaces.add(family);
      if (t !== terminal || face() !== family) return;
      t.options.fontFamily = '"' + family + '", monospace';
      fit.fit();
      t.refresh(0, t.rows - 1);
    })
    .catch(() => toast("终端字体加载失败"));
}
function appearance() {
  const names = Object.keys(themes);
  const modes = { auto: "auto", 0: "dark", 1: "light" };
  const edits = new Map();
  let light;
  sheet(
    "终端外观",
    '<div id="theme-preview"></div>' +
      '<label class="field">配色<select id="theme">' +
      names
        .map((n) => '<option value="' + esc(n) + '">' + esc(n === "Default" ? "默认" : n) + "</option>")
        .join("") +
      "</select></label>" +
      '<label class="field">外观<select id="theme-light"><option value="auto">系统</option>' +
      '<option value="1">浅色</option><option value="0">深色</option></select></label>' +
      '<label class="field">字体<select id="fontFace">' +
      fontFaces
        .map(
          (f) =>
            "<option " +
            (face() === f ? "selected" : "") +
            ' value="' +
            f +
            '">' +
            (f === "monospace" ? "系统等宽字体" : f) +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      field("字号（4–32）", "size", terminalPointSize(), "number") +
      btn(
        "完成",
        () => {
          localStorage.face = $("#fontFace").value;
          for (const [slot, value] of edits)
            localStorage[slot ? "lightPalette" : "darkPalette"] = value;
          localStorage.colorMode = modes[$("#theme-light").value];
          localStorage.size = terminalPointSize($("#size").value);
          updateColorMode();
          clearTermPool();
          if (terminal) {
            terminal.options.fontSize = terminalPixels(+localStorage.size);
            setFace(terminal);
            fit.fit();
          }
          dismiss();
        },
        "primary",
      ),
  );
  const preview = () => {
    $("#theme-preview").style.setProperty("--previewFont", $("#fontFace").value);
    const name = $("#theme").value;
    const t = theme(name, light);

    $("#theme-preview").innerHTML =
      '<div class="sample" style="background:' +
      t.background +
      ";color:" +
      t.foreground +
      ";font-size:" +
      terminalPointSize($("#size").value) +
      'pt"><span style="color:' +
      t.green +
      '">❯ </span>git status<br>On branch <span style="color:' +
      t.blue +
      '">main</span><br>' +
      colorNames
        .slice(0, 16)
        .map((key) => '<i style="background:' + t[key] + '"></i>')
        .join("") +
      "</div>";
  };
  $("#theme-light").value = Object.keys(modes).find((key) => modes[key] === colorMode());
  $("#theme-light").oninput = () => {
    light = lightSlot(modes[$("#theme-light").value]);
    $("#theme").value = edits.get(light) || appearanceTheme(light);
    preview();
  };
  $("#theme").oninput = () => {
    edits.set(light, $("#theme").value);
    preview();
  };
  $("#size").oninput = $("#fontFace").oninput = preview;
  $("#theme-light").oninput();
}
function applyTheme() {
  const t = theme();
  main.style.setProperty("--surface", t.background);
  main.style.setProperty("--terminal-ink", t.foreground);
  syncSystemBars();
}
function snippets(insert) {
  let list = JSON.parse(localStorage.snips || "[]");
  function save() {
    localStorage.snips = JSON.stringify(list);
    snippets(insert);
  }
  sheet(
    "常用片段",
    card(
      list
        .map(
          (v, i) =>
            '<div class="cell">' +
            btn(
              '<span class="clip">' + esc(v) + "</span>",
              () => {
                if (insert) {
                  dismiss();
                  append(v);
                } else $("#snippet").value = v;
              },
              "grow",
            ) +
            ib(
              "trash-2",
              () => {
                list.splice(i, 1);
                save();
              },
              "删除",
              "red",
            ) +
            "</div>",
        )
        .join(""),
    ) +
      '<label class="field">新片段<textarea rows="3" id="snippet"></textarea></label>' +
      btn(
        "添加",
        () => {
          let s = $("#snippet").value.trim();
          if (s) {
            list.push(s);
            save();
          }
        },
        "primary",
      ),
  );
}
// Warm LRU terminal pool, visible ANSI previews, and Chat transcript cache
// (matching iOS AgentTerminalCache + ChatTranscriptCache) so tapping or
// switching sessions displays content immediately instead of a 1-3s blank screen.
const TERM_POOL_MAX = 4;
const TERM_POOL_TTL = 180000;
const PANE_PREVIEW_MAX = 24;
const CHAT_CACHE_MAX = 16;
const termPool = new Map();
const panePreviewCache = new Map();
const chatCache = new Map();
const recentSelfClose = new Map();
const OWN_ATTACH_KEY = "heeler.ownAttaches";
const OWN_ATTACH_TTL = 25 * 60 * 1000;
let termPoolHost = null;
let termPoolTimer = 0;
let bgDetachedPane = null;

function readOwnAttaches() {
  try {
    const raw = localStorage.getItem(OWN_ATTACH_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object") return {};
    const now = Date.now(), out = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.at === "number" && now - v.at < OWN_ATTACH_TTL) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}
function writeOwnAttaches(map) {
  try {
    if (Object.keys(map).length) localStorage.setItem(OWN_ATTACH_KEY, JSON.stringify(map));
    else localStorage.removeItem(OWN_ATTACH_KEY);
  } catch {}
}
// Any attach record still present on cold startup belonged to a WebView killed
// before stopDetail() could send a clean close; herdr may keep its dead TCP
// client lingering for ~15-20 minutes.
(function markUncleanPreviousAttaches() {
  const map = readOwnAttaches();
  let changed = false;
  for (const v of Object.values(map)) {
    if (!v.dropped) {
      v.dropped = true;
      changed = true;
    }
  }
  if (changed) writeOwnAttaches(map);
})();
function ownAttachKey(hostId, identity) {
  return hostId && identity ? hostId + "\0" + identity : "";
}
function recordOwnAttach(p) {
  if (demo || p?.backend !== "herdr" || !p.host?.id) return;
  const k = ownAttachKey(p.host.id, targetID(p));
  if (!k) return;
  const map = readOwnAttaches();
  map[k] = { at: Date.now(), dropped: false };
  writeOwnAttaches(map);
}
function clearOwnAttach(hostId, identity, force = false) {
  const k = ownAttachKey(hostId, identity);
  if (!k) return;
  const map = readOwnAttaches();
  if (!(k in map)) return;
  if (!force && map[k]?.dropped) return;
  delete map[k];
  writeOwnAttaches(map);
}
function markHostAttachesDropped(hostId) {
  if (!hostId) return;
  const prefix = hostId + "\0";
  const map = readOwnAttaches();
  let changed = false;
  for (const [k, v] of Object.entries(map)) {
    if (k.startsWith(prefix) && !v.dropped) {
      v.dropped = true;
      changed = true;
    }
  }
  if (changed) writeOwnAttaches(map);
}
function consumeOwnDroppedAttach(p) {
  if (demo || p?.backend !== "herdr" || !p.host?.id) return false;
  const k = ownAttachKey(p.host.id, targetID(p));
  if (!k) return false;
  const map = readOwnAttaches();
  const entry = map[k];
  if (!entry?.dropped) return false;
  delete map[k];
  writeOwnAttaches(map);
  return true;
}

function termPoolKey(p) {
  return p && p.host ? p.host.id + "\0" + targetID(p) + "\0" + (p.backend || "") : "";
}
function previewCacheKey(hostId, paneId) {
  return hostId + "\0" + paneId;
}
function ensureTermPoolHost() {
  if (termPoolHost?.isConnected) return termPoolHost;
  termPoolHost = document.createElement("div");
  termPoolHost.id = "termPool";
  termPoolHost.setAttribute("aria-hidden", "true");
  // display:none removes parked xterm DOM subtrees completely from Blink's
  // layout, paint and compositor layer trees until re-mounted.
  termPoolHost.style.display = "none";
  document.body.append(termPoolHost);
  return termPoolHost;
}
function flushTermWriteQueue(term) {
  if (!term) return;
  if (term._writeRaf) {
    cancelAnimationFrame(term._writeRaf);
    term._writeRaf = 0;
  }
  const q = term._writeQueue;
  term._writeQueue = null;
  if (!q?.length) return;
  let bytes;
  if (q.length === 1) {
    bytes = q[0];
  } else {
    let total = 0;
    for (const c of q) total += c.length;
    bytes = new Uint8Array(total);
    let off = 0;
    for (const c of q) {
      bytes.set(c, off);
      off += c.length;
    }
  }
  term.write(bytes);
}
function disposeScreenListeners(term) {
  if (term?.previewHoldTimer) {
    clearTimeout(term.previewHoldTimer);
    term.previewHoldTimer = 0;
  }
  if (term?._writeRaf) {
    cancelAnimationFrame(term._writeRaf);
    term._writeRaf = 0;
  }
  if (term?._writeQueue?.length) flushTermWriteQueue(term);
  if (!term?._screenDisposables) return;
  for (const d of term._screenDisposables) {
    try { d.dispose(); } catch (_) {}
  }
  term._screenDisposables = [];
}
function recordSelfClose(identity, backend) {
  if (backend === "herdr" && identity) recentSelfClose.set(identity, Date.now());
}
function consumeRecentSelfClose(identity) {
  const at = recentSelfClose.get(identity);
  if (!at) return false;
  recentSelfClose.delete(identity);
  return Date.now() - at < 6000;
}
function visibleCellWidth(str) {
  const plain = str.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "");
  let w = 0;
  for (const ch of plain) {
    w += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 2 : 1;
  }
  return w;
}
function formatPreviewForCols(text, cols, rows) {
  if (!text || !cols) return "";
  const rawLines = text.replace(/\r\n/g, "\n").split("\n");
  const ruleRe = /([─━═-])\1{9,}/g;
  const cleaned = rawLines.map((raw) => {
    // Strip trailing space padding emitted by wide desktop panes (e.g. 160 cols).
    let line = raw.replace(/[ \t]+((?:\x1b\[[0-9;]*m)*)$/, "$1");
    // Clamp horizontal box-drawing dividers so input borders never wrap into 3+ broken lines.
    line = line.replace(ruleRe, (m, ch) => (m.length > cols ? ch.repeat(cols) : m));
    // Collapse wide desktop right-alignment space gaps between status columns.
    if (visibleCellWidth(line) > cols) {
      line = line.replace(/ {4,}/g, "  ");
    }
    // For lines with box-drawing vertical borders still wider than phone width,
    // clip cleanly with DECAWM off instead of shattering ASCII tables across lines.
    if (visibleCellWidth(line) > cols && /[│┃├┤┬┴┼┌┐└┘]/.test(line)) {
      return "\x1b[?7l" + line + "\x1b[?7h";
    }
    return line;
  });
  while (cleaned.length && !cleaned[cleaned.length - 1].replace(/\x1b\[[0-9;]*m/g, "").trim()) cleaned.pop();
  // Estimate wrapped row count from the bottom so the latest prompt/output stays in view.
  const keep = [];
  let usedRows = 0;
  const maxRows = Math.max(1, rows || 40);
  for (let i = cleaned.length - 1; i >= 0; i--) {
    const line = cleaned[i];
    const clipped = line.startsWith("\x1b[?7l");
    const w = clipped ? cols : Math.max(1, visibleCellWidth(line));
    const need = Math.max(1, Math.ceil(w / cols));
    if (usedRows + need > maxRows && keep.length) break;
    keep.push(line);
    usedRows += need;
  }
  keep.reverse();
  return keep.join("\r\n");
}
function dropPooledEntry(entry, closeRemote = true, hostLost = false) {
  if (!entry) return;
  termPool.delete(entry.key);
  if (closeRemote && entry.tid && window.Android) {
    recordSelfClose(entry.identity, entry.backend);
    if (!hostLost) clearOwnAttach(entry.hostId, entry.identity);
    call("close", { tid: entry.tid }).catch(() => {});
  }
  if (entry.tid && entry.backend === "tmux") forgetTmux(entry.tid);
  disposeScreenListeners(entry.term);
  try { entry.term.dispose(); } catch (_) {}
  entry.wrapper?.remove();
}
function clearTermPool(predicate = null, hostLost = false) {
  for (const entry of [...termPool.values()]) {
    if (!predicate || predicate(entry)) dropPooledEntry(entry, true, hostLost);
  }
  if (!termPool.size && termPoolTimer) {
    clearInterval(termPoolTimer);
    termPoolTimer = 0;
  }
}
function reconcileTermPool(h) {
  if (!h) return;
  const liveIds = new Set((h.items || []).map((p) => targetID(p)));
  clearTermPool((entry) => entry.hostId === h.id && !liveIds.has(entry.identity));
}
function invalidateHostCaches(hostId, hostLost = false) {
  clearTermPool((entry) => entry.hostId === hostId, hostLost);
  const prefix = hostId + "\0";
  for (const k of [...panePreviewCache.keys()]) if (k.startsWith(prefix)) panePreviewCache.delete(k);
  for (const k of [...chatCache.keys()]) if (k.startsWith(prefix)) chatCache.delete(k);
}
function parkCurrentTerminal() {
  if (demo || !terminal || !tid || !current || resumeTarget) return false;
  // Upstream iOS ADR 0017 (HostCapabilities.retainsHiddenTerminals):
  // Herdr TUI direct attach holds the server's resize lock until disconnect,
  // shrinking desktop panes to phone width. Never park Herdr in termPool;
  // only Herdr Core supports hidden warm retention without locking size.
  if (current.backend !== "core") return false;
  if (!current.host?.online || !hosts.includes(current.host)) return false;
  if (!terminal.element) return false;
  const key = termPoolKey(current);
  const existing = termPool.get(key);
  if (existing) dropPooledEntry(existing, true);
  disposeScreenListeners(terminal);
  terminal.onFirstLive = null;
  // Pause cursor blink while parked so hidden terminals trigger zero background timers/repaints.
  terminal.options.cursorBlink = false;
  const wrapper = document.createElement("div");
  wrapper.append(terminal.element);
  ensureTermPoolHost().append(wrapper);
  const entry = {
    key,
    hostId: current.host.id,
    paneId: current.id,
    identity: targetID(current),
    backend: current.backend,
    term: terminal,
    fit,
    tid,
    filterOutput,
    reach: { ...reach },
    sentMessages: sentMessages.slice(),
    sentSeed,
    attachedAt,
    wrapper,
    expiresAt: Date.now() + TERM_POOL_TTL,
  };
  termPool.set(key, entry);
  while (termPool.size > TERM_POOL_MAX) {
    const oldest = termPool.values().next().value;
    dropPooledEntry(oldest, true);
  }
  if (!termPoolTimer) {
    termPoolTimer = setInterval(() => {
      const now = Date.now();
      clearTermPool((e) => e.expiresAt <= now);
    }, 30000);
  }
  return true;
}
function savePanePreview(hostId, paneId, text, seq) {
  if (!hostId || !paneId || typeof text !== "string" || !text) return;
  const key = previewCacheKey(hostId, paneId);
  panePreviewCache.delete(key);
  panePreviewCache.set(key, { text, seq: seq ?? null, at: Date.now() });
  while (panePreviewCache.size > PANE_PREVIEW_MAX) {
    panePreviewCache.delete(panePreviewCache.keys().next().value);
  }
}
function prefetchHerdrPreviews(h) {
  if (demo || !h?.online || !h.socket || !window.Android || h.prefetching || current) return;
  const now = Date.now();
  const rank = (s) => (s === "blocked" ? 0 : s === "working" || s === "running" ? 1 : s === "done" ? 2 : 3);
  const candidates = (h.items || [])
    .filter((p) => p.backend === "herdr" && p.agent && p.id)
    .sort((a, b) => rank(a.status) - rank(b.status))
    .slice(0, 12)
    .filter((p) => {
      if (termPool.has(termPoolKey(p))) return false;
      const cached = panePreviewCache.get(previewCacheKey(h.id, p.id));
      if (!cached) return true;
      const active = p.status === "working" || p.status === "running";
      if (cached.seq !== null && p.previewSeq !== null && cached.seq !== p.previewSeq) return true;
      return now - cached.at > (active ? 8000 : 300000);
    });
  if (!candidates.length) return;
  h.prefetching = true;
  (async () => {
    try {
      for (const p of candidates) {
        if (demo || !h.online || current || document.hidden) break;
        const params = { source: "visible", format: "ansi", strip_ansi: false };
        const res = await rpc(h, "agent.read", { ...params, target: p.id }).catch(() => null);
        const text = res?.read?.text;
        if (typeof text === "string" && text) savePanePreview(h.id, p.id, text, p.previewSeq);
        if (current || !h.online) break;
        await new Promise((r) => setTimeout(r, 40));
      }
    } finally {
      h.prefetching = false;
    }
  })();
}
function stopDetail(keepWarm = false) {
  rememberDraftSelection(current);
  clearRepeat();
  clearInterval(poller);
  watch?.disconnect();
  bgDetachedPane = null;
  const parked = keepWarm && parkCurrentTerminal();
  if (!parked) {
    const refreshHost = current?.backend === "herdr" && current.agent && current.id && current.host?.online && current.host.socket ? current.host : null;
    const refreshId = refreshHost ? current.id : "";
    const refreshSeq = refreshHost ? current.previewSeq : null;
    if (tid && window.Android) {
      const identity = current ? targetID(current) : "";
      recordSelfClose(identity, current?.backend);
      if (current?.host?.online && !current.host.backingOff) clearOwnAttach(current.host.id, identity);
      call("close", { tid }).catch(showError);
    }
    if (tid && current?.backend === "tmux") forgetTmux(tid);
    disposeScreenListeners(terminal);
    terminal?.dispose();
    // Refresh true ANSI-colored preview in the background after detaching so
    // the next entry paints real theme colors instead of stripped monochrome text.
    if (tid && refreshHost && refreshId && hosts.includes(refreshHost) && window.Android) {
      rpc(refreshHost, "agent.read", { target: refreshId, source: "visible", format: "ansi", strip_ansi: false })
        .then((res) => {
          const text = res?.read?.text;
          if (typeof text === "string" && text) savePanePreview(refreshHost.id, refreshId, text, refreshSeq);
        })
        .catch(() => {});
    }
  }
  tid = "";
  resumeTarget = null;
  resumeTakeover = false;
  droppedTid = "";
  clearTimeout(resumeTimer);
  clearTimeout(dropBannerTimer);
  clearTimeout(shellPromoTimer);
  shellPromoTimer = 0;
  dropBannerTimer = 0;
  hideTermStatus();
  terminal = null;
  fit = null;
  current = null;
  ctrl = more = alt = shift = false;
  resetModifiers();
}
function leave() {
  if (afterDirectCommit(leave)) return;
  stopDetail(true);
  dismiss();
  render();
  main.scrollTop = scrollTop;
}
// The header changes the detail surface. The pen changes terminal input only.
// Keep their preferences separate, including when trying the demo. Do not
// import the old agentInput flag from the chat-first UI.
function agentPreference(key, value) {
  const name = (demo ? "demo." : "") + "agent." + key;
  try {
    if (value !== undefined) localStorage.setItem(name, value);
    return localStorage.getItem(name);
  } catch { return null; }
}
function showAgentSurface(p, view) {
  if (afterDirectCommit(() => showAgentSurface(p, view))) return;
  if (openPane(p, view)) agentPreference("surface", view);
}
// herdr keeps its own unseen completion AND tracks focused tabs (e.g.
// herdr-subagents keeps a finished subagent tab open while focused).
function markSeen(p) {
  if (demo || p.backend !== "herdr" || !p.agent || p.status !== "done" || p.seenPending) return;
  p.seenPending = true;
  rpc(p.host, "agent.focus", { target: p.id })
    .then(() => {
      if (p.status === "done") {
        p.status = "idle";
        window.Android?.clearPaneNotice?.(p.host?.id || "", String(p.id || ""), p.key || "");
        const active =
          current && (current === p || (typeof currentAgentRecord === "function" && currentAgentRecord(current) === p));
        if (active) {
          current.status = "idle";
          const meta = $(".agentMeta");
          if (meta) mount(meta, liveStatusControls(p));
          const activeDot = $(".switcher .active .dot");
          if (activeDot) activeDot.style.color = color(p);
        } else if (!current) render();
        if (typeof updateAgentStatus === "function" && localStorage.agentStatus === "1") updateAgentStatus(true);
        else if (typeof window.Android?.setLiveAgents === "function" && typeof updateAgentStatus === "function") updateAgentStatus(false);
      }
    })
    .catch(() => {})
    .finally(() => { p.seenPending = false; });
}
function focusHerdrAgent(p) {
  // Sync Herdr focus whenever the user views any Herdr agent (regardless of
  // status), keeping active/subagent tabs focused and clearing Done.
  if (demo || p.backend !== "herdr" || !p.agent || !p.id) return;
  if (p.status === "done") {
    markSeen(p);
    return;
  }
  rpc(p.host, "agent.focus", { target: p.id }).catch(() => {});
}
function openPane(p, view, takeover = false, inherited = null) {
  const row = p.backend === "ssh" ? p : liveTerminalRow(p, targetID(p));
  if (!row) {
    if (inherited?.term) {
      disposeScreenListeners(inherited.term);
      try { inherited.term.dispose(); } catch (_) {}
    }
    toast(staleAgent);
    return false;
  }
  p = row;
  view ??= p.agent && agentPreference("surface") === "chat" ? "chat" : "terminal";
  if (!current) scrollTop = main.scrollTop;
  stopDetail(true);
  dismiss();
  current = p;
  mode = view;
  if (p.agent && !p.host.parent) window.Android?.clearPaneNotice?.(p.host?.id || "", String(p.id || ""), p.key || "");
  focusHerdrAgent(p);
  nav.hidden = true;
  main.className = "detail";
  applyTheme();
  main.scrollTop = 0;
  let chat = view === "chat";
  main.classList.toggle("chat-view", chat);
  main.classList.toggle("shell-view", !p.agent);
  const live = !chat && p.agent;
  main.classList.toggle("agent-term", !!live);
  main.classList.toggle("header-open", !!p.agent && localStorage.agentHeader === "open");
  // A terminal that is only looked at keeps its input hidden and its keys locked.
  const looks = onlyLooks(p);
  main.classList.toggle("only-looks", looks);
  directMode = !chat && !looks && (p.agent ? agentPreference("inputMode") !== "composer" : localStorage.shellInputMode !== "composer");
  // The terminal of a task belongs to the Bot's pages: their header, and no way from here into the user's own agents.
  const ofBot = !!p.host.parent, switcher = ofBot ? [] : switcherItems(p);
  main.classList.toggle("bot-term", ofBot);
  mount(
    main,
    (ofBot ? botTerminalHead(p) : '<div class="caption">' +
      ib("chevron-left", leave, "返回", "round").replace("<button ", '<button data-testid="back" ') +
      btn(
        '<span class="clip"><b>' +
          esc(p.name) +
          "</b><small>" +
          (chat ? mark(p) + " · " + esc([p.model || p.group || p.kind || p.host.name, p.effort].filter(Boolean).join(" · "))
            : esc(p.kind || p.host.name) + " · " + esc(p.group || p.host.addr)) +
          "</small></span>",
        () => menu(p),
        "grow",
      ) +
      bubble(
        (p.agent
          ? btn(
              chat ? icon("message-square-code") : terminalIcon("chat"),
              () => showAgentSurface(p, chat ? "terminal" : "chat"),
              "", chat ? "实时终端" : "对话",
            )
          : "") + ib("ellipsis", () => menu(p), "更多"),
      ) +
      "</div>") +
      '<div id="screen" class="' +
      (chat ? "chat" : "") +
      '"></div>' +
      (!chat ? '<div id="termStatus" hidden></div>' : "") +
      (chat ? '<div class="chatJump"><div hidden>' +
        '<button hidden aria-label="上一条消息" title="长按回到开头">' + icon("chevron-up") + '</button>' +
        '<button hidden aria-label="下一条消息" title="长按跳到最新">' + icon("chevron-down") + '</button></div></div>' : "") +
      (p.agent ? '<aside id="termFloat">' +
        (ofBot ? "" : ib("chevron-left", () => workspaceOverview(p), "工作区终端")) +
        (live ? '<div class="jumpTab" title="长按拖动可移动">' +
          ib("chevron-up", () => jumpTerm(-1), "上一条输出") +
          ib("chevron-down", () => jumpTerm(1), "下一条输出") + '</div>' : "") + '</aside>' : "") +
      '<div id="blocked"></div>' +
      (live ? liveStatus(p) : '') +
      '<section id="inputCard"><div class="composerGrip" aria-hidden="true"></div>' +
      (live ? "" : chat ? '<div class="status">' + chatStatus(p) + "</div>" : '<div class="status">' +
      dot(p) +
      '<span class="grow clip">' +
      esc(p.status || "SSH") +
      " · " +
      esc(p.cwd) +
      "</span>" +
      btn(diff(p) || icon("git-branch"), () => changes(p), "", "更改") +
      " " +
      (p.host.ms || 0) +
      " ms</div>") +
      '<div id="tools"></div><div class="strip"><div class="switcher">' +
      switcherHTML(switcher, p, view) +
      '</div><div id="inputButtons"></div></div></section><div id="keyDock"></div>',
  );
  bindChips(switcher);
  keyboard(p);
  if (!chat) openTerminal(p, takeover, inherited).catch(showError);
  if (chat) {
    applyChatType($("#screen"));
    loadChat(p);
  }
  $(".chip.active")?.scrollIntoView({ block: "nearest", inline: "center" });
  return true;
}
let shellPromoTimer = 0;
function scheduleShellPromoCheck(p) {
  if (demo || !p || p.agent || p.backend === "ssh" || !p.host?.online) return;
  clearTimeout(shellPromoTimer);
  const host = p.host;
  shellPromoTimer = setTimeout(async () => {
    shellPromoTimer = 0;
    if (demo || document.hidden || !current || current.agent || current.host !== host || mode !== "terminal") return;
    await inventory(host);
    if (!current || current.agent || current.host !== host || mode !== "terminal") return;
    const promoted = liveTerminalRow(current, attachedIdentity || targetID(current));
    if (promoted?.agent) promoteShellToAgent(promoted);
  }, 1800);
}
function promoteShellToAgent(promoted) {
  if (demo || !promoted?.agent || !current || current.agent || mode !== "terminal") return false;
  if (overlay.childElementCount) return false;
  if (afterDirectCommit(() => promoteShellToAgent(promoted))) return false;
  clearTimeout(shellPromoTimer);
  shellPromoTimer = 0;
  let inherited = null;
  if (terminal && tid && terminal.element) {
    disposeScreenListeners(terminal);
    const holder = document.createElement("div");
    holder.append(terminal.element);
    inherited = {
      term: terminal,
      fit,
      tid,
      filterOutput,
      reach: { ...reach },
      sentMessages: sentMessages.slice(),
      sentSeed,
      attachedAt,
      wrapper: holder,
      promoted: true,
    };
    clearOwnAttach(current.host?.id, targetID(current));
    recordOwnAttach(promoted);
    terminal = null;
    fit = null;
    tid = "";
  }
  return openPane(promoted, "terminal", false, inherited);
}
function changeSummary(p) {
  const branch = p.branch || (demo ? "main" : "");
  const location = branch || p.group || p.cwd || p.host.name;
  return btn('<span class="grow clip">' + icon(branch ? "git-branch" : "folder") + esc(location) + '</span>' +
    diff(p), () => changes(p), "chatChanges", "更改");
}
function chatStatus(p) {
  return btn(dot(p) + esc(agentStatusTitle(p.status) || "未知"), leave, "chatState", "返回") +
    (p.permissionMode ? '<span class="chatMode clip">' + esc(p.permissionMode) + '</span>' : "") +
    changeSummary(p) +
    '<span class="chatLatency">' + esc(p.host.ms ?? "—") + ' ms</span>';
}
function terminalIcon(name) {
  const shapes = {
    chat: '<path d="M5.5 3.5h13A4 4 0 0 1 22.5 7.5v7a4 4 0 0 1-4 4H12l-5 4v-4H5.5a4 4 0 0 1-4-4v-7a4 4 0 0 1 4-4Z"/><path d="M7 9h10m-10 4h6"/>',
    keys: Array.from({length:9},(_,i) =>
      '<rect x="'+ (2+(i%3)*7.5) +'" y="'+ (2+Math.floor(i/3)*7.5) +'" width="5" height="5" rx="1.4"/>').join(""),
    skills: '<path stroke="none" fill="currentColor" d="M13 4c0 7 2 10 8 10-6 0-8 3-8 10 0-7-2-10-8-10 6 0 8-3 8-10ZM6 1q0 5 4 5-4 0-4 5 0-5-4-5 4 0 4-5Z"/>',
    snips: '<path d="M6 2h12a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-5l-5 3.5V19H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z"/><path d="M8 8h2l-2 4m6-4h2l-2 4" stroke-width="2.5"/>',
  };
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' + shapes[name] + '</svg>';
}
function liveStatus(p) {
  return '<div class="agentMeta">' + liveStatusControls(p) + '</div>';
}
function liveStatusControls(p) {
  return btn(dot(p) + esc(agentStatusTitle(p.status) || "状态未知"), leave, "agentState", "返回").replace("<button ", '<button data-testid="back" ') +
    changeSummary(p) + '<span class="agentLatency">' + esc(p.host.ms ?? "—") + ' ms</span>';
}
function workspaceOverview(p) {
  const panes = (p.host.items || []).filter(x => sameCreationGroup(p,x) && (p.workspace != null || x.group === p.group));
  sheet(p.group || "工作区终端", card(panes.map(x => {
    const key = targetID(x);
    return cell(x.agent ? "sparkles" : "square-terminal", x.name, () => {
      const next = liveRow(x,key);
      if (!next || current !== p || !sameCreationGroup(next,p)) return toast(staleAgent);
      dismiss();
      switchTarget(next, "terminal");
    }, key === targetID(p) ? icon("check") : arrow, x.cwd);
  }).join("") + cell("plus","新建终端",() => newPane(false,p))));
  $(".sheet").classList.add("workspaceOverview");
}
// iOS MessageJumpControl. Up walks the remote TUI back until a message the
// user sent comes into view; Down walks forward, and when nothing newer
// remains the view is live again. Nothing reports the remote offset, so a
// direction is hidden only once a walk has proven it empty.
let reach = {live: true, oldest: false}, jumping = 0, syncFloat = null, sentMessages = [], sentSeed = null, typedLine = "";
const remoteTracksMouse = (term) => term?.modes.mouseTrackingMode !== "none";
const messageWeight = text => [...text].reduce((n, c) => n + (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/.test(c) ? 2 : 1), 0);
function noteSent(text) {
  const normalized = String(text).replace(/\s+/g, " ").trim();
  if (messageWeight(normalized) < 8 || sentMessages.includes(normalized)) return;
  sentMessages.push(normalized);
  if (sentMessages.length > 200) sentMessages.shift();
}
function noteTyped(s) {
  for (const c of s) {
    if (c === "\r") { noteSent(typedLine); typedLine = ""; }
    else if (c === "\x7f" || c === "\b") typedLine = typedLine.slice(0, -1);
    else if (c === "\x1b") typedLine = "";
    else if (c >= " " && typedLine.length < 4096) typedLine += c;
  }
}
function noteRemoteScroll(term, older) {
  if (term !== terminal) return;
  jumping = 0;
  if (older) reach.live = false;
  else reach.oldest = false;
  syncFloat?.();
}
function noteJumpLive(term) {
  if (term !== terminal) return;
  jumping = 0;
  reach.live = true;
  syncFloat?.();
}
// The bottom rows hold the editor and a spinner that repaints on its own.
function remoteFrame(term) {
  const b = term.buffer.active, lines = [];
  for (let i = 0; i < Math.max(1, term.rows - 4); i++) lines.push(b.getLine(b.viewportY + i)?.translateToString(true) ?? "");
  return lines;
}
// AttachUserMessageIndex.visibleMessageKeys: prompt lines, plus messages
// this app sent, matched by their first 64 or 24 characters.
function messageKeys(lines) {
  const keys = new Set();
  for (const line of lines) {
    const m = /^( {0,2})(?:[\u2500-\u259f]\s*)*[>\u203a\u276f]\s+(.+)$/.exec(line);
    const text = m?.[2].split("  ")[0].replace(/\s+/g, " ").trim();
    if (text && messageWeight(text) >= 8) keys.add("line:" + text);
  }
  const flat = lines.map(l => l.replace(/^[\s\u2500-\u259f>\u203a\u276f]+/, "").replace(/\s+/g, " ").trim());
  const frame = flat.join(" "), compact = flat.join("").replace(/\s+/g, "");
  sentMessages.forEach((text, i) => {
    const tight = text.replace(/\s+/g, "");
    if (frame.includes(text.slice(0, 64)) || flat.some(l => l.includes(text.slice(0, 24))) ||
        (tight && compact.includes(tight.slice(0, 36))))
      keys.add("sent:" + i);
  });
  return keys;
}
async function nextFrame(term, previous, run) {
  for (let t = 0; t < 400 && run === jumping && term === terminal; t += 50) {
    await new Promise(r => setTimeout(r, 50));
    if (remoteFrame(term).join("\n") !== previous) {
      await new Promise(r => setTimeout(r, 60));
      return remoteFrame(term);
    }
  }
  return null;
}
async function jumpTerm(direction) {
  const term = terminal;
  if (!term || jumping) return;
  if (!remoteTracksMouse(term)) return scrollTerm(direction);
  const run = jumping = performance.now();
  $("#termFloat .jumpTab")?.classList.toggle("older", direction < 0);
  syncFloat?.();
  if (typeof ensureSentSeed === "function") ensureSentSeed();
  if (sentSeed) {
    await Promise.race([sentSeed, new Promise(r => setTimeout(r, 800))]);
    if (run !== jumping || term !== terminal) return;
  }
  let frame = remoteFrame(term), previous = frame.join("\n"), seen = messageKeys(frame);
  let unchanged = 0, moved = false, found = false;
  try {
    for (let i = 0; i < 60 && run === jumping && term === terminal; i++) {
      const rows = i < 2 ? 8 : Math.min(Math.max(8, term.rows - 2), 8 * 2 ** (i - 1));
      wheelRows($("#screen"), term, rows * direction);
      frame = await nextFrame(term, previous, run);
      if (run !== jumping) return;
      if (!frame) {
        if (++unchanged >= 2) break;
        continue;
      }
      unchanged = 0;
      moved = true;
      previous = frame.join("\n");
      const keys = messageKeys(frame);
      if ([...keys].some(k => !seen.has(k))) { found = true; break; }
      keys.forEach(k => seen.add(k));
    }
    if (moved) reach[direction < 0 ? "live" : "oldest"] = false;
    if (!found && unchanged >= 2) reach[direction < 0 ? "oldest" : "live"] = true;
  } finally {
    if (run === jumping) jumping = 0;
    syncFloat?.();
  }
}
// iOS edgeDockLift: a 0.4 s press lifts the tab, a drag slides it along the
// edge, and the release that ends a lift is never a jump.
function bindJumpTab(group) {
  bindEdgeLift(group, {
    holdMs: 400,
    onMove: top => { group.style.top = Math.max(0, Math.min(group.lowest ?? 0, top)) + "px"; },
    onDrop: committed => {
      if (committed && group.lowest > 0)
        localStorage.jumpDock = Math.min(1, Math.max(0, group.offsetTop / group.lowest)).toFixed(3);
      syncFloat?.();
    },
  });
}
// Only scroll xterm's local transcript. Never synthesize cursor keys in the PTY.
function scrollTerm(direction) {
  const b = terminal?.buffer.active;
  if (!b || !b.baseY) return toast("没有可滚动的历史输出");
  for (let i=b.viewportY+direction; i>=0 && i<=b.baseY; i+=direction) {
    const line = b.getLine(i);
    if (!line?.isWrapped && /^\s*[❯›>$]\s/.test(line?.translateToString(true))) {
      terminal.scrollToLine(i);
      return;
    }
  }
  terminal.scrollPages(direction);
}
function menu(p) {
  if (afterDirectCommit(() => menu(p))) return;
  sheet(
    p.name,
    card(
      (p.host.parent ? "" : p.agent ?
        cell("chevron-left","返回列表",leave) +
        cell("maximize-2", main.classList.contains("header-open") ? "收起标题栏" : "展开标题栏", () => {
          localStorage.agentHeader = main.classList.toggle("header-open") ? "open" : "closed";
          dismiss();
        }) + cell("square-terminal","工作区终端",() => workspaceOverview(p)) : "") +
      (p.host.parent ? "" : (p.agent ? cell("message-square-code", "对话", () => showAgentSurface(p, "chat")) : "") +
        cell("square-terminal", "实时终端", () => p.agent ? showAgentSurface(p, "terminal") : openPane(p, "terminal"))) +
        (mode === "terminal"
          ? (onlyLooks(p) ? "" : cell("square-pen", "先编辑再发送", () => composeTerminal(p)) +
            cell("keyboard", "终端键盘", () => {
              dismiss();
              setTools(p, true);
            })) +
            cell("copy", "选择文本", () => openTerminalTextSelection(terminal)) +
            cell("copy", "复制本屏", () => copyTerminalScreen(terminal)) +
            (terminal?.hasSelection() ? cell("copy", "复制所选", copySelection) : "") +
            cell("arrow-down", "滚动到底部", () => {
              dismiss();
              terminal.scrollToBottom();
            })
          : "") +
        (p.backend === "herdr"
          ? cell("rotate-ccw", "接管终端", () =>
              question("接管终端？", "这会接替当前终端控制者。", "接管", () => openPane(p, "terminal", true)),
            )
          : "") +
        (p.host.parent ? "" : cell("git-branch", "更改与历史", () => changes(p)) +
        cell("folder-git-2", "工作树", () => worktrees(p)) +
        cell("globe", "端口预览", () => previewForm(p.host)) +
        cell("folder", "文件", () => files(p.host, p.cwd)) +
        cell("terminal", "在此目录新建终端", () => newPane(false, p))) +
        cell("palette", "终端外观", appearance) +
        (mode === "chat" ? cell("message-square-code", "对话字体", chatTypeSettings) : "") +
        cell("refresh-cw", "重新加载", () => openPane(p, mode)) +
        (!p.host.parent && (demo || ["herdr", "tmux", "core"].includes(p.backend))
          ? ((p.agent && p.backend !== "core") || p.backend === "tmux"
              ? cell("square-pen", p.backend === "tmux" ? "重命名窗口" : "重命名", () => renamePane(p))
              : "") +
            (renamesTab(p) ? cell("square-pen", "重命名标签", () => renameTab(p)) : "") +
            cell("trash-2", "关闭远端窗格", () => closePane(p))
          : ""),
    ),
  );
}
function append(text) {
  let d = $("#draft");
  // A cancelled recognizer returns an empty string. Replacing the current
  // selection with it would be indistinguishable from pressing Delete.
  if (!d || !text) return;
  d.setRangeText(text, d.selectionStart, d.selectionEnd, "end");
  d.oninput();
  d.focus();
}
window.addEventListener("resize", () => {
  const d = $("#draft");
  if (d && d === document.activeElement && d.selectionStart === d.value.length)
    d.scrollTop = d.scrollHeight;
});
// ComposerImageStrip: files upload as soon as they are picked; their paths
// join the prompt only when it is sent.
const attachments = new Map();
const paneAttachments = (p) => attachments.get(targetID(p)) || [];
const readyPaths = (p) => paneAttachments(p).filter((a) => a.path).map((a) => a.path);
const pendingAttachments = (p) => paneAttachments(p).some((a) => !a.path && !a.error);
function composePrompt(draft, paths) {
  if (!paths.length) return draft;
  const joined = paths.join(" ") + " ";
  if (!draft.trim()) return joined;
  return /\s$/.test(draft) ? draft + joined : draft + " " + joined;
}
function fileSize(n) {
  if (!(n >= 0)) return "";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
  return (n / 1024 / 1024).toFixed(1) + " MB";
}
function addAttachments(p, items) {
  if (!Array.isArray(items) || !items.length) return;
  const key = targetID(p), list = attachments.get(key) || [];
  for (const item of items) {
    const kind = item.mime?.startsWith("image/") ? "image" : item.mime?.startsWith("video/") ? "video" : "file";
    list.push({ ...item, kind, key, progress: 0 });
  }
  attachments.set(key, list);
  if (current === p) paintAttachments(p);
}
window.uploadEvent = (token, event) => {
  for (const list of attachments.values()) {
    const a = list.find((x) => x.token === token);
    if (!a) continue;
    if (event.progress != null) a.progress = event.progress;
    if (event.path) Object.assign(a, { path: event.path, progress: 1, error: "" });
    if (event.error) a.error = event.error;
    if (current && targetID(current) === a.key) paintAttachments(current);
    return;
  }
};
function removeAttachment(p, a) {
  const list = paneAttachments(p).filter((x) => x !== a);
  if (list.length) attachments.set(targetID(p), list);
  else attachments.delete(targetID(p));
  call("uploadCancel", { token: a.token }).catch(() => {});
  paintAttachments(p);
}
function retryAttachment(p, a) {
  a.error = "";
  a.progress = 0;
  paintAttachments(p);
  call("uploadRetry", { token: a.token }).catch((e) => {
    a.error = e.message;
    paintAttachments(p);
  });
}
async function pickAttachment(p, op) {
  if (demo) return toast("演示模式不上传文件");
  dismiss();
  addAttachments(p, await call(op, { id: p.host.id }));
}
function previewAttachment(p, a, title) {
  const meta = [
    a.name,
    a.width && a.width + "×" + a.height,
    fileSize(a.size),
    a.path || (a.error ? "上传失败" : "上传中…"),
  ].filter(Boolean).join(" · ");
  const src = a.preview || a.thumb;
  sheet(
    title,
    (src ? '<div class="attachPreviewBox"><img id="attachPreviewImg" alt="" src="' + esc(src) + '"></div>' : "") +
      '<p class="attachPreviewMeta">' + esc(meta) + "</p>" +
      (a.error ? btn("重试上传", () => { dismiss(); retryAttachment(p, a); }, "primary") : "") +
      btn("移除附件", () => { dismiss(); removeAttachment(p, a); }, "secondary"),
  );
  if (a.kind === "image" && !a.preview && window.Android) {
    const rev = modalRevision;
    call("uploadPreview", { token: a.token })
      .then((url) => {
        if (!url) return;
        a.preview = url;
        const img = $("#attachPreviewImg");
        if (rev === modalRevision && img) img.src = url;
      })
      .catch(() => {});
  }
}
function paintAttachments(p) {
  const strip = $("#attachStrip");
  if (!strip || current !== p) return;
  const list = paneAttachments(p), counts = { image: 0, video: 0 };
  strip.hidden = !list.length;
  mount(strip, list.map((a) => {
    const title = a.kind === "file" ? a.name : (a.kind === "image" ? "图片 " : "视频 ") + ++counts[a.kind];
    const busy = !a.path && !a.error;
    const detail = a.error ? "上传失败 · 点按重试"
      : busy ? (a.progress > 0 ? "上传中 " + Math.round(a.progress * 100) + "%" : "等待")
      : [a.width && a.width + "×" + a.height, fileSize(a.size)].filter(Boolean).join(" · ") || a.name;
    const info = '<span class="attachInfo"><b class="clip">' + esc(title) + '</b><small class="clip">' + esc(detail) + "</small></span>";
    const thumbHtml = (a.thumb ? '<img alt="" src="' + esc(a.thumb) + '">' : icon("files")) +
      (busy ? '<i class="attachSpin"></i>' : "");
    const canPreview = a.kind === "image" || !!a.thumb;
    const thumb = canPreview
      ? btn(thumbHtml, () => previewAttachment(p, a, title), "attachThumb", "预览 " + title)
      : '<span class="attachThumb">' + thumbHtml + "</span>";
    const body = a.error
      ? btn(info, () => retryAttachment(p, a), "attachRetry", "重试上传 " + title)
      : canPreview
        ? btn(info, () => previewAttachment(p, a, title), "attachOpen", "查看 " + title)
        : info;
    return '<div class="attachPill' + (a.error ? " failed" : busy ? " busy" : "") + '" title="' + esc(a.name) + '">' +
      thumb + body +
      ib("x", () => removeAttachment(p, a), "移除 " + title, "attachRemove") +
      (busy ? '<span class="attachBar" style="width:' + Math.round(a.progress * 100) + '%"></span>' : "") +
      "</div>";
  }).join(""));
  updateComposerAction(p);
}
function composer(p) {
  mount(
    $("#tools"),
    '<div id="attachStrip" hidden></div><div class="composer">' +
      ib(
        "plus",
        () =>
          sheet(
            "输入工具",
            card(
              cell("camera", "拍照", () => pickAttachment(p, "camera")) +
                cell("image", "从相册选择", () => pickAttachment(p, "photos"), arrow, "图片与视频") +
                cell("paperclip", "上传文件", () => pickAttachment(p, "upload"), arrow, "SFTP · 最多 64 MiB") +
                (mode === "terminal" ? cell("maximize-2", "先编辑再发送", () => composeTerminal(p)) : "") +
                cell("book-open", "常用片段", () => snippets(true)) +
                (p.agent ? cell("sparkles", "Skills", () => skills(p)) : "") +
                (p.agent
                  ? cell("keyboard", "控制键", () => quickKeys(p))
                  : cell("keyboard", "终端键盘", () => {
                      dismiss();
                      setTools(p, true);
                    })),
            ),
          ),
        "工具",
        "round",
      ) +
      '<textarea id="draft" rows="1" placeholder="' + (p.agent ? "向 Agent 发消息" : "向终端输入文本") + '" enterkeyhint="enter"></textarea>' +
      ib(
        "mic",
        async () => {
          if (!await voiceConsent() || current !== p || !d.isConnected) return;
          if (!window.Android) return toast("需要 Android 语音服务");
          let text = await call("speech");
          if (current === p && d.isConnected) append(text);
        },
        "语音",
        "round",
      ) +
      ib("arrow-up", () => composerAction(p), "发送", "round send") +
      "</div>",
  );
  let d = $("#draft");
  paintAttachments(p);
  d.oninput = () => {
    // IMEs can finish an old composition after another pane has mounted.
    if (!d.isConnected || current !== p) return;
    d.style.height = "28px";
    d.style.height = Math.min(140, d.scrollHeight) + "px";
    if (d.selectionStart === d.value.length) d.scrollTop = d.scrollHeight;
    saveDraft(p, d.value);
    suggestSkills(p,d);
    updateComposerAction(p);
    d.closest(".composer").classList.toggle("nonempty", !!d.value);
  };
  let composing = false;
  d.addEventListener("compositionstart", () => {
    d.composing = composing = true;
    d.oninput();
  });
  d.addEventListener("compositionend", () => {
    d.composing = composing = false;
    d.oninput();
  });
  d.value = drafts.get(targetID(p)) || "";
  const selection = draftSelections.get(targetID(p));
  if (selection && d.value) d.setSelectionRange(...selection);
  d.oninput();
  d.onkeydown = (e) => {
    if (!d.isConnected || current !== p || overlay.childElementCount) return;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.isComposing && !composing && e.keyCode !== 229) {
      e.preventDefault();
      if (d.value.trim()) $(".send").click();
    }
  };
}
async function skillCatalog(p) {
  if (demo) return [
    ["review", "检查当前改动并提出审查意见"],
    ["deploy", "检查部署准备情况"],
    ["audit", "审查项目依赖"],
    ["test", "运行测试并总结结果"],
    ["better-accessibility", "Reviews and fixes keyboard and focus behavior, ARIA, accessible names and contrast."],
    ["better-colors", "Builds and checks color systems by generating palettes, naming semantic tokens and checking contrast."],
    ["better-interface", "Reviews a screen, flow or whole interface across accessibility, layout and color."],
    ["better-layout", "Sets grouping, alignment, reading order, responsive structure and rhythm."],
  ];
  // Return only a folder name and the first line of its front matter summary.
  // The user's draft never enters the remote command.
  const output = await exec(p.host, inDir(p) + `for f in .claude/skills/*/SKILL.md .agents/skills/*/SKILL.md "$HOME"/.claude/skills/*/SKILL.md "$HOME"/.agents/skills/*/SKILL.md; do
    [ -f "$f" ] && [ -r "$f" ] || continue
    dir=\${f%/*}
    name=\${dir##*/}
    case "$name" in *[[:space:][:cntrl:]]*) continue;; esac
    summary=$(awk '
      NR == 1 { if ($0 !~ /^---[[:space:]]*$/) exit; next }
      NR > 60 || /^---[[:space:]]*$/ { exit }
      /^description:[[:space:]]*/ {
        sub(/^description:[[:space:]]*/, "")
        if (/^[|>][-+]?[[:space:]]*$/) { folded=1; next }
        print substr($0,1,300); exit
      }
      folded && /^[[:space:]]+/ { sub(/^[[:space:]]+/, ""); print substr($0,1,300); exit }
    ' "$f")
    printf '%s\\t%s\\n' "$name" "$summary"
  done; :`);
  const found = new Map();
  for (const line of output.split("\n")) {
    const [name, summary = ""] = line.split("\t", 2);
    if (name && !/[\s/]/.test(name) && !found.has(name))
      found.set(name, summary.trim().replace(/^(['"])(.*)\1$/, "$2"));
  }
  return [...found];
}
async function skillList(p) {
  return (await skillCatalog(p)).map(([name]) => name);
}
function suggestSkills(p, d) {
  if (!p.agent) return;
  if (!d.skillState) {
    const menu = document.createElement("section");
    menu.id = "commandMenu";
    menu.hidden = true;
    menu.setAttribute("aria-label", "命令建议");
    menu.onmousedown = e => e.preventDefault();
    d.closest(".composer").before(menu);
    d.skillState = { menu };
    d.addEventListener("focus", () => suggestSkills(p,d));
    d.addEventListener("blur", () => setTimeout(() => {
      if (d.isConnected && current === p) suggestSkills(p,d);
    }, 0));
  }
  const state = d.skillState, menu = state.menu;
  const chat = mode === "chat";
  const prefix = p.kind === "codex" ? "$" : "/";
  const command = chat && /^\/[^/\s]*$/.test(d.value);
  const token = command ? d.value : d.value.match(/(?:^|\s)([/$][^/\s]*)$/)?.[1];
  const active = command || ((!chat || prefix === "$") && token?.startsWith(prefix));
  if (!active) state.dismissed = false;
  if (!active || state.dismissed || document.activeElement !== d) {
    if (!menu.hidden) mount(menu, "");
    menu.hidden = true;
    return;
  }
  if (!state.items && !state.pending) {
    state.pending = true;
    skillCatalog(p).then(items => {
      state.pending = false;
      state.items = items;
      if (current === p && d.isConnected) suggestSkills(p,d);
    }, () => {
      // Keep local commands available and retry after a new trigger.
      state.pending = false;
    });
  }
  const query = token.slice(1).toLowerCase();
  const rows = [];
  if (command) {
    rows.push(["compact", "总结对话以释放上下文"], ["resume", "切换此目录中的对话"]);
  }
  for (const entry of state.items || []) {
    if (command && (entry[0] === "compact" || entry[0] === "resume")) continue;
    rows.push(entry);
  }
  const matches = rows.filter(([name, summary]) => command
    ? name.toLowerCase().startsWith(query)
    : (name + " " + summary).toLowerCase().includes(query));
  menu.hidden = !matches.length;
  if (menu.hidden) return mount(menu,"");
  const draft = d.value;
  const close = () => {
    state.dismissed = true;
    suggestSkills(p,d);
  };
  const select = name => {
    const valid = () => current === p && d.isConnected && d.value === draft && !overlay.childElementCount;
    if (!valid()) return;
    if (command && name === "resume") return completeResume(p,d);
    if (d.composing) d.blur();
    if (!valid() || d.composing) return;
    d.setRangeText(token[0] + name + " ", draft.length - token.length, draft.length, "end");
    d.oninput();
    d.focus();
  };
  mount(menu, '<div class="commandTitle">' + (command ? "COMMANDS" : "SKILLS") +
    ib("x", close, "收起建议") + '</div><div class="commandRows">' +
    matches.map(([name, summary]) => {
      const label = token[0] + name;
      return btn("<span>" + esc(label) + "</span>" + (summary ? "<small>" + esc(summary) + "</small>" : ""),
        () => select(name), "commandRow", label);
    }).join("") + "</div>");
}
async function skills(p) {
  const list = await skillList(p);
  if (current !== p) return;
  sheet(
    "Skills",
    list.length
      ? card(
          [...new Set(list)]
            .map((s) =>
              cell("sparkles", s, () => {
                dismiss();
                append((p.kind === "codex" ? "$" : "/") + s + " ");
              }),
            )
            .join(""),
        )
      : "未找到 SKILL.md",
  );
}
// Inventory objects are replaced on each refresh. Bind a draft to the
// originally opened live terminal/process, not just a reused pane number.
// Conversation switches (/new, /clear, /resume) stay in the same terminal.
const targetID = (p) =>
  JSON.stringify([
    p.key,
    p.host?.id,
    p.host?.addr,
    p.host?.port,
    p.host?.user,
    p.host?.fp,
    p.host?.jump,
    p.host?.socket ?? p.host?.sock,
    p.backend,
    p.agent,
    p.kind,
    p.workspace,
    p.terminal,
    p.pid,
    p.command,
    p.serverPid,
    p.serverStart,
    p.windowID,
    p.core?.id,
    p.core?.session,
  ]);
// Underlying live terminal identity, stable when a user-opened shell starts a
// foreground program or promotes to an Agent (e.g. typing `pi` in a new shell).
// Only used for shell panes (!p.agent); Agent targets always require targetID().
const terminalIdentity = (p) =>
  JSON.stringify([
    p.key,
    p.host?.id,
    p.host?.addr,
    p.host?.port,
    p.host?.user,
    p.host?.fp,
    p.host?.jump,
    p.host?.socket ?? p.host?.sock,
    p.backend,
    p.workspace,
    p.terminal,
    p.pid,
    p.serverPid,
    p.serverStart,
    p.windowID,
    p.core?.id,
    p.core?.session,
  ]);
const staleAgent = "会话已结束或目标已改变，未发送。请返回列表重新打开。";
// Read the selected backend directly. A regular inventory() can skip a busy
// host, and probing unrelated services and repositories can take much longer.
async function freshPane(host, backend, id) {
  let items, terminal;
  if (backend === "tmux") {
    items = fromTmux(host, await exec(host, tmuxInventoryCommand()));
  } else if (backend === "core") {
    items = (await coreInventory(host)) || [];
  } else if (backend === "herdr") {
    const { snapshot } = await rpc(host, "session.snapshot");
    const agents = snapshot.agents.filter(a => a.pane_id === id);
    if (agents.length > 1) throw Error(staleAgent);
    terminal = agents[0]?.terminal_id;
    items = fromSnapshot(host, snapshot);
  } else throw Error("该会话不支持 Agent 操作");
  const matches = items.filter(x => x.id === id);
  if (matches.length !== 1 || (terminal != null && terminal !== matches[0].terminal)) throw Error(staleAgent);
  return matches[0];
}

function matchesAgentNotification(p, {kind, terminal = "", session = "", identity, pathSession = false}) {
  if (!p.agent || p.kind !== kind || String(p.terminal ?? "") !== terminal) return false;
  // A tmux shell can outlive its foreground job. Core can recycle an address.
  if (p.backend === "tmux" && !p.foreground) return false;
  if (p.backend === "core" && (!p.pid || p.created == null)) return false;
  if (identity) {
    if ((p.session?.value ?? "") !== session) return false;
    return identity === targetID(p);
  }
  if (p.backend === "herdr" && pathSession === true && !session && p.session?.kind === "path") {
    return !!terminal.trim();
  }
  if ((p.session?.value ?? "") !== session) return false;
  // The background hook provides a Herdr terminal and, when present, an
  // ID-valued session. Never downgrade a path or a changed session to a pane.
  return p.backend === "herdr" && (!p.session || (p.session.kind === "id" && !!session));
}

async function openAgentNotification(target) {
  if (target?.backend === "bot") return openBotNotification(target);
  if (afterDirectCommit(() => openAgentNotification(target))) return;
  const unavailable = "通知中的 Agent 已不可用，请检查主机连接或从列表重新选择。";
  if (!hosts.length) return toast(unavailable);
  if (overlay.querySelector("[data-edited],[data-busy],#dirPicker")) return toast("请先完成当前编辑或操作。");
  go(0);
  // go(), openPane() and subsequent taps dismiss the sheet, invalidating this
  // request if the user navigates while the remote host is responding.
  const revision = modalRevision;
  const { host, backend, pane, kind, terminal = "", session = "", identity = "" } = target || {};
  const [machine, duplicate] = hosts.filter(h => h.id === host);
  const enabled = () => !demo && machine && !duplicate && !machine.demo && hosts.includes(machine) &&
    machine.online && !machine.removing && !machine.connecting && hostServices(machine).on.has(serviceByBackend[backend]);
  if (![host, backend, pane, kind].every(s => typeof s === "string" && s.trim()) ||
      ![terminal, session, identity].every(s => typeof s === "string") ||
      (backend === "herdr" ? !terminal.trim() : !identity) || !enabled()) return toast(unavailable);

  toast("正在查找 Agent…");
  const previous = machine.items;
  let p;
  try {
    p = await freshPane(machine, backend, pane);
    if (revision === modalRevision && enabled() && p.kind === "devin" && backend === "tmux" && identity === targetID(p))
      await discoverDevin(p);
  } catch {
    if (revision === modalRevision) toast(unavailable);
    return;
  }
  if (revision !== modalRevision) return;
  if (!enabled() || !matchesAgentNotification(p, target)) return toast(unavailable);

  // A background event can arrive before the first poll that sees this pane.
  // Publish just the verified row so other panes keep their poll history.
  if (previous !== machine.items) {
    p = liveRow(p, targetID(p));
    if (!p) return toast(unavailable);
  } else {
    const rows = machine.items ??= [];
    const index = rows.findIndex(x => x.backend === backend && x.id === pane);
    if (index < 0) rows.push(p);
    else {
      const old = rows[index];
      if (old.cwd === p.cwd) Object.assign(p, { branch: old.branch, diff: old.diff });
      rows[index] = p;
    }
  }
  toast("");
  openPane(p);
}

async function verifyPane(p, listTarget = null) {
  const stillHere = () => listTarget ? !current && liveRow(p, listTarget) : current === p;
  if (!stillHere()) throw Error(staleAgent);
  if (demo) return p;
  const local = p.host.items?.find((x) => x.key === p.key);
  if (!p.host.online || !local || targetID(p) !== targetID(local)) throw Error(staleAgent);
  const latest = await confirmPane(p);
  if (!stillHere() || !p.host.online) throw Error(staleAgent);
  return latest;
}
// Ask the host whether this row still names the same program.
async function confirmPane(p) {
  const identity = targetID(p);
  const latest = await freshPane(p.host, p.backend, p.id);
  if (p.kind === "devin" && p.backend === "tmux" && identity === targetID(latest))
    await discoverDevin(latest);
  if (
    p.backend === "tmux" &&
    p.agent &&
    (latest.inMode !== "0" ||
      !latest.pid ||
      !latest.serverPid ||
      !/^(codex|claude|claude-code|gemini|node|opencode|pi|grok|aider|amp|kiro-cli|droid|devin|agy|omp|bun)$/i.test(
        latest.command,
      ))
  )
    throw Error(staleAgent);
  if (identity !== targetID(latest)) throw Error(staleAgent);
  return latest;
}
const tmuxNames = {
  esc: "Escape",
  enter: "Enter",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  tab: "Tab",
  "shift+tab": "BTab",
  "ctrl+c": "C-c",
  "ctrl+d": "C-d",
  backspace: "BSpace",
};
async function agentKey(p, k, expected) {
  const sessionKey = (row) => JSON.stringify(row?.session ?? null);
  const check = row => {
    if (!expected) return;
    const local = liveRow(p, expected.identity);
    if (!expected.active() || !local || local.status !== "blocked" || row.status !== "blocked" ||
        (expected.binding && (approvalBinding(local) !== expected.binding || approvalBinding(row) !== expected.binding)) ||
        (expected.session !== undefined && (sessionKey(local) !== expected.session || sessionKey(row) !== expected.session)) ||
        local.turn !== expected.turn || row.turn !== expected.turn || targetID(row) !== expected.identity)
      throw Error("远端问题已变化，请重新查看");
  };
  let live = await verifyPane(p), screen;
  check(live);
  if (expected && !demo) {
    if (expected.binding) {
      // A plain-text recheck would miss a change to a persistent scope.
      screen = (await readApprovalOutput(p)).replace(/\n+$/, "");
      live = await verifyPane(p);
      check(live);
      const menu = toolApproval(p.kind, screen, live);
      if (!menu?.choices.some(([key]) => key === k) || JSON.stringify(menu) !== expected.menu)
        throw Error("远端请求或选项已变化，请重新查看");
    } else {
      if ((await readOutput(p)).trimEnd() !== expected.text) throw Error("远端问题已变化，请重新查看");
      live = await verifyPane(p);
      check(live);
    }
  }
  if (demo) {
    if (expected !== undefined) {
      p.status = "running";
      p.messages.push("已选择 " + k, "演示已继续。");
      openPane(p, "chat");
    }
    return;
  }
  const willWrite = row => {
    check(row);
    expected?.attempt();
  };
  if (p.backend === "core") return coreKeys(p, [k], willWrite);
  willWrite(live);
  if (p.backend === "tmux") await tmuxAction(live, "send-keys", [k === "ctrl+q" ? "C-q" : tmuxNames[k] || k],
    expected ? live.tmuxStatus : undefined, screen, expected?.active);
  else await rpc(p.host, "agent.send_keys", { target: p.id, keys: [k] });
}
function quickKeys(p) {
  sheet(
    "控制键",
    card(
      Object.entries(tmuxNames)
        .map(([key, label]) =>
          cell("keyboard", label, async () => {
            await agentKey(p, key);
            if (p === current) {
              dismiss();
              toast(label);
            }
          }),
        )
        .join(""),
    ),
  );
}
const renamesTab = p => p.backend === "herdr" && p.tabID != null;
// iOS renames the herdr Tab first, so a refused title rename still leaves it named.
async function renameTab(p, listTarget = null) {
  sheet(
    "重命名标签",
    field("标签名称", "renameTab", p.tabLabel ?? "") +
      btn(
        "保存",
        async () => {
          const field = $("#renameTab");
          const label = field.value.trim();
          if (!label || /[\0-\x1f]/.test(label)) throw Error("请输入有效名称");
          await verifyPane(p, listTarget);
          if (!field.isConnected) return;
          if (!demo) await rpc(p.host, "tab.rename", { tab_id: p.tabID, label });
          p.tabLabel = label;
          if (field.isConnected) dismiss();
          toast("已重命名标签");
          if (!current) refresh();
        },
        "primary",
      ),
  );
}
async function renamePane(p, listTarget = null) {
  sheet(
    "重命名",
    field("名称", "rename", p.name) +
      (renamesTab(p)
        ? '<label class="flex"><input id="renameTabToo" type="checkbox" style="width:auto">同时重命名标签</label>' +
          '<p class="muted">把 Herdr 里这个标签的名称也改成这个名称，只需重命名一次。</p>'
        : "") +
      btn(
        "保存",
        async () => {
          const field = $("#rename");
          const name = field.value.trim();
          if (!name || /[\0-\x1f]/.test(name)) throw Error("请输入有效名称");
          await verifyPane(p, listTarget);
          if (!field.isConnected) return;
          if ($("#renameTabToo")?.checked) {
            try {
              if (!demo) await rpc(p.host, "tab.rename", { tab_id: p.tabID, label: name });
              p.tabLabel = name;
            } catch (e) {
              throw Error("无法重命名标签：" + e.message + " 名称未修改。");
            }
          }
          if (!demo) {
            if (p.backend === "tmux") await tmuxAction(p, "rename-window", ["--", name]);
            else await rpc(p.host, "agent.rename", { target: p.id, name });
          }
          p.name = name;
          const local = p.host.items.find((x) => x.key === p.key);
          if (local && targetID(local) === targetID(p)) local.name = name;
          if (listTarget && !current) {
            if (field.isConnected) dismiss();
            refresh();
          }
          if (current === p) {
            dismiss();
            $(".caption b").textContent = name;
          }
        },
        "primary",
      ),
  );
}
const closingPanes = new Set();
function closePane(p, listTarget = null) {
  question(
    "关闭远端窗格？",
    p.host.name + " · " + p.name + "\n关闭会终止此窗格的程序，未保存的工作可能丢失。",
    "关闭窗格",
    async () => {
      const id = targetID(p);
      if (listTarget ? current || !liveRow(p, listTarget) : current !== p) throw Error(staleAgent);
      if (!demo && !liveRow(p, id)) throw Error(staleAgent);
      // Hide the row now. The host still confirms the target before closing it,
      // and a refusal brings the row back with the reason.
      const row = p.host.items.find((x) => targetID(x) === id);
      closingPanes.add(id);
      clearTermPool((entry) => entry.hostId === p.host.id && entry.identity === id);
      panePreviewCache.delete(previewCacheKey(p.host.id, p.id));
      for (const k of [...chatCache.keys()]) if (k.startsWith(p.host.id + "\0" + id + "\0")) chatCache.delete(k);
      p.host.items = p.host.items.filter((x) => targetID(x) !== id);
      if (current === p) {
        stopDetail(false);
        dismiss();
        render();
        main.scrollTop = scrollTop;
      } else refresh();
      try {
        if (!demo) {
          await confirmPane(p);
          if (p.backend === "tmux") await tmuxAction(p, "kill-pane");
          else if (p.backend === "core") await coreClose(p);
          else await rpc(p.host, "pane.close", { pane_id: p.id });
        }
      } catch (e) {
        closingPanes.delete(id);
        if (row && p.host.online && !p.host.items.some((x) => targetID(x) === id)) p.host.items.push(row);
        refresh();
        throw e;
      }
      // A poll that started before the close can still list the pane.
      setTimeout(() => closingPanes.delete(id), 8000);
      if (isPinned(p)) setPin(p, false);
      saveDraft(p, "");
      uncertainDrafts.delete(targetID(p));
      returnDisabled.delete(targetID(p));
    },
  );
}
// A plain terminal read loses colour, focus attributes and tool IDs. Only offer
// a shortcut for a complete, recognised permission menu with a unique cursor.
// Preserve the original digit even if the product deliberately hides a choice.
function approvalChoices(kind, text, pane) {
  if (toolApprovalKind(kind)) return toolApproval(kind, text, pane)?.choices || [];
  if (demo && text === "是否继续运行测试？\n❯ 1. 继续\n  2. 停止") return [["1", "继续"], ["2", "停止"]];
  const rows = text.split(/\r?\n/).slice(-48).map(row => row.trim());
  if (rows.some(r => r.length > 2048 || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(r))) return [];
  const clipped = s => /…|\.\.\./.test(s);
  if (kind === "grok") {
    const footer = rows.pop()?.match(/^1\/([345]):select\s+│\s+Tab:next option\s+.*Ctrl\+c:cancel\s+│\s+Esc:scrollback$/);
    if (rows[rows.length-1] === "") rows.pop();
    if (!footer || rows.pop() !== "┃") return [];
    const menu = rows.slice(-Number(footer[1])).map(r => /^┃\s+([1-5]) \(([●○])\) (.+)$/.exec(r));
    if (menu.length !== Number(footer[1]) || !menu.every((m,i) => m && +m[1] === i+1) ||
        menu.filter(m => m[2] === "●").length !== 1 ||
        !menu[0][3].endsWith("(always-approve mode)") ||
        !rows.slice(0,-menu.length).some(r => /^┃\s+›\s+./.test(r))) return [];
    const context = rows.slice(0,-menu.length);
    if (context.some(r => /^┃\s+[›│]/.test(r) && clipped(r))) return [];
    if (menu.length === 4 ? !context.some(r => /^┃\s+›\s+Allow Edit to .+\?$/.test(r))
                          : !context.some(r => /^┃\s+│\s+./.test(r))) return [];
    const labels = menu.map(m => m[3]);
    const allow = labels.findIndex(s => /^Yes(?:, proceed)?$/.test(s));
    if (allow < 1 || labels[allow+1] !== "No, reject (type to add feedback)" ||
        (allow+2 < labels.length && !/^Never allow: .+/.test(labels[allow+2]))) return [];
    return menu.filter(([,key,,title]) => +key === allow+1 || +key === allow+2 ||
      (+key === allow && (/^Always allow: .+/.test(title) && !/…|\.\.\./.test(title) ||
        title === "Yes, allow all edits during this session"))).map(([,key,,title]) => [key,title]);
  }
  const numbered = /^([❯›>]?)\s*([1-9])\. (.+)$/;
  let first = rows.length - 1;
  while (first > 0 && numbered.exec(rows[first])?.[2] !== "1") first--;
  if (first <= 0) return [];
  const labels = [], cursors = [];
  let i = first;
  for (; i < rows.length; i++) {
    const m = numbered.exec(rows[i]);
    if (!m) break;
    if (+m[2] !== labels.length+1 || /…|\.\.\./.test(m[3])) return [];
    if (m[1]) cursors.push(m[1]);
    labels.push(m[3]);
  }
  if (cursors.length !== 1 || labels.length < 2 || labels.length > 4) return [];
  const before = rows.slice(0,first).filter(Boolean);
  const question = before[before.length-1];
  const footer = rows.slice(i).filter(Boolean).join("\n");
  const last = labels[labels.length-1];
  const middle = labels.slice(1,-1);
  if (kind === "claude" || kind === "claude-code") {
    const heading = before.map(s => /^(Bash command|Read file|Create file|Edit file|Fetch)$/.test(s)).lastIndexOf(true);
    if (heading < 0 || before.slice(heading).some(clipped) || !before.slice(heading+1,-1).some(s => !/^[╌─]+$/.test(s))) return [];
    if (cursors[0] !== "❯" || !/^Do you want to (proceed|make this edit to .+|create .+|allow Claude to fetch this content)\?$/.test(question) ||
        labels[0] !== "Yes" || !middle.every(s => /^Yes, and (always allow .+|don't ask again for .+|switch to .+)$/.test(s)) ||
        !(last === "No" && footer === "Esc to cancel · Tab to amend" ||
          last === "No, and tell Claude what to do differently (esc)" && !footer)) return [];
  } else if (kind === "codex") {
    const request = before.map(s => /^(Would you like to (run the following command|make the following edits)|Do you want to approve network access to "[^"]+")\?$/.test(s)).lastIndexOf(true);
    if (request < 0 || before.slice(request).some(clipped) || cursors[0] !== "›") return [];
    const body = before.slice(request+1);
    if (before[request].includes("following command") && !body.some(s => /^\$ \S/.test(s))) return [];
    if (before[request].includes("following edits") && !body.some(s => /^Destination: \S/.test(s))) return [];
    if (labels[0] !== "Yes, proceed (y)" || !middle.every(s => /^Yes, and don't ask again for .+ \([ap]\)$/.test(s)) ||
        last !== "No, and tell Codex what to do differently (esc)" || footer !== "Press enter to confirm or esc to cancel") return [];
  } else if (kind === "agy") {
    if (cursors[0] !== ">" || !/^↑\/↓ Navigate · (?:tab Amend · ctrl\+g edit\/expand command|f full diff)\nesc to cancel(?: .*)?$/.test(footer)) return [];
    if (question === "Run this command?") {
      const prompt = before.lastIndexOf("Requesting permission for:");
      if (prompt < 0 || prompt >= before.length-2 || before.slice(prompt).some(clipped) || !footer.includes("tab Amend") ||
          labels[0] !== "Yes, run command" || last !== "No, cancel" ||
          !middle.every(s => /^Yes, and always allow .+/.test(s))) return [];
    } else {
      const header = before.lastIndexOf(question === "Accept this file edit?" ? "Pending edit" : "Create file");
      if (header < 0 || header >= before.length-2 || !before.slice(header+1,-1).find(s => !/^─+$/.test(s))?.startsWith("/") ||
          before.slice(header).some(clipped) || !(labels.length === 2 && footer.includes("f full diff") &&
      (question === "Accept this file edit?" && labels[0] === "Yes, accept this change" && last === "No, reject this change" ||
       question === "Allow creation of this file?" && labels[0] === "Yes, allow creation" && last === "No, deny creation"))) return [];
    }
  } else return [];
  return labels.map((label,i) => [String(i+1),label]);
}
const approvalWrites = new Set();
// A full page redraw or terminal reconnect can remount a submitted card.
// Keep the last attempted call per target, including uncertain deliveries.
const attemptedApprovals = new Map();
function blockedCard(p, text, snapshot = p) {
  const panel = $("#blocked");
  const turn = snapshot.turn;
  if (!panel || p !== current) return;
  const isTool = toolApprovalKind(p.kind);
  const request = isTool && toolApproval(p.kind, text, snapshot);
  const binding = request && approvalBinding(snapshot);
  const menu = request && JSON.stringify(request);
  const shown = request ? JSON.stringify([binding,menu]) : text;
  if (panel.approvalScreen === shown && panel.approvalTurn === turn) return;
  panel.approvalScreen = shown;
  panel.approvalTurn = turn;
  const identity = targetID(p);
  const choices = isTool ? request?.choices || [] : approvalChoices(p.kind, text);
  const excerpt = request?.body || (isTool ? approvalPlain(text) : text).split("\n").slice(-48).join("\n");
  const ready = performance.now() + (p.kind === "omp" ? 650 : 0);
  const token = request && JSON.stringify([binding,turn,request.title,request.body]);
  let submitted = token && attemptedApprovals.get(identity) === token ? "已尝试发送，请在实时终端核对结果。" : "";
  const view = () => {
    let revision;
    const active = () => current === p && !document.hidden && panel === $("#blocked") &&
      panel.approvalScreen === shown && panel.approvalTurn === turn && revision === modalRevision;
    const choose = async key => {
      if (submitted || approvalWrites.has(identity)) return;
      approvalWrites.add(identity);
      try {
        // A transport timeout can occur after the key has reached the terminal.
        // Only allow a retry if validation failed before dispatch.
        const attempt = () => {
          submitted = "尚未确认结果，请查看实时终端。";
          if (token) {
            attemptedApprovals.set(identity,token);
            if (attemptedApprovals.size > 100) attemptedApprovals.delete(attemptedApprovals.keys().next().value);
          }
        };
        // OMP ignores Ctrl+Q in the first 500 ms after drawing an approval.
        const delay = ready - performance.now();
        if (key === "ctrl+q" && delay > 0) await new Promise(resolve => setTimeout(resolve,delay));
        if (!active()) throw Error("远端问题已变化，请重新查看");
        if (token && attemptedApprovals.get(identity) === token) return;
        await agentKey(p, key, {
          text, turn, active, identity, attempt, binding, menu,
          session: JSON.stringify(snapshot.session ?? null),
        });
        submitted = "已发送选择，等待终端更新。";
        if (active()) dismiss();
      } catch (err) {
        if (submitted && active()) view();
        throw err;
      } finally {
        approvalWrites.delete(identity);
      }
    };
    sheet(
      request?.title || "等待回应",
      '<div class="approval">' +
        (request ? '<div class="label approvalTarget">' + esc(p.host.name + " · " + snapshot.cwd) + '</div>' : "") +
        '<pre>' + esc(excerpt) + "</pre>" +
        (submitted ? '<p class="muted">' + submitted + '</p>' :
         choices.length ? card(choices.map(([key, title]) =>
           request ? cell(key === "esc" ? "x" : "check", title, () => choose(key), "") :
             cell("", key + ". " + title, () => choose(key))).join("")) :
         '<p class="muted">请在实时终端核对完整请求并操作。</p>') + "</div>" +
        btn("查看实时终端", () => showAgentSurface(p, "terminal"), "secondary"),
    );
    revision = modalRevision;
  };
  mount(panel, btn(icon("message-square-code") + " 等待回应 " + icon("chevron-right"), view, "answer"));
}
// Pi shows its trust prompt before it reports a session. Read the screen
// only in that window, and recheck the prompt just before the keys go out.
function piTrustAwaiting(p) {
  return p.kind === "pi" && !p.session?.value && ["herdr","tmux","core"].includes(p.backend) &&
    p.status !== "working" && p.status !== "blocked";
}
const piTrustWrites = new Set();
function piTrustCard(p, raw) {
  const panel = $("#blocked");
  if (!panel || p !== current) return;
  const dialog = piTrust(raw);
  if (!dialog) {
    if (panel.piTrust) {
      mount(panel, "");
      delete panel.piTrust;
    }
    return;
  }
  if (panel.piTrust === dialog.fingerprint) return;
  panel.piTrust = dialog.fingerprint;
  delete panel.approvalScreen;
  const identity = targetID(p);
  let submitted = "";
  const view = () => {
    let revision;
    const active = () => current === p && !document.hidden && panel === $("#blocked") &&
      panel.piTrust === dialog.fingerprint && revision === modalRevision;
    const choose = async index => {
      if (submitted || piTrustWrites.has(identity)) return;
      piTrustWrites.add(identity);
      try {
        const changed = "远端问题已变化，请重新查看";
        let live = await verifyPane(p);
        if (!active() || targetID(live) !== identity || !piTrustAwaiting(live)) throw Error(changed);
        const fresh = demo ? dialog : piTrust(await readApprovalOutput(live));
        if (fresh?.fingerprint !== dialog.fingerprint || !active()) throw Error(changed);
        const keys = index < 0 ? ["esc"] : piTrustKeys(fresh, index);
        submitted = "尚未确认结果，请查看实时终端。";
        if (demo) {}
        else if (live.backend === "core") await coreKeys(live, keys);
        else if (live.backend === "tmux") await tmuxAction(live, "send-keys", keys.map(k => tmuxNames[k] || k));
        else await rpc(live.host, "agent.send_keys", { target: live.id, keys });
        submitted = "已发送选择，等待终端更新。";
        if (active()) dismiss();
      } catch (err) {
        if (submitted && active()) view();
        throw err;
      } finally {
        piTrustWrites.delete(identity);
      }
    };
    sheet(
      "Pi · 信任项目文件夹？",
      '<div class="approval">' +
        '<div class="label approvalTarget">' + esc(p.host.name) + '</div>' +
        "<pre>" + esc(dialog.path) + "</pre>" +
        '<p class="muted">信任后，Pi 会加载项目里的 .pi 设置和资源、安装缺少的项目包，并运行项目扩展。</p>' +
        (submitted ? '<p class="muted">' + submitted + "</p>" :
          card(dialog.options.map((o, i) =>
            cell(o.label.startsWith("Do not") ? "x" : o.label.startsWith("Trust parent") ? "folder" : "check",
              piTrustLabel(o.label), () => choose(i), "", o.label)).join("") +
            cell("x", "取消 · Esc", () => choose(-1), ""))) +
        "</div>" +
        btn("查看实时终端", () => showAgentSurface(p, "terminal"), "secondary"),
    );
    revision = modalRevision;
  };
  mount(panel, btn(icon("folder") + " 信任项目文件夹？ " + icon("chevron-right"), view, "answer"));
}
const example =
  "**检查结果**\n\n已检查库存同步逻辑。重试时，同一条记录可能重复写入。现在按事件 ID 去重，并保留第一次成功的结果。\n\n~~~js\nconst seen = new Set();\nfor (const item of events) {\n  if (seen.has(item.id)) continue;\n  seen.add(item.id);\n  await apply(item);\n}\n~~~\n\n**测试**\n\n• 覆盖了重复事件、空列表和重试场景。\n• npm test 通过，12 个测试全部成功。\n\n检查报告已保存到 `out/report`，可在「更改」中查看文件差异。";
// All markup is local. Host text and code stay inert, including HTML in fences.
// Only a complete project-relative reference is actionable. Never make URLs,
// flags, media, absolute paths or parent references into remote file commands.
function chatFilePath(token, explicit) {
  if (token.length > 1024) return "";
  const path = token.replace(/(?::\d+(?:-\d+)?)+$/, "").replace(/^\.\//, "");
  if (!path || path.length > 1024 || path.startsWith("-") ||
      !/^[\p{L}\p{N}._+/-]+$/u.test(path) ||
      path.split("/").some((part) => !part || part === "." || part === "..") ||
      /\.(png|jpe?g|gif|webp|mp4|mov|svg|heic)$/i.test(path)) return "";
  const file = /(?:^|\/)(?:[^/]+\.[a-z][a-z0-9]*|README|LICENSE|Makefile|Dockerfile)$/.test(path);
  return explicit ? (file || path.includes("/") ? path : "") : file && token.includes("/") ? path : "";
}
function chatFileToken(token, explicit) {
  const path = chatFilePath(token, explicit);
  return path
    ? '<button type="button" class="chat-file" data-chat-file="' + esc(path) + '">' + esc(token) + "</button>"
    : esc(token);
}
function chatInline(text) {
  return text.split(/(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*)/g).map((part, i) => {
    if (i % 2) return part.startsWith("**")
      ? "<b>" + chatInline(part.slice(2, -2)) + "</b>"
      : "<code>" + chatFileToken(part.slice(1, -1), true) + "</code>";
    return part.split(/([\s"'()\[\]{}<>,，。；：、！？（）【】「」『』《》“”‘’]+)/u)
      .map((token, index) => {
        if (index % 2 || token.length > 1024 || !token.includes("/")) return esc(token);
        const bare = token.replace(/[.:;!?]+$/, "");
        return chatFileToken(bare, false) + esc(token.slice(bare.length));
      }).join("");
  }).join("");
}

// Walk every directory by descriptor, rejecting symlinks (including the work
// directory itself). Only open a regular, bounded, UTF-8 file for reading.
// Python isolation keeps site hooks and imports in the project out of the reader.
const chatFileReader = [
  "import os,sys,stat",
  "root,path=sys.argv[1:]",
  "parts=root[1:].split('/')+path.split('/')",
  "if not root.startswith('/') or any(s in ('','.','..') for s in parts): sys.exit(1)",
  "flags=os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_NOCTTY",
  "fd=os.open('/',flags|os.O_DIRECTORY)",
  "for part in parts[:-1]:",
  " child=os.open(part,flags|os.O_DIRECTORY,dir_fd=fd)",
  " os.close(fd); fd=child",
  "if not stat.S_ISREG(os.stat(parts[-1],dir_fd=fd,follow_symlinks=False).st_mode): sys.exit(1)",
  "file=os.open(parts[-1],flags,dir_fd=fd)",
  "info=os.fstat(file)",
  "if not stat.S_ISREG(info.st_mode) or info.st_size>262144: sys.exit(1)",
  "data=os.fdopen(file,'rb').read(262145)",
  "if len(data)>262144 or b'\\0' in data: sys.exit(1)",
  "data.decode('utf-8')",
  "sys.stdout.buffer.write(data)",
].join("\n");
function chatFileCommand(cwd, path) {
  if (!cwd?.startsWith("/") || cwd === "/" || /[\x00-\x1f]/.test(cwd) || !path || chatFilePath(path, true) !== path)
    throw Error("不支持该路径");
  return "python3 -I -S -c " + quote(chatFileReader) + " " + quote(cwd) + " " + quote(path);
}
async function chatFilePreview(p, el, link) {
  const source = chatSources.get(el), path = link.dataset.chatFile;
  if (!source || overlay.childElementCount || window.getSelection()?.toString() ||
      !path || chatFilePath(path, true) !== path) return;
  const same = () => el.isConnected && current === p && mode === "chat" && p.host.online &&
    knownHost(p.host) && targetID(p) === source.target && p.cwd === source.cwd &&
    p.host.items?.some(x => targetID(x) === source.target && x.cwd === source.cwd);
  if (!same()) return toast(staleAgent);
  const cwd = p.cwd?.replace(/\/$/, "");
  mount(overlay,
    '<section class="sheet chat-file-preview" role="dialog" aria-label="文件预览"><div class="chat-file-bar">' +
    btn("完成", dismiss, "blue") + '<div class="clip"><b>' + esc(path.split("/").pop()) +
    '</b><small>只读</small></div>' +
    ib("ellipsis", () => { menu.hidden = !menu.hidden; }, "文件操作", "round") +
    '</div><div class="chat-file-menu" hidden></div><pre>正在读取…</pre></section>');
  const panel = $(".chat-file-preview"), menu = $(".chat-file-menu"), body = panel.querySelector("pre");
  panel.querySelector("button.round").disabled = true;
  panel.addEventListener("click", e => {
    if (!e.target.closest("button, .chat-file-menu")) menu.hidden = true;
  });
  try {
    let text;
    if (demo) {
      if (path !== "out/report") throw Error();
      text = "库存同步检查\n\n按事件 ID 去重。重复事件只处理一次。\n12 项测试全部通过。";
    } else {
      const live = await verifyPane(p);
      if (!panel.isConnected) return;
      if (!same() || live.cwd !== source.cwd) throw Error();
      text = await exec(p.host, chatFileCommand(cwd, path));
    }
    if (!panel.isConnected) return;
    if (!same()) throw Error();
    body.textContent = text || "空文件";
    panel.querySelector("small").textContent = new TextEncoder().encode(text).length + " 字节 · 只读";
    const check = () => {
      if (panel.isConnected && same()) return true;
      if (panel.isConnected) dismiss();
      toast(staleAgent);
      return false;
    };
    mount(menu, cell("copy", "复制路径", async () => {
      if (!check()) return;
      menu.hidden = true;
      await call("copy", { text: cwd.replace(/^~\//, p.host.home + "/") + "/" + path });
      toast("路径已复制");
    }, "") + cell("square-pen", "将路径添加到消息", () => {
      if (!check() || !$("#draft")) return;
      if ($("#draft").composing) return toast("请先完成输入法选字");
      dismiss();
      append(path);
    }, ""));
    panel.querySelector("button.round").disabled = false;
  } catch {
    if (panel.isConnected) body.textContent = same()
      ? "无法读取。仅支持工作目录内的普通 UTF-8 文件，最大 256 KiB。请检查文件、权限及主机 Python 3。"
      : staleAgent;
  }
}
// Diagrams. The renderer is large, so it loads with the first one; until then, and when it cannot draw, the source shows.
let diagramLoad;
const diagramsDrawn = new Map();
function drawDiagram(source) {
  const room = Math.min(innerWidth, 820) - 64, key = room + "\n" + source;
  if (!diagramsDrawn.has(key)) {
    let html = "";
    try {
      const { svg, width } = pele.render(source, { links: false, images: false, maxWidth: room, idPrefix: "d" + diagramsDrawn.size + "-" });
      // A wide one shrinks until its words get hard to read, then it scrolls.
      html = svg.replace('style="', 'style="min-width:' + Math.round(Math.min(width, Math.max(room, width * .8)) * .98) + "px;");
    } catch { /* not a diagram it knows */ }
    if (diagramsDrawn.size > 60) diagramsDrawn.clear();
    diagramsDrawn.set(key, html);
  }
  return diagramsDrawn.get(key);
}
function diagramHTML(source, index) {
  const svg = window.pele ? drawDiagram(source) : "";
  if (svg) return '<div class="chat-diagram" role="button" tabindex="0" aria-label="放大看图" data-diagram="' + esc(source) + '">' + svg + "</div>";
  const pending = !window.pele;
  if (pending) diagramLoad ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.onload = resolve;
    script.onerror = reject;
    script.src = "pele.js";
    document.head.append(script);
  }).then(() => {
    for (const pre of document.querySelectorAll("pre[data-pending]")) pre.outerHTML = diagramHTML(pre.querySelector("code").textContent, pre.dataset.code);
  }, () => { diagramLoad = undefined; });
  return '<pre data-code="' + index + '"' + (pending ? " data-pending" : "") + '><span class="chat-language">' + (pending ? "正在画图…" : "这张图画不出来，这是原文") + "</span><code>" + esc(source) + "</code></pre>";
}
function openDiagram(source) {
  mount(overlay, '<section class="sheet diagram-view" role="dialog" aria-label="图"><div class="bar"><h2 class="grow">图</h2>' +
    ib("copy", () => call("copy", { text: source }).then(() => toast("图的原文已复制")).catch(showError), "复制图的原文", "round") +
    ib("x", dismiss, "关闭", "round") + '</div><div class="diagram-canvas"></div></section>');
  pele.mount($(".diagram-canvas"), source, { links: false, images: false, autoDirection: false, zoom: { always: true, maxScale: 5, controls: false }, onRender: ({ width, height }) => $(".diagram-canvas").style.setProperty("--ratio", width / height) });
}
const diagramTap = (e) => {
  const el = e.target.closest?.("[data-diagram]");
  if (!el || e.type === "keydown" && e.key !== "Enter") return;
  if (!window.getSelection()?.toString()) openDiagram(el.dataset.diagram);
};
document.addEventListener("click", diagramTap);
document.addEventListener("keydown", diagramTap);

// A drawing made of characters needs a grid: a Chinese character is two cells wide, whatever font the phone takes it from.
const wideChar = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;
const drawnWithText = (code) => /[^\x00-\x7f]/.test(code) && (/[\u2500-\u257f]/.test(code) || code.split("\n").filter((line) => /^\s*\|.*\|\s*$|^\s*[|v^]\s*$|--+>|<--+|\+--+/.test(line)).length > 2);
const onGrid = (code) => Array.from(code, (c) => /[\x00-\x7f]/.test(c) ? esc(c) : '<i class="' + (wideChar.test(c) ? "w2" : "w1") + '">' + esc(c) + "</i>").join("");
function formatChat(text) {
  const blocks = [];
  let fence, language, indent = 0, lines = [], codeIndex = 0;
  const flush = () => {
    if (!lines.length && !fence) return;
    const content = lines.join("\n");
    if (!fence) blocks.push('<div class="chat-paragraph">' + chatInline(content) + "</div>");
    else if (/^mermaid$/i.test(language) && content.trim()) blocks.push(diagramHTML(content, ++codeIndex));
    else {
      const grid = drawnWithText(content);
      blocks.push('<pre data-code="' + ++codeIndex + '"' + (grid ? ' class="chat-grid"' : "") + ">" +
        (language ? '<span class="chat-language">' + esc(language) + "</span>" : "") +
        "<code>" + (grid ? onGrid(content) : esc(content)) + "</code></pre>");
    }
    lines = [];
  };
  const cells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => chatInline(cell.trim().replace(/\\\|/g, "|")));
  const all = text.split(/\r?\n/);
  for (let n = 0; n < all.length; n++) {
    const line = all[n];
    if (fence) {
      if (line.trim() === fence) {
        flush();
        fence = null;
      } else lines.push(line.slice(Math.min(indent, line.search(/\S|$/))));
      continue;
    }
    const match = /^(\s*)(\x60{3,}|~{3,})(.*)$/.exec(line);
    const heading = /^ {0,3}(#{1,6})\s+(.+)$/.exec(line);
    const item = /^(\s*)([-*+•]|\d{1,6}[.)])\s+(.+)$/.exec(line);
    if (match) {
      flush();
      indent = match[1].length;
      fence = match[2];
      language = match[3].trim().split(/\s+/)[0];
    } else if (/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flush();
      blocks.push("<hr>");
    } else if (line.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(all[n + 1] ?? "") && all[n + 1].includes("|")) {
      flush();
      const rows = [], head = cells(line), row = (list, tag) => "<tr>" + head.map((_, i) => "<" + tag + ">" + (list[i] ?? "") + "</" + tag + ">").join("") + "</tr>";
      for (n += 2; n < all.length && all[n].includes("|"); n++) rows.push(row(cells(all[n]), "td"));
      n--;
      blocks.push('<div class="chat-table"><table><thead>' + row(head, "th") + "</thead><tbody>" + rows.join("") + "</tbody></table></div>");
    } else if (/^ {0,3}>/.test(line)) {
      flush();
      const said = [];
      for (; n < all.length && /^ {0,3}>/.test(all[n]); n++) said.push(all[n].replace(/^ {0,3}> ?/, ""));
      n--;
      blocks.push('<blockquote class="chat-quote">' + chatInline(said.join("\n")) + "</blockquote>");
    } else if (item) {
      flush();
      const label = /^\d/.test(item[2]) ? item[2] : "•", depth = Math.min(4, Math.floor(item[1].replace(/\t/g, "    ").length / 2));
      blocks.push('<div class="chatItem"' + (depth ? ' style="margin-left:' + depth * 16 + 'px"' : "") + '><span>' + label + '</span><div>' + chatInline(item[3]) + '</div></div>');
    } else if (heading) {
      flush();
      blocks.push('<div role="heading" aria-level="' + heading[1].length + '">' + chatInline(heading[2]) + "</div>");
    } else if (!line.trim()) flush();
    else lines.push(line);
  }
  flush();
  return blocks.join("");
}

// Keep the original message outside the DOM. A selection menu issued for one
// render may never copy the next conversation, even if row indices coincide.
const chatSources = new WeakMap();
const foldFinishedTurns = () => localStorage.foldFinishedTurns !== "0";
const expandedSteps = new WeakSet();
const expandedTools = new WeakSet();
function rememberChatGroup(el, group) {
  const first = chatSources.get(el)?.rows[Number(group.dataset.step)];
  if (!first) return;
  const expanded = group.matches(".chatTools") ? expandedTools : expandedSteps;
  if (group.open) expanded.add(first);
  else expanded.delete(first);
}
let chatRender = 0;
function chatRows(el, rows, finished = false) {
  // A poll can replace the DOM between a tap and the queued toggle event.
  for (const group of el.querySelectorAll("details[data-step]")) rememberChatGroup(el, group);
  const token = ++chatRender;
  chatSources.set(el, { token, rows, target: targetID(current), cwd: current.cwd });
  const messages = rows.map(({ role, text, status }, i) => {
    const row = '<div data-message="' + i + '" class="';
    if (role === "tool") return row + 'chatTool' + (status === "失败" ? " failed" : "") + '">' +
      icon("wrench") + "<span>" + esc(text) + "</span></div>";
    return row + (role === "user" ? "me" : "chat-answer") + '">' +
      (role === "user" ? esc(text) : formatChat(text)) + "</div>";
  });
  function group(start, end, tools, title) {
    const open = (tools ? expandedTools : expandedSteps).has(rows[start]) ? " open" : "";
    messages[start] = '<details class="' + (tools ? "chatTools" : "chatSteps") +
      '" data-step="' + start + '"' + open + '><summary>' + title + "</summary>" + messages[start];
    messages[end - 1] += "</details>";
  }
  // Tool disclosures are independent of the turn. Keep the newest call
  // out of a live group until the next call, reply, or end arrives.
  for (let i = 0; i < rows.length;) {
    if (rows[i].role !== "tool") { i++; continue; }
    const start = i;
    while (rows[i]?.role === "tool") i++;
    const live = i === rows.length && !finished && !rows[i - 1].ending;
    const end = live ? i - 1 : i;
    if (end - start >= 2) {
      const failed = rows.slice(start, end).filter(r => r.status === "失败").length;
      group(start, end, true, (end - start) + " 次工具调用" + (failed ? " · " + failed + " 次失败" : ""));
    }
  }
  // A partial page, interrupted turn, or tool-only tail has no confirmed
  // final answer. For explicit phases, keep every block of the final answer.
  if (foldFinishedTurns()) for (let i = 0; i < rows.length; i++) {
    if (rows[i].role !== "user") continue;
    const start = i + 1;
    let next = start;
    while (next < rows.length && rows[next].role !== "user") next++;
    const last = rows[next - 1];
    if (last.role !== "assistant" || last.phase === "commentary" || last.ending === "failed" ||
        (next === rows.length && !finished && last.ending !== "done")) continue;
    let answer = next - 1;
    const tools = rows.slice(start, next).some(r => r.role === "tool");
    while (answer > start && rows[answer - 1].role === "assistant" &&
        (rows[answer - 1].phase === "final_answer" || (tools && !rows[answer - 1].phase && !last.phase))) answer--;
    if (answer > start)
      group(start, answer, false, (answer - start) + (tools ? " 个中间步骤" : " 条中间回复"));
  }
  return messages.join("");
}
function selectedChatText() {
  const sel = window.getSelection(), el = $("#screen.chat");
  const source = el && chatSources.get(el);
  if (!source || !sel?.rangeCount || sel.isCollapsed || overlay.childElementCount || document.hidden ||
      document.activeElement?.matches("textarea, input") || !current || source.target !== targetID(current)) return;
  const row = sel.anchorNode?.parentElement?.closest("[data-message]");
  if (!row || !el.contains(row) || !row.contains(sel.focusNode)) return;
  const i = Number(row.dataset.message);
  const message = source.rows[i]?.text;
  if (!message) return;
  const pre = sel.anchorNode.parentElement.closest("pre[data-code]");
  const code = pre?.contains(sel.focusNode) ? pre.querySelector("code")?.textContent : "";
  return { token: source.token + ":" + i + ":" + (code ? pre.dataset.code : "0"), message, code };
}
function chatSelectionToken() {
  return selectedChatText()?.token || "";
}
function copyChatSelection(token, codeOnly) {
  const target = selectedChatText();
  if (!target || target.token !== token || (codeOnly && !target.code)) return false;
  call("copy", { text: codeOnly ? target.code : target.message })
    .then(() => toast(codeOnly ? "代码已复制" : "消息已复制"))
    .catch(showError);
  window.getSelection().removeAllRanges();
  return true;
}
// A second demo conversation exercises long replies, multiple prompts and partial counts.
const inventoryConversation = [
  "检查库存模块，盘点和账面数量不一致时应该怎么处理？",
  "现有的 `applyMovements` 可以逐项调整库存。建议先算出差额，再交给它处理，这样可以保留每次调整的记录。",
  "请在 stock.js 中增加 reconcile 函数。只盘点部分商品时，不要动未盘点的库存。补上测试，先不用提交。",
  [
    "已添加 `reconcile`，它返回调整记录和盘点摘要，原始库存保持不变。", "",
    "### 示例", "---", "~~~js",
    'import { reconcile, applyMovements } from "./src/stock.js";', "",
    "const stock = { bolt: 120, nut: 80, washer: 40 };",
    "const counts = { bolt: 117, nut: 80, gasket: 6 };", "",
    "const { corrections, summary } = reconcile(stock, counts);", "",
    "// corrections",
    '// [ { sku: "bolt", delta: -3 },',
    '//   { sku: "gasket", delta: 6 } ]', "",
    "// summary",
    "// { checked: 3, drifted: 2, surplus: 6,",
    '//   shortage: 3, uncounted: ["washer"] }', "",
    "applyMovements(stock, corrections);",
    "// { bolt: 117, nut: 80, washer: 40, gasket: 6 }", "",
    "reconcile({ bolt: 5 }, { bolt: 5 });",
    "// { corrections: [], summary: { checked: 1,",
    "//   drifted: 0, surplus: 0, shortage: 0, uncounted: [] } }",
    "~~~", "",
    "- **差额可以直接入账。** 每个数量有出入的 SKU 都会生成一条 `{ sku, delta }` 记录，差额等于实盘数减去账面数。新发现的商品按账面数为 0 计算。",
    "- **保留未盘点的库存。** 本次没有清点的商品会列在 `summary.uncounted` 里。只有明确录入 `0`，才表示这件商品已经没有库存。",
    "- **分别统计盘盈和盘亏。** `checked` 和 `drifted` 记录商品种类数，`surplus` 和 `shortage` 则分别累计多出和缺少的件数，避免相互抵消。", "",
    "`npm test` 的 4 项测试全部通过，包括新增的 3 项 `reconcile` 测试。改动已留在工作区，等待审核。",
  ].join("\n"),
];
function demoChat(p) {
  if (!p.messages) p.messages = p.group === "stock-reconcile" ? inventoryConversation.slice() :
    ["请检查 " + p.group + "，修复重复处理的问题。", example];
  return chatRows($("#screen"), p.messages.map((text, i) => ({ role: i % 2 ? "assistant" : "user", text })));
}
function chatNavigation(el, pages = {}) {
  const group = $(".chatJump > div"), [up, down] = group.children;
  let following = true, cachedCeiling = null, scrollRaf = 0;
  let lastUp = null, lastDown = null, lastGroup = null;
  const measureCeiling = () => {
    cachedCeiling = el.getBoundingClientRect().top + (parseFloat(getComputedStyle(el).paddingTop) || 0);
    return cachedCeiling;
  };
  const ceiling = () => cachedCeiling ?? measureCeiling();
  const sync = () => {
    if (!el.isConnected) return;
    following = el.scrollHeight - el.clientHeight - el.scrollTop < 3;
    const first = el.querySelector(".me");
    const nextUp = (!first || first.getBoundingClientRect().top >= ceiling() - 2) &&
      !(el.scrollTop > 2 && el.querySelector(".chat-earlier"));
    const nextDown = following && !pages.newer;
    const nextGroup = nextUp && nextDown;
    if (nextUp !== lastUp) up.hidden = lastUp = nextUp;
    if (nextDown !== lastDown) down.hidden = lastDown = nextDown;
    if (nextGroup !== lastGroup) group.hidden = lastGroup = nextGroup;
  };
  const onScroll = () => {
    if (!scrollRaf) scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; sync(); });
  };
  const jump = (direction, edge) => {
    if (!el.isConnected) return;
    if (direction > 0 && pages.newer && (edge || following)) return pages.newer(edge);
    const top = measureCeiling();
    let dest = direction < 0 ? 0 : el.scrollHeight;
    if (!edge) {
      const prompts = [...el.querySelectorAll(".me")];
      if (direction < 0) prompts.reverse();
      for (const node of prompts) {
        const distance = node.getBoundingClientRect().top - top;
        if (distance * direction > 2) {
          dest = el.scrollTop + distance;
          break;
        }
      }
    }
    el.scrollTo({top:dest, behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  };
  for (const button of [up, down]) {
    const dir = button === up ? -1 : 1;
    bindHoldTap(button, {
      holdMs: 350,
      onHold: () => jump(dir, true),
      onTap: () => jump(dir, false),
    });
  }
  el.addEventListener("scroll", onScroll, {passive:true});
  // stopDetail disconnects this observer on navigation. Follow a changing
  // keyboard height only when the reader was already at the bottom.
  watch = new ResizeObserver(() => {
    if (!el.isConnected) return;
    measureCeiling();
    if (following) el.scrollTop = el.scrollHeight;
    const side = $("#termFloat");
    if (side) {
      side.style.height = el.clientHeight + "px";
      side.hidden = el.clientHeight < 173;
    }
    sync();
  });
  watch.observe(el);
  return sync;
}
function loadChat(p) {
  let el = $("#screen"),
    busy = false,
    last;
  const target = targetID(p), home = p.host.home;
  const sessionKey = (row) => JSON.stringify(row?.session ?? null);
  const initialSession = sessionKey(p);
  const cacheKey = !demo && p.host ? p.host.id + "\0" + target + "\0" + initialSession : "";
  const cachedState = cacheKey ? chatCache.get(cacheKey) : null;
  if (cachedState) {
    chatCache.delete(cacheKey);
    chatCache.set(cacheKey, cachedState);
  }
  const pages = {}, state = cachedState || {};
  const sync = chatNavigation(el, pages);
  el.addEventListener("toggle", (event) => {
    const group = event.target;
    if (!group.matches("details.chatSteps, details.chatTools") || !el.contains(group)) return;
    rememberChatGroup(el, group);
    sync();
  }, true);
  let statusKey;
  el.addEventListener("click", (e) => {
    const link = e.target.closest(".chat-file");
    if (link) chatFilePreview(p, el, link).catch(showError);
  });
  if (demo) {
    el.innerHTML = demoChat(p);
    if (p.status === "blocked") blockedCard(p, "是否继续运行测试？\n❯ 1. 继续\n  2. 停止");
    el.scrollTop = el.scrollHeight;
    sync();
    return;
  }
  const mounted = () => el.isConnected && current === p && mode === "chat";
  const live = () => {
    if (!mounted() || p.host.home !== home) return null;
    const row = liveRow(p, target);
    return row && sessionKey(row) === initialSession ? row : null;
  };
  // Bound layout work separately from the SSH byte window. A page of
  // one-line prompts can contain thousands of rows. Release it on navigation.
  const step = 100, limit = 3 * step;
  let first = 0, end = 0, pending = false, fetchingEarlier = false;
  function rememberChatState() {
    if (!cacheKey || !state.rows?.length) return;
    chatCache.delete(cacheKey);
    chatCache.set(cacheKey, state);
    while (chatCache.size > CHAT_CACHE_MAX) chatCache.delete(chatCache.keys().next().value);
  }
  function show(from, to, direction) {
    const rows = state.rows;
    if (!rows || !live()) return;
    const previous = chatSources.get(el)?.rows || [];
    const index = direction < 0 ? 0 : previous.length - 1;
    function anchorFor(index) {
      const row = el.querySelector('[data-message="' + index + '"]');
      return row?.closest(".chatSteps:not([open])") || row?.closest(".chatTools:not([open])") || row;
    }
    const anchor = direction && anchorFor(index);
    const y = anchor && anchor.getBoundingClientRect().top;
    first = from;
    end = to;
    const visible = rows.slice(first, end);
    pages.newer = end < rows.length ? (latest) => {
      const next = latest ? rows.length : Math.min(rows.length, end + step);
      show(Math.max(latest ? 0 : first, next - (latest ? step : limit)), next, latest ? 0 : 1);
    } : null;
    el.innerHTML =
      (first || state.offset ? '<button class="chat-earlier">加载更早的消息</button>' : "") +
      (!first && state.incomplete ? '<small>部分超长记录无法显示</small>' : "") +
      chatRows(el, visible, end === rows.length && live()?.status === "done") +
      (pages.newer ? '<button class="chat-newer">加载更新的消息</button>' : "");
    if (!direction) el.scrollTop = el.scrollHeight;
    else if (anchor) {
      // Keep the same message at the same screen coordinate, even if an
      // opposite page was removed or a button disappeared at the beginning.
      const next = visible.indexOf(previous[index]);
      const replacement = anchorFor(next);
      if (replacement) el.scrollTop += replacement.getBoundingClientRect().top - y;
    }
    sync();
  }
  function earlier() {
    if (!live() || fetchingEarlier || document.hidden || selectedChatText()) return;
    if (busy) { pending = true; return; }
    if (first) {
      const from = Math.max(0, first - step);
      show(from, Math.min(end, from + limit), -1);
    } else if (state.offset) update(true);
  }
  el.addEventListener("click", e => {
    if (e.target.closest(".chat-earlier")) earlier();
    if (e.target.closest(".chat-newer")) pages.newer?.(false);
  });
  if (state.rows?.length) {
    last = state.rows;
    show(Math.max(0, state.rows.length - step), state.rows.length, 0);
  } else {
    el.textContent = "正在读取会话…";
  }
  async function update(older = false) {
    if (busy || !mounted() || document.hidden) return;
    busy = true;
    fetchingEarlier = older;
    const button = older && el.querySelector(".chat-earlier");
    if (button) {
      button.disabled = true;
      button.textContent = "正在加载更早的消息…";
    }
    try {
      const row = live();
      if (!row) throw Error(staleAgent);
      const history = await transcript(row, state, older, live).catch(error => {
        if (older || state.rows) throw error;
        return null;
      });
      const latest = live();
      if (!latest) throw Error(staleAgent);
      if (older && history) {
        const added = history.length - last.length;
        const from = Math.max(0, added - step);
        last = history;
        rememberChatState();
        show(from, Math.min(end + added, from + limit), -1);
        return;
      }
      const blocked = latest.status === "blocked";
      const styled = blocked && toolApprovalKind(p.kind);
      const raw = styled ? (await readApprovalOutput(p).catch(() => "无法核对当前审批内容")).replace(/\n+$/, "") :
        blocked || !history ? (await readOutput(p)).trimEnd() : "";
      const output = styled ? approvalPlain(raw) : raw;
      const trust = !blocked && piTrustAwaiting(latest) &&
        (await readApprovalOutput(p).catch(() => "")).replace(/\n+$/, "");
      if (!live()) throw Error(staleAgent);
      if (blocked) blockedCard(p, raw, latest);
      else piTrustCard(p, trust || "");
      if (!blocked && !$("#blocked").piTrust && $("#blocked").childElementCount) {
        mount($("#blocked"), "");
        delete $("#blocked").approvalScreen;
      }
      const key = JSON.stringify([latest.status, latest.group, latest.cwd, latest.branch, latest.permissionMode, latest.diff, latest.host.ms]);
      if (statusKey !== key) {
        statusKey = key;
        mount($(".status"), chatStatus(latest));
      }
      const text = history || output;
      const finished = latest.status === "done";
      if ((text === last && (!history || state.finished === finished)) || selectedChatText()) return;
      state.finished = finished;
      const bottom = last === undefined || (!pages.newer && el.scrollHeight - el.clientHeight - el.scrollTop < 64);
      const sameStart = history && Array.isArray(last) && history[first] === last[first];
      last = text;
      if (history) {
        rememberChatState();
        if (bottom || !sameStart) show(Math.max(0, history.length - step), history.length, 0);
        else show(first, Math.min(end, history.length), -1);
      } else {
        pages.newer = null;
        el.innerHTML = "<small>终端输出</small>" + chatRows(el, [{ role: "assistant", text: output || "暂无输出" }]);
        if (bottom) el.scrollTop = el.scrollHeight;
        sync();
      }
    } catch (e) {
      if (!mounted()) return;
      if (live() && button?.isConnected) {
        button.textContent = "重试加载更早的消息";
        toast("未能读取更早的消息，请重试");
      } else if (!live() || !state.rows) {
        el.textContent = e.message;
        chatSources.delete(el);
        pages.newer = null;
        last = undefined;
        sync();
      }
    } finally {
      if (button) button.disabled = false;
      busy = fetchingEarlier = false;
      if (pending) { pending = false; earlier(); }
    }
  }
  update();
  poller = setInterval(update, 2300);
}
const dispatchingDraft = new Set();
// Keep the last ambiguous delivery in this WebView only. Do not replay it
// automatically on reconnect or mistake a failed inventory check for a send.
const uncertainDrafts = new Map();
const retryWarning = "上次发送结果不确定，请先查看终端，重发可能重复提交。";
async function deliverDraft(p, text, write, rawInput = false) {
  const key = targetID(p);
  try {
    await write();
    if (p === current) noteSent(text);
    uncertainDrafts.delete(key);
  } catch (error) {
    // The tmux prompt path can distinguish refusals before paste from a
    // lost reply after paste. Raw PTY and other transports may not know.
    if (error?.deliveryUnknown === false ||
        (!rawInput && p.backend === "tmux" && error?.deliveryUnknown !== true)) throw error;
    uncertainDrafts.set(key, text);
    throw Error(retryWarning);
  }
}
function saveDraft(p, text) {
  const key = targetID(p);
  if (!text || drafts.get(key) !== text) draftSelections.delete(key);
  if (text) drafts.set(key, text);
  else {
    drafts.delete(key);
    returnDisabled.delete(key);
  }
}
function syncInline(p) {
  const d = $("#draft");
  if (!d || !current || targetID(current) !== targetID(p)) return;
  const value = drafts.get(targetID(p)) || "";
  // Preserve the live selection and IME candidate buffer when delivery finishes.
  if (d.value !== value && !d.composing) d.value = value;
  d.oninput();
}
async function send(p, confirmed = false) {
  const d = $("#draft");
  if (!d || current !== p || overlay.childElementCount) return;
  if (onlyLooks(p)) return toast("这件事结束了，终端只能看。要改就回任务页说");
  if (pendingAttachments(p)) return toast("请等待附件上传完成");
  const raw = d.value,
    sentFiles = paneAttachments(p).filter((a) => a.path),
    text = composePrompt(raw, sentFiles.map((a) => a.path)),
    key = targetID(p);
  if (!text.trim() || dispatchingDraft.has(key) || d.composing) return;
  if (mode === "chat" && text.trim() === "/resume") {
    d.value=""; d.oninput(); d.blur(); return resumePicker(p);
  }
  const retry = uncertainDrafts.get(key) === text;
  if (!confirmed && retry) {
    return question(
      "确认重发？",
      retryWarning,
      "确认重发",
      () => {
        if (current !== p || !d.isConnected || d.value !== raw || targetID(p) !== key) return;
        return send(p, true);
      },
    );
  }
  dispatchingDraft.add(key);
  d.oninput();
  try {
    if (demo) {
      if (mode === "chat") {
        p.messages.push(text, "演示模式已收到消息。连接真实主机后，内容将发送给 " + p.kind + "。");
        $("#screen").innerHTML = demoChat(p);
        $("#screen").scrollTop = $("#screen").scrollHeight;
      } else echoDraft(text, true);
    } else if (!p.agent) {
      if (unsafeTerminalText.test(text)) throw Error("请移除控制字符");
      if (!tid || !terminal) throw Error("终端已断开，请检查连接");
      if (p.backend !== "ssh" && !liveTerminalRow(p, attachedIdentity)) throw Error(staleAgent);
      const session = tid, instance = terminal;
      const data = text.replace(/\n/g, "\r");
      await deliverDraft(p, text, async () => {
        if (instance.modes.bracketedPasteMode) {
          await call("input", { tid: session, text: "\x1b[200~" + data + "\x1b[201~" });
          await new Promise((r) => setTimeout(r, 80));
          if (current !== p || tid !== session || terminal !== instance) return;
          await call("input", { tid: session, text: "\r" });
        } else {
          await call("input", { tid: session, text: data + "\r" });
        }
      }, true);
      scheduleShellPromoCheck(p);
    } else {
      const latest = await verifyPane(p);
      if (current !== p || !d.isConnected || targetID(p) !== key) return;
      await deliverDraft(p, text, () => promptAgent(latest, text));
    }
    if (sentFiles.length) {
      const left = paneAttachments(p).filter((a) => !sentFiles.includes(a));
      if (left.length) attachments.set(key, left);
      else attachments.delete(key);
      sentFiles.forEach((a) => call("uploadCancel", { token: a.token }).catch(() => {}));
      paintAttachments(p);
    }
    if ((drafts.get(key) || "") === raw) {
      holdComposerStop(p);
      saveDraft(p, "");
    }
  } finally {
    dispatchingDraft.delete(key);
    syncInline(p);
  }
}
let directMode = false,
  alt = false,
  shift = false,
  symbolLayer = false,
  functionsLayer = false,
  keyboardTab = "keys",
  softOpen = false;
function resetModifiers() {
  ctrl = alt = shift = symbolLayer = functionsLayer = softOpen = false;
  keyboardTab = "keys";
  controlPage = "agent";
}
const shortKeys = {
  Esc: "\x1b",
  Tab: "\t",
  "⇧Tab": "\x1b[Z",
  "↑": "\x1b[A",
  "↓": "\x1b[B",
  "←": "\x1b[D",
  "→": "\x1b[C",
  "⌫": "\x7f",
  "⇧Enter": "\n",
  Enter: "\r",
};
const extraKeys = {
  Home: "\x1b[H",
  End: "\x1b[F",
  PgUp: "\x1b[5~",
  PgDn: "\x1b[6~",
  Del: "\x1b[3~",
  Ins: "\x1b[2~",
  Space: " ",
  "↩": "\r",
};
const keyGlyphs = {
  "↑": "arrow-up",
  "↓": "arrow-down",
  "←": "arrow-left",
  "→": "arrow-right",
  "↩": "corner-down-left",
  "⌫": "delete",
};
const fnKeys = Array.from({ length: 12 }, (_, n) =>
  n < 4 ? "\x1bO" + "PQRS"[n] : "\x1b[" + [15, 17, 18, 19, 20, 21, 23, 24][n - 4] + "~",
);
const unshifted = "\x601234567890-=[]\\;',./",
  shifted = '~!@#$%^&*()_+{}|:"<>?';
function shiftedChar(k) {
  if (!shift || k.length !== 1) return k;
  const i = unshifted.indexOf(k);
  return i < 0 ? k.toUpperCase() : shifted[i];
}
function switchTarget(x, view) {
  if (current && targetID(x) === targetID(current)) return;
  if (afterDirectCommit(() => switchTarget(x, view))) return;
  const dock = more,
    soft = softOpen;
  if (!openPane(x, view)) return;
  if (dock) setTools(x, true);
  else if (soft) focusInput();
}
function focusInput() {
  if (!current) return;
  if (more) setTools(current, false);
  const editor = directMode ? $(".xterm-helper-textarea") : $("#draft");
  // Losing window focus can leave the DOM selection intact while the IME is gone.
  // A second focus() on that same node does not generate a new focusin event.
  if (editor && editor === document.activeElement && !softOpen) editor.blur();
  if (directMode) terminal?.focus();
  else editor?.focus();
  if (editor && editor === document.activeElement) updateSoft(true);
}
// xterm reads committed text on the next timer. Blurring the textarea
// clears it, and changing input modes disables the outgoing data handler.
// Wait only for an actual commit. Never flush a candidate still being edited.
function afterDirectCommit(run) {
  const helper = $(".xterm-helper-textarea");
  if (!directMode || more || !helper?.committing || helper.composing) return false;
  const term = terminal, session = tid, revision = modalRevision;
  setTimeout(() => {
    if (helper.isConnected && !helper.composing && term === terminal && session === tid &&
        revision === modalRevision && directMode && !more) run();
  }, 0);
  return true;
}
function hideInput() {
  if (afterDirectCommit(hideInput)) return;
  document.activeElement?.blur();
  if (current) setTools(current, false);
}
function setDirect(p, enabled, focus = true) {
  if (current !== p || mode !== "terminal") return;
  if (afterDirectCommit(() => setDirect(p, enabled, focus))) return;
  if (enabled) rememberDraftSelection(p);
  directMode = !!enabled;
  if (p.agent) agentPreference("inputMode", directMode ? "direct" : "composer");
  else localStorage.shellInputMode = directMode ? "direct" : "composer";
  more = false;
  resetModifiers();
  keyboard(p);
  if (focus) focusInput();
}
function setTools(p, show) {
  if (p !== current) return;
  if (show && afterDirectCommit(() => setTools(p, show))) return;
  more = show;
  if (show) document.activeElement?.blur();
  resetModifiers();
  keyboard(p);
}
function updateSoft(focused) {
  if (!current || more || softOpen === focused) return;
  softOpen = focused;
  updateBar(current);
}
let nativeImeVisible = false;
let nativeImeFromOverlay = false;
function imeShown() {
  nativeImeVisible = true;
  nativeImeFromOverlay =
    overlay.childElementCount > 0 || !document.activeElement?.matches("#draft,.xterm-helper-textarea");
}
// On Android the system Back gesture can hide the IME without a DOM blur.
function imeDismissed() {
  nativeImeVisible = false;
  const fromOverlay = nativeImeFromOverlay;
  nativeImeFromOverlay = false;
  if (!current || more || overlay.childElementCount) return;
  if (fromOverlay && Date.now() - overlayClosedAt < 1500) return;
  if (afterDirectCommit(imeDismissed)) return;
  const active = document.activeElement;
  if (active?.matches("#draft,.xterm-helper-textarea")) active.blur();
  updateSoft(false);
}
document.addEventListener("focusin", (e) => {
  if (nativeImeVisible && overlay.contains(e.target)) nativeImeFromOverlay = true;
  if (current && more && e.target.matches("#draft")) setTools(current, false);
  if (e.target.matches("#draft,.xterm-helper-textarea")) updateSoft(true);
});
document.addEventListener("focusout", (e) => {
  if (e.target.matches("#draft,.xterm-helper-textarea"))
    setTimeout(() => {
      if (!document.activeElement.matches("#draft,.xterm-helper-textarea")) updateSoft(false);
    }, 0);
});
function updateBar(p) {
  if (!$("#inputButtons")) return;
  if (!p.agent && directMode) {
    mount($("#tools"), shellBar(p));
    $("#inputCard").classList.toggle("raised", more || softOpen);
    return;
  }
  const modeButton =
    mode !== "terminal"
      ? ""
      : directMode
        ? ib("square-pen", () => setDirect(p, false), "显示输入框")
        : ib("panel-bottom", () => setDirect(p, true), "直接输入");
  const change = more
    ? ib("keyboard", focusInput, "显示系统键盘")
    : softOpen
      ? ib("wrench", () => setTools(p, true), "终端键盘")
      : "";
  const toggle =
    more || softOpen
      ? btn(icon("keyboard") + icon("chevron-down"), hideInput, "kbd-hide", "收起键盘")
      : ib("keyboard", focusInput, "显示键盘");
  mount($("#inputButtons"), modeButton + change + toggle);
  $("#inputCard").classList.toggle("raised", more || softOpen);
}
function copySelection() {
  const s = terminal?.getSelection();
  if (!s) return toast("请先选择内容");
  return call("copy", { text: s }).then(() => {
    dismiss();
    toast("已复制");
  });
}
function moreActions(p) {
  if (afterDirectCommit(() => moreActions(p))) return;
  sheet(
    "终端",
    card(
      cell("square-pen", "先编辑再发送", () => composeTerminal(p)) +
        cell("keyboard", "终端键盘", () => {
          dismiss();
          setTools(p, true);
        }) +
        cell("clipboard-paste", "粘贴", () => reviewClipboard(p)) +
        cell("copy", "选择文本", () => openTerminalTextSelection(terminal)) +
        cell("copy", "复制本屏", () => copyTerminalScreen(terminal)) +
        (terminal?.hasSelection() ? cell("copy", "复制所选", copySelection) : "") +
        cell("arrow-down", "滚动到底部", () => {
          dismiss();
          terminal.scrollToBottom();
        }) +
        cell("palette", "终端外观", appearance) +
        cell("ellipsis", "更多操作", () => menu(p)),
    ),
  );
}
function terminalKey(data) {
  // Toolbar keys bypass the IME entirely. During candidate selection a raw
  // Return would submit the line before xterm receives the committed text.
  const helper = $(".xterm-helper-textarea");
  if (helper?.composing) return commitComposition(helper, () => terminalKey(data));
  if (afterDirectCommit(() => terminalKey(data))) return;
  input(data);
}
// Gboard composes Latin words too and usually commits when a toolbar button
// is touched. Blurring would clear the textarea before xterm reads the commit,
// so queue one key until compositionend and drop it if no commit follows.
function commitComposition(helper, then) {
  const queued = !!helper.queuedKey;
  helper.queuedKey = then;
  if (queued) return;
  const term = terminal, session = tid;
  const done = () => {
    clearTimeout(timer);
    const run = helper.queuedKey;
    helper.queuedKey = null;
    setTimeout(() => {
      if (helper.isConnected && term === terminal && session === tid && !helper.composing) run();
    }, 0);
  };
  const timer = setTimeout(() => {
    helper.removeEventListener("compositionend", done);
    helper.queuedKey = null;
    if (term === terminal) toast("请先完成输入法选词");
  }, 1500);
  helper.addEventListener("compositionend", done, { once: true });
}
function shortcutStrip(p) {
  const leading =
    Object.keys(shortKeys)
      .filter((k) => k !== "Enter")
      .map((k) => {
        const cap = k === "⌫" ? "退格" : keyGlyphs[k] ? icon(keyGlyphs[k]) : k;
        return btn(cap, () => terminalKey(shortKeys[k]), "shortcut", k);
      })
      .join("") + (p.agent ? ib("clipboard-paste", () => reviewClipboard(p), "粘贴") : "");
  return (
    '<div class="shortcuts"><div class="quickScroll">' +
    leading +
    '</div><div class="quickFixed">' +
    btn("Enter", () => terminalKey("\r"), "", "Enter") +
    (p.agent ? ib("ellipsis", () => moreActions(p), "更多按键") : "") +
    "</div></div>"
  );
}
function shellBar(p) {
  const toggle = () => {
    localStorage.shellShortcuts = localStorage.shellShortcuts === "1" ? "0" : "1";
    keyboard(p);
  };
  const show = localStorage.shellShortcuts === "1";
  return (
    (!more && show ? shortcutStrip(p) : "") +
    '<div class="shellBar">' +
    ib("ellipsis", () => moreActions(p), "更多按键") +
    ib("clipboard-paste", () => reviewClipboard(p), "粘贴") +
    '<div class="segment">' +
    btn("文本", focusInput, more ? "" : "on", "直接输入") +
    btn("按键", () => setTools(p, true), more ? "on" : "", "终端键盘") +
    "</div>" +
    (more ? "<span></span>" : ib("panel-bottom", toggle, show ? "隐藏快捷键" : "显示快捷键")) +
    ib("square-pen", () => setDirect(p, false), "显示输入框") +
    (more || softOpen
      ? btn(icon("keyboard") + icon("chevron-down"), hideInput, "kbd-hide", "收起键盘")
      : ib("keyboard", focusInput, "显示键盘")) +
    "</div>"
  );
}
function keyboard(p) {
  const inline = !directMode;
  const card = $("#inputCard");
  card.classList.toggle("inline", inline);
  if (inline) {
    if (!$("#draft")) composer(p);
  } else if (p.agent) mount($("#tools"), shortcutStrip(p));
  if (terminal) {
    terminal.options.disableStdin = inline || more;
    const helper = $(".xterm-helper-textarea");
    if (helper) helper.readOnly = inline || more;
  }
  updateBar(p);
  paintDock(p);
}
function setModifierState(element) {
  for (const b of element.querySelectorAll(".modifier")) b.setAttribute("aria-pressed", b.classList.contains("pressed"));
}
function fullKeyboard(p) {
  return '<div class="terminal-pad">' + keyboardRows(p) + "</div>";
}
function keyboardRows(p) {
  const keyButton = (key, character = false) => {
    const label = character ? shiftedChar(key) : key;
    const data = character
      ? label
      : (shortKeys[key] ?? extraKeys[key] ?? (/^F\d+$/.test(key) ? fnKeys[Number(key.slice(1)) - 1] : key));
    const face =
      key === "Space"
        ? "空格"
        : keyGlyphs[key]
          ? icon(keyGlyphs[key])
          : esc(character ? label.toUpperCase() : key);
    return btn(face, () => terminalKey(data), character ? "glyph" : "", label);
  };
  const chars = (keys) => Array.from(keys, (k) => keyButton(k, true)).join("");
  const row = (s, cls = "") => '<div class="keyline ' + cls + '">' + s + "</div>";
  const utility = (a) => row(a.map((k) => keyButton(k)).join(""));
  const toggle = (name, selected, change) =>
    btn(
      name === "⇧" ? icon("arrow-big-up") : name,
      () => {
        change();
        paintDock(p);
      },
      selected ? "modifier pressed" : "modifier",
      name,
    );
  return (
    (functionsLayer
      ? utility(["Esc", "F1", "F2", "F3", "F4", "F5", "F6"]) +
        utility(["Tab", "F7", "F8", "F9", "F10", "F11", "F12"])
      : utility(["Esc", "Tab", "Home", "End", "PgUp", "PgDn", symbolLayer ? "Ins" : "Del"]) +
        row(chars("1234567890"))) +
    row(chars(symbolLayer ? "-/\\:;()$&@" : "qwertyuiop")) +
    row(chars(symbolLayer ? "[]=+#%^*{}" : "asdfghjkl"), symbolLayer ? "" : "homeRow") +
    row(
      toggle("⇧", shift, () => (shift = !shift)) +
        chars(symbolLayer ? ".,?!'\x60" : "zxcvbnm") +
        keyButton("⌫"),
      symbolLayer ? "sideRow symbolRow" : "sideRow",
    ) +
    row(
      toggle("Ctrl", ctrl, () => (ctrl = !ctrl)) +
        toggle("Alt", alt, () => (alt = !alt)) +
        toggle("Fn", functionsLayer, () => (functionsLayer = !functionsLayer)) +
        toggle(symbolLayer ? "ABC" : "#+=", symbolLayer, () => (symbolLayer = !symbolLayer)) +
        ["Space", "←", "↓", "↑", "→", "↩"].map((k) => keyButton(k)).join(""),
      "bottomRow",
    )
  );
}
const chatFamilies = {
  system: ["系统", "-apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif"],
  rounded: ["圆体", "ui-rounded, 'sans-serif-rounded', Roboto, sans-serif"],
  serif: ["衬线", "Georgia, 'Noto Serif', serif"],
  mono: ["等宽", "'JetBrains Mono', monospace"],
};
const chatPointSizes = [14, 15, 16, 17, 19, 21, 23];
const defaultChatOffset = -2;
const chatSizeOffset = (offset) => /^-?[0-3]$/.test(offset) ? +offset : defaultChatOffset;
const chatFace = (font = localStorage.chatFace) => Object.prototype.hasOwnProperty.call(chatFamilies, font) ? font : "system";
function applyChatType(el, font = localStorage.chatFace, offset = localStorage.chatOffset) {
  const step = chatSizeOffset(offset);
  el.style.setProperty("--chatFont", chatFamilies[chatFace(font)][1]);
  el.style.setProperty("--chatSize", chatPointSizes[step + 3] + "px");
}
function chatTypeSettings() {
  sheet(
    "对话字体",
    '<div class="chatSample">检查结果<br>所有测试均已通过。<pre>npm test</pre></div>' +
      '<label class="field">字体<select id="chatFace">' +
      Object.entries(chatFamilies)
        .map(
          ([k, v]) =>
            '<option value="' +
            k +
            '" ' +
            (k === localStorage.chatFace ? "selected" : "") +
            ">" +
            v[0] +
            "</option>",
        )
        .join("") +
      '</select></label><label class="field">文字大小 <span id="stepValue"></span><input type="range" min="-3" max="3" step="1" id="chatStep"></label>' +
      btn(
        "完成",
        () => {
          localStorage.chatFace = $("#chatFace").value;
          localStorage.chatOffset = $("#chatStep").value;
          if ($("#screen.chat")) applyChatType($("#screen.chat"));
          dismiss();
        },
        "primary",
      ) +
      btn(
        "恢复默认",
        () => {
          $("#chatFace").value = "system";
          $("#chatStep").value = defaultChatOffset;
          sample();
        },
        "plain",
      ),
  );
  const sample = () => {
    const step = +$("#chatStep").value;
    $("#stepValue").textContent = chatPointSizes[step + 3] + " pt";
    applyChatType($(".chatSample"), $("#chatFace").value, step);
  };
  $("#chatStep").value = chatSizeOffset(localStorage.chatOffset);
  $("#chatStep").oninput = $("#chatFace").onchange = sample;
  sample();
}
// Terminal settings use points. xterm and the fit addon measure CSS pixels.
const terminalPixels = (points) => points * 4 / 3;
function bindZoom(el, t) {
  let initial, base;
  const distance = (touches) =>
    Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  const pinch = (e) => {
    if (e.touches.length !== 2 || t !== terminal) {
      initial = 0;
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (!initial) {
      initial = distance(e.touches);
      base = t.options.fontSize * 3 / 4;
      return;
    }
    const size = Math.round(Math.max(4, Math.min(32, (base * distance(e.touches)) / initial)));
    if (terminalPixels(size) === t.options.fontSize) return;
    localStorage.size = size;
    t.options.fontSize = terminalPixels(size);
    fit.fit();
  };
  for (const type of ["touchstart", "touchmove"])
    el.addEventListener(type, pinch, { passive: false, capture: true });
  for (const type of ["touchend", "touchcancel"]) el.addEventListener(type, () => (initial = 0));
}
let controlPage = "agent";
function quickPad(p) {
  const keys = [
    ["Esc", "esc"],
    ["Tab", "tab"],
    ["退格", "backspace"],
    ["←", "left"],
    ["↑", "up"],
    ["→", "right"],
    ["⇧Tab", "shift+tab"],
    ["↓", "down"],
    ["Enter", "enter"],
  ];
  return (
    '<div class="chat-controls">' +
    keys
      .map(([title, k]) =>
        btn(
          keyGlyphs[title] ? icon(keyGlyphs[title]) : title,
          () => (mode === "chat" ? agentKey(p, k) : terminalKey(shortKeys[title === "退格" ? "⌫" : title])),
          "",
          title,
        ),
      )
      .join("") +
    "</div>"
  );
}
function selectControlPage(page) {
  const pages = $(".key-pages");
  if (!pages || page === controlPage) return;
  controlPage = page;
  ctrl = alt = shift = false;
  const agent = page === "agent";
  pages.classList.toggle("show-terminal", !agent);
  $(".padInfo").querySelectorAll("button, i").forEach((el, i) => {
    const active = i < 2 ? agent : !agent;
    el.classList.toggle("active", active);
    if (el.matches("button")) el.setAttribute("aria-pressed", active);
  });
  // Shift changes both the printed legend and the bytes sent by a key.
  // Refresh only the keycaps; leave the composer and paging view in place.
  if (agent) {
    const pad = $(".key-pages .terminal-pad");
    mount(pad, keyboardRows(current));
    setModifierState(pad);
  }
  setActiveKeys(pages);
}
function setActiveKeys(pages) {
  for (const pane of pages.children) {
    const active = pane.matches(controlPage === "agent" ? ".chat-controls" : ".terminal-pad");
    pane.setAttribute("aria-hidden", !active);
    pane.toggleAttribute("inert", !active);
    // Fallback for WebView versions without inert.
    for (const key of pane.querySelectorAll("button")) key.disabled = !active;
  }
}
function controlContent(p) {
  if (mode === "chat") return '<div class="padInfo">控制键会直接发送给 Agent</div>' + quickPad(p);
  if (directMode || !p.agent) return fullKeyboard(p);
  const on = controlPage === "agent";
  return (
    '<div class="padInfo">' +
    btn("Agent", () => selectControlPage("agent"), on ? "active" : "", "Agent 控制键") +
    '<i class="' +
    (on ? "active" : "") +
    '"></i><i class="' +
    (!on ? "active" : "") +
    '"></i>' +
    btn("终端", () => selectControlPage("terminal"), !on ? "active" : "", "终端全键盘") +
    "</div>" +
    '<div class="key-pages' + (on ? "" : " show-terminal") + '">' +
    quickPad(p) + fullKeyboard(p) + "</div>"
  );
}
function paintDock(p) {
  const dock = $("#keyDock");
  if (!dock) return;
  dock.hidden = !more;
  main.classList.toggle("with-dock", more);
  if (!more) return mount(dock, "");
  const tabs = [
    ["keys", "grid-3x3", "控制键"],
    ...(p.agent ? [["skills", "sparkles", "Skills"]] : []),
    ["snips", "message-square-quote", "常用片段"],
    ...(mode === "terminal" ? [["look", "palette", "终端外观"]] : []),
  ];
  const select = (tab) => {
    if (tab === "look") return appearance();
    keyboardTab = tab;
    ctrl = alt = shift = false;
    paintDock(p);
  };
  const pad = keyboardTab === "keys" ? controlContent(p) : '<div class="toolList">正在读取…</div>';
  mount(
    dock,
    pad +
      '<div class="kbd-tabs">' +
      tabs
        .map(([id, glyph, label]) => btn(id === "look" ? icon(glyph) : terminalIcon(id), () => select(id), id === keyboardTab ? "selected" : "", label))
        .join("") +
      "</div>",
  );
  for (const button of dock.querySelectorAll(".kbd-tabs button")) {
    if (button.classList.contains("selected")) button.setAttribute("aria-current", "true");
  }
  const pager = dock.querySelector(".key-pages");
  if (pager) {
    setActiveKeys(pager);
    for (const b of dock.querySelectorAll(".padInfo button")) b.setAttribute("aria-pressed", b.classList.contains("active"));
  }
  setModifierState(dock);
  if (keyboardTab !== "keys")
    fillToolList(p, $(".toolList"), keyboardTab).catch((e) => {
      if (p === current) showError(e);
    });
}
async function fillToolList(p, el, tab) {
  const skills = tab === "skills";
  const items = skills
    ? (await skillList(p)).map((s) => (p.kind === "codex" ? "$" : "/") + s + " ")
    : JSON.parse(localStorage.snips || "[]");
  if (current !== p || !el.isConnected) return;
  if (!skills && !items.length) {
    return mount(el, '<div class="emptyPhrases"><b>暂无快捷短语</b><p>保存你经常发送给 Agent 的短语，轻点一下即可插入。</p>' +
      btn(icon("plus") + "新建快捷短语", () => {
        sheet("新建快捷短语", '<label class="field">短语<textarea rows="4" id="phraseText"></textarea></label>' +
          btn("保存", () => {
            const text = $("#phraseText").value.trim();
            if (!text) return toast("请输入短语");
            const list = JSON.parse(localStorage.snips || "[]");
            localStorage.snips = JSON.stringify([...list,text]);
            dismiss();
            if (current === p && more) paintDock(p);
          }, "primary"));
        $("#phraseText").focus();
      }, "createPhrase") + "</div>");
  }
  const insert = (text) => {
    if (p !== current || !el.isConnected) return;
    if (!p.agent && directMode) return composeTerminal(p, text);
    if (directMode) {
      // Only insert literal single-line text. Line breaks can submit commands
      // on a PTY without bracketed paste, so keep the review step for those.
      if (/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(text)) return composeTerminal(p, text, true);
      setTools(p, false);
      input(text);
      focusInput();
      return;
    }
    setTools(p, false);
    append(text);
  };
  mount(
    el,
    '<div class="toolTitle">' +
      (skills ? "Skills" : "快捷短语") +
      (skills
        ? ""
        : btn(
            "管理",
            () => {
              setTools(p, false);
              snippets(false);
            },
            "blue",
          )) +
      "</div>" +
      (items.length
        ? items.map((s) => btn(esc(s), () => insert(s), "toolItem")).join("")
        : "<small>未找到 SKILL.md</small>"),
  );
}
// One contact owns the press. Scrolling, swiping or losing the window must
// suppress the click synthesized by WebView after pointerup.
let heldKey = null;
function cancelKey(hold) {
  clearTimeout(hold.timer);
  hold.cancelled = true;
  if (hold.button) {
    hold.button.classList.remove("key-down");
    suppressClick(hold.button);
  }
}
function clearRepeat(event) {
  if (!heldKey) return;
  const hold = heldKey;
  if (event?.pointerId != null && event.pointerId !== hold.pointer) return;
  heldKey = null;
  clearTimeout(hold.timer);
  hold.button?.classList.remove("key-down");
  const release = event?.type === "pointerup" && !overlay.childElementCount;
  if (hold.pager && hold.dragging) {
    const { pager } = hold;
    pager.classList.remove("dragging");
    pager.style.removeProperty("--drag");
    if (release && pager.isConnected) {
      const dx = event.clientX - hold.x;
      if (Math.abs(dx) > Math.abs(event.clientY - hold.y) && Math.abs(dx) >= Math.min(60, pager.clientWidth * 0.2))
        selectControlPage(dx < 0 ? "terminal" : "agent");
    }
  }
  if (!release || hold.cancelled || hold.repeated) return cancelKey(hold);
  // Chromium can omit the compatibility click just after a page swipe.
  // Commit touch keys on release and ignore any generated touch click.
  if (event.pointerType === "touch") commitTouchTap(hold.button, { haptic: true });
}
document.addEventListener("pointerdown", (e) => {
  clearRepeat();
  const b = e.target.closest(KEY_BUTTON_SELECTOR);
  const pager = e.target.closest(".key-pages");
  if ((!b && !pager) || !e.isPrimary || e.button !== 0 || b?.disabled || overlay.childElementCount) return;
  const hold = (heldKey = {
    button: b, pager, pointer: e.pointerId, x: e.clientX, y: e.clientY,
    bounds: b?.getBoundingClientRect(),
  });
  if (!b) return;
  clearSuppressedClick(b);
  b.classList.add("key-down");
  if (!b.matches('[aria-label="⌫"],.chat-controls [aria-label="退格"]')) return;
  hold.backspace = true;
  function repeat() {
    if (heldKey !== hold || hold.cancelled) return;
    if (!b.isConnected || b.disabled || overlay.childElementCount || document.hidden) return clearRepeat();
    hold.repeated = true;
    if (e.pointerType === "touch") haptic();
    // Use the same action as a tap. Chat controls must verify their Agent target,
    // never fall through to a different session's raw PTY.
    b.click();
    if (heldKey === hold) hold.timer = setTimeout(repeat, 75);
  }
  hold.timer = setTimeout(repeat, 300);
});
function moveKey(e) {
  const hold = heldKey;
  if (!hold || hold.pointer !== e.pointerId) return;
  const { pager, bounds: r, backspace } = hold;
  const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
  if (pager && (hold.dragging || (Math.hypot(dx, dy) >= 16 && Math.abs(dx) > Math.abs(dy)))) {
    if (!hold.dragging) {
      cancelKey(hold);
      hold.dragging = true;
      pager.classList.add("dragging");
    }
    const width = pager.clientWidth;
    const offset = controlPage === "agent" ? Math.max(-width, Math.min(0, dx)) : Math.min(width, Math.max(0, dx));
    pager.style.setProperty("--drag", offset + "px");
  }
  if (hold.cancelled || !r) return;
  const tolerance = backspace ? 8 : 0;
  if (
    (backspace && (Math.abs(dx) >= 16 || Math.abs(dy) >= 16)) ||
    e.clientX < r.left - tolerance || e.clientX >= r.right + tolerance ||
    e.clientY < r.top - tolerance || e.clientY >= r.bottom + tolerance
  ) cancelKey(hold);
}
window.addEventListener("pointermove", moveKey);
window.addEventListener("pointerup", moveKey);
for (const type of ["pointerup", "pointercancel", "blur", "pagehide"])
  window.addEventListener(type, clearRepeat);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearRepeat();
    // Release Herdr TUI's remote resize lock as soon as the app goes to the
    // background or screen locks (matching iOS sceneDidEnterBackground), while
    // keeping the last rendered frame visible for seamless foreground resume.
    if (!demo && current?.backend === "herdr" && mode === "terminal" && tid && terminal && window.Android) {
      const closingTid = tid;
      const p = current;
      bgDetachedPane = p;
      tid = "";
      droppedTid = closingTid;
      const identity = targetID(p);
      recordSelfClose(identity, p.backend);
      if (p.host?.online && !p.host.backingOff) clearOwnAttach(p.host.id, identity);
      call("close", { tid: closingTid }).catch(() => {});
    }
    return;
  }
  if (bgDetachedPane && current === bgDetachedPane && mode === "terminal" && terminal && !tid) {
    const p = bgDetachedPane;
    if (p.host?.online && !p.host.probing && knownHost(p.host) && liveTerminalRow(p, targetID(p))) {
      bgDetachedPane = null;
      terminal.pendingClear = true;
      reach = { live: true, oldest: false };
      attachTerminal(p, terminal, true).catch(showError);
    } else if (p.host && knownHost(p.host)) {
      // Wait for native onForeground() probe/reconnect instead of racing a dead socket.
      resumeTarget = p;
      resumeTakeover = true;
    }
  }
});
const returnDisabled = new Set();
const characterSegments =
  typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
function characterCount(value) {
  if (!characterSegments || !/[^\x00-\x7f]/.test(value)) return Array.from(value).length;
  let count = 0;
  for (const _ of characterSegments.segment(value)) count++;
  return count;
}
function echoDraft(text, enter) {
  terminal.write(text.replace(/\n/g, "\r\n") + (enter ? "\r\n\x1b[32m❯\x1b[0m " : ""));
}

async function reviewClipboard(p) {
  const session = tid,
    instance = terminal,
    revision = modalRevision;
  let text;
  if (window.Android) text = await call("clipboard");
  else if (navigator.clipboard) text = await navigator.clipboard.readText();
  if (!text) return toast("剪贴板没有文本");
  if (p !== current || tid !== session || instance !== terminal || revision !== modalRevision) return;
  composeTerminal(p, text, true);
}
const unsafeTerminalText = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/;
function composeTerminal(p, insert = "", paste = false) {
  if (p !== current || !terminal) return;
  if (onlyLooks(p)) return toast("这件事结束了，终端只能看。要改就回任务页说");
  if (paste && (insert.length > 65536 || unsafeTerminalText.test(insert)))
    return toast(insert.length > 65536 ? "剪贴板文本过长" : "请移除控制字符");
  if (more) setTools(p, false);
  terminal.blur();
  const key = targetID(p),
    session = tid,
    instance = terminal;
  const cache = drafts;
  if (dispatchingDraft.has(key)) return toast("消息正在发送，请稍候");
  // Clipboard review is a separate operation. Do not replace a pending message.
  const prior = cache.get(key) || "";
  let composing = false;
  function warning(text) {
    return uncertainDrafts.get(key) === text ? "上次发送结果不确定，重发可能重复提交。确认重发" : "";
  }
  function close() {
    dismiss();
    syncInline(p);
  }
  const submit = async () => {
    if (!editor.isConnected || composing || dispatchingDraft.has(key) || !editor.value.trim()) return;
    const text = editor.value;
    if (unsafeTerminalText.test(text)) throw Error("请移除控制字符");
    if (current !== p || terminal !== instance || (!demo && (!tid || tid !== session)))
      throw Error("终端已断开，请检查连接");
    if (!demo && p.backend !== "ssh" && !liveTerminalRow(p, attachedIdentity)) throw Error(staleAgent);
    const enter = $("#append-return").checked;
    const caution = warning(text);
    if (caution && (!$("#merge-draft").checked || $("#merge-label").textContent !== caution)) return update();
    dispatchingDraft.add(key);
    editor.readOnly = true;
    update();
    try {
      if (demo) echoDraft(text, enter);
      else {
        const latest = p.agent ? await verifyPane(p) : p;
        if (!editor.isConnected || session !== tid || current !== p || instance !== terminal ||
            targetID(p) !== key || editor.value !== text) return;
        if (p.agent && enter && !paste) await deliverDraft(p, text, () => promptAgent(latest, text));
        else {
          const data = text.replace(/\n/g, "\r");
          const framed = instance.modes.bracketedPasteMode ? "\x1b[200~" + data + "\x1b[201~" : data;
          await deliverDraft(p, text, () => call("input", { tid: session, text: framed + (enter ? "\r" : "") }), true);
          if (!p.agent && enter) scheduleShellPromoCheck(p);
        }
      }
      if (!paste && cache.get(key) === text) {
        cache.delete(key);
        returnDisabled.delete(key);
      }
      if (editor.isConnected) close();
    } finally {
      dispatchingDraft.delete(key);
      if (editor.isConnected) {
        editor.readOnly = false;
        update();
      }
      syncInline(p);
    }
  };
  mount(
    overlay,
    '<section class="sheet editSheet" role="dialog" aria-modal="true" aria-labelledby="editTitle"><div class="editNav">' +
      btn("取消", close, "cancelEdit", "关闭") +
      '<b id="editTitle">' +
      (paste ? "确认粘贴内容" : p.agent ? "向 Agent 发消息" : "编辑文本") +
      "</b>" +
      btn(paste ? "粘贴" : "发送", submit, "confirmEdit primary", "发送到终端") +
      "</div>" +
      '<div class="editMeta"><span class="clip">' +
      esc(p.name) +
      '</span><span id="charCount"></span></div>' +
      '<textarea id="termText" rows="5" placeholder="' +
      (p.agent ? "向 Agent 发消息" : "输入文本") +
      '" spellcheck="false" autocapitalize="off"></textarea>' +
      '<label class="return-option"><span class="grow">发送后按回车</span><input role="switch" type="checkbox" id="append-return" ' +
      (paste || (prior && returnDisabled.has(key)) ? "" : "checked") +
      "></label>" +
      '<label id="merge-warning" hidden><input type="checkbox" id="merge-draft"><span id="merge-label"></span></label>' +
      '<small id="paste-hint"></small>' +
      (paste
        ? ""
        : btn(
            icon("keyboard") + "直接输入",
            () => {
              close();
              setDirect(p, true);
            },
            "editDirect",
            "保留草稿，直接输入",
          )) +
      "</section>",
  );
  const editor = $("#termText"),
    button = $(".confirmEdit"),
    enter = $("#append-return");
  function update() {
    if (!editor.isConnected) return;
    const value = editor.value;
    if (!paste) {
      if (value) cache.set(key, value);
      else cache.delete(key);
      if (value && !enter.checked) returnDisabled.add(key);
      else returnDisabled.delete(key);
      if ($("#draft")) {
        $("#draft").value = value;
        $("#draft").oninput();
      }
    }
    button.disabled = composing || dispatchingDraft.has(key) || !value.trim();
    const confirm = $("#merge-draft"), label = $("#merge-label"), caution = warning(value);
    if (label.textContent !== caution) {
      label.textContent = caution;
      confirm.checked = false;
    }
    $("#merge-warning").hidden = !caution;
    confirm.disabled = dispatchingDraft.has(key);
    if (caution && !confirm.checked) button.disabled = true;
    enter.disabled = dispatchingDraft.has(key);
    $("#charCount").textContent =
      (value ? value.split("\n").length : 0) + " 行，" + characterCount(value) + " 个字符";
    const unsafe =
      (!p.agent || !enter.checked || paste) && value.includes("\n") && !instance.modes.bracketedPasteMode;
    $("#paste-hint").textContent = unsafe ? "终端未开启括号粘贴，换行可能立即执行命令。" : "";
  }
  editor.value = paste ? insert : prior + insert;
  $("#merge-draft").onchange = update;
  enter.onchange = editor.oninput = () => {
    if (!editor.isConnected) return;
    $("#merge-draft").checked = false;
    update();
  };
  editor.addEventListener("compositionstart", () => {
    composing = true;
    update();
  });
  editor.addEventListener("compositionend", () => {
    composing = false;
    update();
  });
  editor.onkeydown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.isComposing && !composing && e.keyCode !== 229) {
      e.preventDefault();
      button.click();
    }
  };
  update();
  if (!paste) {
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
  }
}

// Match Ghostty's legacy control sequences for the app's virtual keys.
// Physical keys already encoded by xterm arrive with no armed modifiers.
function modifiedSequence(s) {
  if (shift && s === "\r") s = "\n"; // Shift-Enter is the Ctrl-J multiline action.
  if (shift && s === "\t") s = "\x1b[Z";
  const modifier = 1 + Number(shift) + 2 * Number(alt) + 4 * Number(ctrl);
  if (modifier > 1) {
    const nav = /^\x1b(?:\[([ABCDHF])|O([PQRS]))$/.exec(s);
    if (nav) return "\x1b[1;" + modifier + (nav[1] || nav[2]);
    if (/^\x1b\[\d+~$/.test(s)) return s.slice(0, -1) + ";" + modifier + "~";
  }
  if (ctrl && /^[a-zA-Z@\[\]\\^_ ]$/.test(s)) s = String.fromCharCode(s.toUpperCase().charCodeAt(0) & 31);
  return alt ? "\x1b" + s : s;
}
let attachedIdentity = "";
function input(s) {
  if (!terminal || overlay.childElementCount) return;
  if (onlyLooks(current)) return toast("这件事结束了，终端只能看。要改就回任务页说");
  if (!demo && current?.backend !== "ssh" && !liveTerminalRow(current, attachedIdentity))
    return toast(staleAgent);
  s = modifiedSequence(s);
  if (ctrl || shift || alt) {
    ctrl = shift = alt = false;
    paintDock(current);
  }
  if (demo) {
    if (s === "\r") terminal.write("\r\n\x1b[32m❯\x1b[0m ");
    else if (s === "\x7f") terminal.write("\b \b");
    else if (s.charCodeAt(0) >= 32) terminal.write(s);
    return;
  }
  if (tid) {
    noteTyped(s);
    call("input", { tid, text: s }).catch(showError);
    if (current && !current.agent && /[\r\n]/.test(s)) scheduleShellPromoCheck(current);
  }
  else toast(resumeTarget ? "正在重新连接…" : "终端未连接，请重新加载");
}
// Wheel reports and arrow keys from a touch scroll, in any input mode. They
// carry no text, so an open channel is enough; one drag step is one write.
let wheelQueue = "";
function scrollInput(s) {
  if (demo || !tid || overlay.childElementCount) return;
  const id = tid;
  if (!wheelQueue) queueMicrotask(() => {
    const text = wheelQueue;
    wheelQueue = "";
    if (id !== tid || !text) return;
    if (ptyPort) {
      try {
        ptyPort.postMessage("i:" + id + ":" + text);
        return;
      } catch (_) {}
    }
    call("input", { tid: id, text }).catch(() => {});
  });
  wheelQueue += s;
}
let filterOutput, ptyPort = null;
function termSlotByTid(id) {
  if (id === tid && terminal) return { term: terminal, filter: filterOutput, active: true };
  for (const entry of termPool.values()) {
    if (entry.tid === id) return { term: entry.term, filter: entry.filterOutput, active: false };
  }
  return null;
}
function hasVisibleOutput(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  const stripped = s
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b[@-Z\\-_]/g, "")
    .replace(/[\x00-\x20\x7f]/g, "");
  return stripped.length > 0;
}
function needsTakeoverText(text) {
  return /already has an attached client|retry with --takeover|terminal attach taken over/i.test(text);
}
function paneGoneText(text) {
  return text.includes('"agent_not_found"') || text.includes('"pane_not_found"');
}
function hideTermStatus() {
  const el = $("#termStatus");
  if (!el) return;
  el.hidden = true;
  el.textContent = "";
}
function showTakeoverCard(p) {
  const el = $("#termStatus");
  if (!el || current !== p) return;
  el.hidden = false;
  mount(
    el,
    '<div class="termStatusCard" role="alertdialog" aria-label="终端已被占用">' +
      '<div class="termStatusIcon">' + icon("rotate-ccw") + "</div>" +
      "<h3>终端已在其他位置打开</h3>" +
      "<p>另一台设备或窗口正在连接此终端，点击下方按钮可在此接管。</p>" +
      '<div class="termStatusActions">' +
      btn("接管终端", () => {
        hideTermStatus();
        openPane(p, "terminal", true);
      }, "primary") +
      btn("重试", () => {
        hideTermStatus();
        openPane(p, "terminal", false);
      }, "secondary") +
      "</div></div>",
  );
}
function flushHeldPreview(term, active) {
  if (!term) return;
  clearTimeout(term.previewHoldTimer);
  term.previewHoldTimer = 0;
  const held = term.previewHold;
  term.previewHold = null;
  const shouldClear = !!term.pendingClear;
  term.pendingClear = false;
  if (!held?.length || term.needsTakeover || term.paneGone) return;
  let total = 0;
  for (const chunk of held) total += chunk.length;
  // Restore autowrap (\x1b[?7h), reset attributes, clear screen and home cursor.
  const prefix = shouldClear
    ? new Uint8Array([0x1b, 0x5b, 0x3f, 0x37, 0x68, 0x1b, 0x5b, 0x30, 0x6d, 0x1b, 0x5b, 0x32, 0x4a, 0x1b, 0x5b, 0x48])
    : new Uint8Array(0);
  const merged = new Uint8Array(prefix.length + total);
  merged.set(prefix, 0);
  let off = prefix.length;
  for (const chunk of held) {
    merged.set(chunk, off);
    off += chunk.length;
  }
  term.attachLive = true;
  term.hasLiveOutput = true;
  term.preLiveText = "";
  term.write(merged);
  if (active && term.onFirstLive) {
    const cb = term.onFirstLive;
    term.onFirstLive = null;
    cb();
  }
}
function enqueueTermWrite(term, bytes, active) {
  // Interactive single-chunk writes flush immediately (0ms latency).
  // Subsequent chunks arriving within the same display frame (scroll bursts or
  // TCP backlogs) merge into ONE xterm.write() on the next rAF so DomRenderer
  // paints only the final screen state once per frame.
  if (!active) {
    term.write(bytes);
    return;
  }
  if (!term._writeRaf && !term._writeQueue?.length) {
    term.write(bytes);
    term._writeRaf = requestAnimationFrame(() => {
      term._writeRaf = 0;
      if (term._writeQueue?.length) flushTermWriteQueue(term);
    });
    return;
  }
  if (!term._writeQueue) term._writeQueue = [];
  term._writeQueue.push(bytes);
  if (!term._writeRaf) {
    term._writeRaf = requestAnimationFrame(() => {
      term._writeRaf = 0;
      flushTermWriteQueue(term);
    });
  }
}
function stream(id, b64, preFiltered) {
  if (!b64) return;
  const slot = termSlotByTid(id);
  if (!slot) return;
  const bytes = preFiltered ? decode64(b64) : slot.filter(decode64(b64));
  if (!bytes.length) return;
  const term = slot.term;
  if (term.attachLive && bytes.length < 512) {
    let tail = "";
    for (let i = 0; i < bytes.length; i++) tail += String.fromCharCode(bytes[i]);
    if (/herdr:[^\r\n]*terminal attach taken over/i.test(tail)) {
      term.needsTakeover = true;
      return;
    }
  }
  if (!term.attachLive) {
    if (term.needsTakeover || term.paneGone) return;
    if ((term.preLiveText?.length || 0) < 1024) {
      let chunkText = "";
      const limit = Math.min(bytes.length, 1024 - (term.preLiveText?.length || 0));
      for (let i = 0; i < limit; i++) chunkText += String.fromCharCode(bytes[i]);
      term.preLiveText = (term.preLiveText || "") + chunkText;
      if (paneGoneText(term.preLiveText)) {
        term.paneGone = true;
        clearTimeout(term.previewHoldTimer);
        term.previewHoldTimer = 0;
        term.previewHold = null;
        return;
      }
      if (needsTakeoverText(term.preLiveText)) {
        term.needsTakeover = true;
        clearTimeout(term.previewHoldTimer);
        term.previewHoldTimer = 0;
        term.previewHold = null;
        return;
      }
      // Hold short `herdr:` CLI error prefixes briefly so a split
      // `already has an attached client; retry with --takeover` message never
      // wipes the cached preview or flashes raw error text before chunk 2 arrives.
      const prePlain = term.preLiveText.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").trimStart();
      if (/^herdr:/i.test(prePlain) && term.preLiveText.length < 512) {
        if (!term.previewHold) term.previewHold = [];
        term.previewHold.push(bytes);
        if (!term.previewHoldTimer) {
          term.previewHoldTimer = setTimeout(() => flushHeldPreview(term, slot.active), 250);
        }
        return;
      }
    }
  }
  if (term.pendingClear) {
    // Hold early control-only escape packets (e.g. mode setup / alt-screen
    // switch) until real visible screen bytes arrive so the cached preview
    // never flashes blank before the live frame paints.
    if (!term.previewHold) term.previewHold = [];
    term.previewHold.push(bytes);
    let heldBytes = 0;
    for (const c of term.previewHold) heldBytes += c.length;
    if (heldBytes >= 512 || hasVisibleOutput(bytes)) {
      flushHeldPreview(term, slot.active);
    } else if (!term.previewHoldTimer) {
      term.previewHoldTimer = setTimeout(() => flushHeldPreview(term, slot.active), 450);
    }
    return;
  }
  if (term.previewHold?.length) {
    term.previewHold.push(bytes);
    flushHeldPreview(term, slot.active);
    return;
  }
  term.attachLive = true;
  term.hasLiveOutput = true;
  term.preLiveText = "";
  enqueueTermWrite(term, bytes, slot.active);
  if (slot.active && term.onFirstLive) {
    const cb = term.onFirstLive;
    term.onFirstLive = null;
    cb();
  }
}
window.addEventListener("message", (event) => {
  if (event.data !== "heeler-pty-port" || !event.ports?.[0]) return;
  ptyPort = event.ports[0];
  ptyPort.onmessage = (e) => {
    const msg = typeof e.data === "string" ? e.data : "";
    const c1 = msg.indexOf(":");
    const c2 = c1 > 0 ? msg.indexOf(":", c1 + 1) : -1;
    if (c1 > 0 && c2 > c1) {
      const id = msg.slice(0, c1);
      const preFiltered = msg.slice(c1 + 1, c2) === "1";
      const b64 = msg.slice(c2 + 1);
      try {
        stream(id, b64, preFiltered);
      } finally {
        ptyPort.postMessage(id);
      }
    }
  };
  ptyPort.postMessage("ready");
});
// A dropped attach channel leaves the pane running on the host. Reattach in
// place once the host answers; a plain SSH shell would come back empty.
let resumeTarget = null, resumeTakeover = false, droppedTid = "", attachedAt = 0, quickDrops = 0, resumeTimer = 0, dropBannerTimer = 0;
function noteHostDrop(h) {
  if (rootHost(current?.host) === h && tid) droppedTid = tid;
  if (h?.id) {
    markHostAttachesDropped(h.id);
    invalidateHostCaches(h.id, true);
  }
}
function ended(id, reason, sessionLost) {
  if (id !== tid) {
    for (const entry of termPool.values()) {
      if (entry.tid === id) {
        dropPooledEntry(entry, false);
        break;
      }
    }
    return;
  }
  const hostDropped = droppedTid === id;
  droppedTid = "";
  if (current?.backend === "tmux") forgetTmux(id);
  tid = "";
  const p = current, h = p?.host;
  if (terminal?.previewHoldTimer) {
    clearTimeout(terminal.previewHoldTimer);
    terminal.previewHoldTimer = 0;
  }
  if (terminal?.needsTakeover) {
    terminal.needsTakeover = false;
    terminal.previewHold = null;
    terminal.pendingClear = false;
    resumeTarget = null;
    resumeTakeover = false;
    clearTimeout(resumeTimer);
    clearTimeout(dropBannerTimer);
    dropBannerTimer = 0;
    clearOwnAttach(h?.id, p ? targetID(p) : "");
    showTakeoverCard(p);
    return;
  }
  if (terminal?.paneGone) {
    terminal.paneGone = false;
    terminal.previewHold = null;
    clearOwnAttach(h?.id, p ? targetID(p) : "");
    return terminal.writeln("\r\n[会话已结束，请返回列表]");
  }
  if (terminal?.previewHold?.length) flushHeldPreview(terminal, true);
  if (demo || !h || p.backend === "ssh" || h.paused || !knownHost(h))
    return terminal.writeln("\r\n[" + reason + "]");
  // Back off when the host keeps refusing, and stop before it becomes a loop.
  quickDrops = Date.now() - attachedAt < 10000 ? quickDrops + 1 : 0;
  if (quickDrops > 5)
    return terminal.writeln("\r\n[连接多次中断：" + reason + "。请在菜单中重新加载]");
  resumeTarget = p;
  clearTimeout(dropBannerTimer);
  // With native HostConnectionManager, SSH-level drops are owned exclusively by
  // Kotlin; wait for hostState(connected) -> syncHostSession -> resumeTerminal
  // instead of running a competing JS reconnect timer.
  const nativeManagedDrop = !!window.Android?.hasNativeHostManager?.() &&
    (sessionLost === true || hostDropped || !h.online);
  if (nativeManagedDrop) {
    resumeTakeover = true;
    if (h.online && !h.syncing && !h.probing) {
      resumeTerminal(h);
      return;
    }
    dropBannerTimer = setTimeout(() => {
      if (resumeTarget === p && !tid && terminal) terminal.writeln("\r\n[连接中断，正在重新连接…]");
    }, 1200);
    return;
  }
  if (quickDrops > 1) {
    terminal.writeln("\r\n[连接中断，正在重新连接…]");
  } else {
    // Keep the visible frame intact on a brief transient drop; show the banner
    // only if reattach does not recover within 1.2s.
    dropBannerTimer = setTimeout(() => {
      if (resumeTarget === p && !tid && terminal) terminal.writeln("\r\n[连接中断，正在重新连接…]");
    }, 1200);
  }
  const delay = quickDrops > 1 ? 1000 * 2 ** (quickDrops - 2) : 0;
  const schedule = () => {
    if (resumeTarget !== p) return;
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => {
      if (resumeTarget !== p) return;
      // On a live SSH session, reattach directly instead of blocking on a full
      // reconnect + inventory() poll (saves 1-2s on cellular/VPN links).
      if (sessionLost === false && !hostDropped && h.online && quickDrops === 1 && liveTerminalRow(p, targetID(p))) {
        resumeTerminal(h);
        return;
      }
      reconnect(rootHost(h));
    }, delay);
  };
  // herdr keeps the client of a lost connection until TCP gives up, and
  // refuses ours meanwhile. Replace it only when SSH itself was lost; on a
  // live session the channel ended because another device took the terminal.
  if (sessionLost === true || hostDropped) {
    resumeTakeover = true;
    schedule();
  } else if (sessionLost === false) {
    schedule();
  } else {
    call("connected", { id: h.id })
      .then((up) => { if (up === false && resumeTarget === p) resumeTakeover = true; }, () => {})
      .finally(schedule);
  }
}
function onHostProbeAlive(h) {
  if (!h?.online) return;
  if (bgDetachedPane && current === bgDetachedPane && rootHost(bgDetachedPane.host) === rootHost(h) && mode === "terminal" && terminal && !tid) {
    const p = bgDetachedPane;
    bgDetachedPane = null;
    resumeTarget = null;
    resumeTakeover = false;
    if (knownHost(h) && liveTerminalRow(p, targetID(p))) {
      terminal.pendingClear = true;
      reach = { live: true, oldest: false };
      attachTerminal(p, terminal, true).catch(showError);
    }
    return;
  }
  resumeTerminal(h);
}
function resumeTerminal(h) {
  const p = resumeTarget;
  if (!p || p !== current || rootHost(p.host) !== rootHost(h) || tid || !terminal) return;
  if (bgDetachedPane === p) bgDetachedPane = null;
  resumeTarget = null;
  clearTimeout(dropBannerTimer);
  dropBannerTimer = 0;
  const takeover = resumeTakeover;
  resumeTakeover = false;
  const row = liveTerminalRow(p, targetID(p));
  if (!row) return terminal.writeln("[会话已结束，请返回列表重新打开]");
  terminal.pendingClear = true;
  reach = {live: true, oldest: false};
  attachTerminal(p, terminal, takeover);
}
function bindDirectInput(el, term, p) {
  const helper = el.querySelector(".xterm-helper-textarea");
  if (helper && !helper._heelerBound) {
    helper._heelerBound = true;
    helper.addEventListener("compositionstart", () => { helper.composing = true; });
    helper.addEventListener("compositionend", () => {
      helper.composing = false;
      helper.committing = true;
      setTimeout(() => { helper.committing = false; }, 0);
    });
    helper.addEventListener("blur", () => { helper.composing = false; });
  }
  // Capture before xterm turns a native multiline paste into PTY Returns.
  // Let xterm handle literal single lines, including its bracketed-paste mode.
  function paste(event) {
    const text = event.clipboardData?.getData("text/plain") ?? event.dataTransfer?.getData("text/plain") ?? event.data;
    const active = p === current && terminal === term && directMode && !more && !overlay.childElementCount;
    if (active && text && text.length <= 65536 && !unsafeTerminalText.test(text) && !/[\r\n\u2028\u2029]/.test(text)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (active && text) composeTerminal(p, text, true);
  }
  el.addEventListener("paste", paste, true);
  el.addEventListener("beforeinput", event => {
    // Some IMEs deliver clipboard suggestions as one insertText. WebView
    // can split it at newlines before the later input events reach xterm.
    if (event.inputType === "insertFromPaste" ||
        (event.inputType === "insertText" && event.data?.length > 1)) paste(event);
  }, true);
  return helper;
}
let ensureSentSeed = null;
async function openTerminal(p, takeover, inherited = null) {
  attachedIdentity = targetID(p);
  let el = $("#screen");
  const poolKey = !demo && !takeover && !inherited ? termPoolKey(p) : "";
  const pooled = inherited || (poolKey ? termPool.get(poolKey) : null);
  let term, fontReady;
  if (pooled && pooled.tid && pooled.term?.element) {
    if (!inherited && poolKey) termPool.delete(poolKey);
    terminal = term = pooled.term;
    fit = pooled.fit;
    tid = pooled.tid;
    filterOutput = pooled.filterOutput;
    reach = pooled.reach || { live: true, oldest: false };
    sentMessages = pooled.sentMessages || [];
    sentSeed = pooled.sentSeed || null;
    attachedAt = pooled.attachedAt || Date.now();
    term.element.style.transform = "";
    term.options.cursorBlink = true;
    el.append(term.element);
    pooled.wrapper?.remove();
    fontReady = Promise.resolve();
  } else {
    if (pooled) dropPooledEntry(pooled, true);
    terminal = term = new Terminal({
      fontFamily: face() + ", monospace",
      lineHeight: 1.1,
      fontSize: terminalPixels(terminalPointSize()),
      theme: theme(),
      scrollback: 7000,
      cursorBlink: true,
      allowProposedApi: false,
    });
    fit = new FitAddon.FitAddon();
    terminal.loadAddon(fit);
    terminal.open(el);
    fontReady = setFace(terminal);
    reach = {live: true, oldest: false};
    sentMessages = [];
    sentSeed = null;
  }
  disposeScreenListeners(term);
  const disposables = (term._screenDisposables = []);
  const helper = bindDirectInput(el, term, p);
  const locked = !directMode || more;
  term.options.disableStdin = locked;
  if (helper) helper.readOnly = locked;
  bindZoom(el, term);
  bindTerminalTaps(el, term, p);
  bindTerminalScroll(el, term);
  const selectDisp = bindTerminalSelect(el, term);
  if (selectDisp) disposables.push(selectDisp);
  jumping = 0;
  syncFloat = null;
  typedLine = "";
  let sentSeedTimer = 0;
  ensureSentSeed = () => {
    if (sentSeed || demo || !p.agent || !p.session || typeof transcript !== "function") return;
    if (terminal !== term) return;
    clearTimeout(sentSeedTimer);
    sentSeed = transcript(p, {}, false, () => terminal === term)
      .then(rows => {
        if (terminal === term && Array.isArray(rows))
          for (const r of rows) if (r.role === "user" && r.text) noteSent(r.text);
      })
      .catch(() => {});
  };
  const group = $("#termFloat .jumpTab");
  if (main.classList.contains("agent-term") && group) {
    const [prev, next] = group.children, drawer = $("#termFloat > button");
    bindJumpTab(group);
    let lastState = "";
    const sync = syncFloat = () => {
      if (term !== terminal || !group.isConnected) return;
      const b = term.buffer.active, height = el.clientHeight;
      let prevHidden, nextHidden;
      if (remoteTracksMouse(term)) {
        // A walk in flight keeps only its own button, dimmed as progress.
        const running = jumping ? (group.classList.contains("older") ? -1 : 1) : 0;
        prevHidden = reach.oldest || running > 0;
        nextHidden = reach.live || running < 0;
      } else {
        prevHidden = b.viewportY === 0;
        nextHidden = b.viewportY >= b.baseY;
      }
      const busy = !!jumping;
      const lifted = group.classList.contains("lifted");
      const dock = localStorage.jumpDock || "";
      const stateKey = height + "|" + +prevHidden + "|" + +nextHidden + "|" + +busy + "|" + +lifted + "|" + dock;
      if (stateKey === lastState) return;
      lastState = stateKey;
      prev.hidden = prevHidden;
      next.hidden = nextHidden;
      group.classList.toggle("busy", busy);
      const side = $("#termFloat");
      side.style.height = height + "px";
      side.hidden = height < 173;
      // MessageJumpPlacement: stay above the bottom quarter, hide if it cannot.
      const none = prevHidden && nextHidden;
      group.hidden = none;
      group.lowest = none ? 0 : Math.round(height * .75 - group.offsetHeight);
      if (!none && group.lowest < 0) group.hidden = true;
      if (!lifted) {
        const f = parseFloat(dock);
        group.style.top = Math.round(Math.max(0, group.lowest) * (Number.isFinite(f) ? f : 1)) + "px";
      }
      if (!drawer) return; // the terminal of a task has none
      // WorkspaceTerminalDrawer: centred, moved clear of the jump tab.
      let top = (height - 68) / 2;
      if (!group.hidden) {
        const t = group.offsetTop, bottom = t + group.offsetHeight;
        if (top + 68 + 4 > t && top < bottom + 4) top = t - 72 >= 0 ? t - 72 : bottom + 4;
      }
      drawer.style.top = top + "px";
    };
    let queued = 0;
    const later = () => queued ||= requestAnimationFrame(() => { queued = 0; sync(); });
    disposables.push(term.onScroll(later));
    disposables.push(term.onResize(later));
    disposables.push(term.onWriteParsed(later));
    sync();
  }
  fit.fit();
  disposables.push(terminal.onBinary((s) => {
    if (terminal === term && term.scrolling) scrollInput(s);
  }));
  disposables.push(terminal.onData((s) => {
    if (terminal === term && term.scrolling) return scrollInput(s);
    if (terminal !== term || !directMode || more || overlay.childElementCount) return;
    // insertCompositionText is not cancelable. Review a multiline IME commit
    // at xterm's output boundary before any newline can reach the PTY.
    if (helper.committing && s.length > 1 && /[\r\n\u2028\u2029]/.test(s))
      return composeTerminal(p, s, true);
    input(s);
  }));
  // Each PTY resize makes a shell redraw its prompt, and a wrapped prompt
  // leaves copies behind. Send only the settled size, and never inject keys.
  let settle = 0;
  disposables.push(terminal.onResize(() => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      if (term !== terminal || !tid) return;
      const size = term.cols + "x" + term.rows;
      if (size === term.sentSize) return;
      term.sentSize = size;
      call("resize", { tid, cols: term.cols, rows: term.rows }).catch(showError);
    }, 120);
  }));
  // Even a rows-only resize makes bash repeat a wrapped prompt. While a
  // keyboard covers a shell, keep its size and slide the cursor into view.
  const slide = () => {
    if (p.agent || term !== terminal || !el.isConnected) return;
    const line = (el.querySelector(".xterm-screen")?.clientHeight || 0) / term.rows;
    const hidden = Math.max(0, line * term.rows - el.clientHeight);
    const cursor = (term.buffer.active.cursorY + 2) * line - el.clientHeight;
    term.element.style.transform = hidden > 1 && cursor > 0
      ? "translateY(" + -Math.min(hidden, cursor) + "px)" : "";
  };
  watch = new ResizeObserver(() => {
    if (!el.isConnected) return;
    const next = fit.proposeDimensions();
    if (p.agent || !tid || !next || next.cols !== term.cols || next.rows >= term.rows) fit.fit();
    slide();
  });
  watch.observe(el);
  disposables.push(term.onCursorMove(slide));
  disposables.push(term.onResize(slide));
  if (pooled && tid) {
    // Reattached warm pooled or promoted terminal at 0 ms: wait one frame for
    // the new chrome layout (e.g. shell -> agent footer) to settle, refit if
    // needed, and sync PTY size only when cols/rows changed.
    requestAnimationFrame(() => {
      if (terminal !== term || !el.isConnected) return;
      if (pooled.promoted) fit.fit();
      term.refresh(0, term.rows - 1);
      const size = term.cols + "x" + term.rows;
      if (size !== term.sentSize) {
        term.sentSize = size;
        call("resize", { tid, cols: term.cols, rows: term.rows }).catch(showError);
      }
    });
    if (!sentSeed) sentSeedTimer = setTimeout(() => ensureSentSeed?.(), 600);
    return;
  }
  if (demo) {
    const lines = ["\x1b[38;5;111m" + p.name + "  ·  " + p.cwd + "\x1b[0m\r\n"];
    for (let line of [
      "❯ npm test",
      "",
      "  PASS  src/retry.test.js",
      "  PASS  src/webhooks.test.js",
      "",
      "  12 tests passed · 0 failed",
      "",
      "❯ git diff",
      "diff --git a/src/retry.js b/src/retry.js",
      "@@ -41,4 +41,7 @@",
      "  const item = events[i];",
      "- await apply(item);",
      "+ if (!seen.has(item.id)) {",
      "+   seen.add(item.id);",
      "+   await apply(item);",
      "+ }",
      "",
      "  Done in 0.82s",
      "",
      "演示终端 · 输入仅在本机回显",
    ])
      lines.push(
        (line.startsWith("+")
          ? "\x1b[42;38;2;0;0;0m"
          : line.startsWith("-")
            ? "\x1b[41;38;2;0;0;0m"
            : line.includes("PASS")
              ? "\x1b[32m"
              : "") +
          line +
          "\x1b[0m",
      );
    lines.push("", "\x1b[32m❯\x1b[0m ");
    terminal.write(lines.join("\r\n"));
    return;
  }
  // Defer transcript seed until after first live PTY output arrives so it never
  // competes with SSH PTY attach on high-latency cellular/VPN links.
  term.onFirstLive = () => {
    sentSeedTimer = setTimeout(() => ensureSentSeed?.(), 400);
  };
  sentSeedTimer = setTimeout(() => ensureSentSeed?.(), 2000);
  // Wait for the custom monospace font and settled toolbar layout before
  // fitting, painting any cached ANSI preview, and opening the PTY. Painting
  // preview only AFTER fit.fit() ensures exact phone cols/rows with zero reflow.
  await Promise.race([fontReady, new Promise((r) => setTimeout(r, 250))]);
  await new Promise((r) => requestAnimationFrame(r));
  if (terminal !== term || !el.isConnected) return;
  fit.fit();
  if (p.backend === "herdr" && p.agent && p.id) {
    const cached = panePreviewCache.get(previewCacheKey(p.host.id, p.id));
    if (cached?.text) {
      const fitted = formatPreviewForCols(cached.text, term.cols, term.rows);
      if (fitted) {
        term.pendingClear = true;
        term.write(fitted);
      }
    }
  }
  quickDrops = 0;
  resumeTakeover = false;
  droppedTid = "";
  // Upstream iOS AgentAttachStore always opens Agent panes with --takeover so
  // an orphaned mobile TCP socket never locks out the user; existing Shell
  // panes only take over when explicitly requested, freshly created here, or
  // replacing our own recently closed / dropped attach.
  const selfClosed = p.backend === "herdr" && !takeover && consumeRecentSelfClose(targetID(p));
  const ownDropped = p.backend === "herdr" && !takeover && consumeOwnDroppedAttach(p);
  const attachTakeover = p.backend === "herdr"
    ? Boolean(takeover || p.agent || p.fresh || selfClosed || ownDropped)
    : Boolean(takeover);
  await attachTerminal(p, term, attachTakeover);
}
async function attachTerminal(p, term, takeover) {
  const id = (tid = uid());
  attachedAt = Date.now();
  term.attachLive = false;
  term.preLiveText = "";
  term.paneGone = false;
  term.needsTakeover = false;
  hideTermStatus();
  term.sentSize = term.cols + "x" + term.rows;
  filterOutput = p.backend === "herdr" ? probeFilter() : p.backend === "tmux" ? tmuxOutput(id) : (bytes) => bytes;
  // Taken once: herdr starts a shell at desktop width, so narrowing it to the
  // phone leaves a copy of the prompt. The shell is empty; let it redraw.
  const fresh = p.fresh;
  delete p.fresh;
  typedLine = "";
  recordOwnAttach(p);
  try {
    await call("open", {
      tid: id,
      id: p.host.id,
      cmd: attachCommand(p, takeover, id),
      cols: term.cols,
      rows: term.rows,
      filter: p.backend === "herdr" ? "herdr" : "",
    });
    if (fresh) setTimeout(() => {
      if (tid === id && !typedLine) call("input", { tid: id, text: "\x0c" }).catch(() => {});
    }, 500);
  } catch (e) {
    ended(id, e.message, takeover ? true : undefined);
  }
}

function parseNumstat(raw) {
  const result = new Map();
  for (const row of raw.split("\0")) {
    const m = /^([0-9]+|-)\t([0-9]+|-)\t([\s\S]+)$/.exec(row);
    if (m) result.set(m[3], m[1] === "-" ? null : [+m[1], +m[2]]);
  }
  return result;
}
async function changes(p, history = false, scroll = 0) {
  const revision = modalRevision;
  // Git porcelain v1 paths are always relative to the repository root.
  // Remove exactly the protocol newline, not spaces in legitimate paths.
  const path = demo ? p.cwd : (await git(p, "rev-parse --show-toplevel")).replace(/\n$/, "");
  if (!demo && !path.startsWith("/")) throw Error("仓库根目录无效");
  const repo = { ...p, cwd: path };
  const now = Math.floor(Date.now() / 1000);
  const [raw, branch, log, ...stats] = await Promise.all([
    demo
      ? "M  src/config.js\0A  src/retry.js\0A  test/retry.test.js\0 M README.md\0 M src/webhooks.js\0 M test/webhooks.test.js\0?? src/dead-letter.js\0?? test/config.test.js\0?? test/dead-letter.test.js\0"
      : git(repo, "status --porcelain=v1 -z --no-renames -uall"),
    demo ? "main" : git(repo, "branch --show-current"),
    demo
      ? "abc812f\t" + (now - 43200) + "\tfix: retry delivery\n7a301e1\t" + (now - 86400) + "\tchore: update tests"
      : git(repo, "log -" + (history ? 40 : 1) + " --format='%h%x09%ct%x09%s'").catch((e) => {
          if (history && !/does not have any commits|bad default revision/i.test(e.message)) throw e;
          return "";
        }),
    ...[0, 1].map(async (i) =>
      parseNumstat(
        demo
          ? i
            ? "41\t0\tREADME.md\0" + "22\t0\tsrc/webhooks.js\0" + "52\t1\ttest/webhooks.test.js\0"
            : "1\t0\tsrc/config.js\0" + "13\t0\tsrc/retry.js\0" + "34\t0\ttest/retry.test.js\0"
          : await git(
              repo,
              "diff --no-ext-diff --no-textconv --no-renames --numstat -z " +
                (i === 0 ? "--cached " : "") +
                "--",
            ).catch(() => ""),
      ),
    ),
  ]);
  if (revision !== modalRevision) return;
  const rows = raw.split("\0").filter(Boolean);
  const commits = log.split("\n").flatMap((line) => {
    const m = /^([0-9a-f]+)\t(\d+)\t(.*)$/i.exec(line);
    if (!m) return [];
    const seconds = now - Number(m[2]);
    const age = seconds < 60 ? "刚刚" : seconds < 3600 ? Math.floor(seconds / 60) + " 分钟前"
      : seconds < 86400 ? Math.floor(seconds / 3600) + " 小时前" : Math.floor(seconds / 86400) + " 天前";
    return [{ sha: m[1], subject: m[3] || m[1], age }];
  });
  const latest = commits[0];
  const backList = () => {
    const position = $(".gitPage").scrollTop;
    return () => changes(repo, history, position);
  };
  const showCommit = async ({ sha }) => {
    const back = backList(), source = $(".gitPage");
    const text = demo ? demoDiff : await git(repo, "show --no-ext-diff --no-textconv " + quote(sha));
    if (source.isConnected) diffSheet(sha, text, back);
  };
  const counts = (pair) => {
    if (pair === null) return '<span class="sub">二进制</span>';
    if (!pair || !pair.some(Boolean)) return "";
    return '<span class="gitCounts">' +
      (pair[0] ? '<span class="green">+' + pair[0].toLocaleString() + '</span>' : "") +
      (pair[1] ? '<span class="red">−' + pair[1].toLocaleString() + '</span>' : "") + "</span>";
  };
  const totals = [0, 0];
  let incomplete = false;
  const label = (title, n) => '<div class="gitLabel" role="heading" aria-level="2">' +
    title + "<span>" + n + "</span></div>";
  let body = "";
  ["已暂存", "更改", "未跟踪"].forEach((title, i) => {
    const group = rows.filter((r) => (i === 2 ? r[0] === "?" : r[i] !== " " && r[i] !== "?"));
    if (!group.length) return;
    const items = group.map((r) => {
      const file = r.slice(3), status = r[i === 2 ? 0 : i], pair = stats[i]?.get(file);
      if (pair) {
        totals[0] += pair[0];
        totals[1] += pair[1];
      } else if (i !== 2 && pair === undefined) incomplete = true;
      if (history) return "";
      const parts = file.split("/"), name = parts.pop();
      const partial = i !== 2 && r[0] !== " " && r[1] !== " " && !r.slice(0, 2).includes("U");
      return btn(
        '<span class="gitPath grow"><span class="clip">' + esc(name) + "</span>" +
          (partial ? '<span class="muted" aria-label="部分已暂存">◐</span>' : "") +
          (parts.length ? '<span class="sub clip">' + esc(parts.join("/")) + "</span>" : "") +
          "</span>" + counts(pair) + '<span class="gitKind">' + esc(status) + "</span>",
        async () => {
          const back = backList(), source = $(".gitPage");
          if (i === 2 && !demo) return previewFile(p.host, path + "/" + file, back);
          const result = demo
            ? demoDiff
            : await git(
                repo,
                "--literal-pathspecs diff --no-ext-diff --no-textconv " +
                  (i === 0 ? "--cached " : "") + "-- " + quote(file),
              );
          if (source.isConnected) diffSheet(file, result, back, status, title);
        },
        "cell gitFile gitKind" + (/[A-Z]/.test(status) ? status : "New"),
        file,
      );
    });
    if (!history) body += label(title, group.length) + card(items.join(""));
  });
  if (history) {
    body = commits.length
      ? label("提交", commits.length) + card(commits.map((c) =>
          btn('<span class="grow clip">' + esc(c.subject) + '<small>' + c.sha + " · " + c.age + "</small></span>" +
            arrow, () => showCommit(c), "cell", c.subject + " " + c.sha)).join(""))
      : empty("circle-dot", "暂无提交", "");
  } else if (!rows.length) {
    body = empty("circle-check", "工作区干净", "", btn("显示历史", () => changes(repo, true), "blue"));
  }
  const name = path.split("/").pop() || path;
  const summary = '<div class="card gitSummary">' +
    btn('<b>' + esc(name) + '</b>' + (incomplete && totals.some(Boolean) ? '<span class="sub">至少</span>' : "") +
      counts(totals), () => files(p.host, path), "gitName", name) +
    '<div class="gitBranch">' + icon("git-branch") + '<b class="clip">' +
      esc(branch.trim() || latest?.sha || "HEAD") + "</b></div>" +
    (latest ? btn(icon("circle-dot") + '<span class="clip">' + esc(latest.subject) +
      '</span><span class="muted">· ' + latest.age + "</span>" + arrow,
      () => showCommit(latest), "gitLatest", latest.subject)
      : '<div class="gitLatest muted">' + icon("circle-dot") + "暂无提交信息</div>") + "</div>";
  mount(overlay, '<section class="sheet gitPage" aria-label="Git"><div class="bar">' +
    ib("chevron-left", dismiss, "关闭", "round") +
    segment(["更改", "历史"], history ? 1 : 0, (i) => changes(repo, !!i)) +
    '</div><div class="gitList">' + summary + body + "</div></section>");
  $(".gitPage").scrollTop = scroll;
}
const demoDiff =
  "@@ -41,1 +41,4 @@\n- await apply(item);\n+ if (!seen.has(item.id)) {\n+   seen.add(item.id);\n+   await apply(item);\n+ }";
function diffSheet(file, text, backList, status = "", group = "") {
  const parts = file.split("/"), name = parts.pop();
  let oldLine = 0, newLine = 0, added = 0, removed = 0, inHunk = false;
  // Only interpret +/- inside a unified hunk. Headers and binary patches
  // are metadata, while e.g. "+++value" inside a hunk is source code.
  const rows = [];
  for (const line of text.replace(/\n$/, "").split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      inHunk = true;
      rows.push({ type: "hunk", line });
    } else if (inHunk && /^[ +\-]/.test(line)) {
      const sign = line[0];
      const type = sign === "+" ? "added" : sign === "-" ? "removed" : "context";
      if (sign === "+") added++;
      if (sign === "-") removed++;
      rows.push({ type, line, left: sign === "+" ? "" : oldLine++, right: sign === "-" ? "" : newLine++ });
    } else {
      if (line[0] !== "\\") inHunk = false;
      if (!status || !/^(diff --git |index |--- |\+\+\+ )/.test(line)) rows.push({ type: "meta", line });
    }
  }
  const renderLine = (row, side) => {
    if (!row) return '<span class="gitFiller"></span>';
    return '<span class="gitLine ' + row.type + '">' +
      '<span class="gitGutter" aria-hidden="true">' + (side ? row[side] :
        '<span>' + row.left + "</span><span>" + row.right + "</span>") +
      '</span><span class="gitCode"><span>' + esc(row.line[0]) + "</span>" + esc(row.line.slice(1)) + "</span></span>";
  };
  const render = (split) => {
    const html = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.left == null) {
        html.push('<span class="gitMeta ' + row.type + '">' + esc(row.line) + '</span>');
      } else if (!split) {
        html.push(renderLine(row));
      } else {
        const left = [], right = [];
        if (row.type === "context") {
          left.push(row);
          right.push(row);
        } else {
          let next = i;
          while (rows[next]?.type === "removed") left.push(rows[next++]);
          while (rows[next]?.type === "added") right.push(rows[next++]);
          i = next - 1;
        }
        for (let j = 0; j < Math.max(left.length, right.length); j++)
          html.push('<span class="gitPair">' + renderLine(left[j], "left") + renderLine(right[j], "right") + "</span>");
      }
    }
    return html.join("");
  };
  const wide = matchMedia("(min-width: 760px)");
  const canSplit = rows.some((row) => row.left != null);
  let preferSplit = true, split = canSplit && wide.matches;
  const updateLayout = () => {
    const next = wide.matches && preferSplit;
    if (split === next) return;
    split = next;
    $(".gitDiff pre").innerHTML = render(split);
    document.querySelectorAll(".gitDiff .segment button").forEach((button, j) =>
      button.classList.toggle("on", j === (split ? 0 : 1)));
  };
  const layout = canSplit ? segment(["并排", "统一"], split ? 0 : 1, (i) => {
    preferSplit = i === 0;
    updateLayout();
  }) : "";
  const kinds = { A: "新增", M: "修改", D: "删除", T: "类型变更", U: "有冲突", "?": "未跟踪" };
  const info = status ? '<span class="gitKind">' + esc(status) + '</span>' +
    esc(kinds[status] || status) + " · " + esc(group === "更改" ? "未暂存" : group) : "提交";
  const title = '<div class="gitTitle"><b class="clip">' + esc(name) + '</b>' +
    (parts.length ? '<small class="clip">' + esc(parts.join("/")) + '</small>' : "") + '</div>';
  mount(overlay, '<section class="sheet gitPage gitDiff" aria-label="' + esc(file) + '"><div class="bar">' +
    ib("chevron-left", backList, "返回列表", "round") + title + layout + ib("x", dismiss, "关闭", "round") +
    '</div><div class="gitInfo gitKind' + (/[A-Z]/.test(status) ? status : "New") + '">' +
    info + '<span class="gitCounts">' + (added ? '<span class="green">+' + added + "</span>" : "") +
    (removed ? '<span class="red">−' + removed + "</span>" : "") + "</span></div>" +
    (text ? "<pre>" + render(split) + "</pre>" : empty("circle-check", "没有可显示的差异", "")) +
    "</section>");
  if (canSplit) {
    const target = $(".gitDiff");
    const observer = new ResizeObserver(() => {
      if (!target.isConnected) observer.disconnect();
      else updateLayout();
    });
    observer.observe(target);
  }
}
async function files(h, path, parent) {
  let raw = demo
    ? parent
      ? "fretry.js\0fconfig.js\0"
      : "dsrc\0dtest\0fREADME.md\0"
    : await exec(
        h,
        "cd " +
          quote(path) +
          ' && for f in * .[!.]* ..?*; do if [ -d "$f" ]; then printf "d%s\\0" "$f"; elif [ -f "$f" ]; then printf "f%s\\0" "$f"; fi; done',
      );
  let list = raw.split("\0").filter(Boolean).sort();
  sheet(
    "文件",
    '<p class="selectable">' +
      esc(path) +
      "</p>" +
      card(
        (parent ? cell("chevron-left", "上一级", parent) : "") +
          list
            .map((r) => {
              let name = r.slice(1),
                dir = r[0] === "d",
                next = path + "/" + name;
              return cell(dir ? "folder" : "file-code", name, () =>
                dir
                  ? files(h, next, () => files(h, path, parent))
                  : previewFile(h, next, () => files(h, path, parent)),
              );
            })
            .join(""),
      ) +
      (list.length ? "" : "空目录"),
  );
}
async function previewFile(h, path, backList) {
  let text = demo
    ? "# Heeler\n\n" + example
    : await exec(h, "test -f " + quote(path) + " && head -c 262144 < " + quote(path));
  sheet(
    path.split("/").pop(),
    (backList ? btn("返回列表", backList, "blue") : "") +
      "<small>只读 · 最多 256 KiB</small><pre>" +
      esc(text) +
      "</pre>",
  );
}
initializeAppearance();
new MutationObserver(() => syncSystemBars()).observe(main, { attributes:true, attributeFilter:["class"] });
boot().then(() => window.Android?.agentNotificationsReady?.()).catch(showError);
