// 채점과 오답 계산. 화면과 분리해 두어 Node에서도 검사할 수 있다.
(function (root) {
  const TYPES = { 18: '목적', 19: '심경 변화', 20: '주장', 21: '함축 의미', 22: '요지', 23: '주제', 24: '제목', 25: '도표', 26: '내용 일치', 27: '안내문', 28: '안내문', 29: '어법', 30: '어휘', 31: '빈칸', 32: '빈칸', 33: '빈칸', 34: '빈칸', 35: '무관한 문장', 36: '글의 순서', 37: '글의 순서', 38: '문장 삽입', 39: '문장 삽입', 40: '요약문', 41: '장문 제목', 42: '장문 어휘', 43: '장문 순서', 44: '장문 지칭', 45: '장문 내용' };
  const typeOf = q => q <= 17 ? '듣기' : TYPES[q];
  const pointOf = (key, q) => key.three.includes(q) ? 3 : 2;
  const passageOf = q => q <= 17 || q === 27 || q === 28 ? null : q >= 43 ? 43 : q >= 41 ? 41 : q;
  const gradeOf = s => s >= 90 ? 1 : s >= 80 ? 2 : s >= 70 ? 3 : s >= 60 ? 4 : s >= 50 ? 5 : s >= 40 ? 6 : s >= 30 ? 7 : s >= 20 ? 8 : 9;

  // ans: 길이 45, 값 0(미표기)~5
  function grade(key, ans) {
    const r = { score: 0, right: 0, listen: 0, read: 0, listenMax: 0, readMax: 0, blank: 0, rows: [] };
    for (let q = 1; q <= 45; q++) {
      const mine = ans[q - 1] || 0, correct = key.ans[q - 1], point = pointOf(key, q), ok = mine === correct;
      const part = q <= 17 ? 'listen' : 'read';
      r[part + 'Max'] += point;
      if (ok) { r.score += point; r.right++; r[part] += point; }
      if (!mine) r.blank++;
      r.rows.push({ q, mine, correct, point, ok, type: typeOf(q) });
    }
    r.grade = gradeOf(r.score);
    return r;
  }

  // 시험별 모든 채점 기록에서 틀린 문항을 모은다.
  // 가장 최근 기록에서 맞았거나, 마지막으로 틀린 뒤 복습을 끝냈으면 done.
  function wrongList(exams, attempts, reviews) {
    const out = [];
    for (const ex of exams) {
      const list = attempts.filter(a => a.ex === ex.id).sort((a, b) => a.at - b.at);
      if (!list.length) continue;
      for (let q = 1; q <= 45; q++) {
        const correct = ex.ans[q - 1];
        const wrong = list.filter(a => (a.ans[q - 1] || 0) !== correct);
        if (!wrong.length) continue;
        const last = wrong[wrong.length - 1], rev = reviews[ex.id + '-' + q] || {};
        const rightNow = list[list.length - 1] !== last;
        out.push({ ex: ex.id, q, correct, mine: last.ans[q - 1] || 0, count: wrong.length, at: last.at, point: pointOf(ex, q), type: typeOf(q), memo: rev.memo || '', done: rightNow || (rev.done || 0) > last.at });
      }
    }
    return out;
  }

  // "51132 23" 같은 빠른 입력. 0은 미표기.
  function parseQuick(text) {
    const d = (text.replace(/[①-⑤]/g, c => '①②③④⑤'.indexOf(c) + 1).match(/[0-9]/g) || []).map(Number);
    if (d.some(n => n > 5)) return { error: '1부터 5까지의 숫자만 쓸 수 있습니다. 비워 둘 문항은 0으로 적으세요.' };
    if (d.length > 45) return { error: `답이 ${d.length}개입니다. 45개까지만 적을 수 있습니다.` };
    return { ans: d };
  }

  function checkData(d) {
    if (!d || d.kind !== 'eng-guide' || !Array.isArray(d.exams) || !d.exams.length) return '영어 지문 자료 파일이 아닙니다. ‘영어지문자료.json’을 골라 주세요.';
    for (const e of d.exams) if (!/^\d{6}$/.test(e.id) || !Array.isArray(e.ans) || e.ans.length !== 45 || !Array.isArray(e.three) || !Array.isArray(e.p)) return '자료 파일이 손상되었습니다. 파일을 다시 복사해 주세요.';
    return '';
  }

  // 기록 파일을 검사해 쓸 수 있는 부분만 돌려준다.
  function checkRecord(r) {
    if (!r || r.kind !== 'eng-guide-record' || !Array.isArray(r.attempts)) return null;
    const okAns = a => Array.isArray(a) && a.length === 45 && a.every(n => Number.isInteger(n) && n >= 0 && n <= 5);
    const attempts = r.attempts.filter(a => a && /^\d{6}$/.test(a.ex) && Number.isFinite(a.at) && okAns(a.ans)).map(a => ({ id: String(a.id), ex: a.ex, at: a.at, ans: a.ans }));
    const reviews = {};
    for (const [k, v] of Object.entries(r.reviews || {})) if (/^\d{6}-\d{1,2}$/.test(k) && v) reviews[k] = { done: Number(v.done) || 0, memo: String(v.memo || '').slice(0, 500) };
    const stars = (Array.isArray(r.stars) ? r.stars : []).filter(s => typeof s === 'string');
    return { attempts, reviews, stars };
  }

  // 채점 링크에 담긴 정답표. 시험마다 51글자: 시험 6자리 + 답 45개(2점은 1~5, 3점은 a~e).
  function readKey(code) {
    if (!code || code.length % 51 || !/^(\d{6}[1-5a-e]{45})+$/.test(code)) return null;
    const exams = code.match(/.{51}/g).map(s => {
      const c = [...s.slice(6)], three = c.flatMap((x, i) => x > '9' ? [i + 1] : []);
      return { id: s.slice(0, 6), ans: c.map(x => x > '9' ? x.charCodeAt(0) - 96 : +x), three, p: [] };
    });
    if (exams.some(e => e.three.length !== 10)) return null;
    return { kind: 'eng-guide', ver: 1, made: '', keyOnly: true, exams };
  }
  const makeKey = exams => exams.map(e => e.id + e.ans.map((n, i) => e.three.includes(i + 1) ? 'abcde'[n - 1] : n).join('')).join('');

  const api = { readKey, makeKey, grade, wrongList, parseQuick, typeOf, passageOf, gradeOf, checkData, checkRecord };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
