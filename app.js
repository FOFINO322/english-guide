'use strict';
const $ = s => document.querySelector(s), main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CIR = ['미표기', '①', '②', '③', '④', '⑤'];
let DATA = null;

/* ---------- 저장 ---------- */
const KEY = 'eng-guide:';
// 저장을 막는 앱에서도 채점은 되도록, 막혔으면 창이 열려 있는 동안만 기억한다.
const store = (() => {
  try { localStorage.setItem(KEY + 't', '1'); localStorage.removeItem(KEY + 't'); return localStorage; } catch {
    const m = {}; return { mem: true, getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; }, keys: () => Object.keys(m) };
  }
})();
const load = (k, d) => { try { return JSON.parse(store.getItem(KEY + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { store.setItem(KEY + k, JSON.stringify(v)); return true; } catch { toast('저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.'); return false; } };
const attempts = () => load('attempts', []);
const reviews = () => load('reviews', {});
const stars = () => load('stars', []);
const idb = (mode, fn) => new Promise((res, rej) => {
  const o = indexedDB.open('eng-guide', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('d');
  o.onerror = () => rej(o.error);
  o.onsuccess = () => {
    const db = o.result, tx = db.transaction('d', mode), r = fn(tx.objectStore('d'));
    tx.oncomplete = () => { db.close(); res(r.result); };
    tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
  };
});

/* ---------- 공통 ---------- */
let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => e.className = '', 3000); }
function ask(text, yes, danger) {
  const d = $('#ask'); $('#askText').textContent = text;
  const b = $('#askYes'); b.textContent = yes; b.className = 'btn ' + (danger ? 'bad' : 'pri');
  d.returnValue = 'no'; d.showModal();
  return new Promise(r => d.addEventListener('close', () => r(d.returnValue === 'yes'), { once: true }));
}
const exam = id => DATA.exams.find(e => e.id === id);
const exName = id => `${id.slice(0, 4)}년 ${+id.slice(4)}월`;
const exNote = id => id === '202311' ? '12월 19일 시행' : '';
const qLabel = q => q === 41 ? '41~42' : q === 43 ? '43~45' : String(q);
const pType = q => q === 41 ? '장문' : q === 43 ? '이어진 장문' : Core.typeOf(q);
const day = t => { const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
const lastOf = id => attempts().filter(a => a.ex === id).sort((a, b) => b.at - a.at)[0];
const passLink = (id, q) => { const p = Core.passageOf(q); return p && exam(id).p.some(x => x.q === p) ? `#/e/${id}/${p}` : ''; };
const options = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
function download(name, obj) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- 영어 문장 표시: ①·(a)·정답·삽입 문장·어법 밑줄 ---------- */
const plain = s => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
function tokens(raw) {
  const out = []; let ans = false, ins = false;
  for (let i = 0; i < raw.length;) {
    const two = raw.substr(i, 2), let3 = raw.substr(i, 3);
    if (two === '[[') { ans = true; i += 2; continue; }
    if (two === ']]') { ans = false; i += 2; continue; }
    if (two === '{{') { ins = true; i += 2; continue; }
    if (two === '}}') { ins = false; i += 2; continue; }
    if (/^[①-⑤]/.test(raw[i])) { out.push({ mark: raw[i] }); i++; continue; }
    if (/^\([a-e]\)$/.test(let3)) { out.push({ mark: let3 }); i += 3; continue; }
    out.push({ c: raw[i], ans, ins }); i++;
  }
  return out;
}
function english(raw, gram) {
  const tk = tokens(raw);
  // 공백을 하나로 맞춘 글자열과 원래 위치
  let txt = ''; const pos = [];
  tk.forEach((t, i) => { if (!t.c || (t.c === ' ' && (txt === '' || txt.endsWith(' ')))) return; txt += plain(t.c); pos.push(i); });
  (gram || []).forEach(([ph], n) => {
    const want = plain(tokens(ph).map(t => t.c || '').join('')).replace(/\s+/g, ' ').trim(), at = txt.indexOf(want);
    if (at < 0) return;
    for (let k = pos[at]; k <= pos[at + want.length - 1]; k++) tk[k].g = true;
    (tk[pos[at]].gn ||= []).push(n + 1);
  });
  let html = '', open = '';
  const cls = t => t.mark ? 'mark' : [t.ans && 'ans', t.ins && 'ins', t.g && 'gm'].filter(Boolean).join(' ');
  for (const t of tk) {
    const c = cls(t);
    if (c !== open || t.gn || t.mark) {
      if (open && open !== 'mark') html += '</span>';
      if (t.gn) html += t.gn.map(n => `<button class="gn" data-act="gram" data-n="${n}" aria-label="어법 ${n}번 설명 보기">${n}</button>`).join('');
      if (c && c !== 'mark') html += `<span class="${c}">`;
      open = c;
    }
    html += t.mark ? `<span class="num">${t.mark}</span> ` : esc(t.c);
  }
  return html + (open && open !== 'mark' ? '</span>' : '');
}

/* ---------- 화면 ---------- */
const V = {};
V.start = msg => {
  $('#top').hidden = true; document.title = '영어 지문 해설지';
  main.innerHTML = `<div class="start">${sampleCard()}<h1>영어 지문 해설지</h1>
  <p>고2 영어 모의고사 지문의 주제, 문장별 해석, 어법, 단어를 보고 답을 채점하는 프로그램입니다.</p>
  <label class="drop" id="drop"><strong>지문 파일 넣기</strong><span>눌러서 ‘영어지문자료.json’을 고르거나 여기로 끌어다 놓으세요.</span><input class="hide-input" type="file" id="file" accept=".json,application/json"></label>
  <div id="fileErr">${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : ''}</div>
  <h2>왜 파일을 넣나요?</h2>
  <p>이 주소에는 저작권 때문에 지문이 들어 있지 않습니다. 내 PC에 있는 지문 파일을 처음 한 번만 넣으면 지문, 해석, 정답이 모두 나타나고 다음부터는 바로 열립니다.</p>
  <p class="where"><b>파일 위치</b>바탕화면 → 고2 영어 모의고사 → 해설지 프로그램 → 영어지문자료.json</p>
  <p class="sub">파일과 채점 기록은 이 브라우저에만 저장되고 인터넷으로 보내지 않습니다. 휴대폰이나 다른 브라우저에서는 그곳에서도 한 번 넣어야 합니다.</p></div>`;
};
V.home = () => {
  const years = [...new Set(DATA.exams.map(e => e.id.slice(0, 4)))], all = attempts().filter(a => exam(a.ex)).sort((a, b) => a.at - b.at);
  const last = all[all.length - 1], left = Core.wrongList(DATA.exams, all, reviews()).filter(w => !w.done).length;
  const score = a => Core.grade(exam(a.ex), a.ans).score, pick = DATA.exams.find(e => draft(e.id).some(Boolean)) || DATA.exams.find(e => !lastOf(e.id)) || DATA.exams[0];
  const writing = draft(pick.id).filter(Boolean).length;
  const hero = last ? `<div><p>최근 점수, ${exName(last.ex)}</p><p class="big">${score(last)}<small>점 ${Core.gradeOf(score(last))}등급</small></p>
    <div class="row"><a class="btn sun" href="#/wrong">${left ? `오답 ${left}개 복습하기` : '오답노트 열기'}</a><a class="btn ghost" href="#/omr/${pick.id}">${exName(pick.id)} ${writing ? '이어 적기' : '채점하기'}</a></div></div>
    <ol class="trend" aria-label="최근 점수 변화">${all.slice(-8).map(a => `<li><a href="#/r/${esc(a.id)}"><b>${score(a)}</b><i data-h="${Math.max(2, score(a) * .72)}"></i><span>${a.ex.slice(2, 4)}.${+a.ex.slice(4)}</span></a></li>`).join('')}</ol>`
    : `<div><h2>답만 적으면 점수와 오답이<br>바로 정리됩니다</h2><p>45문항을 OMR 카드에 표시하면 배점대로 채점하고, 틀린 문제는 오답노트에 모아 둡니다.</p><div class="row"><a class="btn sun" href="#/omr/${pick.id}">${exName(pick.id)} ${writing ? '이어 적기' : '답 적기'}</a></div></div>${sampleCard()}`;
  main.innerHTML = `<h1 class="sr">시험 고르기</h1><section class="hero">${hero}</section>` + years.map(y => `<section class="yr"><h2>${y}</h2><div class="months">` + DATA.exams.filter(e => e.id.startsWith(y)).reverse().map(e => {
    const a = lastOf(e.id), s = a && score(a), n = draft(e.id).filter(Boolean).length;
    return `<div class="tile${a ? ' has' : ''}"><a class="mon" href="#/e/${e.id}"><b>${+e.id.slice(4)}월</b><span>${a ? `${s}점 · ${Core.gradeOf(s)}등급` : n ? `${n}문항 적는 중` : exNote(e.id) || (DATA.keyOnly ? '45문항' : `지문 ${e.p.length}개`)}</span></a><div class="two">${DATA.keyOnly ? '' : `<a href="#/e/${e.id}">해설</a>`}<a href="#/omr/${e.id}">채점</a></div></div>`;
  }).join('') + '</div></section>').join('');
};
const sampleCard = () => `<div class="mini" aria-hidden="true">${[2, 4, 1, 5, 3].map((m, i) => `<div><b>${i + 1}</b>${[1, 2, 3, 4, 5].map(n => `<i class="${n === m ? 'on' : ''}">${n}</i>`).join('')}</div>`).join('')}</div>`;
const GROUPS = [['글의 중심 내용', 18, 24], ['도표와 세부 내용', 25, 28], ['어법과 어휘', 29, 30], ['빈칸 추론', 31, 34], ['글의 흐름', 35, 39], ['요약문과 장문', 40, 45]];
const wrongAt = id => { const a = lastOf(id); return a ? new Set(Core.grade(exam(id), a.ans).rows.filter(r => !r.ok).map(r => r.q)) : new Set(); };
const covers = q => q === 41 ? [41, 42] : q === 43 ? [43, 44, 45] : [q];
V.exam = id => {
  const e = exam(id), a = lastOf(id), g = a && Core.grade(e, a.ans), wr = wrongAt(id);
  main.innerHTML = `<div class="head"><div><h1>${exName(id)}</h1><p class="sub">고2 영어 모의고사${exNote(id) ? ', ' + exNote(id) : ''}</p></div>
  <div class="row">${DATA.keyOnly ? '' : `<a class="btn" href="#/words?ex=${id}">단어 모아 보기</a>`}<a class="btn pri" href="#/omr/${id}">OMR 채점</a></div></div>
  ${g ? `<a class="last" href="#/r/${esc(a.id)}"><b>${g.score}점</b><span>${g.grade}등급, 틀린 문항 ${45 - g.right}개</span><em>결과 보기</em></a>` : ''}
  ${DATA.keyOnly ? '<p class="card">지문, 해석, 어법은 PDF 해설지에서 보세요. 여기서는 채점과 오답 정리를 할 수 있습니다.</p>' : GROUPS.map(([t, x, y]) => `<section class="grp"><h2>${t}</h2><div class="qs">${e.p.filter(p => p.q >= x && p.q <= y).map(p => { const w = covers(p.q).filter(q => wr.has(q)); return `<a class="q" href="#/e/${id}/${p.q}"><b>${qLabel(p.q)}</b><span><small>${pType(p.q)}${w.length ? ` <span class="pill bad">${w.length > 1 || p.q > 40 ? w.join(', ') + '번 ' : ''}틀림</span>` : ''}</small>${esc(p.t)}</span></a>`; }).join('')}</div></section>`).join('')}
  <p class="sub small"${DATA.keyOnly ? ' hidden' : ''}>듣기(1~17번)와 안내문(27, 28번)은 채점만 되고 지문 해설은 없습니다.</p>`;
};
let tab = 'ans';
V.passage = (id, q) => {
  const e = exam(id), i = e.p.findIndex(p => p.q === q), p = e.p[i];
  if (!p) return go('#/e/' + id);
  const a = lastOf(id), mode = load('mode', 'both'), st = stars(), hide = load('mask', false), wr = wrongAt(id);
  const has = m => p.s.some(s => s[0].includes(m));
  const mine = Object.entries(p.a).map(([n, c]) => { const m = a ? a.ans[n - 1] || 0 : null; return `<p class="key"><b>${CIR[c]}</b><span>${Object.keys(p.a).length > 1 ? `${n}번 ` : ''}정답</span>${m === null ? '' : m === c ? '<span class="pill ok">맞음</span>' : `<span class="pill bad">내 답 ${CIR[m]}</span>`}</p>`; }).join('');
  const correctNo = p.a[p.q], link = (n, t) => n ? `<a class="btn" href="#/e/${id}/${n.q}">${t}</a>` : '<span></span>';
  const pane = (k, html) => `<div class="pane" id="pane-${k}" role="tabpanel" aria-labelledby="tab-${k}"${tab === k ? '' : ' hidden'}>${html}</div>`;
  main.innerHTML = `<div class="crumb no-print"><a class="back" href="#/e/${id}">${exName(id)}</a><nav class="strip" aria-label="지문 번호">${e.p.map(x => { const w = covers(x.q).some(n => wr.has(n)); return `<a href="#/e/${id}/${x.q}"${x.q === q ? ' aria-current="page"' : ''}${w ? ` class="w" aria-label="${qLabel(x.q)}번, 틀림"` : ''}>${qLabel(x.q)}</a>`; }).join('')}</nav></div>
  <div class="title"><p><b>${qLabel(q)}</b>${pType(q)}</p><h1>${esc(p.t)}</h1><p class="en" lang="en">${esc(p.e)}</p></div>
  <div class="split"><section class="paper"><div class="tools no-print"><div class="seg" role="group" aria-label="보기 방식">${[['both', '모두'], ['en', '영어만'], ['ko', '해석만']].map(([k, t]) => `<button data-act="mode" data-v="${k}" aria-pressed="${mode === k}">${t}</button>`).join('')}</div><button class="btn" data-act="print">인쇄</button></div>
  <p class="legend"><span class="gm">어법</span>${has('[[') ? '<span class="ans">빈칸 정답</span>' : ''}${has('{{') ? '<span class="ins">들어갈 문장</span>' : ''}${p.order ? '<span>올바른 순서로 놓은 지문</span>' : ''}</p>
  ${p.img ? `<img class="chart" alt="${qLabel(q)}번 도표" src="${esc(p.img)}">` : ''}
  <ol class="sents only-${mode}" id="sents">${p.s.map((s, k) => `<li class="${s[2] && k ? 'para' : ''}">${s[2] ? `<span class="pill">(${esc(s[2])})</span>` : ''}<p class="en" lang="en">${english(s[0], p.g)}</p><p class="ko">${esc(s[1])}</p><button class="peek" data-act="peek">${mode === 'ko' ? '영어 보기' : '해석 보기'}</button></li>`).join('')}</ol>
  ${p.f ? `<p class="sub small">${esc(p.f)}</p>` : ''}</section>
  <aside class="side" id="side"><div class="tabs no-print" role="tablist">${[['ans', '정답'], ['gram', '어법 ' + p.g.length], ['word', '단어 ' + p.v.length]].map(([k, t]) => `<button role="tab" id="tab-${k}" aria-controls="pane-${k}" data-act="tab" data-v="${k}" aria-selected="${tab === k}">${t}</button>`).join('')}</div>
  ${pane('ans', `${mine}
  ${p.c ? `<p class="fix">${/→/.test(p.c) ? '바르게 고치면 ' : ''}<strong>${esc(p.c)}</strong></p>` : ''}
  ${p.order ? `<p class="fix">글의 순서 <strong>${[...p.order].map(c => `(${c})`).join(' → ')}</strong></p>` : ''}
  ${p.ch ? `<ol class="choices">${p.ch.map((c, k) => `<li class="${k + 1 === correctNo ? 'yes' : ''}">${CIR[k + 1]} ${esc(c)}</li>`).join('')}</ol>` : ''}
  ${p.sum ? `<p class="en" lang="en">${english(p.sum[0])}</p><p class="sub">${esc(p.sum[1])}</p>` : ''}`)}
  ${pane('gram', `<ol class="gram">${p.g.map((g, k) => `<li id="g${k + 1}"><span class="n">${k + 1}</span><div><p class="ph" lang="en">${esc(g[0].replace(/\[\[|\]\]|\{\{|\}\}/g, ''))}</p><p>${esc(g[1])}</p></div></li>`).join('')}</ol>`)}
  ${pane('word', `<button class="btn no-print" data-act="mask" aria-pressed="${hide}">${hide ? '뜻 보이기' : '뜻 가리고 외우기'}</button>${wordTable(p.v, st, hide)}`)}</aside></div>
  <div class="pager">${link(e.p[i - 1], '이전 지문')}${link(e.p[i + 1], '다음 지문')}</div>`;
  const cur = main.querySelector('.strip [aria-current]'), sp = cur.parentNode; sp.scrollLeft = cur.offsetLeft - sp.clientWidth / 2;
};
function openTab(k) {
  tab = k;
  main.querySelectorAll('.pane').forEach(x => x.hidden = x.id !== 'pane-' + k);
  main.querySelectorAll('[role=tab]').forEach(x => x.setAttribute('aria-selected', x.dataset.v === k));
}
const wordTable = (v, st, hide) => `<table class="words${hide ? ' mask' : ''}"><tbody>${v.map(([w, m]) => { const on = st.includes(w + '=' + m); return `<tr><td class="w" lang="en">${esc(w)}</td><td><span class="m"${hide ? ' data-act="show" role="button" tabindex="0"' : ''}>${esc(m)}</span></td><td class="st"><button class="star" data-act="star" data-w="${esc(w + '=' + m)}" aria-pressed="${on}" aria-label="${esc(w)} 외울 단어">${on ? '★' : '☆'}</button></td></tr>`; }).join('')}</tbody></table>`;

/* OMR */
let edit = null; // 고치는 중인 기록 id
const draft = id => { const d = load('draft:' + id, null); return Array.isArray(d) && d.length === 45 ? d : Array(45).fill(0); };
V.omr = id => {
  const e = exam(id), d = draft(id);
  const q1 = q => `<fieldset class="oq${q % 5 === 0 ? ' five' : ''}"><legend>${q}${e.three.includes(q) ? '<i>3점</i>' : ''}</legend>${[1, 2, 3, 4, 5].map(n => `<button class="bub" data-act="bub" data-q="${q}" data-n="${n}" aria-pressed="${d[q - 1] === n}" aria-label="${q}번 ${n}"><span>${n}</span></button>`).join('')}</fieldset>`;
  const col = (a, b) => `<div>${Array.from({ length: b - a + 1 }, (_, k) => q1(a + k)).join('')}</div>`;
  main.innerHTML = `<div class="head"><div><p class="sub"><a href="#/e/${id}">${exName(id)}</a></p><h1>OMR 답안지${edit ? ' 고치기' : ''}</h1></div></div>
  <form id="quick"><label class="field"><span>숫자로 한 번에 적기</span><input type="text" inputmode="numeric" id="quickIn" autocomplete="off" placeholder="1번부터 차례로, 예: 51132 24350"></label><button class="btn">카드에 옮기기</button><p class="sub small">비워 둘 문항은 0으로 적습니다.</p><div id="quickErr"></div></form>
  <div class="omr"><p class="omr-h"><b>영어 영역</b><span>${exName(id)} 고2 전국연합학력평가</span></p>${col(1, 15)}${col(16, 30)}${col(31, 45)}</div>
  <div class="bar"><span id="cnt"></span><div class="row"><button class="btn" data-act="clear">모두 지우기</button><button class="btn pri" data-act="submit">채점하기</button></div></div>`;
  main.dataset.ex = id; count();
};
function count() { const n = draft(main.dataset.ex).filter(Boolean).length; $('#cnt').textContent = `${n} / 45문항 표시`; }
V.result = aid => {
  const a = attempts().find(x => x.id === aid); if (!a || !exam(a.ex)) return go('#/');
  const e = exam(a.ex), g = Core.grade(e, a.ans), wrong = g.rows.filter(r => !r.ok), others = attempts().filter(x => x.ex === a.ex && x.id !== aid).sort((x, y) => y.at - x.at);
  const T = {}; g.rows.forEach(r => { const t = T[r.type] ||= { n: 0, ok: 0, lost: 0 }; t.n++; r.ok ? t.ok++ : t.lost += r.point; });
  main.innerHTML = `<div class="head"><div><p class="sub"><a href="#/e/${a.ex}">${exName(a.ex)}</a> · ${day(a.at)}</p><h1>채점 결과</h1></div></div>
  <section class="hero score"><div><span class="big">${g.score}</span>점</div><dl><div><dt>등급</dt><dd>${g.grade}등급</dd></div><div><dt>맞은 문항</dt><dd>${g.right} / 45</dd></div><div><dt>듣기</dt><dd>${g.listen} / ${g.listenMax}점</dd></div><div><dt>독해</dt><dd>${g.read} / ${g.readMax}점</dd></div>${g.blank ? `<div><dt>미표기</dt><dd>${g.blank}문항</dd></div>` : ''}</dl></section>
  <div class="row acts"><a class="btn pri" href="#/wrong?ex=${a.ex}">오답노트에서 보기</a><button class="btn" data-act="edit" data-id="${esc(a.id)}">답 고치기</button><button class="btn" data-act="again" data-ex="${a.ex}">다시 풀기</button><button class="btn bad" data-act="del" data-id="${esc(a.id)}">기록 지우기</button></div>
  <section class="card"><h2>틀린 문항 ${wrong.length}개</h2>${wrong.length ? `<table class="types"><thead><tr><th>문항</th><th>내 답</th><th>정답</th><th>배점</th></tr></thead><tbody>${wrong.map(r => { const l = passLink(a.ex, r.q); return `<tr><td>${l ? `<a href="${l}">${r.q}번 ${r.type}</a>` : `${r.q}번 ${r.type}`}</td><td>${CIR[r.mine]}</td><td><strong>${CIR[r.correct]}</strong></td><td>${r.point}점</td></tr>`; }).join('')}</tbody></table>` : '<p>모두 맞혔습니다.</p>'}</section>
  <section class="card"><h2>전체 답안</h2><div class="sheet">${g.rows.map(r => `<div class="cell ${r.ok ? '' : 'no'}"><b>${r.q}</b>${r.ok ? `<span class="sr">맞음</span>${CIR[r.mine]}` : `<span class="sr">틀림</span>${r.mine ? CIR[r.mine] : '빈칸'} → ${CIR[r.correct]}`}</div>`).join('')}</div></section>
  <section class="card"><h2>유형별 결과</h2><table class="types"><thead><tr><th>유형</th><th class="bar-h"><span class="sr">비율</span></th><th>맞은 문항</th><th>잃은 점수</th></tr></thead><tbody>${Object.entries(T).map(([k, t]) => `<tr><td>${k}</td><td class="bar-h"><i class="meter"><i data-w="${t.ok / t.n * 100}"></i></i></td><td>${t.ok} / ${t.n}</td><td>${t.lost ? t.lost + '점' : '없음'}</td></tr>`).join('')}</tbody></table></section>
  ${others.length ? `<section class="card"><h2>이 시험의 다른 기록</h2>${others.map(x => `<p><a href="#/r/${esc(x.id)}">${day(x.at)} ${Core.grade(e, x.ans).score}점</a></p>`).join('')}</section>` : ''}
  <p class="sub small">등급은 영어 절대평가 기준(90점 이상 1등급, 10점마다 한 등급)입니다.</p>`;
};
const W = { show: 'open', ex: '', type: '' };
V.wrong = qs => {
  if (qs.has('ex')) { W.ex = qs.get('ex'); W.show = 'all'; history.replaceState(null, '', '#/wrong'); }
  const all = Core.wrongList(DATA.exams, attempts(), reviews());
  const list = all.filter(w => (W.show === 'all' || (W.show === 'done') === w.done) && (!W.ex || w.ex === W.ex) && (!W.type || w.type === W.type));
  const left = all.filter(w => !w.done).length;
  const exs = [...new Set(all.map(w => w.ex))], ty = [...new Set(all.map(w => w.type))];
  main.innerHTML = `<div class="head"><div><h1>오답노트</h1><p class="sub">${all.length ? `복습할 문항 ${left}개, 복습한 문항 ${all.length - left}개` : ''}</p></div></div>
  ${all.length ? `<div class="filters"><div class="seg" role="group" aria-label="복습 상태">${[['open', '복습할 것'], ['done', '복습한 것'], ['all', '전체']].map(([k, t]) => `<button data-act="wshow" data-v="${k}" aria-pressed="${W.show === k}">${t}</button>`).join('')}</div>
  <select data-f="ex" aria-label="시험">${options([['', '모든 시험'], ...exs.map(x => [x, exName(x)])], W.ex)}</select><select data-f="type" aria-label="유형">${options([['', '모든 유형'], ...ty.map(x => [x, x])], W.type)}</select></div>
  ${list.length ? `<div class="wqs">${list.map(wrongCard).join('')}</div>` : '<p class="card">이 조건에 맞는 문항이 없습니다.</p>'}` : `<div class="card"><p>아직 틀린 문항이 없습니다. 시험을 골라 OMR 답안지에 답을 적고 채점하면 틀린 문항이 여기에 모입니다.</p><br><a class="btn pri" href="#/">시험 고르기</a></div>`}`;
};
const wrongCard = w => {
  const l = passLink(w.ex, w.q), k = w.ex + '-' + w.q, p = l && exam(w.ex).p.find(x => x.q === Core.passageOf(w.q));
  return `<article class="wq" data-k="${k}"><div class="row"><h3><b>${w.q}</b>${exName(w.ex)}</h3><span class="pill">${w.type}</span><span class="pill">${w.point}점</span>${w.count > 1 ? `<span class="pill warn">${w.count}번 틀림</span>` : ''}${w.done ? '<span class="pill ok">복습함</span>' : ''}</div>
  ${p ? '' : `<p class="sub">${w.q <= 17 ? '듣기 문항입니다. 시험 폴더의 듣기 파일과 대본으로 확인하세요.' : Core.passageOf(w.q) ? `PDF 해설지의 ${exName(w.ex)} ${qLabel(Core.passageOf(w.q))}번에서 확인하세요.` : '안내문 문항입니다. 시험지에서 다시 확인하세요.'}</p>`}
  <p class="small">지난번 내 답 ${CIR[w.mine]} <span class="reveal" hidden>· 정답 <strong>${CIR[w.correct]}</strong>${p ? `<br>주제: ${esc(p.t)}` : ''}</span></p>
  <div class="try row"><span class="small">다시 풀기</span>${[1, 2, 3, 4, 5].map(n => `<button class="bub" data-act="retry" data-n="${n}" aria-pressed="false" aria-label="${n}번 고르기"><span>${n}</span></button>`).join('')}<span class="msg" role="status"></span></div>
  <label class="field"><span class="small">틀린 이유 메모</span><textarea data-memo maxlength="500">${esc(w.memo)}</textarea></label>
  <div class="row"><button class="btn" data-act="reveal">정답 보기</button>${l ? `<a class="btn" href="${l}">지문 해설 보기</a>` : ''}<button class="btn" data-act="done" data-v="${w.done ? 0 : 1}">${w.done ? '다시 복습할 것으로' : '복습 완료'}</button></div></article>`;
};

/* 단어장 */
const S = { q: '', ex: '', star: false, n: 100 }; let ALLW;
function allWords() {
  if (ALLW) return ALLW; const m = new Map();
  for (const e of DATA.exams) for (const p of e.p) for (const [w, k] of p.v) { const id = w + '=' + k; if (!m.has(id)) m.set(id, { w, k, at: [] }); m.get(id).at.push([e.id, p.q]); }
  return ALLW = [...m.values()].sort((a, b) => a.w.localeCompare(b.w, 'en', { sensitivity: 'base' }));
}
V.words = qs => {
  if (qs.has('ex')) { S.ex = qs.get('ex'); S.star = false; S.q = ''; history.replaceState(null, '', '#/words'); }
  S.n = 100;
  main.innerHTML = `<div class="head"><h1>단어장</h1></div><div class="filters"><input type="search" id="wq" placeholder="영어나 뜻으로 찾기" aria-label="단어 찾기" value="${esc(S.q)}"><select id="wex" aria-label="시험">${options([['', '모든 시험'], ...DATA.exams.map(e => [e.id, exName(e.id)])], S.ex)}</select><button class="btn" data-act="onlystar" aria-pressed="${S.star}">★ 외울 단어만</button><button class="btn" data-act="mask" aria-pressed="${load('mask', false)}">${load('mask', false) ? '뜻 보이기' : '뜻 가리기'}</button></div><div id="wl"></div>`;
  drawWords();
};
function drawWords() {
  const st = stars(), q = S.q.trim().toLowerCase(), hide = load('mask', false);
  const L = allWords().filter(x => (!S.ex || x.at.some(a => a[0] === S.ex)) && (!S.star || st.includes(x.w + '=' + x.k)) && (!q || x.w.toLowerCase().includes(q) || x.k.includes(q)));
  $('#wl').innerHTML = L.length ? `<p class="sub">${L.length.toLocaleString()}개</p><div class="card"><table class="words${hide ? ' mask' : ''}"><tbody>${L.slice(0, S.n).map(x => { const id = x.w + '=' + x.k, on = st.includes(id), a = x.at.find(t => !S.ex || t[0] === S.ex); return `<tr><td class="w" lang="en">${esc(x.w)}</td><td><span class="m"${hide ? ' data-act="show" role="button" tabindex="0"' : ''}>${esc(x.k)}</span><br><a class="sub small" href="#/e/${a[0]}/${a[1]}">${exName(a[0])} ${qLabel(a[1])}번</a></td><td class="st"><button class="star" data-act="star" data-w="${esc(id)}" aria-pressed="${on}" aria-label="${esc(x.w)} 외울 단어">${on ? '★' : '☆'}</button></td></tr>`; }).join('')}</tbody></table></div>${L.length > S.n ? '<button class="btn" data-act="more">더 보기</button>' : ''}`
    : `<p class="card">${S.star && !q ? '아직 고른 단어가 없습니다. 단어 옆의 별을 누르면 여기에 모입니다.' : '찾는 단어가 없습니다.'}</p>`;
}
V.set = () => {
  main.innerHTML = `<div class="head"><h1>설정</h1></div>
  <section class="card"><h2>지문 자료</h2><p>${DATA.keyOnly ? `시험 ${DATA.exams.length}회의 정답과 배점만 들어 있습니다. 지문 파일을 넣으면 해설도 볼 수 있습니다.` : `시험 ${DATA.exams.length}회, 지문 ${DATA.exams.reduce((n, e) => n + e.p.length, 0)}개 (${esc(DATA.made)} 만듦)`}</p>${window.EMBED ? '<p class="sub">이 파일 안에 지문이 들어 있습니다.</p>' : `<br><div class="row"><label class="btn">${DATA.keyOnly ? '지문 파일 넣기' : '다른 자료 파일로 바꾸기'}<input class="hide-input" type="file" id="file" accept=".json,application/json"></label><button class="btn bad" data-act="wipe">이 기기에서 자료 지우기</button></div>`}<div id="fileErr"></div></section>
  <section class="card"><h2>내 기록</h2><p>채점 ${attempts().length}번, 외울 단어 ${stars().length}개. 기록은 이 브라우저에만 있으므로 가끔 파일로 저장해 두세요. 다른 기기로 옮길 때도 이 파일을 씁니다.</p><br><div class="row"><button class="btn" data-act="export">기록 파일로 저장</button><label class="btn">기록 불러오기<input class="hide-input" type="file" id="recFile" accept=".json,application/json"></label><button class="btn bad" data-act="wiperec">기록 모두 지우기</button></div></section>
  <section class="card"><h2>출처</h2><p>지문, 해석, 정답과 일부 단어는 시도교육청 전국연합학력평가와 EBSi 해설에서 가져왔습니다. 주제, 어법 설명과 나머지 단어는 공부용으로 따로 정리한 것입니다. 자료 파일을 다른 사람에게 나누어 주거나 인터넷에 올리지 마세요.</p></section>`;
};

/* ---------- 이동 ---------- */
const go = h => { if (location.hash === h) route(); else location.hash = h; };
async function takeKey(code, id) {
  const d = Core.readKey(code);
  if (!d) { if (DATA) { toast('채점 링크가 잘렸습니다. PDF에서 다시 눌러 주세요.'); return go('#/'); } return V.start('채점 링크가 잘렸습니다. PDF에서 버튼을 다시 눌러 주세요.'); }
  if (!DATA || DATA.keyOnly) { // 지문까지 넣어 둔 기기라면 그 자료를 그대로 쓴다
    DATA = d; ALLW = null;
    try { await idb('readwrite', s => s.put(d, 'data')); navigator.storage?.persist?.(); } catch { /* 링크로 다시 열면 된다 */ }
  }
  history.replaceState(null, '', exam(id) ? '#/omr/' + id : '#/'); route();
}
function route(keep) {
  const k = location.hash.match(/^#\/key\/([^/]*)(?:\/(\d{6}))?$/);
  if (k) return takeKey(k[1], k[2]);
  if (!DATA) return;
  const [path, query] = (location.hash.slice(1) || '/').split('?'), s = path.split('/').filter(Boolean), qs = new URLSearchParams(query || '');
  if (s[0] !== 'omr') edit = null;
  $('#top').hidden = false; document.querySelector('[data-nav=words]').hidden = !!DATA.keyOnly;
  if (DATA.keyOnly && s[0] === 'words') return go('#/');
  let nav = 'home', y = scrollY;
  if ((s[0] === 'e' || s[0] === 'omr') && !exam(s[1])) return go('#/');
  if (s[0] === 'e') s[2] ? V.passage(s[1], +s[2]) : V.exam(s[1]);
  else if (s[0] === 'omr') V.omr(s[1]);
  else if (s[0] === 'r') V.result(s[1]);
  else if (s[0] === 'wrong') { nav = 'wrong'; V.wrong(qs); }
  else if (s[0] === 'words') { nav = 'words'; V.words(qs); }
  else if (s[0] === 'set') { nav = 'set'; V.set(); }
  else {
    V.home();
    // 첫 화면 주소에 정답표를 남겨, 홈 화면에 추가해도 파일 없이 열리게 한다.
    if (DATA.keyOnly) history.replaceState(null, '', '#/key/' + Core.makeKey(DATA.exams));
  }
  main.querySelectorAll('[data-h]').forEach(x => x.style.height = x.dataset.h + '%');
  main.querySelectorAll('[data-w]').forEach(x => x.tagName === 'I' && (x.style.width = x.dataset.w + '%'));
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === nav ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const h = main.querySelector('h1'); document.title = (h ? h.textContent + ' - ' : '') + '영어 지문 해설지';
  if (keep === true) scrollTo(0, y); else { scrollTo(0, 0); main.focus({ preventScroll: true }); }
}
addEventListener('hashchange', () => route());

/* ---------- 파일 ---------- */
async function takeData(f) {
  const bad = m => { $('#fileErr').innerHTML = `<p class="err" role="alert">${esc(m)}</p>`; };
  let d; try { d = JSON.parse(await f.text()); } catch { return bad('파일을 읽을 수 없습니다. ‘영어지문자료.json’을 골라 주세요.'); }
  const m = Core.checkData(d); if (m) return bad(m);
  let kept = true;
  try { await idb('readwrite', s => s.put(d, 'data')); navigator.storage?.persist?.(); } catch { kept = false; }
  DATA = d; ALLW = null; toast(kept ? '자료를 불러왔습니다.' : '자료를 열었지만 저장하지 못했습니다. 다음에 다시 불러와야 합니다.'); go('#/');
}
async function takeRecord(f) {
  let r; try { r = Core.checkRecord(JSON.parse(await f.text())); } catch { r = null; }
  if (!r) return toast('기록 파일이 아닙니다.');
  const cur = attempts(), ids = new Set(cur.map(a => a.id)), rv = reviews();
  for (const [k, v] of Object.entries(r.reviews)) { const o = rv[k] || { done: 0, memo: '' }; rv[k] = { done: Math.max(o.done || 0, v.done), memo: o.memo || v.memo }; }
  const add = r.attempts.filter(a => !ids.has(a.id));
  if (save('attempts', [...cur, ...add]) && save('reviews', rv) && save('stars', [...new Set([...stars(), ...r.stars])])) toast(`채점 기록 ${add.length}개를 더했습니다.`);
  route(true);
}
addEventListener('dragover', e => { e.preventDefault(); $('#drop')?.classList.add('over'); });
addEventListener('dragleave', () => $('#drop')?.classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); $('#drop')?.classList.remove('over'); const f = e.dataTransfer?.files[0]; if (f && $('#drop')) takeData(f); });

/* ---------- 동작 ---------- */
function review(k, patch) { const r = reviews(); r[k] = { done: 0, memo: '', ...r[k], ...patch }; return save('reviews', r); }
const A = {
  print: () => print(),
  mode: b => { save('mode', b.dataset.v); route(true); },
  tab: b => openTab(b.dataset.v),
  gram: b => {
    openTab('gram'); const li = $('#g' + b.dataset.n); li.classList.remove('hit'); void li.offsetWidth; li.classList.add('hit');
    li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  },
  peek: b => b.closest('li').classList.add('open'),
  mask: () => { save('mask', !load('mask', false)); route(true); },
  show: b => b.classList.toggle('open'),
  star: b => { const s = stars(), i = s.indexOf(b.dataset.w); i < 0 ? s.push(b.dataset.w) : s.splice(i, 1); if (!save('stars', s)) return; b.setAttribute('aria-pressed', i < 0); b.textContent = i < 0 ? '★' : '☆'; },
  bub: b => {
    const id = main.dataset.ex, d = draft(id), q = +b.dataset.q, n = +b.dataset.n; d[q - 1] = d[q - 1] === n ? 0 : n;
    if (!save('draft:' + id, d)) return;
    b.parentNode.querySelectorAll('.bub').forEach(x => x.setAttribute('aria-pressed', +x.dataset.n === d[q - 1])); count();
  },
  clear: async () => { const id = main.dataset.ex; if (draft(id).some(Boolean) && await ask('표시한 답을 모두 지울까요?', '모두 지우기', true)) { save('draft:' + id, Array(45).fill(0)); route(true); } },
  submit: async () => {
    const id = main.dataset.ex, d = draft(id), blank = d.filter(n => !n).length;
    if (blank === 45) return toast('답을 하나 이상 표시해 주세요.');
    if (blank && !await ask(`표시하지 않은 문항이 ${blank}개 있습니다. 틀린 것으로 채점할까요?`, '채점하기')) return;
    const L = attempts(); let a = edit && L.find(x => x.id === edit);
    if (a) a.ans = d; else L.push(a = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ex: id, at: Date.now(), ans: d });
    if (!save('attempts', L)) return;
    store.removeItem(KEY + 'draft:' + id); go('#/r/' + a.id);
  },
  edit: async b => {
    const a = attempts().find(x => x.id === b.dataset.id);
    if (draft(a.ex).some(Boolean) && !await ask('이 시험에 작성하던 답안지가 있습니다. 지우고 이 기록을 고칠까요?', '지우고 고치기', true)) return;
    save('draft:' + a.ex, a.ans); location.hash = '#/omr/' + a.ex; edit = a.id;
  },
  again: b => go('#/omr/' + b.dataset.ex),
  del: async b => { if (await ask('이 채점 기록을 지울까요? 이 기록에서 나온 오답도 오답노트에서 빠집니다.', '기록 지우기', true)) { save('attempts', attempts().filter(a => a.id !== b.dataset.id)); go('#/'); } },
  wshow: b => { W.show = b.dataset.v; route(true); },
  retry: b => {
    const c = b.closest('.wq'), [ex, q] = c.dataset.k.split('-'), ok = +b.dataset.n === exam(ex).ans[q - 1], m = c.querySelector('.msg');
    c.querySelectorAll('.try .bub').forEach(x => x.setAttribute('aria-pressed', x === b));
    m.textContent = ok ? '맞았습니다. 복습한 것으로 옮겼습니다.' : '틀렸습니다. 다시 생각해 보세요.'; m.className = 'msg pill ' + (ok ? 'ok' : 'bad');
    if (ok) { review(c.dataset.k, { done: Date.now() }); c.querySelector('.reveal').hidden = false; }
  },
  reveal: b => { const r = b.closest('.wq').querySelector('.reveal'); r.hidden = !r.hidden; b.textContent = r.hidden ? '정답 보기' : '정답 가리기'; },
  done: b => {
    const k = b.closest('.wq').dataset.k;
    if (b.dataset.v === '0') { const [ex, q] = k.split('-'), l = lastOf(ex); if (l.ans[q - 1] === exam(ex).ans[q - 1]) return toast('최근 채점에서 맞힌 문항이라 복습한 것으로 둡니다.'); }
    review(k, { done: b.dataset.v === '1' ? Date.now() : 0 }); route(true);
  },
  onlystar: b => { S.star = !S.star; b.setAttribute('aria-pressed', S.star); S.n = 100; drawWords(); },
  more: () => { S.n += 200; drawWords(); },
  export: () => download('영어해설지-기록.json', { kind: 'eng-guide-record', at: Date.now(), attempts: attempts(), reviews: reviews(), stars: stars() }),
  wiperec: async () => { if (await ask('채점 기록, 오답 메모, 외울 단어를 모두 지울까요? 되돌릴 수 없습니다.', '모두 지우기', true)) { (store.mem ? store.keys() : Object.keys(store)).filter(k => k.startsWith(KEY)).forEach(k => store.removeItem(k)); route(); toast('기록을 지웠습니다.'); } },
  wipe: async () => { if (await ask('이 기기에 저장된 지문 자료를 지울까요? 채점 기록은 남습니다.', '자료 지우기', true)) { try { await idb('readwrite', s => s.delete('data')); } catch { return toast('자료를 지우지 못했습니다.'); } DATA = null; V.start(); } }
};
main.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) A[b.dataset.act](b); else if (!e.target.closest('a')) e.target.closest('.only-en li,.only-ko li')?.classList.toggle('open'); });
main.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('span[data-act]')) { e.preventDefault(); e.target.click(); } });
main.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'file' && t.files[0]) takeData(t.files[0]).finally(() => t.value = '');
  else if (t.id === 'recFile' && t.files[0]) takeRecord(t.files[0]);
  else if (t.dataset.f) { W[t.dataset.f] = t.value; route(true); }
  else if (t.id === 'wex') { S.ex = t.value; S.n = 100; drawWords(); }
});
main.addEventListener('input', e => {
  if (e.target.id === 'wq') { S.q = e.target.value; S.n = 100; drawWords(); }
  else if ('memo' in e.target.dataset) review(e.target.closest('.wq').dataset.k, { memo: e.target.value });
});
main.addEventListener('submit', async e => {
  e.preventDefault(); if (e.target.id !== 'quick') return;
  const r = Core.parseQuick($('#quickIn').value), id = main.dataset.ex;
  if (r.error || !r.ans.length) { $('#quickErr').innerHTML = `<p class="err" role="alert">${esc(r.error || '답을 적어 주세요.')}</p>`; return; }
  const d = draft(id); r.ans.forEach((n, i) => d[i] = n); save('draft:' + id, d); route(true); toast(`1번부터 ${r.ans.length}번까지 옮겼습니다.`);
});

(async () => {
  if (store.mem) toast('이 앱은 저장을 막고 있어서 닫으면 기록이 사라집니다.');
  if (window.EMBED) DATA = window.EMBED; // PC 전용 파일에는 지문이 들어 있다
  else try { DATA = await idb('readonly', s => s.get('data')); } catch { /* 저장소를 못 쓰는 브라우저: 매번 불러온다 */ }
  if (DATA && Core.checkData(DATA)) DATA = null;
  if (DATA || location.hash.startsWith('#/key/')) route(); else V.start();
  if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {});
})();
