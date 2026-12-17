// One queue per mounted language. Unmounting cancels any pending work.
function createMediaQueue(signal) {
    const nearby = new WeakSet();
    const jobs = new Map();
    const observer = typeof IntersectionObserver === 'function' ?
        new IntersectionObserver(entries => {
            for (const {target, isIntersecting} of entries) {
                if (isIntersecting) activate(target);
            }
        }, {rootMargin:'420px 0px'}) : null;
    function activate(figure) {
        if (!figure || signal.aborted || nearby.has(figure)) return;
        observer?.unobserve(figure);
        nearby.add(figure);
        const tasks = jobs.get(figure) || [];
        jobs.delete(figure);
        for (const task of tasks) task();
    }
    function onApproach(figure, run) {
        if (signal.aborted) return;
        if (!observer || nearby.has(figure)) {run(); return}
        if (!jobs.has(figure)) {
            jobs.set(figure,new Set());
            observer.observe(figure);
        }
        jobs.get(figure).add(run);
    }
    function image(img, path) {
        const figure = img.closest('figure');
        img.dataset.frame = path;
        const load = () => {
            if (img.isConnected && img.getAttribute('src') !== img.dataset.frame)
                img.src = img.dataset.frame;
        };
        if (!figure || nearby.has(figure)) {load(); return}
        if (img.dataset.queued) return;
        img.dataset.queued = '1';
        img.decoding = 'async';
        onApproach(figure, load);
    }
    const activateFromEvent = e => activate(e.target.closest?.('figure'));
    for (const event of ['pointerdown','focusin'])
        document.addEventListener(event,activateFromEvent,{capture:true,signal});
    window.addEventListener('beforeprint',()=>[...jobs.keys()].forEach(activate),{signal});
    signal.addEventListener('abort',()=>{observer?.disconnect();jobs.clear()},{once:true});
    return {image,onApproach,activate};
}

