(() => {
  'use strict';

  // --- Safe DOM helpers ---
  const $ = (id) => document.getElementById(id);
  const on = (id, evt, fn, opts) => { const el = $(id); if (el) el.addEventListener(evt, fn, opts); return el; };

  const qs = () => new URLSearchParams(window.location.search);

  const LS_SELF = 'gmv_self_v14';            // encoded 3 chars
  const LS_COUNTS = 'gmv_counts_v14';        // {traitKey:number}
  const LS_WEEK = 'gmv_week_v14';            // {weekKey:{traitKey:number}}

  const TRAITS = [
    { key:'chaotic', label:'chaotic', emoji:'💀' },
    { key:'overthinker', label:'overthinker', emoji:'🧠' },
    { key:'unavailable', label:'emotionally unavailable', emoji:'💔' },
    { key:'mysterious', label:'mysterious', emoji:'👀' },
    { key:'mainchar', label:'main character', emoji:'✨' },
    { key:'awkward', label:'awkward', emoji:'😅' },
    { key:'lowkey', label:'low‑key judging', emoji:'🧊' },
    { key:'rizz', label:'rizz', emoji:'😮‍💨' },
    { key:'dramatic', label:'dramatic', emoji:'🔥' },
    { key:'soft', label:'secretly kind', emoji:'🤍' }
  ];

  const SIGNALS = [
    { key:'interesting', emoji:'👀', label:'interesting' },
    { key:'good_energy', emoji:'✨', label:'good energy' },
    { key:'confident', emoji:'🔥', label:'confident' },
    { key:'safe', emoji:'🙂', label:'safe to talk to' },
    { key:'cute', emoji:'🫶', label:'cute' },
  ];

  const CONVO = [
    'Ok real question: what song is your vibe right now?',
    'Be honest: are you more chaotic or calm today?',
    'What’s one thing that instantly makes your day better?',
    'What’s your current obsession?',
    'What’s the most “you” emoji?',
    'If we had 30 minutes free, what would we do?',
    'What movie character do you relate to?',
    'What’s your go‑to comfort food?'
  ];

  const ICEBREAKERS = [
    'What song matches your vibe today?',
    'When are you most chaotic?',
    'What makes you mysterious?',
    'What is your hidden talent?',
    'What’s your comfort movie?',
    'What are you overthinking right now?'
  ];

  // --- encoding (base36 indices) ---
  const idxToChar = (i) => i.toString(36);
  const charToIdx = (c) => {
    const i = parseInt(String(c), 36);
    return Number.isFinite(i) ? i : -1;
  };
  const encodePick = (idxs) => {
    const uniq = [...new Set(idxs)].filter(i => i>=0 && i<TRAITS.length);
    if (uniq.length !== 3) return '';
    return uniq.map(idxToChar).join('');
  };
  const decodePick = (s) => {
    if (!s || typeof s !== 'string') return null;
    const t = s.trim().toLowerCase();
    if (t.length !== 3) return null;
    const idxs = [...t].map(charToIdx);
    if (idxs.some(i => i<0 || i>=TRAITS.length)) return null;
    if (new Set(idxs).size !== 3) return null;
    return idxs;
  };

  const chipHTML = (idxs, withPct=null) => {
    const items = (idxs||[]).map((i) => {
      const t = TRAITS[i];
      if (!t) return '';
      const pct = withPct && withPct[t.key] != null ? `${withPct[t.key]}% ` : '';
      return `<span class="chip">${t.emoji} ${pct}${t.label}</span>`;
    }).join('');
    return items;
  };

  // --- toast ---
  const toast = (msg) => {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 1100);
  };

  const copy = async (text) => {
    try{
      await navigator.clipboard.writeText(text);
      toast('Copied');
      return true;
    }catch(e){
      toast('Copy failed');
      return false;
    }
  };

  const shareLink = async ({title, text, url}) => {
    if (navigator.share){
      try{ await navigator.share({title, text, url}); return true; }
      catch(e){ return false; }
    }
    return copy(url);
  };

  // --- routing ---
  const screens = ['scr_home','scr_setup','scr_ping','scr_signal_inbox','scr_guess_intro','scr_guess','scr_guess_sent','scr_hold','scr_result','scr_signal_pick','scr_convo'];
  const show = (id) => {
    for (const s of screens){ const el = $(s); if (el) el.classList.toggle('active', s===id); }
  };

  const goHomeHard = () => {
    const clean = window.location.origin + window.location.pathname;
    try{ history.replaceState({}, '', clean); }catch(_){ window.location.href = clean; return; }
    boot();
  };

  // --- retention (daily / weekly) ---
  const dayIndex = () => Math.floor(Date.now()/86400000);
  const isoWeekKey = (d=new Date()) => {
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(),0,1));
    const weekNo = Math.ceil((((date - yearStart)/86400000)+1)/7);
    return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2,'0')}`;
  };

  const getCounts = () => {
    try{ return JSON.parse(localStorage.getItem(LS_COUNTS) || '{}'); }catch(_){ return {}; }
  };
  const setCounts = (obj) => localStorage.setItem(LS_COUNTS, JSON.stringify(obj||{}));

  const getWeekCounts = () => {
    try{ return JSON.parse(localStorage.getItem(LS_WEEK) || '{}'); }catch(_){ return {}; }
  };
  const setWeekCounts = (obj) => localStorage.setItem(LS_WEEK, JSON.stringify(obj||{}));

  const addVote = (idxs) => {
    const counts = getCounts();
    const weekKey = isoWeekKey();
    const w = getWeekCounts();
    w[weekKey] = w[weekKey] || {};

    for (const i of (idxs||[])){
      const k = TRAITS[i]?.key;
      if (!k) continue;
      counts[k] = (counts[k]||0)+1;
      w[weekKey][k] = (w[weekKey][k]||0)+1;
    }
    setCounts(counts);
    setWeekCounts(w);
  };

  const topPercents = (countsObj, topN=3) => {
    const entries = Object.entries(countsObj||{});
    const total = entries.reduce((a,[,v])=>a+(v||0),0);
    entries.sort((a,b)=>(b[1]||0)-(a[1]||0));
    const top = entries.slice(0, topN);
    const pctMap = {};
    for (const [k,v] of top){ pctMap[k] = total? Math.round((v/total)*100) : 0; }
    return { total, topKeys: top.map(([k])=>k), pctMap };
  };

  const renderDaily = () => {
    const q = ICEBREAKERS[dayIndex() % ICEBREAKERS.length];
    const el = $('dailyIce');
    if (el) el.textContent = q;
    on('btnCopyIce','click',()=>copy(q));
  };

  const renderWeekly = () => {
    const wk = isoWeekKey();
    const w = getWeekCounts();
    const counts = w[wk] || {};
    const { total, topKeys } = topPercents(counts, 3);
    const el = $('weeklyReport');
    if (!el) return;
    if (!total){ el.textContent = 'No data yet — get a few friends to guess you.'; return; }
    const labels = topKeys.map(k=>{
      const t = TRAITS.find(x=>x.key===k);
      const n = counts[k]||0;
      return `${t? t.emoji+' '+t.label : k} — ${n}`;
    }).join(' · ');
    el.textContent = labels;
  };

  // --- game links ---
  const buildUrl = (params) => {
    const u = new URL(window.location.href);
    u.search = '';
    for (const [k,v] of Object.entries(params||{})){
      if (v==null || v==='') continue;
      u.searchParams.set(k, String(v));
    }
    return u.toString();
  };

  const buildChallenge = (vEnc) => buildUrl({ v: vEnc });
  const buildReturn = (vEnc, gEnc) => buildUrl({ v: vEnc, g: gEnc });
  const buildPing = (vEnc=null, sig=null) => buildUrl({ ping: 1, v: vEnc||undefined, sig: sig||undefined });
  const buildSignal = (vEnc, sig) => buildUrl({ v: vEnc||undefined, sig });

  // --- scoring ---
  const matchPct = (selfIdxs, guessIdxs) => {
    const a = new Set(selfIdxs);
    const overlap = guessIdxs.filter(i=>a.has(i)).length; // 0..3
    // make it feel less binary
    const seed = (selfIdxs.join(',')+'|'+guessIdxs.join(',')+'|'+(dayIndex()%7)).split('').reduce((s,c)=>s+c.charCodeAt(0),0);
    const jitter = (seed % 11) - 5; // -5..+5
    const base = [18, 45, 72, 92][overlap];
    return Math.max(0, Math.min(100, base + jitter));
  };

  // --- story card ---
  const createStoryPng = async ({pct, topPcts, totalGuesses}) => {
    const W=1080,H=1920;
    const c=document.createElement('canvas');
    c.width=W;c.height=H;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#0B0C10';
    ctx.fillRect(0,0,W,H);

    const glow=ctx.createRadialGradient(W/2,H*0.28,0,W/2,H*0.28,900);
    glow.addColorStop(0,'rgba(139,92,246,.22)');
    glow.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);

    ctx.fillStyle='rgba(245,245,247,.92)';
    ctx.font='800 62px system-ui,-apple-system,Segoe UI,Roboto';
    ctx.fillText('👀 Guess my vibe', 96, 170);

    ctx.font='900 96px system-ui,-apple-system,Segoe UI,Roboto';
    ctx.fillText(`${pct}%`, 96, 340);

    ctx.font='800 56px system-ui,-apple-system,Segoe UI,Roboto';
    ctx.fillText('Your friends think you are:', 96, 520);

    const pills = topPcts.slice(0,3);
    let y=620;
    for (const it of pills){
      const t = TRAITS.find(x=>x.key===it.key) || {emoji:'✨',label:it.key};
      const label = `${t.emoji}  ${it.pct}%  ${t.label}`;
      ctx.font='850 72px system-ui,-apple-system,Segoe UI,Roboto';
      const padX=28; const w=ctx.measureText(label).width + padX*2;
      const h=104;
      ctx.fillStyle='rgba(255,255,255,.08)';
      roundRect(ctx, 96, y, Math.min(w, W-192), h, 42);
      ctx.fill();
      ctx.fillStyle='rgba(245,245,247,.95)';
      ctx.fillText(label, 96+padX, y+74);
      y += 132;
    }

    ctx.fillStyle='rgba(245,245,247,.60)';
    ctx.font='700 44px system-ui,-apple-system,Segoe UI,Roboto';
    ctx.fillText(`${totalGuesses} guesses so far`, 96, y+14);

    ctx.fillStyle='rgba(245,245,247,.55)';
    ctx.font='800 54px system-ui,-apple-system,Segoe UI,Roboto';
    ctx.fillText('Screenshot this 👀', 96, H-210);

    ctx.fillStyle='rgba(245,245,247,.42)';
    ctx.font='700 44px system-ui,-apple-system,Segoe UI,Roboto';
    ctx.fillText('Try it ↓', 96, H-145);

    return await new Promise((resolve)=>c.toBlob((b)=>resolve(b),'image/png',0.92));
  };

  const roundRect = (ctx,x,y,w,h,r) => {
    const rr = Math.min(r, w/2, h/2);
    ctx.beginPath();
    ctx.moveTo(x+rr,y);
    ctx.arcTo(x+w,y,x+w,y+h,rr);
    ctx.arcTo(x+w,y+h,x,y+h,rr);
    ctx.arcTo(x,y+h,x,y,rr);
    ctx.arcTo(x,y,x+w,y,rr);
    ctx.closePath();
  };

  // --- UI builders ---
  const buildTraitButtons = (containerId, state) => {
    const el = $(containerId);
    if (!el) return;
    el.innerHTML = '';
    TRAITS.forEach((t, idx)=>{
      const b=document.createElement('button');
      b.type='button';
      b.className='vibeBtn';
      b.dataset.idx=String(idx);
      b.innerHTML = `<div class="vibeTop">TRAIT</div><div class="vibeMain"><span class="e">${t.emoji}</span>${t.label}</div>`;
      b.addEventListener('click', ()=>{
        const i = idx;
        const pos = state.selected.indexOf(i);
        if (pos>=0) state.selected.splice(pos,1);
        else { if (state.selected.length>=3) return; state.selected.push(i); }
        updateSelection(containerId, state);
      });
      el.appendChild(b);
    });
    updateSelection(containerId, state);
  };

  const updateSelection = (containerId, state) => {
    const el=$(containerId);
    if (!el) return;
    el.querySelectorAll('.vibeBtn').forEach(btn=>{
      const i=parseInt(btn.dataset.idx||'-1',10);
      btn.classList.toggle('on', state.selected.includes(i));
    });
    const left = 3 - state.selected.length;
    if (state.counterEl) state.counterEl.textContent = left<=0 ? 'Ready' : `${left} left`;
    if (state.submitBtn) state.submitBtn.disabled = state.selected.length !== 3;
  };

  const pickConvo = () => {
    const pool=[...CONVO];
    for (let i=pool.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [pool[i],pool[j]]=[pool[j],pool[i]];
    }
    return pool.slice(0,3);
  };

  // --- state ---
  const state = {
    self: null,        // idxs
    owner: null,       // idxs from v
    guess: null,       // idxs from g
    sig: null,
    ping: false,
    replyMode: false,
    lastTop: null,
    lastPct: null,
  };

  const loadSelf = () => decodePick(localStorage.getItem(LS_SELF) || '');
  const saveSelf = (idxs) => localStorage.setItem(LS_SELF, encodePick(idxs));

  // --- init handlers ---
  const bindGlobal = () => {
    on('btnTopHome','click', goHomeHard);
    on('btnGuessBackHome','click', goHomeHard);
    on('btnHoldHome','click', goHomeHard);
    on('btnResultDone','click', goHomeHard);
    on('btnCloseSent','click', goHomeHard);
  };

  const initSetup = () => {
    const st = { selected: [], counterEl: $('setupCounter'), submitBtn: $('btnSaveSelf') };
    buildTraitButtons('traitGrid', st);
    on('btnSaveSelf','click', async ()=>{
      if (st.selected.length!==3) return;
      saveSelf(st.selected);
      state.self = st.selected.slice();
      toast('Saved');
      goHomeHard();
    });
  };

  const initHome = () => {
    on('btnEdit','click', ()=>show('scr_setup'));
    on('btnChallenge','click', async ()=>{
      const self = loadSelf();
      if (!self) { show('scr_setup'); return; }
      const vEnc = encodePick(self);
      const url = buildChallenge(vEnc);
      await shareLink({ title:'Guess my vibe', text:'Quick challenge. Pick 3 traits that describe me 👀', url });
      toast('Challenge ready');
    });
  };

  const initPing = () => {
    on('btnPingShare','click', async ()=>{
      const self = loadSelf();
      const vEnc = self ? encodePick(self) : null;
      await shareLink({ title:'Guess my vibe', text:'I sent you something 👀', url: buildPing(vEnc, state.sig) });
    });
    on('btnPingOpen','click', ()=>{
      if (state.sig){ show('scr_signal_inbox'); return; }
      if (state.owner && !state.guess){ show('scr_guess_intro'); return; }
      goHomeHard();
    });
  };

  const initSignals = () => {
    // inbox buttons
    on('btnSigGuess','click', ()=>{
      if (state.owner && !state.guess){ show('scr_guess_intro'); return; }
      // if no owner, become creator
      show('scr_setup');
    });
    on('btnSigReply','click', ()=>{ state.replyMode=true; show('scr_signal_pick'); });
    on('btnSigConvo','click', ()=>openConvo());

    // pick screen
    const grid = $('signalGrid');
    if (grid){
      grid.innerHTML = '';
      for (const s of SIGNALS){
        const b=document.createElement('button');
        b.type='button';
        b.className='sigBtn';
        b.innerHTML = `<div class="vibeTop">SIGNAL</div><div class="vibeMain"><span class="e">${s.emoji}</span>${s.label}</div>`;
        b.addEventListener('click', async ()=>{
          const self = loadSelf();
          const vEnc = self ? encodePick(self) : (state.owner ? encodePick(state.owner) : null);
          const url = buildSignal(vEnc, s.key);
          const text = state.replyMode ? `${s.emoji} Signal back: ${s.label}. Your turn 👀` : `${s.emoji} Quick signal: ${s.label}. If you want, guess my vibe 👀`;
          state.replyMode=false;
          await shareLink({ title:'A signal 👀', text, url });
          toast('Signal ready');
          // go back to where we came from
          if (state.lastPct!=null) show('scr_result'); else if (state.owner && !state.guess) show('scr_guess_intro'); else goHomeHard();
        });
        grid.appendChild(b);
      }
    }

    on('btnSignalBack','click', ()=>{
      if (state.lastPct!=null) show('scr_result');
      else if (state.owner && !state.guess) show('scr_guess_intro');
      else if (state.sig) show('scr_signal_inbox');
      else goHomeHard();
    });
  };

  const initGuess = () => {
    on('btnStartGuess','click', ()=>show('scr_guess'));

    const st = { selected: [], counterEl: $('guessCounter'), submitBtn: $('btnSendGuess') };
    buildTraitButtons('guessGrid', st);

    on('btnSendGuess','click', async ()=>{
      if (!state.owner || st.selected.length!==3) return;
      const vEnc = encodePick(state.owner);
      const gEnc = encodePick(st.selected);
      const url = buildReturn(vEnc, gEnc);
      await shareLink({ title:'Guess my vibe', text:'I guessed your vibe. Reveal it 👀', url });
      show('scr_guess_sent');
    });

    on('btnGuessPing','click', async ()=>{
      const self = loadSelf();
      const vEnc = self ? encodePick(self) : null;
      await shareLink({ title:'Guess my vibe', text:'I sent you something 👀', url: buildPing(vEnc, null) });
    });
    on('btnGuessSignal','click', ()=>{ state.replyMode=false; show('scr_signal_pick'); });
    on('btnGuessConvo','click', ()=>openConvo());
    on('btnBecomeCreator','click', ()=>show('scr_setup'));
  };

  const initHold = () => {
    const hold = $('holdBtn');
    const ring = $('holdRing');
    if (!hold || !ring) return;

    const HOLD_MS = 850;
    let downAt = 0;
    let raf = 0;
    let timer = 0;

    const reset = () => {
      ring.style.transform = 'scale(0)';
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      raf=0; timer=0;
    };
    const animate = () => {
      const t = performance.now() - downAt;
      const p = Math.max(0, Math.min(1, t / HOLD_MS));
      ring.style.transform = `scale(${p})`;
      if (p<1) raf = requestAnimationFrame(animate);
    };

    const complete = () => {
      reset();
      if (!state.owner || !state.guess) return;
      const pct = matchPct(state.owner, state.guess);
      state.lastPct = pct;
      addVote(state.guess);

      // compute top traits from global counts
      const counts = getCounts();
      const { total, topKeys, pctMap } = topPercents(counts, 3);
      state.lastTop = topKeys.map(k=>({key:k,pct:pctMap[k]}));

      // render result
      const pctEl = $('resPct');
      const lineEl = $('resLine');
      if (pctEl) pctEl.textContent = '0%';
      // animate
      const start = performance.now();
      const dur = 720;
      const tick = (now) => {
        const t = Math.max(0, Math.min(1, (now-start)/dur));
        const e = 1 - Math.pow(1-t,3);
        const v = Math.round(0 + (pct-0)*e);
        if (pctEl) pctEl.textContent = `${v}%`;
        if (t<1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);

      if (lineEl){
        lineEl.textContent = pct>=85 ? 'They almost got you.' : pct>=65 ? 'Pretty close.' : pct>=40 ? 'Not quite.' : 'Way off.';
      }

      const orderIdxs = topKeys.map(k => TRAITS.findIndex(t=>t.key===k)).filter(i=>i>=0);
      const topEl = $('resTopTraits');
      if (topEl){
        // build pct map
        const m = {}; for (const k of topKeys) m[k] = pctMap[k];
        topEl.innerHTML = chipHTML(orderIdxs, m);
      }
      const meta = $('resMeta');
      if (meta) meta.textContent = `${total} guesses so far`;

      show('scr_result');
    };

    const startHold = (e) => {
      e.preventDefault();
      reset();
      downAt = performance.now();
      raf = requestAnimationFrame(animate);
      timer = setTimeout(complete, HOLD_MS);
      try{ if (navigator.vibrate) navigator.vibrate(18); }catch(_){}
    };
    const endHold = () => { if (!timer) return; reset(); };

    hold.addEventListener('pointerdown', startHold, {passive:false});
    hold.addEventListener('pointerup', endHold);
    hold.addEventListener('pointercancel', endHold);
    hold.addEventListener('touchstart', startHold, {passive:false});
    hold.addEventListener('touchend', endHold);
    hold.addEventListener('touchcancel', endHold);
  };

  const initResult = () => {
    on('btnResultSignal','click', ()=>{ state.replyMode=false; show('scr_signal_pick'); });
    on('btnResultPing','click', async ()=>{
      const self = loadSelf();
      const vEnc = self ? encodePick(self) : null;
      await shareLink({ title:'Guess my vibe', text:'I sent you something 👀', url: buildPing(vEnc, null) });
    });
    on('btnResultConvo','click', ()=>openConvo());

    on('btnShareText','click', async ()=>{
      const top = state.lastTop || [];
      const lines = top.slice(0,3).map(it=>{
        const t=TRAITS.find(x=>x.key===it.key)||{emoji:'✨',label:it.key};
        return `${t.emoji} ${it.pct}% ${t.label}`;
      }).join('\n');
      const txt = `Your friends think you are:\n\n${lines}\n\nGuess my vibe 👀`;
      await shareLink({ title:'Guess my vibe', text: txt, url: buildChallenge(encodePick(loadSelf()||[0,1,2])) });
    });

    on('btnShareStory','click', async ()=>{
      const top = state.lastTop || [];
      const counts = getCounts();
      const total = Object.values(counts).reduce((a,b)=>a+(b||0),0);
      const blob = await createStoryPng({
        pct: state.lastPct ?? 0,
        topPcts: top,
        totalGuesses: total || 0
      });
      if (!blob){ toast('Could not render'); return; }
      const file = new File([blob], 'guess-my-vibe.png', {type:'image/png'});
      if (navigator.share && navigator.canShare && navigator.canShare({files:[file]})){
        try{ await navigator.share({ files:[file], title:'Guess my vibe' }); }
        catch(e){ /* ignore */ }
      } else {
        // fallback open image
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
      }
    });
  };

  const openConvo = () => {
    const [a,b,c] = pickConvo();
    const set = (id, text) => {
      const el = $(id);
      if (!el) return;
      el.textContent = text;
      el.dataset.text = text;
    };
    set('convo1', a); set('convo2', b); set('convo3', c);
    show('scr_convo');
  };

  const initConvo = () => {
    ['convo1','convo2','convo3'].forEach(id=>{
      on(id,'click', async (e)=>{
        const el = e.currentTarget;
        const msg = el?.dataset?.text || el?.textContent || '';
        const prev = el.textContent;
        await copy(msg);
        el.textContent = 'Ablage kopiert';
        setTimeout(()=>{ el.textContent = prev; }, 900);
      });
    });
    on('btnConvoBack','click', ()=>{
      if (state.lastPct!=null) show('scr_result');
      else if (state.owner && !state.guess) show('scr_guess_sent');
      else if (state.sig) show('scr_signal_inbox');
      else goHomeHard();
    });
  };

  const renderHome = () => {
    const self = loadSelf();
    if (!self){ show('scr_setup'); return; }
    const homeEl = $('homeTraits');
    if (homeEl) homeEl.innerHTML = chipHTML(self);
    renderDaily();
    renderWeekly();
    show('scr_home');
  };

  const route = () => {
    const p = qs();
    const v = decodePick(p.get('v'));
    const g = decodePick(p.get('g'));
    const sig = (p.get('sig')||'').trim().toLowerCase() || null;
    const ping = p.get('ping') === '1' || p.get('ping') === 'true';

    state.self = loadSelf();
    state.owner = v;
    state.guess = g;
    state.sig = sig;
    state.ping = ping;
    state.replyMode = false;

    if (ping){
      show('scr_ping');
      return;
    }

    if (sig){
      const s = SIGNALS.find(x=>x.key===sig) || {emoji:'👀', label:'interesting'};
      const big = $('sigBig'); if (big) big.textContent = s.emoji;
      const body = $('sigBody'); if (body) body.textContent = `Someone thinks you’re ${s.label}.`;
      const title = $('sigTitle'); if (title) title.textContent = 'A signal';
      show('scr_signal_inbox');
      return;
    }

    if (v && !g){
      show('scr_guess_intro');
      return;
    }

    if (v && g){
      // show hold reveal
      const incoming = $('incomingChips');
      if (incoming) incoming.innerHTML = chipHTML(g);
      show('scr_hold');
      return;
    }

    renderHome();
  };

  const boot = () => {
    bindGlobal();
    initSetup();
    initHome();
    initPing();
    initSignals();
    initGuess();
    initHold();
    initResult();
    initConvo();

    // top home should always cleanly reset
    on('btnTopHome','click', goHomeHard);

    // initial route
    route();
  };

  window.addEventListener('popstate', route);
  document.addEventListener('DOMContentLoaded', boot);
})();
