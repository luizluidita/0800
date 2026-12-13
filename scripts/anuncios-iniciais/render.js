const { chromium } = require('playwright');
const fs = require('fs');
const items = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const outDir = process.argv[3];
const fontDir = process.argv[4];
const only = process.argv[5] ? process.argv[5].split(',').map(Number) : null;
const f64 = (n) => 'data:font/ttf;base64,' + fs.readFileSync(fontDir + '/' + n).toString('base64');
const css = `
@font-face{font-family:Baloo;src:url(${f64('Baloo2.ttf')})}
@font-face{font-family:PopX;src:url(${f64('Poppins-ExtraBold.ttf')})}
@font-face{font-family:PopS;src:url(${f64('Poppins-SemiBold.ttf')})}
*{margin:0;box-sizing:border-box}
body{width:900px;height:900px;overflow:hidden}
.c{position:relative;width:900px;height:900px;padding:70px 70px 60px;display:flex;flex-direction:column;color:#fff;font-family:PopS;overflow:hidden}
.blob{position:absolute;border-radius:50%;opacity:.13}
.emo{font-size:120px;line-height:1;font-family:'Noto Color Emoji'}
h1{font-family:Baloo;font-weight:800;font-size:92px;line-height:.98;margin-top:26px;letter-spacing:-1px}
ul{list-style:none;margin-top:30px;display:flex;flex-direction:column;gap:14px}
li{font-size:34px;display:flex;align-items:center;gap:18px}
li:before{content:'';width:16px;height:16px;border-radius:50%;flex:none}
.bottom{margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between;gap:20px}
.tag{border-radius:22px;padding:18px 30px 14px;color:#0B1B33;transform:rotate(-3deg)}
.tag small{display:block;font-family:PopS;font-size:24px;opacity:.85}
.tag b{font-family:PopX;font-size:72px;line-height:1;white-space:nowrap}
.who{text-align:right;max-width:420px;font-size:26px;opacity:.9;line-height:1.35}
.who b{font-family:PopX;font-size:34px;display:block;opacity:1}
`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 900, height: 900 } });
  for (const it of items) {
    if (only && !only.includes(it.n)) continue;
    const html = `<html><head><style>${css}</style></head><body><div class="c" style="background:${it.bg}">
      <div class="blob" style="width:620px;height:620px;right:-220px;top:-240px;background:${it.acc}"></div>
      <div class="blob" style="width:300px;height:300px;left:-120px;bottom:180px;background:${it.acc}"></div>
      <div class="emo">${it.emo}</div>
      <h1>${it.head}</h1>
      <ul>${it.bul.map((x) => `<li><span style="display:none"></span>${x}</li>`).join('')}</ul>
      <div class="bottom">
        <div class="tag" style="background:${it.acc}"><small>${it.unit}</small><b>R$ ${it.price}</b></div>
        <div class="who"><b>${it.who}</b>${it.where}</div>
      </div></div>
      <style>li:before{background:${it.acc}}</style></body></html>`;
    await p.setContent(html, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${outDir}/${String(it.n).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 86 });
  }
  await b.close();
})();