window.mountBlog=function(language,previous,signal){
    for(const el of document.querySelectorAll('input[type=checkbox][id]')){
        if(previous.check?.[el.id]!=null)el.checked=previous.check[el.id];
    }
    for(const el of document.querySelectorAll('select[id]')){
        if(el.options.length&&previous.select?.[el.id]!=null)el.value=previous.select[el.id];
    }
    const decision=document.querySelector('details.decision');
    decision.id='model-decisions';
    const snapshot=language==='en'?mountEnglish(previous,signal):mountChinese(previous,signal);

// Section links stay valid as the reader moves between the desktop rail and the mobile drawer.
(()=>{
    const rail=document.getElementById('contents'),toggle=document.getElementById('index-toggle');
    const dim=document.getElementById('index-dim'),exit=document.getElementById('index-close');
    const wide=matchMedia('(min-width:1024px)');
    const chapters=Array.from(rail.querySelectorAll('.index-section'));
    const links=Array.from(rail.querySelectorAll('a:not([data-lang])'));
    const entries=links.map(link=>({link,node:document.getElementById(link.hash.slice(1)),group:link.closest('.index-section')}));
    const setExpanded=(group,on)=>{
        const btn=group.querySelector('.index-expander');
        if(!btn)return;
        btn.setAttribute('aria-expanded',String(on));
        group.querySelector('.index-sub').hidden=!on;
    };
    const ensureVisible=node=>{
        if(!node || !rail.clientHeight)return;
        const bounds=rail.getBoundingClientRect(),box=node.getBoundingClientRect();
        if(box.bottom>bounds.bottom-10)rail.scrollTop+=box.bottom-bounds.bottom+18;
        if(box.top<bounds.top+6)rail.scrollTop-=bounds.top+16-box.top;
    };
    let active=null,scheduled=0,restoreFocus=null;
    function track(){
        scheduled=0;if(signal.aborted)return;
        const edge=wide.matches?98:126;
        let current=entries[0];
        for(const entry of entries){
            if(entry.node.getBoundingClientRect().top>edge)break;
            current=entry;
        }
        if(window.scrollY+window.innerHeight>=document.documentElement.scrollHeight-3){
            const selected=entries.find(e=>e.link.hash===location.hash);
            current=selected&&selected.node.getBoundingClientRect().top>=(wide.matches?28:76)?selected:entries[entries.length-1];
        }
        if(active===current)return;
        if(active)active.link.removeAttribute('aria-current');
        if(active?.group!==current.group){
            chapters.forEach(g=>{
                g.classList.toggle('current',g===current.group);
                setExpanded(g,g===current.group)
            });
        }
        current.link.setAttribute('aria-current','location');
        active=current;
        ensureVisible(current.link);
    }
    function schedule(){
        if(!scheduled)scheduled=requestAnimationFrame(track)
    }
    rail.querySelectorAll('.index-expander').forEach(btn=>btn.addEventListener('click',()=>{
        const group=btn.closest('.index-section'),open=btn.getAttribute('aria-expanded')!=='true';
        setExpanded(group,open);
        if(open){
            const list=group.querySelector('.index-sub');
            if(list.offsetHeight<rail.clientHeight-85)ensureVisible(list);
            ensureVisible(btn);
        }
    }));
    function drawer(open,refocus=true){
        if(open)restoreFocus=document.activeElement;
        toggle.setAttribute('aria-expanded',String(open));
        dim.hidden=!open;
        rail.classList.toggle('open',open);
        document.body.classList.toggle('index-open',open);
        if(open){
            if(active)setExpanded(active.group,true);
            exit.focus({preventScroll:true});
            ensureVisible(active?.link);
        }else if(refocus&&restoreFocus){
            restoreFocus.focus({preventScroll:true})
        }
    }
    toggle.addEventListener('click',()=>drawer(true));
    exit.addEventListener('click',()=>drawer(false));
    dim.addEventListener('click',()=>drawer(false));
    rail.addEventListener('click',e=>{
        const a=e.target.closest('a');
        if(!a||a.dataset.lang||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
        setExpanded(a.closest('.index-section'),true);
        if(!wide.matches){
            drawer(false,false);
            const target=document.getElementById(a.hash.slice(1));
            target.setAttribute('tabindex','-1');
            target.focus({preventScroll:true});
        }
        schedule();
    });
    document.addEventListener('keydown',e=>{
        if(!rail.classList.contains('open'))return;
        if(e.key==='Escape'){e.preventDefault();drawer(false);return}
        if(e.key!=='Tab')return;
        const visible=Array.from(rail.querySelectorAll('button,a')).filter(a=>a.getClientRects().length);
        const first=visible[0],last=visible.at(-1);
        if(e.shiftKey&&document.activeElement===first){last.focus();e.preventDefault()}
        else if(!e.shiftKey&&document.activeElement===last){first.focus();e.preventDefault()}
    },{signal});
    wide.addEventListener('change',()=>{drawer(false,false);schedule()},{signal});
    window.addEventListener('scroll',schedule,{passive:true,signal});
    window.addEventListener('resize',schedule,{signal});
    window.addEventListener('hashchange',schedule,{signal});
    window.addEventListener('load',schedule,{signal});
    if(window.ResizeObserver){const observer=new ResizeObserver(schedule);observer.observe(document.querySelector('article'));signal.addEventListener('abort',()=>observer.disconnect(),{once:true})}
    track();
})();

 return snapshot;
};
function mountChinese(previous,signal){
const $=(sel,node=document)=>node.querySelector(sel), $$=(sel,node=document)=>[...node.querySelectorAll(sel)];
const media=createMediaQueue(signal);
const framesrc=f=>'assets/frames/'+f+'.png';
const clipsrc=f=>'assets/clips/'+f+'.mp4';
const num=n=>n.toLocaleString('en-US'),players={};
const nextIcon='<svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M1 1l9 6-9 6zM11 1h2v12h-2z"/></svg>';
function records(name, rows){
    const fig=$('#'+name);
    let block=$('.receipt',fig);
    if(!block){
        block=document.createElement('details');
        block.className='receipt';
        fig.insertBefore(block,$('figcaption',fig));
    }
    const prompt=DATA[rows[0][1]].prompt || (name==='hero'?'Look only at the two frames already returned. Do not request another read. Which quadrant of the second frame has a lighter gray square? Answer TL, TR, BL, BR or NONE if you see no such square. Only the code.':'Reply OK.');
    const first=DATA[rows[0][1]];
    const body=rows.map(([label,k])=>{
        const row=DATA[k];
        return '<tr><td>'+label+'</td><td>'+row.q+'</td><td><code>'+row.a+'</code></td><td>'+num(row.t)+'</td></tr>'
    }).join('');
    const sizes=name==='greedy'?'两帧及三帧，每帧 ':name==='lengths'?'8、9、10 帧，每帧 ':'每段 '+first.frames.length+' 帧，每帧 ';
    block.innerHTML='<summary>查看英文提问和这组返回记录</summary><div class="origin"><p>'+sizes+first.side+' × '+first.side+' 像素，每秒 2 帧。</p><p lang="en">'+prompt+'</p><table><thead><tr><th>输入</th><th>压缩参数</th><th>Astra 原话</th><th>输入 token</th></tr></thead><tbody>'+body+'</tbody></table></div>';
}
function player(name,keys,posters,titles,notes,initial=-1){
    const node=$('#'+name),place=$('.slot',node),n=keys.length;
    if(players[name])players[name].stop();
    const info=keys.map(k=>DATA[k]),count=info[0].frames.length;
    const markup=info.map((item,i)=>'<div class="panel item"><div class="label"><span>'+(n>1?'<span class="letter">'+String.fromCharCode(65+i)+'</span>':'')+titles[i]+'</span><a class="download" title="下载当前 MP4" download="'+item.id+'.mp4">MP4 ↓</a></div><button class="frame" type="button" aria-label="播放或暂停 '+titles[i]+'"><video muted playsinline preload="none" disablepictureinpicture></video><img class="orig" alt="'+titles[i]+'的实验原帧">'+(name==='hero'?'<canvas width="512" height="512"></canvas>':'')+'</button>'+notes[i]+'</div>').join('');
    const progress=Array.from({length:count},(_,i)=>'<button title="第 '+(i+1)+' 帧" aria-label="查看第 '+(i+1)+' 帧"></button>').join('');
    let rate=players[name]?.rate()||1;
    place.innerHTML='<div class="'+(name==='pairs'?'lineup':n===1?'solo':'panes')+'">'+markup+'</div><div class="control"><button class="play"></button><div class="actions"><button class="prev" aria-label="上一帧" title="上一帧">'+nextIcon.replace('<svg ','<svg style="transform:rotate(180deg)" ')+'</button><span class="meter"></span><button class="next" aria-label="下一帧" title="下一帧">'+nextIcon+'</button></div><div class="progress">'+progress+'</div><select class="rate" aria-label="播放速度"><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1">1×</option></select></div>';
    const vids=$$('video',place),imgs=$$('img',place),ranges=$$('.progress button',place),play=$('.play',place),speed=$('.rate',place);
    speed.selectedIndex=[.25,.5,1].indexOf(+rate);
    let firstRun=true,at=initial<0?count-1:initial,running=false,raf=0,time0=0,isFallback=false,epoch=0;
    const overlay=()=>{if(name==='hero')$$('canvas',place).forEach((c,i)=>{
        let ctx=c.getContext('2d');ctx.clearRect(0,0,512,512);
        if(!$('#grid').checked)return;
        if(at===1&&!$('#off').checked){
            ctx.fillStyle='rgba(44,103,190,.86)';
            for(let k of [0,63])ctx.fillRect((k%8)*64,Math.floor(k/8)*64,64,64);
        }
        if(at===1&&!$('#off').checked)for(let k of info[i].changed){ctx.fillStyle='rgba(255,144,72,.58)';ctx.fillRect((k%8)*64,Math.floor(k/8)*64,64,64)}
        ctx.fillStyle='rgba(255,255,255,.56)';for(let j=0;j<512;j+=64){ctx.fillRect(j,0,1.5,512);ctx.fillRect(0,j,512,1.5)}
    })};
    const show=(ix)=>{
        at=ix;
        imgs.forEach((img,i)=>{
            // Stepping and pausing show the original PNG. Playback uses the MP4 alone.
            if(!running || isFallback)media.image(img,framesrc(info[i].frames[at]));
            img.classList.toggle('hide',running&&!isFallback&&place.classList.contains('decoded'));
        });
        ranges.forEach((b,i)=>{b.className=i===at?'current':i<at?'seen':'';b.setAttribute('aria-pressed',String(i===at))});
        $('.meter',place).textContent=(at+1)+' / '+count;
        play.textContent=running?'Ⅱ  暂停':n>1?'▶  同步播放':'▶  播放';
        if(name==='afterimage')$('#stampNote').textContent='第 '+(at+1)+' 帧 · '+(at/2).toFixed(1)+' 秒　'+['两段都是灰底。','两段都是灰底。','两段都出现方块。','A 已经恢复灰底，B 仍有方块。'][at]+' 下方回答始终针对第 4 帧。';
        place.classList.toggle('playing',running);if(name==='pairs')$$('.ribbon',place).forEach(row=>[...row.children].forEach((c,k)=>c.classList.toggle('marked',ix===k)));overlay();
    };
    function stop(idx=at){
        firstRun=false;
        epoch++;cancelAnimationFrame(raf);running=false;
        place.classList.remove('decoded');
        vids.forEach(v=>v.pause());show(idx)
    }
    function tick(){
        if(!running)return;
        const elapsed=isFallback?(performance.now()-time0)/1000*(+speed.value):vids[0].currentTime;
        if(elapsed>=count/2||(!isFallback&&vids[0].ended)){stop(count-1);return}
        const idx=Math.min(count-1,Math.floor(elapsed*2));if(at!==idx)show(idx);
        raf=requestAnimationFrame(tick)
    }
    async function toggle(){
        if(running){stop();return}
        Object.values(players).forEach(x=>{if(x.on())x.stop()});
        let now=(firstRun||at===count-1)?0:at,stamp=++epoch;firstRun=false;running=true;isFallback=false;
        media.activate(node);
        show(now);
        try{
          await Promise.all(vids.map((v,i)=>{
              if(!v.hasAttribute('src'))v.src=clipsrc(info[i].id);
              v.muted=true;v.currentTime=now/2;v.playbackRate=+speed.value;
              return v.play()
          }));
          if(stamp!==epoch || signal.aborted)return;
          // Align all panels when the slowest clip is ready.
          if(vids.length>1)vids.forEach(v=>v.currentTime=now/2);
          place.classList.add('decoded');show(now);
        }catch(e){
          if(stamp!==epoch)return;
          isFallback=true;vids.forEach(v=>v.pause());show(now);time0=performance.now()-now*500/(+speed.value)
        }
        if(stamp===epoch)tick()
    }
    $$('.download',place).forEach((link,i)=>link.href=clipsrc(info[i].id));
    $$('.frame',place).forEach(b=>b.onclick=toggle);play.onclick=toggle;
    $('.prev',place).onclick=()=>stop((at+count-1)%count);$('.next',place).onclick=()=>stop((at+1)%count);
    ranges.forEach((b,i)=>b.onclick=()=>stop(i));
    speed.onchange=()=>{if(isFallback)time0=performance.now()-at*500/(+speed.value);vids.forEach(v=>v.playbackRate=+speed.value)};
    players[name]={stop,show,overlay,snapshot:()=>({at,firstRun,rate:speed.value}),restore:s=>{firstRun=s.firstRun;show(s.at)},on:()=>running,rate:()=>+speed.value};show(at);
    let rows=keys.map((k,i)=>[titles[i],k]);
    if(name==='switch')rows=[['A · 关闭','par_0s'],['A · 开启','v_AAAA'],['B · 关闭','par_0d'],['B · 开启','v_ABAB']];
    if(name==='scenes')rows=[['关闭',keys[0].replace(/_on$/,'_off')],['开启',keys[0]]];
    if(name==='texture')rows=[['略低于 D',keys[0]],['略高于 D',keys[0].replace(/_lo$/,'_hi')]];
    if(name==='hero'){
        let base=keys[0].split('_').slice(0,3).join('_')+'_';
        rows=['aligned','shift','off','shiftoff'].map((tag,i)=>[(i%2?'B':'A')+' · '+(i<2?'开启':'关闭'),base+tag]);
    }
    records(name,rows);
}
function res(s,t){return '<div class="res line"><span>'+s+'</span><span class="side">'+num(t)+' token</span></div>'}
function two(name,ks,titles,texts,which=-1){player(name,ks,null,titles,ks.map((k,i)=>res(texts[i],DATA[k].t)),which)}
const dirs=['BR','TL','BL','TR'],cn={BR:'右下',TL:'左上',BL:'左下',TR:'右上',NONE:'没看见'};
function fillOpt(node,count,fn,index){
    for(let i=0;i<count;i++)node.add(new Option(fn(i),i));node.value=previous.select?.[node.id]??index;
}
fillOpt($('#which'),12,i=>'第 '+(i+1)+' 组 · '+cn[dirs[i%4]],9);
function hero(){
    let i=+$('#which').value,loc=dirs[i%4],isOff=$('#off').checked;
    let ks=(isOff?['off','shiftoff']:['aligned','shift']).map(s=>'edge_'+i+'_'+loc+'_'+s);
    let y=(loc[0]==='B'?128:0)+[0,32,32][Math.floor(i/4)],x=(loc[1]==='R'?128:0)+[32,0,32][Math.floor(i/4)];
    two('hero',ks,[0,1].map(j=>'('+(x+j)+', '+(y+j)+')'),ks.map(k=>{let r=DATA[k];return '<small>Astra</small> <strong class="'+(r.a===loc?'':'bad')+'">'+r.a+'</strong> <small>'+cn[r.a]+'</small>'}));

}
$('#which').onchange=hero;$('#off').onchange=hero;$('#grid').onchange=()=>players.hero.overlay();hero();
function fourFrames(){
    const off=$('#toggleFour').checked;
    two('switch',off?['par_0s','par_0d']:['v_AAAA','v_ABAB'],['四帧深灰','深浅交替'],Array(2).fill(off?'压缩关':'压缩开'),1)
}
$('#toggleFour').onchange=fourFrames;fourFrames();
const scenes=[['move','方块移动',2],['flash','方块闪现',3],['still','静止灰底',1],['slide','两帧一换',2],['fade','逐渐变亮',5],['pan','纹理平移',3],['cuts','深浅交替',1],['specks','稀疏噪点',1]];
const sceneText=[
    '灰底上的红方块宽 64 像素，每帧向右移动 32 像素，第 8 帧回到起点。',
    '只有第 4 帧出现红方块。其余 7 帧都是同一张灰图。',
    '把同一张灰度为 96 的灰图重复 8 次。',
    '先放两帧深灰，再放两帧浅灰。重复一次，凑成 8 帧。',
    '从灰度 80 开始，每一帧都比上一帧亮 15 级，最后一帧为 185。',
    '整幅彩色纹理每帧向右移动一个像素，最右侧一列从左侧重新出现。',
    '深灰、浅灰每帧轮换一次。相邻两帧中每个像素都变了。',
    '单数帧是灰底，双数帧在每个 32 × 32 的格子里点亮一个像素。'
];
function scene(i){
    let [name,title,poster]=scenes[i],key='scene_512_'+name+'_on',r=DATA[key];
    player('scenes',[key],null,[title],[''],poster);
    const base=DATA[key.replace(/_on$/,'_off')].t;
    $('#scenedesc').textContent=sceneText[i]+(base===r.t?'开不开压缩都用 '+num(base)+' 个 token。':'开启压缩后少用 '+num(base-r.t)+' 个 token。');
    $$('.scenario').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
}
scenes.forEach(([name,title],i)=>{
    let b=document.createElement('button'),r=DATA['scene_512_'+name+'_on'],pct=100*r.t/3008;
    b.className='scenario';b.innerHTML='<span>'+title+'</span><i><b class="'+(pct===100?'full':'')+'" style="width:'+pct+'%"></b></i><span>'+num(r.t)+'</span><span>'+(pct===100?'0':(100-pct).toFixed(1))+'%</span>';b.onclick=()=>scene(i);$('#picker').append(b)
});scene(0);
function detail(){
    const zoom=$('#zoom').checked;
    $$('#specks .orig,#specks video').forEach(v=>{v.style.transform=zoom?'scale(8)':'none';v.style.transformOrigin='0 0';v.style.imageRendering='pixelated'});
    $('#zoomtxt').textContent=zoom?'当前只显示左上角的 64 × 64 像素。':'当前显示完整的 512 × 512 画面。';
}
two('specks',['pack512','disperse512'],['集中成一块','均匀分散'],['16 × 16','相隔 32 px']);$('#zoom').onchange=detail;detail();
function positionedDots(){
    const near=$('#spot14').checked;
    $('#points').classList.toggle('show16',near);
    $('#lines16').hidden=!near||!$('#spotzoom').checked;
    two('points',[near?'shift4_14':'shift4_30','shift4_32'],[near?'(14, 14)':'(30, 30)','(32, 32)'],[near?'覆盖 9 格':'覆盖 36 格','覆盖 9 格']);
}
$('#spot14').onchange=positionedDots;positionedDots();
function spotZoom(){$('#points').classList.toggle('zoomed',$('#spotzoom').checked);$('#lines16').hidden=!$('#spot14').checked||!$('#spotzoom').checked}
$('#spotzoom').onchange=spotZoom;spotZoom();
two('gray',['tightgray36','bg96_37'],['96 → 132','96 → 133'],['变亮 36 级','变亮 37 级']);
for(let j of [0,1]){
    let canvas=$('#mask'+j),ctx=canvas.getContext('2d'),k=DATA['edge_9_TL_'+(j?'shift':'aligned')].changed;
    ctx.fillStyle='#f3f4f0';ctx.fillRect(0,0,512,512);
    for(let i=0;i<64;i++){
      ctx.fillStyle=k.includes(i)?'#e46a36':[0,63].includes(i)?'#3866a4':'#d5dfdf';ctx.fillRect((i%8)*64+2,Math.floor(i/8)*64+2,60,60)
    }
    ctx.strokeStyle='#24364b';ctx.setLineDash([7,4]);ctx.lineWidth=3;ctx.strokeRect(64+2*j,64+2*j,128,128)
}
fillOpt($('#textureNo'),12,i=>'纹理 '+(i+1)+' / 12',0);
function texture(){
    let i=+$('#textureNo').value,s='val_'+String(i).padStart(2,'0'),lo=DATA[s+'_lo'],hi=DATA[s+'_hi'];
    player('texture',[s+'_lo'],null,['同一对输入帧'],['']);
    $('#dnum').textContent=lo.D.toFixed(7);
    $('#low').textContent=lo.q.toFixed(7);$('#high').textContent=hi.q.toFixed(7);$('#lowT').textContent=lo.t;$('#highT').textContent=hi.t
}
$('#textureNo').onchange=texture;texture();
fillOpt($('#mosaicNo'),8,i=>'混合样本 '+(i+1)+' / 8',3);
function mosaic(){
    let key='mosaic'+$('#mosaicNo').value,v=DATA[key];player('scales',[key],null,['压缩参数 '+v.q],['']);
    $('#mtxt').textContent='按 32 × 32 分格，有 '+v.qcount+' 格越过分界线。预测 576 + 74 × '+v.qcount+' ÷ 64 ≈ '+(576+74*v.qcount/64).toFixed(1)+'，实测 '+v.t+' 个 token。';
}
$('#mosaicNo').onchange=mosaic;mosaic();
const orders=['AABB','ABBA','ABAB'];
player('pairs',orders.map(x=>'v_'+x),null,orders.map(o=>o.split('').join(' ')),orders.map(o=>'<div class="ribbon">'+o.split('').map((x,i)=>'<span style="background:'+(x==='A'?'#606060;color:white':'#e0e0e0;color:#26292b')+'" class="'+(x===o[i+1]?'pairL':'')+'">'+x+'</span>').join('')+'</div><div class="res"><strong>'+DATA['v_'+o].t+'</strong> token</div>'),1);
// Measured cases. Every panel reads from original input frames, never from a simulated decoded video.
function anchorExample(button){
    const k=button.dataset.anchor, v=DATA[k], title=$('span',button).textContent;
    $$('#anchors [data-anchor]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    player('anchors',[k],null,[title],[''],1);
    const extra=v.t-DATA.static_256x256_on.t;
    $('#anchorNote').textContent=(k==='static_256x256_on'?'两帧完全一样。':'涂亮'+title+'。')+'实测 '+v.t+' 个 token，'+(extra?'比静止时多 '+extra+' 个。':'和两帧静止时一样。');
}
$$('#anchors [data-anchor]').forEach(b=>b.onclick=()=>anchorExample(b));
anchorExample($('#anchors [data-anchor="one_TL"]'));
function paintMask(canvas,mask,extra,valid=true){
    const ctx=canvas.getContext('2d'), side=canvas.width/8;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    for(let i=0;i<64;i++){
        ctx.fillStyle=!valid?'#e4e6e2':mask.includes(i)?'#e46a36':extra.includes(i)?'#3866a4':'#d2dede';
        ctx.fillRect((i%8)*side+1,Math.floor(i/8)*side+1,side-2,side-2)
    }
}
fillOpt($('#recountNo'),8,i=>'混合样本 '+(i+1)+' / 8',3);
function recount(){
    const key='mosaic'+$('#recountNo').value, op=STEPS.textures[key].steps[0], p=STEPS.textures[key], v=DATA[key];
    media.image($('#mixInput'),framesrc(v.frames[1]));
    paintMask($('#mixMask'),op.mask,op.extra);
    $('#mixKeep').textContent='保留 '+op.m+' / '+op.n+' 格';
    const ex=['两角都已计入','另加'+(op.extra[0]===0?'左上':'右下')+'格','另加两个角格'][op.extra.length];
    $('#mixSum').innerHTML='<b>阈值 '+v.q+'　·　'+op.mask.length+' 格超过阈值</b><span>'+ex+'，共留 '+op.m+' 格。</span><span>节省 76 − '+Math.floor(6*op.m/5)+' = '+op.gain+'</span><span>预测 '+p.baseline+' − '+op.gain+' = '+p.predicted+'</span><strong>实测 '+p.actual+'　·　相差 '+Math.abs(p.actual-p.predicted)+'</strong>';
    records('recount',[['关闭',key+'_off'],['开启',key+'_on']])
}
$('#recountNo').onchange=recount;recount();
function greedy(){
    const other=$('#oldGap').checked, k=other?'triple_two':'triple_BR';
    two('greedy',[k,'triple_mid'],[other?'右下角加宽':'方块在右下角','方块在中间'],[other?'第 1、2 帧配对':'第 2、3 帧配对','第 1、2 帧配对'],1);
    $('#gapNote').textContent=other?'A 的深灰区域加宽到 64 × 32 后，前两帧也只用了 649 个 token。A、B 都先省了 1 个。':'深灰方块大小相同，位置不同。整段用量相差 '+(DATA.triple_mid.t-DATA.triple_BR.t)+' 个 token。';
    records('greedy',[['A · 前两帧',other?'gap_two':'gap_BR'],['B · 前两帧','gap_mid'],['A · 三帧',k],['B · 三帧','triple_mid'],['三帧基准','triple_off']]);
}
$('#oldGap').onchange=greedy;greedy();
function series(prefix,count,firstSuffix=false){
    return Array.from({length:count},(_,i)=>prefix+(i===0&&!firstSuffix?'':'_'+(i+1)));
}
function compareAnswers(id,groups,titles,yes,frame){
    const rs=groups.map(g=>g.map(k=>DATA[k].a.trim()));
    const notes=rs.map((ans,i)=>{
        const v=DATA[groups[i][0]], text=yes?'<strong>'+ans.filter(x=>x==='YES').length+' / '+ans.length+'</strong> 次答有':'<strong>'+ans.join('、')+'</strong>';
        return res(text,v.t);
    });
    player(id,groups.map(g=>g[0]),null,titles,notes,frame);
    records(id,groups.flatMap((g,i)=>g.map((l,j)=>[titles[i]+' · '+(j+1),l])));
}
function yellow(){
    const side=$('#yellowSide').value, p=$('#yellowOff').checked?'off':'on';
    compareAnswers('yellow',['L','R'].map(s=>series('visible_yellow_'+side+s+'_'+p,3)),[cn[side+'L'],cn[side+'R']],true,1);
}
$('#yellowSide').onchange=$('#yellowOff').onchange=yellow;yellow();
function after(){
    const p=$('#lastOff').checked?'off':'on';
    compareAnswers('afterimage',['removed','remains'].map(s=>series('last_'+s+'_'+p,5,true)),['第 4 帧消失','第 4 帧还在'],true,3);
}
$('#lastOff').onchange=after;after();
function redZoom(){
    const zoom=$('#redZoom').checked;
    $$('#red .orig,#red video').forEach(v=>{v.style.transform=zoom?'translate(-137.5%, -137.5%) scale(4)':'none';v.style.transformOrigin='0 0';v.style.imageRendering='pixelated'});
}
function red(){
    const p=$('#redOff').checked?'off':'on';
    compareAnswers('red',['stripe','white'].map(s=>series('dots_'+s+'_'+p,3)),['黑白条纹','纯白背景'],false,1);
    redZoom()
}
$('#redOff').onchange=red;$('#redZoom').onchange=redZoom;red();

document.addEventListener('visibilitychange',()=>{if(document.hidden)Object.values(players).forEach(p=>p.stop())},{signal});

// The masks and gains are computed locally by replay_strategy.py.
(()=>{
const select=$('#walkCase'),prev=$('#walkPrev'),next=$('#walkNext'),movie=$('#walkVideo');
const src=(s,i)=>framesrc(DATA['trace'+s].frames[i-1]);
let current=0;
fillOpt(select,12,i=>'第 '+(i+1)+' 段 / 12',5);
function step(index){
    const s=select.value,caseData=STEPS.samples['trace'+s],ops=caseData.steps;
    current=Math.max(0,Math.min(index,ops.length-1));
    const op=ops[current],a=op.first,b=op.second,mask=op.mask,done=current===ops.length-1;
    prev.disabled=current===0;next.disabled=done;
    $$('#walkSteps button').forEach((e,i)=>e.setAttribute('aria-pressed',i===current));
    $$('#frames8 button').forEach((e,i)=>{
        let f=i+1;
        e.className=f===a||f===b?'testing':f<a?'taken':'';
    });
    media.image($('#refImage'),src(s,a));$('#refLabel').textContent='第 '+a+' 帧';
    $('#nextImage').style.visibility=b?'visible':'hidden';media.image($('#nextImage'),src(s,b||a));$('#nextLabel').textContent=b?'第 '+b+' 帧':'已到末帧';
    paintMask($('#diffGrid'),mask||[],op.extra||[],!!b);
    $('#diffLabel').textContent=b?'保留 '+op.m+' / '+op.n+' 格':'无需比较';
    $('#walkTitle').textContent=op.take===2?'第 '+a+'、'+b+' 帧配对':'第 '+a+' 帧单独处理';
    const why=b?mask.length+' 格超过阈值，'+(op.extra.length?'另加 '+op.extra.length+' 个角格':'两角已计入')+'。':'';
    $('#walkReason').textContent=why+(!b?'剩余一帧，按完整帧计入。':op.take===1?'无格可省。第 '+b+' 帧'+(b===8?'将单独计入。':'接着与第 '+(b+1)+' 帧比较。'):'省下 76 − '+Math.floor(6*op.m/5)+' = '+op.gain+' 个 token。'+(done?'全部处理完毕。':'下一步从第 '+(a+2)+' 帧开始。'));
    $('#sumSoFar').textContent='第 '+(current+1)+' / '+ops.length+' 步　·　累计省 '+op.saved+' 个 token';
}
function loadExample(idx=0){
    const s=select.value, name='trace'+s, rec=STEPS.samples[name],ops=rec.steps;
    movie.pause();
    if(movie.hasAttribute('src')){movie.removeAttribute('src');movie.load()}
    movie.removeAttribute('poster');
    movie.preload='none';
    const details=$('#fullclip');
    details.open=false;
    details.ontoggle=()=>{
        if(signal.aborted)return;
        if(!details.open){movie.pause();return}
        if(!movie.hasAttribute('src')){
            movie.poster=src(s,1);
            movie.src=clipsrc(name);
        }
    };
    $('#frames8').replaceChildren();
    for(let i=1;i<=8;i++){
        const b=document.createElement('button'),img=document.createElement('img');img.alt='';b.append(img,document.createTextNode('帧 '+i));b.setAttribute('aria-label','查看第 '+i+' 帧的处理方式');
        b.onclick=()=>step(ops.findIndex(o=>o.first===i||(o.take===2&&o.second===i)));$('#frames8').append(b);media.image(img,src(s,i));
    }
    $('#walkSteps').replaceChildren();
    ops.forEach((op,i)=>{
        const b=document.createElement('button');b.textContent=i+1;b.setAttribute('aria-label','第 '+(i+1)+' 步');b.onclick=()=>step(i);$('#walkSteps').append(b)
    });
    $('#walkFormula').textContent='整段预测　'+num(rec.baseline)+' − '+ops.at(-1).saved+' = '+num(rec.predicted);
    $('#walkActual').textContent='实测 '+num(rec.actual)+'　·　相差 '+Math.abs(rec.actual-rec.predicted);
    records('walk',[['关闭',name+'_off'],['开启',name+'_on']]);
    step(idx);
}
prev.onclick=()=>step(current-1);next.onclick=()=>step(current+1);
select.onchange=()=>loadExample(0);
loadExample(0);
})();

// The three source frames, selected from the same two requests as the localization experiment.
async function showPixelDetails(){
    const a=DATA.edge_9_TL_aligned, b=DATA.edge_9_TL_shift;
    const originals=await Promise.all([a.frames[0],a.frames[1],b.frames[1]].map(async f=>{
        const img=new Image();img.src=framesrc(f);await img.decode();return img
    }));
    if(signal.aborted)return;
    const src={base:originals[0],A:originals[1],B:originals[2]};
    function draw(c,key,x,y,n){
        c.width=c.height=n;
        const ctx=c.getContext('2d');
        ctx.imageSmoothingEnabled=false;
        ctx.drawImage(src[key],x,y,n,n,0,0,n,n);
    }
    function render(){
        const zoom=$('#pixelZoom').checked, size=zoom?8:32;
        $$('#inside .tilecrop').forEach(c=>draw(c,c.dataset.src,32,32,size));
        $('#inside').classList.toggle('tight',zoom)
    }
    $('#pixelZoom').onchange=render;render();
    draw($('#cross8'),'B',92,92,8);
    draw($('#corner32'),'B',96,96,32);
    const tmp=document.createElement('canvas');
    function samples(key){
        draw(tmp,key,32,32,96);
        return tmp.getContext('2d').getImageData(0,0,96,96).data
    }
    // Browsers may disallow reading canvas pixels from file:// PNGs.
    // In that case use the same counts obtained from the original frames at build time.
    let numbers;
    try{
        const first=samples('base'),second=samples('B');
        numbers=Array(9).fill(0);
        for(let y=0;y<96;y++)for(let x=0;x<96;x++){
            const i=4*(y*96+x);
            if(second[i]>first[i])numbers[3*Math.floor(y/32)+Math.floor(x/32)]++;
        }
    }catch(e){
        if(e.name!=='SecurityError' || location.protocol!=='file:')throw e;
        numbers=PATCH_COUNTS;
    }
    const coverage=$('#coverage');
    numbers.forEach((n,k)=>{
        const v=document.createElement('span');
        const index=(Math.floor(k/3)+1)*8+(k%3)+1;
        v.className=b.changed.includes(index)?'pass':'';
        v.textContent=num(n);coverage.append(v)
    });
    coverage.setAttribute('aria-label','从左到右、从上到下，变亮的像素数为 '+numbers.join('、'));
}
let zoomPending=false;
function loadPixelDetails(){
    if(zoomPending || signal.aborted)return;
    zoomPending=true;
    showPixelDetails().catch(error=>{
        if(signal.aborted)return;
        zoomPending=false;
        for(const id of ['inside','corner']){
            const panel=document.getElementById(id);
            if(panel.querySelector('.retry-detail'))continue;
            const retry=document.createElement('button');
            retry.type='button';retry.className='retry-detail';
            retry.textContent=document.documentElement.lang==='en'?'Reload close-ups':'重新加载放大图';
            retry.onclick=()=>{document.querySelectorAll('.retry-detail').forEach(x=>x.remove());loadPixelDetails()};
            panel.prepend(retry);
        }
    });
}
for(const id of ['inside','corner'])media.onApproach(document.getElementById(id),loadPixelDetails);

// The rows combine API totals with the proposed pairing of identical frames.
(()=>{
    const choices=$$('.lengthchoices button');
    const select=button=>{
        const {n,off,on}=button.dataset;
        choices.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
        const result={8:'假定八帧配成四对，平均每对省 74 个。',9:'和八帧一样。',10:'比九帧多省了 74 个。'};
        $('#lengthrule').innerHTML=n+' 帧省下 <strong>'+num(+off)+' − '+num(+on)+' = '+num(+off-on)+'</strong> 个 token，'+result[n];
    };
    const rows=[];
    for(const b of choices){
        b.onclick=()=>select(b);
        let n=b.dataset.n,k=n==='8'?'scene_256_still':'long'+n;
        rows.push([n+' 帧 · 关',k+'_off'],[n+' 帧 · 开',k+'_on']);
    }
    records('lengths',rows);
    $$('.graydownloads a').forEach(a=>a.href=clipsrc(a.download.replace('.mp4','')));
    select(choices[2]);
})();



    // The row and step selectors can be changed independently of the media players.
    if(previous.scenario!=null && previous.scenario!==0)scene(previous.scenario);
    if(previous.anchor)anchorExample(document.querySelector('[data-anchor="'+previous.anchor+'"]'));
    if(previous.n)document.querySelector('.lengthchoices [data-n="'+previous.n+'"]')?.click();
    if(previous.step!=null)document.querySelectorAll('#walkSteps button')[previous.step]?.click();
    for(const [name,saved] of Object.entries(previous.players||{})){
        const target=players[name];
        if(!target)continue;
        const rate=$('#'+name+' .rate');
        if(rate){rate.value=saved.rate;rate.onchange()}
        target.restore(saved);
    }
    for(const id of previous.open||[]){
        const el=document.getElementById(id);
        if(el?.tagName==='DETAILS')el.open=true;
        else if(el?.querySelector('details.receipt'))el.querySelector('details.receipt').open=true;
    }
    if(previous.fullTime && $('#fullclip').open){
        $('#fullclip').ontoggle();
        $('#walkVideo').currentTime=previous.fullTime;
    }
    return ()=>{
        const state={
            check:{},select:{},players:{},open:[],
            n:$('.lengthchoices [aria-pressed=true]')?.dataset.n,
            anchor:$('[data-anchor][aria-pressed=true]')?.dataset.anchor,
            step:$$('#walkSteps button').findIndex(x=>x.getAttribute('aria-pressed')==='true'),
            scenario:$$('.scenario').findIndex(x=>x.getAttribute('aria-pressed')==='true'),
            fullTime:$('#walkVideo').currentTime
        };
        $$('input[type=checkbox][id]').forEach(el=>state.check[el.id]=el.checked);
        $$('select[id]').forEach(el=>state.select[el.id]=el.value);
        $$('details[open]').forEach(el=>state.open.push(el.id||el.parentElement.id));
        for(const [name,p] of Object.entries(players)){state.players[name]=p.snapshot();p.stop()}
        $('#walkVideo').pause();
        return state;
    };

}
function mountEnglish(previous,signal){
const $=(sel,node=document)=>node.querySelector(sel), $$=(sel,node=document)=>[...node.querySelectorAll(sel)];
const media=createMediaQueue(signal);
const framesrc=f=>'assets/frames/'+f+'.png';
const clipsrc=f=>'assets/clips/'+f+'.mp4';
const num=n=>n.toLocaleString('en-US'),players={};
const nextIcon='<svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M1 1l9 6-9 6zM11 1h2v12h-2z"/></svg>';
function records(name, rows){
    const fig=$('#'+name);
    let block=$('.receipt',fig);
    if(!block){
        block=document.createElement('details');
        block.className='receipt';
        fig.insertBefore(block,$('figcaption',fig));
    }
    const prompt=DATA[rows[0][1]].prompt || (name==='hero'?'Look only at the two frames already returned. Do not request another read. Which quadrant of the second frame has a lighter gray square? Answer TL, TR, BL, BR or NONE if you see no such square. Only the code.':'Reply OK.');
    const first=DATA[rows[0][1]];
    const body=rows.map(([label,k])=>{
        const row=DATA[k];
        return '<tr><td>'+label+'</td><td>'+row.q+'</td><td><code>'+row.a+'</code></td><td>'+num(row.t)+'</td></tr>'
    }).join('');
    const sizes=name==='greedy'?'Two or three frames':name==='lengths'?'Eight, nine, or ten frames':first.frames.length+' frames per clip';
    block.innerHTML='<summary>View the prompt and API results</summary><div class="origin"><p>'+sizes+' · '+first.side+' × '+first.side+' pixels · 2 fps</p><p lang="en">'+prompt+'</p><table><thead><tr><th>Input</th><th>Compression</th><th>Astra’s answer</th><th>Input tokens</th></tr></thead><tbody>'+body+'</tbody></table></div>';
}
function player(name,keys,posters,titles,notes,initial=-1){
    const node=$('#'+name),place=$('.slot',node),n=keys.length;
    if(players[name])players[name].stop();
    const info=keys.map(k=>DATA[k]),count=info[0].frames.length;
    const markup=info.map((item,i)=>'<div class="panel item"><div class="label"><span>'+(n>1?'<span class="letter">'+String.fromCharCode(65+i)+'</span>':'')+titles[i]+'</span><a class="download" title="Download this MP4" download="'+item.id+'.mp4">MP4 ↓</a></div><button class="frame" type="button" aria-label="Play or pause '+titles[i]+'"><video muted playsinline preload="none" disablepictureinpicture></video><img class="orig" alt="Original frame from '+titles[i]+'">'+(name==='hero'?'<canvas width="512" height="512"></canvas>':'')+'</button>'+notes[i]+'</div>').join('');
    const progress=Array.from({length:count},(_,i)=>'<button title="Frame '+(i+1)+'" aria-label="View frame '+(i+1)+'"></button>').join('');
    let rate=players[name]?.rate()||1;
    place.innerHTML='<div class="'+(name==='pairs'?'lineup':n===1?'solo':'panes')+'">'+markup+'</div><div class="control"><button class="play"></button><div class="actions"><button class="prev" aria-label="Previous frame" title="Previous frame">'+nextIcon.replace('<svg ','<svg style="transform:rotate(180deg)" ')+'</button><span class="meter"></span><button class="next" aria-label="Next frame" title="Next frame">'+nextIcon+'</button></div><div class="progress">'+progress+'</div><select class="rate" aria-label="Playback speed"><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1">1×</option></select></div>';
    const vids=$$('video',place),imgs=$$('img',place),ranges=$$('.progress button',place),play=$('.play',place),speed=$('.rate',place);
    speed.selectedIndex=[.25,.5,1].indexOf(+rate);
    let firstRun=true,at=initial<0?count-1:initial,running=false,raf=0,time0=0,isFallback=false,epoch=0;
    const overlay=()=>{if(name==='hero')$$('canvas',place).forEach((c,i)=>{
        let ctx=c.getContext('2d');ctx.clearRect(0,0,512,512);
        if(!$('#grid').checked)return;
        if(at===1&&!$('#off').checked){
            ctx.fillStyle='rgba(44,103,190,.86)';
            for(let k of [0,63])ctx.fillRect((k%8)*64,Math.floor(k/8)*64,64,64);
        }
        if(at===1&&!$('#off').checked)for(let k of info[i].changed){ctx.fillStyle='rgba(255,144,72,.58)';ctx.fillRect((k%8)*64,Math.floor(k/8)*64,64,64)}
        ctx.fillStyle='rgba(255,255,255,.56)';for(let j=0;j<512;j+=64){ctx.fillRect(j,0,1.5,512);ctx.fillRect(0,j,512,1.5)}
    })};
    const show=(ix)=>{
        at=ix;
        imgs.forEach((img,i)=>{
            // Stepping and pausing show the original PNG. Playback uses the MP4 alone.
            if(!running || isFallback)media.image(img,framesrc(info[i].frames[at]));
            img.classList.toggle('hide',running&&!isFallback&&place.classList.contains('decoded'));
        });
        ranges.forEach((b,i)=>{b.className=i===at?'current':i<at?'seen':'';b.setAttribute('aria-pressed',String(i===at))});
        $('.meter',place).textContent=(at+1)+' / '+count;
        play.textContent=running?'Ⅱ  Pause':n>1?'▶  Play all':'▶  Play';
        if(name==='afterimage')$('#stampNote').textContent='Frame '+(at+1)+' · '+(at/2).toFixed(1)+' s. '+['Both clips show a plain gray background.','Both clips show a plain gray background.','The square appears in both clips.','A is gray again. The square is still visible in B.'][at]+' The answers always refer to frame 4.';
        place.classList.toggle('playing',running);if(name==='pairs')$$('.ribbon',place).forEach(row=>[...row.children].forEach((c,k)=>c.classList.toggle('marked',ix===k)));overlay();
    };
    function stop(idx=at){
        firstRun=false;
        epoch++;cancelAnimationFrame(raf);running=false;
        place.classList.remove('decoded');
        vids.forEach(v=>v.pause());show(idx)
    }
    function tick(){
        if(!running)return;
        const elapsed=isFallback?(performance.now()-time0)/1000*(+speed.value):vids[0].currentTime;
        if(elapsed>=count/2||(!isFallback&&vids[0].ended)){stop(count-1);return}
        const idx=Math.min(count-1,Math.floor(elapsed*2));if(at!==idx)show(idx);
        raf=requestAnimationFrame(tick)
    }
    async function toggle(){
        if(running){stop();return}
        Object.values(players).forEach(x=>{if(x.on())x.stop()});
        let now=(firstRun||at===count-1)?0:at,stamp=++epoch;firstRun=false;running=true;isFallback=false;
        media.activate(node);
        show(now);
        try{
          await Promise.all(vids.map((v,i)=>{
              if(!v.hasAttribute('src'))v.src=clipsrc(info[i].id);
              v.muted=true;v.currentTime=now/2;v.playbackRate=+speed.value;
              return v.play()
          }));
          if(stamp!==epoch || signal.aborted)return;
          // Align all panels when the slowest clip is ready.
          if(vids.length>1)vids.forEach(v=>v.currentTime=now/2);
          place.classList.add('decoded');show(now);
        }catch(e){
          if(stamp!==epoch)return;
          isFallback=true;vids.forEach(v=>v.pause());show(now);time0=performance.now()-now*500/(+speed.value)
        }
        if(stamp===epoch)tick()
    }
    $$('.download',place).forEach((link,i)=>link.href=clipsrc(info[i].id));
    $$('.frame',place).forEach(b=>b.onclick=toggle);play.onclick=toggle;
    $('.prev',place).onclick=()=>stop((at+count-1)%count);$('.next',place).onclick=()=>stop((at+1)%count);
    ranges.forEach((b,i)=>b.onclick=()=>stop(i));
    speed.onchange=()=>{if(isFallback)time0=performance.now()-at*500/(+speed.value);vids.forEach(v=>v.playbackRate=+speed.value)};
    players[name]={stop,show,overlay,snapshot:()=>({at,firstRun,rate:speed.value}),restore:s=>{firstRun=s.firstRun;show(s.at)},on:()=>running,rate:()=>+speed.value};show(at);
    let rows=keys.map((k,i)=>[titles[i],k]);
    if(name==='switch')rows=[['A · Off','par_0s'],['A · On','v_AAAA'],['B · Off','par_0d'],['B · On','v_ABAB']];
    if(name==='scenes')rows=[['Off',keys[0].replace(/_on$/,'_off')],['On',keys[0]]];
    if(name==='texture')rows=[['Just below D',keys[0]],['Just above D',keys[0].replace(/_lo$/,'_hi')]];
    if(name==='hero'){
        let base=keys[0].split('_').slice(0,3).join('_')+'_';
        rows=['aligned','shift','off','shiftoff'].map((tag,i)=>[(i%2?'B':'A')+' · '+(i<2?'On':'Off'),base+tag]);
    }
    records(name,rows);
}
function res(s,t){return '<div class="res line"><span>'+s+'</span><span class="side">'+num(t)+' tokens</span></div>'}
function two(name,ks,titles,texts,which=-1){player(name,ks,null,titles,ks.map((k,i)=>res(texts[i],DATA[k].t)),which)}
const dirs=['BR','TL','BL','TR'],cn={BR:'Bottom right',TL:'Top left',BL:'Bottom left',TR:'Top right',NONE:'No square'};
function fillOpt(node,count,fn,index){
    for(let i=0;i<count;i++)node.add(new Option(fn(i),i));node.value=previous.select?.[node.id]??index;
}
fillOpt($('#which'),12,i=>'Trial '+(i+1)+' · '+cn[dirs[i%4]],9);
function hero(){
    let i=+$('#which').value,loc=dirs[i%4],isOff=$('#off').checked;
    let ks=(isOff?['off','shiftoff']:['aligned','shift']).map(s=>'edge_'+i+'_'+loc+'_'+s);
    let y=(loc[0]==='B'?128:0)+[0,32,32][Math.floor(i/4)],x=(loc[1]==='R'?128:0)+[32,0,32][Math.floor(i/4)];
    two('hero',ks,[0,1].map(j=>'('+(x+j)+', '+(y+j)+')'),ks.map(k=>{let r=DATA[k];return '<small>Astra</small> <strong class="'+(r.a===loc?'':'bad')+'">'+r.a+'</strong> <small>'+cn[r.a]+'</small>'}));

}
$('#which').onchange=hero;$('#off').onchange=hero;$('#grid').onchange=()=>players.hero.overlay();hero();
function fourFrames(){
    const off=$('#toggleFour').checked;
    two('switch',off?['par_0s','par_0d']:['v_AAAA','v_ABAB'],['All dark','Alternating'],Array(2).fill(off?'Off':'On'),1)
}
$('#toggleFour').onchange=fourFrames;fourFrames();
const scenes=[['move','Moving square',2],['flash','Brief flash',3],['still','Static gray',1],['slide','Two at a time',2],['fade','Brightening',5],['pan','Texture pan',3],['cuts','Alternating',1],['specks','Sparse dots',1]];
const sceneText=[
    'A red square 64 pixels wide moves 32 pixels right per frame on gray. It returns to its starting position in frame 8.',
    'The red square appears only in frame 4. The other seven frames are identical gray images.',
    'The same image at gray level 96 appears eight times.',
    'Two dark gray frames followed by two light gray frames. Repeat once to get eight frames.',
    'Starting at gray level 80, each frame brightens by 15 levels. The last frame reaches 185.',
    'The entire texture moves one pixel right per frame. The rightmost column wraps around to the left.',
    'Dark gray and light gray alternate. Every pixel changes between adjacent frames.',
    'Odd frames are plain gray. In even frames, one pixel brightens in every 32 × 32 patch.',
];
function scene(i){
    let [name,title,poster]=scenes[i],key='scene_512_'+name+'_on',r=DATA[key];
    player('scenes',[key],null,[title],[''],poster);
    const base=DATA[key.replace(/_on$/,'_off')].t;
    $('#scenedesc').textContent=sceneText[i]+(base===r.t?' Both settings used '+num(base)+' tokens.':' Compression saved '+num(base-r.t)+' tokens.');
    $$('.scenario').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
}
scenes.forEach(([name,title],i)=>{
    let b=document.createElement('button'),r=DATA['scene_512_'+name+'_on'],pct=100*r.t/3008;
    b.className='scenario';b.innerHTML='<span>'+title+'</span><i><b class="'+(pct===100?'full':'')+'" style="width:'+pct+'%"></b></i><span>'+num(r.t)+'</span><span>'+(pct===100?'0':(100-pct).toFixed(1))+'%</span>';b.onclick=()=>scene(i);$('#picker').append(b)
});scene(0);
function detail(){
    const zoom=$('#zoom').checked;
    $$('#specks .orig,#specks video').forEach(v=>{v.style.transform=zoom?'scale(8)':'none';v.style.transformOrigin='0 0';v.style.imageRendering='pixelated'});
    $('#zoomtxt').textContent=zoom?'Showing the top-left 64 × 64 pixels.':'Showing the full 512 × 512 frame.';
}
two('specks',['pack512','disperse512'],['Clustered','Scattered'],['16 × 16','32 px apart']);$('#zoom').onchange=detail;detail();
function positionedDots(){
    const near=$('#spot14').checked;
    $('#points').classList.toggle('show16',near);
    $('#lines16').hidden=!near||!$('#spotzoom').checked;
    two('points',[near?'shift4_14':'shift4_30','shift4_32'],[near?'(14, 14)':'(30, 30)','(32, 32)'],[near?'9 patches':'36 patches','9 patches']);
}
$('#spot14').onchange=positionedDots;positionedDots();
function spotZoom(){$('#points').classList.toggle('zoomed',$('#spotzoom').checked);$('#lines16').hidden=!$('#spot14').checked||!$('#spotzoom').checked}
$('#spotzoom').onchange=spotZoom;spotZoom();
two('gray',['tightgray36','bg96_37'],['96 → 132','96 → 133'],['+36 levels','+37 levels']);
for(let j of [0,1]){
    let canvas=$('#mask'+j),ctx=canvas.getContext('2d'),k=DATA['edge_9_TL_'+(j?'shift':'aligned')].changed;
    ctx.fillStyle='#f3f4f0';ctx.fillRect(0,0,512,512);
    for(let i=0;i<64;i++){
      ctx.fillStyle=k.includes(i)?'#e46a36':[0,63].includes(i)?'#3866a4':'#d5dfdf';ctx.fillRect((i%8)*64+2,Math.floor(i/8)*64+2,60,60)
    }
    ctx.strokeStyle='#24364b';ctx.setLineDash([7,4]);ctx.lineWidth=3;ctx.strokeRect(64+2*j,64+2*j,128,128)
}
fillOpt($('#textureNo'),12,i=>'Texture '+(i+1)+' / 12',0);
function texture(){
    let i=+$('#textureNo').value,s='val_'+String(i).padStart(2,'0'),lo=DATA[s+'_lo'],hi=DATA[s+'_hi'];
    player('texture',[s+'_lo'],null,['Same two frames'],['']);
    $('#dnum').textContent=lo.D.toFixed(7);
    $('#low').textContent=lo.q.toFixed(7);$('#high').textContent=hi.q.toFixed(7);$('#lowT').textContent=lo.t;$('#highT').textContent=hi.t
}
$('#textureNo').onchange=texture;texture();
fillOpt($('#mosaicNo'),8,i=>'Mosaic '+(i+1)+' / 8',3);
function mosaic(){
    let key='mosaic'+$('#mosaicNo').value,v=DATA[key];player('scales',[key],null,['Threshold '+v.q],['']);
    $('#mtxt').textContent='At 32 × 32, '+v.qcount+' patches exceed the threshold. We predict 576 + 74 × '+v.qcount+' ÷ 64 ≈ '+(576+74*v.qcount/64).toFixed(1)+' tokens and measure '+v.t+'.';
}
$('#mosaicNo').onchange=mosaic;mosaic();
const orders=['AABB','ABBA','ABAB'];
player('pairs',orders.map(x=>'v_'+x),null,orders.map(o=>o.split('').join(' ')),orders.map(o=>'<div class="ribbon">'+o.split('').map((x,i)=>'<span style="background:'+(x==='A'?'#606060;color:white':'#e0e0e0;color:#26292b')+'" class="'+(x===o[i+1]?'pairL':'')+'">'+x+'</span>').join('')+'</div><div class="res"><strong>'+DATA['v_'+o].t+'</strong> tokens</div>'),1);
// Measured cases. Every panel reads from original input frames, never from a simulated decoded video.
function anchorExample(button){
    const k=button.dataset.anchor, v=DATA[k], title=$('span',button).textContent;
    $$('#anchors [data-anchor]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    player('anchors',[k],null,[title],[''],1);
    const extra=v.t-DATA.static_256x256_on.t;
    $('#anchorNote').textContent=(k==='static_256x256_on'?'Identical frames. ':'Patch location · '+title+'. ')+v.t+' tokens'+(extra?', up '+extra+' from the static pair.':', the same as the static pair.');
}
$$('#anchors [data-anchor]').forEach(b=>b.onclick=()=>anchorExample(b));
anchorExample($('#anchors [data-anchor="one_TL"]'));
function paintMask(canvas,mask,extra,valid=true){
    const ctx=canvas.getContext('2d'), side=canvas.width/8;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    for(let i=0;i<64;i++){
        ctx.fillStyle=!valid?'#e4e6e2':mask.includes(i)?'#e46a36':extra.includes(i)?'#3866a4':'#d2dede';
        ctx.fillRect((i%8)*side+1,Math.floor(i/8)*side+1,side-2,side-2)
    }
}
fillOpt($('#recountNo'),8,i=>'Mosaic '+(i+1)+' / 8',3);
function recount(){
    const key='mosaic'+$('#recountNo').value, op=STEPS.textures[key].steps[0], p=STEPS.textures[key], v=DATA[key];
    media.image($('#mixInput'),framesrc(v.frames[1]));
    paintMask($('#mixMask'),op.mask,op.extra);
    $('#mixKeep').textContent='Kept '+op.m+' / '+op.n+' patches';
    const ex=['Both corners already counted','Add the '+(op.extra[0]===0?'top-left':'bottom-right')+' corner','Add both corners'][op.extra.length];
    $('#mixSum').innerHTML='<b>Threshold '+v.q+' · '+op.mask.length+' patches above it</b><span>'+ex+'. Keep '+op.m+' in total.</span><span>Saved 76 − '+Math.floor(6*op.m/5)+' = '+op.gain+'</span><span>Predicted '+p.baseline+' − '+op.gain+' = '+p.predicted+'</span><strong>Measured '+p.actual+' · Error '+Math.abs(p.actual-p.predicted)+'</strong>';
    records('recount',[['Off',key+'_off'],['On',key+'_on']])
}
$('#recountNo').onchange=recount;recount();
function greedy(){
    const other=$('#oldGap').checked, k=other?'triple_two':'triple_BR';
    two('greedy',[k,'triple_mid'],[other?'Wider at bottom right':'Bottom right','Center'],[other?'Pair 1 + 2':'Pair 2 + 3','Pair 1 + 2'],1);
    $('#gapNote').textContent=other?'Widen the dark area in A to 64 × 32 and its first two frames also cost 649 tokens. Both clips now save one token on the first pair.':'The dark squares have the same size but different positions. The clips differ by '+(DATA.triple_mid.t-DATA.triple_BR.t)+' tokens.';
    records('greedy',[['A · First two frames',other?'gap_two':'gap_BR'],['B · First two frames','gap_mid'],['A · All three frames',k],['B · All three frames','triple_mid'],['Three-frame baseline','triple_off']]);
}
$('#oldGap').onchange=greedy;greedy();
function series(prefix,count,firstSuffix=false){
    return Array.from({length:count},(_,i)=>prefix+(i===0&&!firstSuffix?'':'_'+(i+1)));
}
function compareAnswers(id,groups,titles,yes,frame){
    const rs=groups.map(g=>g.map(k=>DATA[k].a.trim()));
    const notes=rs.map((ans,i)=>{
        const v=DATA[groups[i][0]], text=yes?'<strong>'+ans.filter(x=>x==='YES').length+' / '+ans.length+'</strong> yes':'<strong>'+ans.join(', ')+'</strong>';
        return res(text,v.t);
    });
    player(id,groups.map(g=>g[0]),null,titles,notes,frame);
    records(id,groups.flatMap((g,i)=>g.map((l,j)=>[titles[i]+' · '+(j+1),l])));
}
function yellow(){
    const side=$('#yellowSide').value, p=$('#yellowOff').checked?'off':'on';
    compareAnswers('yellow',['L','R'].map(s=>series('visible_yellow_'+side+s+'_'+p,3)),[cn[side+'L'],cn[side+'R']],true,1);
}
$('#yellowSide').onchange=$('#yellowOff').onchange=yellow;yellow();
function after(){
    const p=$('#lastOff').checked?'off':'on';
    compareAnswers('afterimage',['removed','remains'].map(s=>series('last_'+s+'_'+p,5,true)),['Gone in frame 4','Still in frame 4'],true,3);
}
$('#lastOff').onchange=after;after();
function redZoom(){
    const zoom=$('#redZoom').checked;
    $$('#red .orig,#red video').forEach(v=>{v.style.transform=zoom?'translate(-137.5%, -137.5%) scale(4)':'none';v.style.transformOrigin='0 0';v.style.imageRendering='pixelated'});
}
function red(){
    const p=$('#redOff').checked?'off':'on';
    compareAnswers('red',['stripe','white'].map(s=>series('dots_'+s+'_'+p,3)),['Striped','Plain white'],false,1);
    redZoom()
}
$('#redOff').onchange=red;$('#redZoom').onchange=redZoom;red();

document.addEventListener('visibilitychange',()=>{if(document.hidden)Object.values(players).forEach(p=>p.stop())},{signal});

// The masks and gains are computed locally by replay_strategy.py.
(()=>{
const select=$('#walkCase'),prev=$('#walkPrev'),next=$('#walkNext'),movie=$('#walkVideo');
const src=(s,i)=>framesrc(DATA['trace'+s].frames[i-1]);
let current=0;
fillOpt(select,12,i=>'Clip '+(i+1)+' / 12',5);
function step(index){
    const s=select.value,caseData=STEPS.samples['trace'+s],ops=caseData.steps;
    current=Math.max(0,Math.min(index,ops.length-1));
    const op=ops[current],a=op.first,b=op.second,mask=op.mask,done=current===ops.length-1;
    prev.disabled=current===0;next.disabled=done;
    $$('#walkSteps button').forEach((e,i)=>e.setAttribute('aria-pressed',i===current));
    $$('#frames8 button').forEach((e,i)=>{
        let f=i+1;
        e.className=f===a||f===b?'testing':f<a?'taken':'';
    });
    media.image($('#refImage'),src(s,a));$('#refLabel').textContent='Frame '+a;
    $('#nextImage').style.visibility=b?'visible':'hidden';media.image($('#nextImage'),src(s,b||a));$('#nextLabel').textContent=b?'Frame '+b:'End of clip';
    paintMask($('#diffGrid'),mask||[],op.extra||[],!!b);
    $('#diffLabel').textContent=b?'Keep '+op.m+' / '+op.n+' patches':'No comparison';
    $('#walkTitle').textContent=op.take===2?'Pair frames '+a+' and '+b:'Keep frame '+a+' on its own';
    const why=b?mask.length+' '+(mask.length===1?'patch exceeds':'patches exceed')+' the threshold. '+['Both corners already count. ','Add one corner. ','Add both corners. '][op.extra.length]:'';
    $('#walkReason').textContent=why+(!b?'One frame remains. Count it in full.':op.take===1?'No patches to skip. '+(b===8?'Count the final frame in full.':'Compare frames '+b+' and '+(b+1)+' next.'):'Save 76 − '+Math.floor(6*op.m/5)+' = '+op.gain+(op.gain===1?' token. ':' tokens. ')+(done?'End of clip.':'Continue at frame '+(a+2)+'.'));
    $('#sumSoFar').textContent='Step '+(current+1)+' of '+ops.length+' · Total saved '+op.saved+(op.saved===1?' token':' tokens');
}
function loadExample(idx=0){
    const s=select.value, name='trace'+s, rec=STEPS.samples[name],ops=rec.steps;
    movie.pause();
    if(movie.hasAttribute('src')){movie.removeAttribute('src');movie.load()}
    movie.removeAttribute('poster');
    movie.preload='none';
    const details=$('#fullclip');
    details.open=false;
    details.ontoggle=()=>{
        if(signal.aborted)return;
        if(!details.open){movie.pause();return}
        if(!movie.hasAttribute('src')){
            movie.poster=src(s,1);
            movie.src=clipsrc(name);
        }
    };
    $('#frames8').replaceChildren();
    for(let i=1;i<=8;i++){
        const b=document.createElement('button'),img=document.createElement('img');img.alt='';b.append(img,document.createTextNode('F'+i));b.setAttribute('aria-label','See how frame '+i+' is encoded');
        b.onclick=()=>step(ops.findIndex(o=>o.first===i||(o.take===2&&o.second===i)));$('#frames8').append(b);media.image(img,src(s,i));
    }
    $('#walkSteps').replaceChildren();
    ops.forEach((op,i)=>{
        const b=document.createElement('button');b.textContent=i+1;b.setAttribute('aria-label','Step '+(i+1));b.onclick=()=>step(i);$('#walkSteps').append(b)
    });
    $('#walkFormula').textContent='Predicted total · '+num(rec.baseline)+' − '+ops.at(-1).saved+' = '+num(rec.predicted);
    $('#walkActual').textContent='Measured '+num(rec.actual)+' · Error '+Math.abs(rec.actual-rec.predicted);
    records('walk',[['Off',name+'_off'],['On',name+'_on']]);
    step(idx);
}
prev.onclick=()=>step(current-1);next.onclick=()=>step(current+1);
select.onchange=()=>loadExample(0);
loadExample(0);
})();

// The three source frames, selected from the same two requests as the localization experiment.
async function showPixelDetails(){
    const a=DATA.edge_9_TL_aligned, b=DATA.edge_9_TL_shift;
    const originals=await Promise.all([a.frames[0],a.frames[1],b.frames[1]].map(async f=>{
        const img=new Image();img.src=framesrc(f);await img.decode();return img
    }));
    if(signal.aborted)return;
    const src={base:originals[0],A:originals[1],B:originals[2]};
    function draw(c,key,x,y,n){
        c.width=c.height=n;
        const ctx=c.getContext('2d');
        ctx.imageSmoothingEnabled=false;
        ctx.drawImage(src[key],x,y,n,n,0,0,n,n);
    }
    function render(){
        const zoom=$('#pixelZoom').checked, size=zoom?8:32;
        $$('#inside .tilecrop').forEach(c=>draw(c,c.dataset.src,32,32,size));
        $('#inside').classList.toggle('tight',zoom)
    }
    $('#pixelZoom').onchange=render;render();
    draw($('#cross8'),'B',92,92,8);
    draw($('#corner32'),'B',96,96,32);
    const tmp=document.createElement('canvas');
    function samples(key){
        draw(tmp,key,32,32,96);
        return tmp.getContext('2d').getImageData(0,0,96,96).data
    }
    // Browsers may disallow reading canvas pixels from file:// PNGs.
    // In that case use the same counts obtained from the original frames at build time.
    let numbers;
    try{
        const first=samples('base'),second=samples('B');
        numbers=Array(9).fill(0);
        for(let y=0;y<96;y++)for(let x=0;x<96;x++){
            const i=4*(y*96+x);
            if(second[i]>first[i])numbers[3*Math.floor(y/32)+Math.floor(x/32)]++;
        }
    }catch(e){
        if(e.name!=='SecurityError' || location.protocol!=='file:')throw e;
        numbers=PATCH_COUNTS;
    }
    const coverage=$('#coverage');
    numbers.forEach((n,k)=>{
        const v=document.createElement('span');
        const index=(Math.floor(k/3)+1)*8+(k%3)+1;
        v.className=b.changed.includes(index)?'pass':'';
        v.textContent=num(n);coverage.append(v)
    });
    coverage.setAttribute('aria-label','Pixels that brighten in each patch, in row order, '+numbers.join(', '));
}
let zoomPending=false;
function loadPixelDetails(){
    if(zoomPending || signal.aborted)return;
    zoomPending=true;
    showPixelDetails().catch(error=>{
        if(signal.aborted)return;
        zoomPending=false;
        for(const id of ['inside','corner']){
            const panel=document.getElementById(id);
            if(panel.querySelector('.retry-detail'))continue;
            const retry=document.createElement('button');
            retry.type='button';retry.className='retry-detail';
            retry.textContent=document.documentElement.lang==='en'?'Reload close-ups':'重新加载放大图';
            retry.onclick=()=>{document.querySelectorAll('.retry-detail').forEach(x=>x.remove());loadPixelDetails()};
            panel.prepend(retry);
        }
    });
}
for(const id of ['inside','corner'])media.onApproach(document.getElementById(id),loadPixelDetails);

// The rows combine API totals with the proposed pairing of identical frames.
(()=>{
    const choices=$$('.lengthchoices button');
    const select=button=>{
        const {n,off,on}=button.dataset;
        choices.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
        const result={8:'Four pairs give an average saving of 74 tokens per pair.',9:'The savings are the same as for eight frames.',10:'That saves 74 more tokens than nine frames.'};
        $('#lengthrule').innerHTML=n+' frames save <strong>'+num(+off)+' − '+num(+on)+' = '+num(+off-on)+'</strong> tokens. '+result[n];
    };
    const rows=[];
    for(const b of choices){
        b.onclick=()=>select(b);
        let n=b.dataset.n,k=n==='8'?'scene_256_still':'long'+n;
        rows.push([n+' frames · Off',k+'_off'],[n+' frames · On',k+'_on']);
    }
    records('lengths',rows);
    $$('.graydownloads a').forEach(a=>a.href=clipsrc(a.download.replace('.mp4','')));
    select(choices[2]);
})();


    // The row and step selectors can be changed independently of the media players.
    if(previous.scenario!=null && previous.scenario!==0)scene(previous.scenario);
    if(previous.anchor)anchorExample(document.querySelector('[data-anchor="'+previous.anchor+'"]'));
    if(previous.n)document.querySelector('.lengthchoices [data-n="'+previous.n+'"]')?.click();
    if(previous.step!=null)document.querySelectorAll('#walkSteps button')[previous.step]?.click();
    for(const [name,saved] of Object.entries(previous.players||{})){
        const target=players[name];
        if(!target)continue;
        const rate=$('#'+name+' .rate');
        if(rate){rate.value=saved.rate;rate.onchange()}
        target.restore(saved);
    }
    for(const id of previous.open||[]){
        const el=document.getElementById(id);
        if(el?.tagName==='DETAILS')el.open=true;
        else if(el?.querySelector('details.receipt'))el.querySelector('details.receipt').open=true;
    }
    if(previous.fullTime && $('#fullclip').open){
        $('#fullclip').ontoggle();
        $('#walkVideo').currentTime=previous.fullTime;
    }
    return ()=>{
        const state={
            check:{},select:{},players:{},open:[],
            n:$('.lengthchoices [aria-pressed=true]')?.dataset.n,
            anchor:$('[data-anchor][aria-pressed=true]')?.dataset.anchor,
            step:$$('#walkSteps button').findIndex(x=>x.getAttribute('aria-pressed')==='true'),
            scenario:$$('.scenario').findIndex(x=>x.getAttribute('aria-pressed')==='true'),
            fullTime:$('#walkVideo').currentTime
        };
        $$('input[type=checkbox][id]').forEach(el=>state.check[el.id]=el.checked);
        $$('select[id]').forEach(el=>state.select[el.id]=el.value);
        $$('details[open]').forEach(el=>state.open.push(el.id||el.parentElement.id));
        for(const [name,p] of Object.entries(players)){state.players[name]=p.snapshot();p.stop()}
        $('#walkVideo').pause();
        return state;
    };

}
window.startBlog();
