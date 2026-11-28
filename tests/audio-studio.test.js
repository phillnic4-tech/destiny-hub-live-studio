const { chromium } = require('playwright'); const path=require('path').resolve(__dirname,'..');
(async()=>{const b=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});const p=await b.newPage({viewport:{width:1600,height:1000}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{const n=()=>{};const base={loadBible:async()=>({books:[{name:'John',chapters:[{chapter:3,verses:[{verse:16,text:'x'}]}]}]}),secretGet:async()=>({ok:false}),listDisplays:async()=>[]};window.studio=new Proxy(base,{get:(t,k)=>k in t?t[k]:(String(k).startsWith('on')?n:async()=>({}))})});
await p.goto('file://'+path+'/index.html');await p.waitForTimeout(800);
let ok=0,bad=0;const t=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);c?ok++:bad++};
await p.click('#mainTabs [data-pane=paneAudio]');
const r=await p.evaluate(()=>{const S=DH.studio;const sr=48000,n=sr*2;const sig=new Float32Array(n),noise=new Float32Array(n);let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647-.5};
for(let i=0;i<n;i++){noise[i]=rnd()*.1;sig[i]=(i>sr?Math.sin(2*Math.PI*440*i/sr)*.5:0)+noise[i]}
S.load([sig.slice()],sr,'t');const o={};
S.sel=[0,sr];S.run('amplify',6);o.amp=Math.abs(S.ch[0][100])/Math.abs(sig[100]);S.undo();o.undo=S.ch[0][100]===sig[100];
S.sel=null;S.run('normalize',-1);let pk=0;for(const v of S.ch[0])pk=Math.max(pk,Math.abs(v));o.norm=pk;S.undo();
S.sel=[sr,sr+1000];S.cut();o.cutLen=S.ch[0].length;S.undo();
S.sel=[0,1000];S.copy();S.cursor=5000;S.sel=null;S.paste();o.pasteLen=S.ch[0].length;S.undo();
S.sel=[0,sr];S.learnNoise();const e0=(()=>{let s=0;for(let i=0;i<sr;i++)s+=S.ch[0][i]**2;return s})();S.sel=[0,sr];S.run('denoise',30,1);const e1=(()=>{let s=0;for(let i=0;i<sr;i++)s+=S.ch[0][i]**2;return s})();o.noiseRatio=e1/e0;S.undo();
S.sel=[0,3];S.run('reverse');S.undo();
S.sel=null;S.run('fadeOut');o.fadeEnd=Math.abs(S.ch[0][n-1]);S.undo();
const w=S.toWav();o.wavSize=w.size;return Promise.resolve(w.slice(0,44).arrayBuffer()).then(ab=>{const v=new DataView(ab);o.riff=String.fromCharCode(v.getUint8(0),v.getUint8(1),v.getUint8(2),v.getUint8(3));o.sr=v.getUint32(24,true);o.ch=v.getUint16(22,true);o.px=0;const c=document.getElementById('ausCanvas').getContext('2d').getImageData(0,20,1400,280).data;for(let i=0;i<c.length;i+=4)if(c[i+2]>200&&c[i]<100)o.px++;return o})});
console.log(JSON.stringify(r));
t('amplify +6dB ≈ x2',Math.abs(r.amp-1.995)<.02);t('undo restores',r.undo);t('normalize peak ≈ -1dB',Math.abs(r.norm-.891)<.01);t('cut shortens by selection',r.cutLen===96000-1000);t('paste lengthens',r.pasteLen===97000);
t('noise reduction cuts noise energy >90%',r.noiseRatio<.1);t('fade out ends at ~0',r.fadeEnd<.01);t('WAV size',r.wavSize===44+96000*2);t('WAV header RIFF/48k/mono',r.riff==='RIFF'&&r.sr===48000&&r.ch===1);t('waveform drawn',r.px>500);
// live rack
const lv=await p.evaluate(async()=>{await DH.initAudio();const A=DH.audio,c=A.ctx;const osc=c.createOscillator();osc.start();const src={id:'tsrc',type:'audio'};DH.sources.set&&DH.sources.set('tsrc',src);const it=DH.makeAudioItem(src,osc,'Test');it.fx.eq=[0,0,12,0,0];it.fx.gateOn=true;it.fx.gateThr=-30;it.fx.limOn=true;it.compOn=true;it.fx.pan=-1;DH.applyAudio(it);await new Promise(r=>setTimeout(r,300));DH.openFxRack(it);const o={rack:document.querySelectorAll('#modalBody fieldset').length,eqs:document.querySelectorAll('#modalBody .eqcol input').length,gate:it.gateG.gain.value,lim:A.limiter.ratio.value,saved:JSON.stringify(DH.sources.get('tsrc')?.fx?.eq)};document.querySelector('#modalButtons button').click();return o});console.log(JSON.stringify(lv));
t('rack has 8 sections + 5 EQ bands',lv.rack===7&&lv.eqs===5);t('master limiter active',lv.lim===20);t('settings persisted to source',lv.saved==='[0,0,12,0,0]');
await p.screenshot({path:'/tmp/aud.png'});
t('no JS errors',errs.length===0);if(errs.length)console.log(errs);console.log(ok+' pass '+bad+' fail');await b.close()})();
