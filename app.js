/* ==========================================================================
   피클 합동 비서실 — app.js  v2 (warm isometric office + realtime DB)
   - 실시간 모드: Firebase Realtime Database REST (GET/PUT/DELETE) + 폴링
   - 데모 모드: localStorage
   ※ 공개 저장소·공개 DB입니다. 실명·계좌·전화번호·금액 같은 개인정보는 넣지 않습니다.
   ========================================================================== */
(() => {
  'use strict';

  /* ---------------- constants ---------------- */
  const LS_STATE = 'pickle-office/state/v2';
  const LS_DB = 'pickle-office/db';
  const LS_THEME = 'pickle-office/theme';
  const LS_AUTOREPLY = 'pickle-office/autoreply';

  const DEFAULT_DB_URL = 'https://pickle-office-ae2f7-default-rtdb.firebaseio.com';
  const DB_PATH = '/office';
  const POLL_VISIBLE = 2500;
  const POLL_HIDDEN = 15000;
  const MAX_MESSAGES = 240;

  const ROOMS = {
    command:  { label: '지휘실',       icon: '👑', anchor: [67.857, 41.855] },
    research: { label: '뽀리 리서치',  icon: '🤖', anchor: [51.25, 38.105] },
    meet:     { label: '대회의실',     icon: '🗣️', anchor: [34.821, 49.234] },
    lounge:   { label: '라운지',       icon: '☕', anchor: [33.929, 68.952] },
  };

  const STATUSES = {
    working: { label: '작업 중', icon: '🖥️' },
    waiting: { label: '대기',    icon: '⏳' },
    meeting: { label: '회의 중', icon: '🗣️' },
    rest:    { label: '휴식',    icon: '☕' },
  };

  const AGENTS = {
    bori:   { name: '보리', av: '보', role: '메인 비서 · 지휘실', home: 'command' },
    popori: { name: '뽀리', av: '뽀', role: '보조 비서 · 리서치', home: 'research' },
  };

  const TASK_STATUS = {
    waiting: { label: '대기' },
    working: { label: '진행 중' },
    done:    { label: '완료' },
  };

  const PART_STATUS = {
    working: { label: '진행 중' },
    waiting: { label: '대기' },
    done:    { label: '완료' },
    rest:    { label: '휴식' },
  };

  /* 오피스 맵 배지 위치 (%) — 3D 씬 좌표에서 계산된 값 */
  /* 좁은 화면에서 쓸 짧은 이름 */
  const SHORT_NAME = {
    returnmarket: '반품', trial: '체험', quiz: '퀴즈', schedule: '일정', research: '리서치',
  };

  const BADGE_ANCHOR = {
    command:      [60.0, 51.5],
    research:     [45.0, 47.419],
    returnmarket: [71.071, 56.613],
    trial:        [79.286, 64.839],
    quiz:         [62.143, 62.661],
    schedule:     [70.357, 70.887],
    meet:         [23.929, 56.613],
    lounge:       [38.036, 76.815],
  };

  const REPLY_POOL = {
    bori: [
      '네, 확인했어요. 바로 처리할게요!',
      '업무 보드에 올려 두고 진행 상황 알려드릴게요.',
      '하던 것 마무리하고 바로 착수할게요.',
      '확인했습니다. 결과 나오면 이 방에 바로 보고드릴게요.',
    ],
    popori: [
      '맡겨 주세요! 찾아보고 정리해서 올릴게요.',
      '리서치 시작할게요. 후보 몇 개로 추려서 보고드릴게요.',
      '네, 확인했어요. 업무 보드에 등록해 둘게요.',
      '조사해서 한눈에 보이게 정리해 둘게요!',
    ],
  };

  /* ---------------- utils ---------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const uid = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const now = () => Date.now();

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtTime(ts) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  function fmtDay(ts) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    if (d.toDateString() === new Date().toDateString()) return '오늘';
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  /* ---------------- default data ---------------- */
  function defaultState() {
    const t = now();
    const min = 60000;
    return {
      v: 2,
      agents: {
        bori:   { room: 'command',  status: 'working', line: '5개 파트 돌아가는 중', updatedAt: t },
        popori: { room: 'research', status: 'working', line: '새 이벤트 찾는 중', updatedAt: t },
      },
      parts: [
        {
          id: 'returnmarket', icon: '🔥', name: '반품마켓', owner: 'bori',
          status: 'working', badge: '🔥 반품마켓',
          head: '4시간마다 자동 모니터링',
          note: '쿠팡 반품마켓에서 차익이 남는 매물만 골라 보고합니다.',
          reports: [
            { at: t - 3 * 60 * min, text: '최근 회차 점검 — 기준 넘는 매물 없음(조용히 종료)' },
            { at: t - 30 * min, text: '다음 점검은 4시간 뒤 자동으로 시작됩니다' },
          ],
          updatedAt: t,
        },
        {
          id: 'trial', icon: '🎁', name: '체험단', owner: 'bori',
          status: 'waiting', badge: '🎁 체험단',
          head: '신청 28건 · 결과 대기 6건',
          note: '포블로그 발표를 오전·저녁 두 번 확인합니다.',
          reports: [
            { at: t - 14 * 60 * min, text: '신청 28 = 미선정 22 + 결과 대기 6 · 참여중 0' },
            { at: t - 13 * 60 * min, text: '10:30 발표 재확인 예약 — 니트로 스포츠 포도당' },
            { at: t - 13 * 60 * min, text: '11-30 10:30 발표 확인 예약 — 시니그린 앰플 · 깡닭발' },
          ],
          updatedAt: t,
        },
        {
          id: 'quiz', icon: '🎯', name: '퀴즈·경품', owner: 'bori',
          status: 'waiting', badge: '🎯 퀴즈·경품',
          head: '공공기관 응모 10건 · 발표 대기',
          note: '발표일이 12-04와 12-07 두 갈래로 나뉘어 있습니다.',
          reports: [
            { at: t - 20 * 60 * min, text: '공공기관 퀴즈·설문 10건 대리 응모 완료' },
            { at: t - 20 * 60 * min, text: '12-04 발표: 부천시 · 신용회복위원회 · 한글박물관' },
            { at: t - 20 * 60 * min, text: '12-07 발표: 한국전력 · 건강보험공단' },
            { at: t - 19 * 60 * min, text: '직접 손이 필요한 1건 — 한국관광공사 손글씨 서명' },
          ],
          updatedAt: t,
        },
        {
          id: 'schedule', icon: '🏥', name: '일정·건보', owner: 'bori',
          status: 'waiting', badge: '🏥 일정·건보',
          head: '말일 자동이체 일정 확인',
          note: '출금일 전에 잔액과 수신 번호만 확인하면 됩니다.',
          reports: [
            { at: t - 26 * 60 * min, text: '자동이체 계좌를 본인 명의로 변경 완료(매월 말일)' },
            { at: t - 25 * 60 * min, text: '말일 출금분부터 새 계좌가 적용될 예정' },
            { at: t - 25 * 60 * min, text: '자동이체 알림 수신 번호가 예전 번호로 남아 있음' },
          ],
          updatedAt: t,
        },
        {
          id: 'research', icon: '🤖', name: '뽀리 리서치', owner: 'popori',
          status: 'working', badge: '🤖 뽀리 리서치',
          head: '새 이벤트·핫딜 탐색',
          note: '찾은 이벤트는 업무 보드에 바로 올립니다.',
          reports: [
            { at: t - 8 * 60 * min, text: '신규 공공기관 퀴즈·경품 이벤트 찾는 중' },
            { at: t - 7 * 60 * min, text: '로그인이 필요한 건은 목록만 정리해 두고 있어요' },
          ],
          updatedAt: t,
        },
      ],
      routines: [
        {
          id: 'r-brief', icon: '☀️', title: '아침 종합 브리핑', when: '매일 07:34', tone: 'morning',
          note: '지난밤 소식과 오늘 일정, 대기 중인 결과를 한 번에 정리합니다.', updatedAt: t,
        },
        {
          id: 'r-return', icon: '🔥', title: '쿠팡 반품마켓 디지털 특가', when: '4시간마다', tone: 'loop',
          note: '차익이 남는 매물만 골라 보고합니다.', updatedAt: t,
        },
        {
          id: 'r-trial-1128', icon: '🎁', title: '포블로그 체험단 발표 확인', when: '11-28 10:30', tone: 'event',
          note: '발표된 건은 조건과 마감일을 함께 알려드립니다.', updatedAt: t,
        },
        {
          id: 'r-trial-1130', icon: '🎁', title: '포블로그 체험단 발표 확인', when: '11-30 10:30', tone: 'event',
          note: '시니그린 앰플 · 깡닭발 발표 확인 예약.', updatedAt: t,
        },
      ],
      tasks: [
        {
          id: 'task-returnmarket', owner: 'bori', status: 'working', part: 'returnmarket',
          title: '쿠팡 반품마켓 디지털 특가 모니터링', due: '4시간마다',
          memo: '차익 기준 넘는 매물만 보고', updatedAt: t - 4,
        },
        {
          id: 'task-poblog', owner: 'bori', status: 'waiting', part: 'trial',
          title: '체험단 발표 확인', due: '11-28 10:30 / 11-30 10:30',
          memo: '결과 나오면 조건·마감까지 함께 보고', updatedAt: t - 3,
        },
        {
          id: 'task-quiz', owner: 'bori', status: 'waiting', part: 'quiz',
          title: '공공기관 퀴즈·경품 응모 결과 대기', due: '12-04 / 12-07',
          memo: '손글씨 서명 1건은 직접 필요', updatedAt: t - 2,
        },
        {
          id: 'task-health', owner: 'bori', status: 'waiting', part: 'schedule',
          title: '정기 일정 · 고정지출 점검', due: '11-30 말일',
          memo: '자동이체 계좌·잔액 확인', updatedAt: t - 1,
        },
        {
          id: 'task-newquiz', owner: 'popori', status: 'waiting', part: 'research',
          title: '신규 공공기관 퀴즈·경품 탐색', due: '계속',
          memo: '찾은 이벤트는 이 보드에 바로 올리기', updatedAt: t - 1,
        },
      ],
      messages: [
        { id: 'msg-open', from: 'system', text: '비서실이 문을 열었어요. 5개 파트가 실시간으로 이어집니다.', at: t - 5000 },
        { id: 'msg-b1', from: 'bori', text: '좋은 아침이에요! 반품마켓 모니터링 돌고 있고, 10시 30분 체험단 발표 확인도 예약해 뒀어요.', at: t - 3000 },
        { id: 'msg-p1', from: 'popori', text: '저는 새 공공기관 퀴즈·경품 찾아서 업무 보드에 올려둘게요!', at: t - 1800 },
      ],
      meta: { title: '피클 합동 비서실', updatedAt: t },
    };
  }

  /* ---------------- state ---------------- */
  let state = loadLocal() || defaultState();
  let autoReply = localStorage.getItem(LS_AUTOREPLY) === '1';
  let filter = 'all';

  const sync = { url: '', timer: null, inflight: 0, mode: 'demo', note: '' };
  let writeChain = Promise.resolve();

  function loadLocal() {
    try {
      const raw = localStorage.getItem(LS_STATE);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return null;
      if (!s.agents || !Array.isArray(s.tasks) || !Array.isArray(s.messages)) return null;
      const d = defaultState();
      if (!Array.isArray(s.parts) || !s.parts.length) s.parts = d.parts;
      if (!Array.isArray(s.routines) || !s.routines.length) s.routines = d.routines;
      for (const id of Object.keys(AGENTS)) if (!s.agents[id]) s.agents[id] = d.agents[id];
      return s;
    } catch { return null; }
  }
  function saveLocal() {
    try { localStorage.setItem(LS_STATE, JSON.stringify(state)); }
    catch { toast('저장 공간이 부족해요'); }
    const info = $('#storageInfo');
    if (!info) return;
    const modeText = sync.mode === 'live'
      ? ' · 실시간 DB와 동기화 중'
      : sync.url ? ' · DB 연결 확인 필요' : ' · 데모 모드(DB 미연결)';
    info.textContent = `이 기기에 저장됨 · 마지막 저장 ${fmtTime(now())}${modeText}`;
  }

  /* ---------------- Firebase REST ---------------- */
  function normalizeDbUrl(raw) {
    let u = String(raw || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    u = u.replace(/\/+$/, '').replace(/\/office(\.json)?$/i, '').replace(/\.json$/i, '');
    try {
      const parsed = new URL(u);
      if (!/^https?:$/.test(parsed.protocol)) return '';
      return parsed.origin;
    } catch { return ''; }
  }
  function fbUrl(path) { return `${sync.url}${DB_PATH}${path}.json`; }

  async function fbGet() {
    const res = await fetch(`${sync.url}${DB_PATH}.json`, { cache: 'no-store' });
    if (res.status === 401 || res.status === 403) throw new Error('권한 없음 · DB 규칙 확인');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }
  async function fbPut(path, value) {
    const res = await fetch(fbUrl(path), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
    if (!res.ok) throw new Error(`저장 실패 HTTP ${res.status}`);
    return true;
  }
  async function fbDelete(path) {
    const res = await fetch(fbUrl(path), { method: 'DELETE' });
    if (!res.ok) throw new Error(`삭제 실패 HTTP ${res.status}`);
    return true;
  }

  function toKeyed(arr) {
    const o = {};
    for (const item of arr) o[item.id] = item;
    return o;
  }
  async function pushAll() {
    await fbPut('', {
      meta: state.meta,
      agents: state.agents,
      parts: toKeyed(state.parts),
      routines: toKeyed(state.routines),
      tasks: toKeyed(state.tasks),
      messages: toKeyed(state.messages.slice(-MAX_MESSAGES)),
    });
  }

  function enqueue(fn) {
    if (!sync.url) return;
    writeChain = writeChain.then(async () => {
      sync.inflight++;
      try {
        await fn();
        setDbMode('live');
      } catch (err) {
        setDbMode('error', err.message || '동기화 오류');
      } finally {
        sync.inflight = Math.max(0, sync.inflight - 1);
      }
    });
  }

  async function pull() {
    if (!sync.url || sync.inflight > 0) return;
    try {
      const data = await fbGet();
      if (data === null || (data && Object.keys(data).length === 0)) {
        await pushAll();
        setDbMode('live');
        return;
      }
      if (mergeRemote(data)) { saveLocal(); renderAll(); }
      setDbMode('live');
    } catch (err) {
      setDbMode('error', err.message || '연결 오류');
    }
  }

  function mergeKeyed(list, remote, { pushNew = true } = {}) {
    if (!remote || typeof remote !== 'object') return false;
    let changed = false;
    for (const [id, item] of Object.entries(remote)) {
      if (!item || typeof item !== 'object') continue;
      const idx = list.findIndex((x) => x.id === id);
      if (idx < 0) {
        if (pushNew) { list.push(item); changed = true; }
      } else if ((item.updatedAt || 0) > (list[idx].updatedAt || 0)) {
        list[idx] = item; changed = true;
      }
    }
    return changed;
  }

  function mergeRemote(remote) {
    if (!remote || typeof remote !== 'object') return false;
    let changed = false;

    const ra = remote.agents;
    if (ra && typeof ra === 'object') {
      for (const id of Object.keys(AGENTS)) {
        const r = ra[id];
        if (!r || typeof r !== 'object') continue;
        const l = state.agents[id] || {};
        if ((r.updatedAt || 0) > (l.updatedAt || 0)) { state.agents[id] = { ...l, ...r }; changed = true; }
      }
    }

    if (mergeKeyed(state.parts, remote.parts)) changed = true;
    if (mergeKeyed(state.routines, remote.routines)) changed = true;

    const rt = remote.tasks;
    if (rt && typeof rt === 'object') {
      for (const [id, t] of Object.entries(rt)) {
        if (!t || typeof t !== 'object') {
          const before = state.tasks.length;
          state.tasks = state.tasks.filter((x) => x.id !== id);
          if (state.tasks.length !== before) changed = true;
          continue;
        }
        const idx = state.tasks.findIndex((x) => x.id === id);
        if (idx < 0) { state.tasks.push(t); changed = true; }
        else if ((t.updatedAt || 0) > (state.tasks[idx].updatedAt || 0)) { state.tasks[idx] = t; changed = true; }
      }
    }

    const rm = remote.messages;
    if (rm && typeof rm === 'object') {
      let added = 0;
      const have = new Set(state.messages.map((m) => m.id));
      for (const [id, m] of Object.entries(rm)) {
        if (!m || typeof m !== 'object' || have.has(id)) continue;
        state.messages.push(m); added++;
      }
      if (added) {
        state.messages.sort((a, b) => (a.at || 0) - (b.at || 0));
        if (state.messages.length > MAX_MESSAGES) state.messages = state.messages.slice(-MAX_MESSAGES);
        changed = true;
      }
    }

    if (remote.meta && typeof remote.meta === 'object'
        && (remote.meta.updatedAt || 0) > (state.meta?.updatedAt || 0)) {
      state.meta = { ...state.meta, ...remote.meta }; changed = true;
    }
    return changed;
  }

  function schedulePoll() {
    clearTimeout(sync.timer);
    const delay = sync.mode === 'error' ? 10000 : document.hidden ? POLL_HIDDEN : POLL_VISIBLE;
    sync.timer = setTimeout(async () => { await pull(); schedulePoll(); }, delay);
  }

  function setDbMode(mode, note = '') {
    sync.mode = mode;
    if (note) sync.note = note;

    const badge = $('#dbBadge');
    const txt = $('.badge-text', badge);
    const labels = {
      demo: '데모 모드', connecting: '연결 중…', live: '실시간 동기화 ON', error: 'DB 오류',
    };
    badge.dataset.state = mode;
    txt.textContent = labels[mode] || mode;
    badge.title = mode === 'demo'
      ? '실시간 DB가 연결되지 않아 이 기기에만 저장돼요 · 눌러서 설정'
      : mode === 'live'
        ? 'Firebase와 실시간 동기화 중 · 눌러서 설정'
        : (note || '눌러서 설정');

    const chip = $('#syncChip');
    const chipTxt = $('#syncChipText');
    if (chip && chipTxt) {
      chip.classList.toggle('is-demo', mode === 'demo' || mode === 'connecting');
      chip.classList.toggle('is-error', mode === 'error');
      chipTxt.textContent = mode === 'live'
        ? '실시간 동기화 ON'
        : mode === 'error' ? 'DB 연결 오류'
          : mode === 'demo' ? '데모 모드' : '연결 중…';
    }

    const line = $('#dbStatus');
    if (line) {
      line.className = 'status-line' + (mode === 'live' ? ' ok' : mode === 'error' ? ' err' : '');
      line.textContent = mode === 'live'
        ? '연결됨 · 채팅·파트·업무가 실시간으로 맞춰집니다'
        : mode === 'error' ? `연결 실패: ${note}`
          : mode === 'demo' ? '데모 모드 · 이 기기에만 저장됩니다' : '연결 확인 중…';
    }
  }

  async function connectDb(url, { silent = false } = {}) {
    const clean = normalizeDbUrl(url);
    if (!clean) {
      if (!silent) toast('주소 형식이 올바르지 않아요');
      return false;
    }
    sync.url = clean;
    localStorage.setItem(LS_DB, clean);
    setDbMode('connecting');
    saveLocal();

    await pull();
    schedulePoll();
    if (!silent) {
      if (sync.mode === 'live') toast('실시간 DB에 연결했어요');
      else toast('DB에 연결하지 못했어요 · 주소와 규칙을 확인해 주세요');
    }
    saveLocal();
    return sync.mode === 'live';
  }

  function disconnectDb() {
    sync.url = '';
    localStorage.removeItem(LS_DB);
    clearTimeout(sync.timer);
    setDbMode('demo');
    saveLocal();
    toast('실시간 DB 연결을 해제했어요 (데모 모드)');
  }

  /* ---------------- persistence wrappers ---------------- */
  function commitAgent(id) {
    state.agents[id].updatedAt = now();
    saveLocal(); renderScene();
    enqueue(() => fbPut(`/agents/${id}`, state.agents[id]));
  }
  function commitPart(part) {
    part.updatedAt = now();
    saveLocal(); renderScene(); renderParts();
    enqueue(() => fbPut(`/parts/${part.id}`, part));
  }
  function commitMessage(msg) {
    saveLocal(); renderChat();
    enqueue(() => fbPut(`/messages/${msg.id}`, msg));
  }
  function commitTask(task) {
    task.updatedAt = now();
    saveLocal(); renderBoard();
    enqueue(() => fbPut(`/tasks/${task.id}`, task));
  }
  function deleteTask(id) {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    saveLocal();
    enqueue(() => fbDelete(`/tasks/${id}`));
    renderBoard();
  }

  /* ---------------- rendering: characters ---------------- */
  function charSVG(kind) {
    const isB = kind === 'bori';
    const gid = `grad-${kind}`;
    const c1 = isB ? '#FFE3A8' : '#B6F3E6';
    const c2 = isB ? '#F3B45E' : '#45CBAA';
    const c3 = isB ? '#D08429' : '#1EA184';
    const belly = isB
      ? `<circle cx="60" cy="92" r="15" fill="#FFF6E4" opacity=".95"/>
         <text x="60" y="99" text-anchor="middle" font-size="20" font-weight="800" fill="#B96C22"
               font-family="Pretendard, 'Apple SD Gothic Neo', sans-serif">ㅂ</text>`
      : `<circle cx="60" cy="92" r="15" fill="#F3FFFB" opacity=".92"/>
         <path d="M60 84.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="#25B394"/>`;

    const head = isB
      ? `<path d="M60 32c-1-9 3-15 11-18 1 9-3 15-11 18z" fill="#8FC271"/>
         <path d="M60 32c1-8-3-13-10-16 0 8 3 13 10 16z" fill="#6FA455"/>`
      : `<path d="M26 63a34 34 0 0 1 68 0" fill="none" stroke="#B7A6FF" stroke-width="6.5" stroke-linecap="round"/>
         <rect x="19" y="56" width="12" height="20" rx="6" fill="#B7A6FF"/>
         <rect x="89" y="56" width="12" height="20" rx="6" fill="#B7A6FF"/>
         <path d="M60 30l2 4.4 4.8.5-3.6 3.2.9 4.7-4.1-2.4-4.1 2.4.9-4.7-3.6-3.2 4.8-.5z" fill="#FFE08A"/>`;

    return `<svg class="ch" viewBox="0 0 120 124" aria-hidden="true">
      <defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="55%" stop-color="${c2}"/>
          <stop offset="100%" stop-color="${c3}"/>
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="113" rx="24" ry="4.6" fill="#7A4A1E" opacity=".16"/>
      <path d="M60 30c21 0 36 15 36 37v13c0 17-15 29-36 29S24 97 24 80V67c0-22 15-37 36-37z"
            fill="url(#${gid})"/>
      <ellipse cx="43" cy="53" rx="9" ry="6" fill="#fff" opacity=".3"/>
      ${head}
      ${belly}
      <ellipse class="eye" cx="49" cy="65" rx="4.4" ry="5.4" fill="#3B2A18"/>
      <ellipse class="eye" cx="71" cy="65" rx="4.4" ry="5.4" fill="#3B2A18"/>
      <ellipse cx="37" cy="74" rx="6" ry="3.4" fill="#FF9F93" opacity=".55"/>
      <ellipse cx="83" cy="74" rx="6" ry="3.4" fill="#FF9F93" opacity=".55"/>
      <path d="M55 76q5 5 10 0" fill="none" stroke="#3B2A18" stroke-width="2.6" stroke-linecap="round"/>
    </svg>`;
  }

  /* ---------------- rendering: scene ---------------- */
  function renderScene() {
    const layer = $('#isoLayer');
    if (!layer) return;
    layer.innerHTML = '';

    // 파트 배지
    for (const part of state.parts) {
      const a = BADGE_ANCHOR[part.id] || [50, 50];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'part-badge';
      btn.style.setProperty('--x', `${a[0]}%`);
      btn.style.setProperty('--y', `${a[1]}%`);
      btn.dataset.part = part.id;
      btn.dataset.status = part.status || 'waiting';
      btn.setAttribute('aria-label', `${part.name} 파트 · ${(PART_STATUS[part.status] || PART_STATUS.waiting).label}`);
      const short = part.short || SHORT_NAME[part.id] || part.name;
      btn.innerHTML = `<span class="pb-ico">${escapeHtml(part.icon || '•')}</span>`
        + `<span class="pb-name">${escapeHtml(part.name)}</span>`
        + `<span class="pb-short">${escapeHtml(short)}</span><i class="pb-dot"></i>`;
      btn.addEventListener('click', (e) => { e.stopPropagation(); openPartSheet(part.id); });
      layer.appendChild(btn);
    }
    // 방 배지
    for (const [rid, room] of Object.entries(ROOMS)) {
      if (rid === 'research') continue; // 뽀리 리서치 파트 배지가 그 자리를 씀
      const a = BADGE_ANCHOR[rid];
      if (!a) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'part-badge room-badge';
      btn.style.setProperty('--x', `${a[0]}%`);
      btn.style.setProperty('--y', `${a[1]}%`);
      btn.dataset.room = '';
      btn.setAttribute('aria-label', `${room.label} — 눌러서 자리 보기`);
      btn.innerHTML = `<span class="pb-ico">${room.icon}</span><span class="pb-name">${room.label}</span>`;
      btn.addEventListener('click', (e) => { e.stopPropagation(); openRoomSheet(rid); });
      layer.appendChild(btn);
    }

    // 캐릭터
    const byRoom = {};
    for (const id of Object.keys(AGENTS)) {
      const room = (state.agents[id] || {}).room || AGENTS[id].home;
      (byRoom[room] = byRoom[room] || []).push(id);
    }
    for (const [room, ids] of Object.entries(byRoom)) {
      const base = (ROOMS[room] || ROOMS.command).anchor;
      ids.forEach((id, i) => {
        const spread = (i - (ids.length - 1) / 2) * 7.5;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'iso-agent';
        el.dataset.agent = id;
        el.style.setProperty('--x', `${base[0] + spread}%`);
        el.style.setProperty('--y', `${base[1]}%`);
        const s = state.agents[id] || {};
        const st = STATUSES[s.status] || STATUSES.waiting;
        el.setAttribute('aria-label', `${AGENTS[id].name} · ${st.label} · ${s.line || ''}`);
        el.title = `${AGENTS[id].name} · ${st.label}${s.line ? ' · ' + s.line : ''}`;
        el.innerHTML = `${charSVG(id)}<span class="nametag">${AGENTS[id].name}</span>`;
        el.addEventListener('click', (e) => { e.stopPropagation(); openAgentSheet(id); });
        layer.appendChild(el);
      });
    }

    const cnt = $('#partCount');
    if (cnt) cnt.textContent = String(state.parts.filter((p) => p.status !== 'done').length);
    const title = $('#heroTitle');
    if (title) {
      const busy = state.parts.filter((p) => p.status === 'working').length;
      title.textContent = busy
        ? `${busy}개 파트가 지금 움직이고 있어요`
        : '5개 파트가 다음 일을 기다리고 있어요';
    }
  }

  /* ---------------- rendering: routines ---------------- */
  function renderRoutines() {
    const list = $('#routineList');
    if (!list) return;
    list.innerHTML = '';
    state.routines.forEach((r) => {
      const li = document.createElement('li');
      li.className = 'routine';
      li.dataset.tone = r.tone || 'morning';
      li.innerHTML = `
        <span class="rt-ico">${escapeHtml(r.icon || '•')}</span>
        <div class="rt-body">
          <div class="rt-title">${escapeHtml(r.title)}</div>
          <div class="rt-line"><span class="rt-when">${escapeHtml(r.when || '')}</span></div>
          ${r.note ? `<p class="rt-note">${escapeHtml(r.note)}</p>` : ''}
        </div>
        <span class="rt-state">가동</span>`;
      list.appendChild(li);
    });
  }

  /* ---------------- rendering: chat ---------------- */
  function fmtText(t) {
    return escapeHtml(t)
      .replace(/@(보리|뽀리|전체)/g, '<span class="men">@$1</span>')
      .replace(/\n/g, '<br>');
  }

  function renderChat() {
    const box = $('#messages');
    if (!box) return;
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
    box.innerHTML = '';
    for (const m of state.messages.slice(-MAX_MESSAGES)) {
      const div = document.createElement('div');
      div.className = 'msg';
      div.dataset.from = m.from;
      if (m.from === 'system') {
        div.innerHTML = `<div class="msg-text">${fmtText(m.text)}</div>`;
      } else {
        const isUser = m.from === 'user';
        const a = AGENTS[m.from];
        const name = isUser ? '대표님' : (a ? a.name : m.from);
        const av = isUser ? '대' : (a ? a.av : '·');
        div.innerHTML = `
          <div class="msg-av" aria-hidden="true">${av}</div>
          <div class="msg-body">
            <div class="msg-meta">
              <span>${name}</span>
              ${m.demo ? '<span class="msg-tag">데모 자동응답</span>' : ''}
              <span>${fmtTime(m.at)}</span>
            </div>
            <div class="msg-text">${fmtText(m.text)}</div>
          </div>`;
      }
      box.appendChild(div);
    }
    if (stick) box.scrollTop = box.scrollHeight;
    const cnt = $('#chatCount');
    if (cnt) cnt.textContent = String(state.messages.filter((m) => m.from !== 'system').length);
  }

  function addMessage({ from, text, demo = false, at = now() }) {
    const msg = { id: uid('m'), from, text, at };
    if (demo) msg.demo = true;
    state.messages.push(msg);
    if (state.messages.length > MAX_MESSAGES) state.messages = state.messages.slice(-MAX_MESSAGES);
    commitMessage(msg);
    return msg;
  }

  /* ---------------- rendering: board ---------------- */
  function taskMatches(t) {
    if (filter === 'all') return true;
    if (filter === 'bori' || filter === 'popori') return t.owner === filter;
    return t.status === filter;
  }

  function renderBoard() {
    const list = $('#taskList');
    if (!list) return;
    const tasks = state.tasks.filter(taskMatches);
    list.innerHTML = '';
    if (!tasks.length) {
      list.innerHTML = '<div class="task-empty">표시할 업무가 없어요.<br>＋ 업무 추가로 새 일을 등록해 보세요.</div>';
    }
    const order = { working: 0, waiting: 1, done: 2 };
    tasks.slice().sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || (a.updatedAt || 0) - (b.updatedAt || 0))
      .forEach((t) => {
        const a = AGENTS[t.owner] || AGENTS.bori;
        const st = TASK_STATUS[t.status] || TASK_STATUS.waiting;
        const part = state.parts.find((p) => p.id === t.part);
        const el = document.createElement('article');
        el.className = 'task' + (t.status === 'done' ? ' is-done' : '');
        el.innerHTML = `
          <div class="task-top">
            <span class="pill owner-${t.owner}">${a.name}</span>
            <button type="button" class="pill st-${t.status}" data-act="cycle" title="눌러서 상태 변경">${st.label}</button>
            ${part ? `<span class="pill part-chip">${escapeHtml(part.icon)} ${escapeHtml(part.name)}</span>` : ''}
            ${t.due ? `<span class="task-due">⏱ ${escapeHtml(t.due)}</span>` : '<span class="task-due"></span>'}
            <button type="button" class="task-del" data-act="del" aria-label="업무 삭제">✕</button>
          </div>
          <h4 class="task-title">${escapeHtml(t.title)}</h4>
          ${t.memo ? `<p class="task-memo">${escapeHtml(t.memo)}</p>` : ''}`;
        el.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-act]');
          if (!btn) return;
          if (btn.dataset.act === 'cycle') {
            const next = { waiting: 'working', working: 'done', done: 'waiting' };
            t.status = next[t.status] || 'waiting';
            commitTask(t);
            toast(`「${t.title}」 → ${TASK_STATUS[t.status].label}`);
          }
          if (btn.dataset.act === 'del') { deleteTask(t.id); toast('업무에서 지웠어요'); }
        });
        list.appendChild(el);
      });

    const counts = {
      working: state.tasks.filter((t) => t.status === 'working').length,
      waiting: state.tasks.filter((t) => t.status === 'waiting').length,
      done: state.tasks.filter((t) => t.status === 'done').length,
    };
    const stats = $('#boardStats');
    if (stats) stats.innerHTML = `진행 중 <b>${counts.working}</b> · 대기 <b>${counts.waiting}</b> · 완료 <b>${counts.done}</b>`;
    const bc = $('#boardCount');
    if (bc) bc.textContent = String(state.tasks.filter((t) => t.status !== 'done').length);
  }

  /* ---------------- rendering: parts tab ---------------- */
  function renderParts() {
    const box = $('#partsList');
    if (!box) return;
    box.innerHTML = '';
    for (const p of state.parts) {
      const st = PART_STATUS[p.status] || PART_STATUS.waiting;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'part-row';
      btn.dataset.status = p.status || 'waiting';
      btn.innerHTML = `
        <span class="pr-ico">${escapeHtml(p.icon || '•')}</span>
        <span>
          <span class="pr-name">${escapeHtml(p.name)}</span>
          <span class="pr-head">${escapeHtml(p.head || '')}</span>
        </span>
        <span class="pr-state">${st.label}</span>`;
      btn.addEventListener('click', () => openPartSheet(p.id));
      box.appendChild(btn);
    }
    const sel = $('#tfPart');
    if (sel) {
      const cur = sel.value;
      sel.innerHTML = '<option value="">— 없음</option>' +
        state.parts.map((p) => `<option value="${p.id}">${escapeHtml(p.icon)} ${escapeHtml(p.name)}</option>`).join('');
      sel.value = cur;
    }
  }

  function renderAll() { renderScene(); renderRoutines(); renderChat(); renderBoard(); renderParts(); }

  /* ---------------- interactions: chat ---------------- */
  function setupComposer() {
    const input = $('#input');
    const send = $('#sendBtn');
    const autoGrow = () => {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 112) + 'px';
    };
    input.addEventListener('input', autoGrow);

    function submit() {
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      autoGrow();
      handleUserMessage(text);
    }
    send.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    });

    $('#mentionRow').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-mention]');
      if (!chip) return;
      const mention = chip.dataset.mention;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? input.value.length;
      const before = input.value.slice(0, start);
      const after = input.value.slice(end);
      const glue = before && !/\s$/.test(before) ? ' ' : '';
      input.value = `${before}${glue}${mention} ${after}`;
      input.focus();
      const pos = input.value.length - after.length;
      input.setSelectionRange(pos, pos);
      autoGrow();
    });
  }

  function handleUserMessage(text) {
    addMessage({ from: 'user', text });
    if (!autoReply) return;

    const targets = [];
    if (/@보리|@전체/.test(text) || !/@뽀리/.test(text)) targets.push('bori');
    if (/@뽀리|@전체/.test(text)) targets.push('popori');

    targets.forEach((id, i) => {
      setTimeout(() => {
        const pool = REPLY_POOL[id];
        addMessage({ from: id, text: pool[Math.floor(Math.random() * pool.length)], demo: true });
      }, 700 + i * 800 + Math.random() * 500);
    });
  }

  /* ---------------- sheets ---------------- */
  function openSheet(html) {
    const wrap = $('#sheetWrap');
    $('#sheetBody').innerHTML = html;
    wrap.classList.add('is-open');
    wrap.hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    const wrap = $('#sheetWrap');
    wrap.classList.remove('is-open');
    wrap.hidden = true;
    document.body.style.overflow = '';
  }

  function openAgentSheet(id) {
    const a = AGENTS[id];
    const s = state.agents[id];
    const st = STATUSES[s.status] || STATUSES.waiting;
    const room = ROOMS[s.room] || ROOMS.command;
    openSheet(`
      <h3>${charSVG(id).replace('<svg class="ch"', '<svg class="ch sheet-ch"')}${a.name}
        <span class="sub" style="margin:0">${a.role}</span></h3>
      <p class="sub">지금 <b>${st.icon} ${st.label}</b> · ${room.icon} ${room.label}</p>

      <div class="sheet-group">
        <span>상태 바꾸기</span>
        <div class="opts" data-group="status">
          ${Object.entries(STATUSES).map(([k, v]) => `
            <button type="button" class="opt ${s.status === k ? 'is-on' : ''} ${id === 'popori' ? 'mint' : ''}"
              data-status="${k}">${v.icon} ${v.label}</button>`).join('')}
        </div>
      </div>

      <div class="sheet-group">
        <span>자리 옮기기</span>
        <div class="opts" data-group="room">
          ${Object.entries(ROOMS).map(([k, v]) => `
            <button type="button" class="opt ${s.room === k ? 'is-on' : ''} ${id === 'popori' ? 'mint' : ''}"
              data-room="${k}">${v.icon} ${v.label}</button>`).join('')}
        </div>
      </div>

      <div class="sheet-group">
        <span>말풍선 한 줄</span>
        <div class="row" style="margin-top:0">
          <input id="sheetLine" type="text" maxlength="60" value="${escapeHtml(s.line || '')}"
            style="flex:1;min-width:0;font:inherit;font-size:12.5px;padding:8px 10px;border-radius:11px;border:1px solid var(--line-2);background:var(--panel-2);color:var(--text)"
            placeholder="지금 무슨 일을 하고 있나요?" />
          <button type="button" class="btn primary sm" id="sheetLineSave">저장</button>
        </div>
      </div>
    `);

    const body = $('#sheetBody');
    body.querySelector('[data-group="status"]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-status]');
      if (!b) return;
      applyStatus(id, b.dataset.status);
      closeSheet();
    });
    body.querySelector('[data-group="room"]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-room]');
      if (!b) return;
      state.agents[id].room = b.dataset.room;
      commitAgent(id);
      toast(`${a.name} → ${ROOMS[b.dataset.room].label}`);
      closeSheet();
    });
    $('#sheetLineSave').addEventListener('click', () => {
      const v = $('#sheetLine').value.trim();
      state.agents[id].line = v || '쉬는 중이에요';
      commitAgent(id);
      toast('말풍선을 바꿨어요');
      closeSheet();
    });
  }

  function applyStatus(id, status) {
    const s = state.agents[id];
    s.status = status;
    if (status === 'working') s.room = AGENTS[id].home;
    else if (status === 'meeting') s.room = 'meet';
    else if (status === 'rest') s.room = 'lounge';
    commitAgent(id);
    toast(`${AGENTS[id].name} · ${STATUSES[status].label}`);
  }

  function openRoomSheet(roomId) {
    const room = ROOMS[roomId];
    const inside = Object.keys(AGENTS).filter((id) => (state.agents[id].room || AGENTS[id].home) === roomId);
    openSheet(`
      <h3><span class="sheet-ico">${room.icon}</span>${room.label}</h3>
      <p class="sub">${inside.length ? inside.map((i) => AGENTS[i].name).join(', ') + ' 님이 있어요' : '지금은 비어 있어요'}</p>
      <div class="sheet-group">
        <span>이 방으로 부르기</span>
        <div class="opts">
          ${Object.keys(AGENTS).map((id) => {
            const here = (state.agents[id].room || AGENTS[id].home) === roomId;
            return `<button type="button" class="opt ${here ? 'is-on' : ''} ${id === 'popori' && here ? 'mint' : ''}"
              data-call="${id}" ${here ? 'disabled' : ''}>${here ? '✓ ' : ''}${AGENTS[id].name}</button>`;
          }).join('')}
        </div>
      </div>
      ${inside.length ? `<div class="sheet-group"><span>상태</span><div class="opts">
        ${inside.map((id) => Object.entries(STATUSES).map(([k, v]) =>
          `<button type="button" class="opt ${state.agents[id].status === k ? 'is-on' : ''}" data-set="${id}:${k}">${AGENTS[id].name} ${v.icon} ${v.label}</button>`
        ).join('')).join('')}
      </div></div>` : ''}
    `);
    $('#sheetBody').addEventListener('click', (e) => {
      const call = e.target.closest('[data-call]');
      if (call) {
        const id = call.dataset.call;
        state.agents[id].room = roomId;
        commitAgent(id);
        toast(`${AGENTS[id].name} 님을 ${room.label}로 불렀어요`);
        closeSheet();
        return;
      }
      const set = e.target.closest('[data-set]');
      if (set) {
        const [id, k] = set.dataset.set.split(':');
        applyStatus(id, k);
        closeSheet();
      }
    });
  }

  function openPartSheet(partId) {
    const p = state.parts.find((x) => x.id === partId);
    if (!p) return;
    const st = PART_STATUS[p.status] || PART_STATUS.waiting;
    const owner = AGENTS[p.owner] || AGENTS.bori;
    const linked = state.tasks.filter((t) => t.part === p.id);
    const reports = (p.reports || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0));

    openSheet(`
      <h3><span class="sheet-ico">${escapeHtml(p.icon || '•')}</span>${escapeHtml(p.name)}
        <span class="sub" style="margin:0">· ${owner.name} 담당</span></h3>
      <p class="sub">${st.label} · ${escapeHtml(p.head || '')}</p>
      ${p.note ? `<p class="sheet-note">${escapeHtml(p.note)}</p>` : ''}

      <div class="sheet-group">
        <span>최근 보고</span>
        <ul class="report-list">
          ${reports.length ? reports.map((r) => `
            <li class="report"><time>${fmtDay(r.at)} ${fmtTime(r.at)}</time><p>${escapeHtml(r.text)}</p></li>`).join('')
            : '<li class="report"><p>아직 쌓인 보고가 없어요.</p></li>'}
        </ul>
      </div>

      <div class="sheet-group">
        <span>연결된 업무 ${linked.length}건</span>
        ${linked.length ? linked.map((t) => `
          <div class="part-task">
            <span>${escapeHtml(t.title)}</span>
            <span class="pt-state">${(TASK_STATUS[t.status] || TASK_STATUS.waiting).label}</span>
          </div>`).join('') : '<p class="muted">연결된 업무가 없어요.</p>'}
      </div>

      <div class="sheet-group">
        <span>파트 상태</span>
        <div class="opts" id="partStatusOpts">
          ${Object.entries(PART_STATUS).map(([k, v]) => `
            <button type="button" class="opt ${p.status === k ? 'is-on' : ''}" data-pstatus="${k}">${v.label}</button>`).join('')}
        </div>
      </div>
      <p class="sheet-note">채팅에서 @${owner.name} 로 지시하면 이 파트가 바로 움직입니다.</p>
    `);

    $('#partStatusOpts').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pstatus]');
      if (!b) return;
      p.status = b.dataset.pstatus;
      commitPart(p);
      toast(`「${p.name}」 → ${PART_STATUS[p.status].label}`);
      closeSheet();
    });
  }

  /* ---------------- toast ---------------- */
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
  }

  /* ---------------- theme & clock ---------------- */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(LS_THEME, theme);
    const btn = $('#themeBtn');
    if (btn) btn.textContent = theme === 'dark' ? '🌙' : '☀️';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#1A130E' : '#FBF3E7');
  }
  function tickClock() {
    const el = $('#clock');
    if (el) el.textContent = fmtTime(now());
  }

  /* ---------------- board form ---------------- */
  function setupBoard() {
    const form = $('#taskForm');
    $('#addTaskBtn').addEventListener('click', () => {
      const open = form.classList.toggle('is-open');
      if (open) $('#tfTitle').focus();
    });
    $('#tfCancel').addEventListener('click', () => { form.classList.remove('is-open'); form.reset(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('#tfTitle').value.trim();
      if (!title) return;
      const task = {
        id: uid('t'),
        title,
        owner: $('#tfOwner').value,
        status: $('#tfStatus').value,
        part: $('#tfPart').value,
        due: $('#tfDue').value.trim(),
        memo: $('#tfMemo').value.trim(),
        updatedAt: now(),
      };
      state.tasks.push(task);
      form.reset();
      form.classList.remove('is-open');
      commitTask(task);
      toast('업무를 추가했어요');
    });

    $('#boardFilter').addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      filter = b.dataset.filter;
      $$('#boardFilter .fchip').forEach((c) => c.classList.toggle('is-active', c === b));
      renderBoard();
    });
  }

  /* ---------------- settings ---------------- */
  function setupSettings() {
    const dlg = $('#settingsDialog');
    const open = () => {
      $('#dbInput').value = sync.url || localStorage.getItem(LS_DB) || DEFAULT_DB_URL;
      $('#autoReply').checked = autoReply;
      setDbMode(sync.mode, sync.note);
      saveLocal();
      dlg.showModal();
    };
    $('#settingsBtn').addEventListener('click', open);
    $('#dbBadge').addEventListener('click', open);
    $('#dialogClose').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

    $('#dbSave').addEventListener('click', () => { connectDb($('#dbInput').value); });
    $('#dbClear').addEventListener('click', () => { disconnectDb(); $('#dbInput').value = ''; });

    $('#autoReply').addEventListener('change', (e) => {
      autoReply = e.target.checked;
      localStorage.setItem(LS_AUTOREPLY, autoReply ? '1' : '0');
    });

    $('#copyRules').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText($('#rulesSnippet').textContent);
        toast('규칙을 복사했어요');
      } catch { toast('복사가 안 되면 직접 선택해 주세요'); }
    });

    $('#exportBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pickle-office-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });

    $('#resetBtn').addEventListener('click', () => {
      if (!confirm('이 기기의 비서실 데이터를 처음 상태로 되돌릴까요?\n(실시간 DB에 연결돼 있으면 DB 데이터는 그대로 남습니다)')) return;
      localStorage.removeItem(LS_STATE);
      state = defaultState();
      saveLocal();
      renderAll();
      toast('이 기기 데이터를 초기화했어요');
    });
  }

  /* ---------------- tabs / views ---------------- */
  function setTab(tab) {
    $$('.tab').forEach((t) => {
      const on = t.dataset.tab === tab;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.tab-panel').forEach((p) => p.classList.toggle('is-active', p.dataset.panel === tab));
    if (tab === 'chat') renderChat();
    if (tab === 'board') renderBoard();
    if (tab === 'parts') renderParts();
  }
  function setView(view) {
    document.body.dataset.view = view;
    $$('.nav-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.view === view));
    if (view === 'chat' || view === 'board' || view === 'parts') setTab(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setupNav() {
    $('.tabs').addEventListener('click', (e) => {
      const t = e.target.closest('.tab');
      if (t) setTab(t.dataset.tab);
    });
    $$('.nav-btn').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
    $('#sheetWrap').addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) closeSheet();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  }

  /* ---------------- boot ---------------- */
  function boot() {
    applyTheme(localStorage.getItem(LS_THEME)
      || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
    $('#themeBtn').addEventListener('click', () => {
      applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });

    setupComposer();
    setupBoard();
    setupSettings();
    setupNav();
    tickClock();
    setInterval(tickClock, 20000);

    renderAll();
    saveLocal();

    const param = new URLSearchParams(location.search).get('db');
    const saved = localStorage.getItem(LS_DB);
    const url = normalizeDbUrl(param || saved || DEFAULT_DB_URL);
    if (url && url !== saved) localStorage.setItem(LS_DB, url);
    if (url) connectDb(url, { silent: true });
    else setDbMode('demo');

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && sync.url) pull();
      schedulePoll();
    });
    window.addEventListener('online', () => { if (sync.url) pull(); });
    window.addEventListener('beforeunload', () => clearTimeout(sync.timer));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
