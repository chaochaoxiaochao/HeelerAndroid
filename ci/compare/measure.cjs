// Read the original PNGs, without resizing. Find the contiguous solid fill of the
// named control. Exclude text, icon and antialiased pixels. Do not compare the IME.
const fs = require("node:fs");
const path = require("node:path");
const { PNG } = require("pngjs");
const dirs = process.argv.slice(2);
if (dirs.length !== 2) throw new Error("Usage: node measure.cjs ios-dir android-dir");
const tests = [
  ["13-settings", "首组设置卡片", "1c1c1e", "1c1c1e", 0.50, 0.34],
  ["14-appearance", "主题卡片", "1c1c1e", "1c1c1e", 0.50, 0.29],
  ["03-direct", "快捷栏 Esc 键", "39393d", "3a3a3e", 0.04, 0.86],
  ["16-keypad", "全键盘 Esc 键", "262629", "26262a", 0.06, 0.608],
  ["05-draft", "停止按钮", "ff4245", "ff3b30", 0.885, 0.535],
  ["06-text", "发送按钮", "ffffff", "008aff", 0.885, 0.535],
];

function measure(img, hex, fx, fy) {
  const { width:w, height:h, data } = img;
  const target = parseInt(hex,16);
  const same = k => data.readUIntBE(k*4,3) === target;
  const size = w*h;
  const track = new Uint8Array(size);
  const todo = new Int32Array(size);
  let closest = Infinity, result = null;
  for (let first=0;first<size;first++){
    if (track[first] || !same(first)) continue;
    let l=w,r=0,t=h,b=0;
    let pointer=0,end=0;
    function add(k){
      if(!track[k] && same(k)){
        track[k]=1;
        todo[end++]=k;
      }
    }
    add(first);
    while(pointer<end){
      const k=todo[pointer++], x=k%w, y=(k/w)|0;
      if(x<l)l=x;
      if(x>r)r=x;
      if(y<t)t=y;
      if(y>b)b=y;
      if(x>0)add(k-1);
      if(x<w-1)add(k+1);
      if(y>0)add(k-w);
      if(y<h-1)add(k+w);
    }
    if(end < 0.001*w*w) continue;
    const dist=Math.hypot((l+r)/2/w-fx,(t+b)/2/h-fy);
    if(dist>=closest) continue;
    closest=dist;
    result={hex,screen:[w,h],rect:[l,t,r-l+1,b-t+1],fill:end,
      width:+((r-l+1)*394/w).toFixed(1),height:+((b-t+1)*394/w).toFixed(1)};
  }
  if(!result || closest>.08) throw new Error("Control not found for "+hex);
  return result;
}

const output = {};
for (const [key,title,c1,c2,fx,fy] of tests){
  const pair=dirs.map((dir,i)=>{
    const img = PNG.sync.read(fs.readFileSync(path.join(dir,key+".png")));
    return measure(img, [c1,c2][i], fx, fy);
  });
  output[key]={title,ios:pair[0],android:pair[1]};
}
process.stdout.write(JSON.stringify(output,null,2)+"\n");
