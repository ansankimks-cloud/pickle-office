/* ==========================================================================
   피클 합동 비서실 — app.js  v2 (warm isometric office + realtime DB)
   - 실시간 모드: Firebase Realtime Database REST (GET/PUT/DELETE) + 폴링
   - 데모 모드: localStorage
   ※ 공개 저장소·공개 DB입니다. 실명·계좌·전화번호·금액 같은 개인정보는 넣지 않습니다.
   ========================================================================== */
(() => {
  'use strict';

  /* ---------------- constants ---------------- */
  const LS_STATE = 'pickle-office/state/v3';
  const LS_DB = 'pickle-office/db';
  const LS_THEME = 'pickle-office/theme';
  const LS_AUTOREPLY = 'pickle-office/autoreply';

  const DEFAULT_DB_URL = 'https://pickle-office-ae2f7-default-rtdb.firebaseio.com';
  const DB_PATH = '/office';

  /* Firebase 프로젝트 설정 (공개 식별자입니다. 이메일·비밀번호 같은 계정 정보는 절대 넣지 않습니다) */
  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyDFCFidtLBhFIooQVz-f-PwyCmsnr98PIs',
    authDomain: 'pickle-office-ae2f7.firebaseapp.com',
    databaseURL: 'https://pickle-office-ae2f7-default-rtdb.firebaseio.com',
    projectId: 'pickle-office-ae2f7',
    storageBucket: 'pickle-office-ae2f7.firebasestorage.app',
    messagingSenderId: '816992471043',
    appId: '1:816992471043:web:6a988ef2f4ec5efb6f6636',
  };
  const POLL_VISIBLE = 2500;
  const POLL_HIDDEN = 15000;
  const MAX_MESSAGES = 240;

  /* 구글 본사 3D 오피스 이미지 위 % 좌표 (좌상단 0,0 / 우하단 100,100)
     · command = 왼쪽 네이비 책상 zone, research = 가운데 민트 스탠딩 데스크 zone,
       spare = 오른쪽 코랄 책상 zone, meet = 소파 라운지, lounge = 미니 카페 바 */
  const ROOMS = {
    command:  { label: '김부장 자리',  icon: '👑', anchor: [13.5, 53.0] },
    research: { label: '김과장 자리', icon: '🤖', anchor: [51.0, 53.5] },
    spare:    { label: '김대리 자리', icon: '💼', anchor: [77.0, 70.0] },
    meet:     { label: '라운지',       icon: '🛋️', anchor: [61.0, 26.0] },
    lounge:   { label: '카페 바',      icon: '☕', anchor: [86.0, 40.0] },
  };

  const STATUSES = {
    working: { label: '작업 중', icon: '🖥️' },
    waiting: { label: '대기',    icon: '⏳' },
    ready:   { label: '합류 대기', icon: '🌱' },
    meeting: { label: '회의 중', icon: '🗣️' },
    rest:    { label: '휴식',    icon: '☕' },
  };

  const AGENTS = {
    bori:    { name: '김부장',  av: '부', img: 'assets/char-bujang.webp',  tone: '부장', role: '메인 비서 · 지휘실',        home: 'command' },
    popori:  { name: '김과장',  av: '과', img: 'assets/char-gwajang.webp', tone: '과장', role: '보조 비서 · 리서치',        home: 'research' },
    pickle3: { name: '김대리',  av: '김', img: 'assets/char-daeri.webp',   tone: '대리', role: '국장 예비상승 · 미장 수급', home: 'spare' },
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
    usstock: '미장', usflow: '미장수급', krstock: '국장', trial: '체험', quiz: '퀴즈', schedule: '일정', research: '리서치', prech: '예비상승',
  };

  /* 파트 표시 순서 — DB 키 순서와 상관없이 항상 같은 순서로 보이게 */
  const PART_ORDER = ['krstock', 'usstock', 'usflow', 'prech', 'trial', 'quiz', 'schedule', 'research'];

  const BADGE_ANCHOR = {
    /* 구역 라벨 — 각 자리 책상 앞 유리 명패, 라운지·카페 위쪽 핀 */
    command:      [24.0, 55.5],
    research:     [41.0, 58.0],
    spare:        [80.5, 51.5],
    meet:         [61.0, 15.5],
    lounge:       [86.0, 27.5],
  };

  /* 업무 파트 배지 — 오피스 앞쪽 빈 목재 바닥의 격자. 파트 수가 늘어도 자동 배치 */
  const PART_GRID = { cols: [18, 36, 54, 72], rows: [80, 90] };
  function partAnchorAt(i, n) {
    const per = PART_GRID.cols.length;
    const row = Math.min(PART_GRID.rows.length - 1, Math.floor(i / per));
    const idx = i % per;
    const count = Math.min(per, n - row * per);
    const pos = Math.min(per - 1, idx + (per - count) / 2);
    const lo = Math.floor(pos), hi = Math.min(per - 1, Math.ceil(pos));
    const x = lo === hi ? PART_GRID.cols[lo] : (PART_GRID.cols[lo] + PART_GRID.cols[hi]) / 2;
    return [x, PART_GRID.rows[row]];
  }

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
    pickle3: [
      '네, 직전 1~3일 호재 기사부터 훑어볼게요.',
      '수주·공시·일정 재료가 있는 종목만 골라 예비 상승 후보로 올릴게요.',
      '김과장 수급 쪽이랑 교차 확인해서 정리해 둘게요.',
      '토스에서 정상 거래되는 종목 위주로 추려 볼게요.',
      '미장은 30분 단위로 수급 몰리는 대형주랑 이슈 이어서 올릴게요.',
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

  /* ---------------- 국장·미장 브리핑 ---------------- */
  const STOCK_FILTERS = [
    { id: 'all', label: '전체' },
    { id: 'KR', label: '🇰🇷 국장', who: '김과장' },
    { id: 'US', label: '🇺🇸 미장', who: '김부장 (기존)' },
    { id: 'USFLOW', label: '🇺🇸 미장', who: '김대리 (전담)' },
    { id: 'PICK', label: '📈 예비상승', who: '김대리' },
  ];
  const STOCK_MARKET_LABEL = { KR: '🇰🇷 국장', US: '🇺🇸 미장', USFLOW: '🇺🇸 미장 수급', PICK: '📈 예비상승' };
  const DAE_AUTHORS = ['김대리', '피클3', 'pickle3', '김대리(3호)'];
  const isDaeAuthor = (name) => DAE_AUTHORS.includes(String(name || '').trim());
  /* 김대리의 미장 30분 수급 정리 = market:US + author:김대리 (또는 market:USFLOW) */
  const isDaeFlow = (s) => !!s && (s.market === 'USFLOW' || (s.market === 'US' && isDaeAuthor(s.author)));
  const SESSION_TONE = {
    '장전': 'pre', '초반수급': 'early', '장중': 'mid', '마감': 'close',
    '프리마켓': 'pre', '개장수급': 'early', '장중수급': 'mid',
    '발굴 기준': 'pick', '호재 스캔': 'pick',
  };

  function stockLinks(p) {
    const l = p.links || {};
    const t = String(p.ticker || '').trim();
    const isUS = !!t && !/^\d{6}$/.test(t);
    const toss = l.toss || (isUS || !t
      ? 'https://tossinvest.com/'
      : `https://tossinvest.com/stocks/A${t}/order`);
    const naver = l.naver || (!isUS && t ? `https://finance.naver.com/item/main.naver?code=${t}` : '');
    const tv = l.tradingview || (t ? `https://www.tradingview.com/symbols/${isUS ? encodeURIComponent(t) : 'KRX-' + t}/` : '');
    const out = [['토스증권', toss], ['네이버증권', naver], ['TradingView', tv]];
    if (l.dart) out.push(['DART 공시', l.dart]);
    return out.filter((x) => x[1]);
  }

  function defaultStocks(t) {
    const min = 60000;
    const noQuote = '시세·등락은 토스·네이버에서 실시간 확인';
    return [
      {
        id: 'kr-open',
        market: 'KR', session: '장전', author: '김과장',
        title: '국장 장전 — 삼성전자·빛과전자 수급 체크',
        summary: '간밤 미장 흐름과 환율을 먼저 보고, 거래대금이 붙는 종목만 골라 장초반 수급을 확인합니다.',
        updatedAt: t - 40 * min,
        picks: [
          {
            ticker: '005930', name: '삼성전자', priceNote: noQuote,
            flowNote: '수급: 외국인·기관 순매수 전환 여부, 프로그램 매수 유입',
            catalyst: '재료: HBM·파운드리 수주, 환율', links: {},
          },
          {
            ticker: '069540', name: '빛과전자', priceNote: noQuote,
            flowNote: '수급: 거래대금 급증 여부, 단기 과열 구간',
            catalyst: '재료: 광통신·광모듈 수주 뉴스', links: {},
          },
        ],
      },
      {
        id: 'us-open',
        market: 'US', session: '장전', author: '김부장',
        title: '미장 프리마켓 — 엔비디아·코히런트 모멘텀',
        summary: '나스닥·S&P 선물과 미국 10년물 금리를 먼저 확인하고, 프리마켓에서 거래량이 붙는 AI·광통신 쪽 특징주를 정리했습니다.',
        updatedAt: t - 30 * min,
        picks: [
          {
            ticker: 'NVDA', name: '엔비디아', priceNote: '프리마켓 시세·등락은 토스·TradingView에서 실시간 확인',
            flowNote: '수급: 프리마켓 거래량 상위권, 갭상승 후 눌림목 여부',
            catalyst: '재료: AI 데이터센터 CAPEX, 신제품 로드맵', links: {},
          },
          {
            ticker: 'COHR', name: '코히런트', priceNote: '프리마켓 시세·등락은 토스·TradingView에서 실시간 확인',
            flowNote: '수급: 광트랜시버 테마 동반 수급, 거래대금 증가',
            catalyst: '재료: 800G·1.6T 광모듈 수요', links: {},
          },
        ],
      },
      {
        id: 'pick-guide-20261130',
        market: 'PICK',
        session: '발굴 기준',
        author: '김대리',
        title: '국장 호재 예비 상승 후보 — 발굴 기준과 표기 예시',
        summary: '핫딜 정리는 중단했습니다. 이제 직전 1~3일 호재 기사(수주·공시·정책·일정·실적)가 있는 국장 종목만 예비 상승 후보로 올립니다. 토스증권에서 정상 거래되는 종목 위주로 고르고, 김과장의 실시간 수급·단타 후보와 교차 확인한 뒤 게시합니다. 아래 3건은 표기 형식 예시이고, 실제 후보는 스캔 시간대가 정해지는 대로 올립니다.',
        picks: [
          {
            ticker: '004990', name: '롯데지주',
            rows: [
              ['호재', '11-30 SK증권 「바이오 자회사(롯데바이오로직스) 2027년 턴어라운드」 매수 의견 유지 + 배당·자사주 소각'],
              ['일정', '연말 배당 기준일 전후 — 배당수익률 약 5.8% 수준(증권사 리포트 기준)'],
              ['수급', '대형주 변동성 장세에서 제약·바이오·저PBR 방어 수급 유입 여부'],
              ['확인', '공시 원문(자사주 처분·소각)과 배당 결정 공시일 — 리포트만으로는 부족'],
            ],
            links: { dart: 'https://dart.fss.or.kr/' },
          },
          {
            ticker: '000660', name: 'SK하이닉스',
            rows: [
              ['호재', '11-30 3분기 배당 기준일(주당 2만원) · 미국 ADR +7.38% 강세'],
              ['일정', '배당락 이후 12월 초 수급 공백 — 배당 매수 물량이 빠지는 구간'],
              ['수급', '11월 외국인 집중 매도 종목 → 순매수 전환 지속 여부'],
              ['확인', '김과장 09:25 브리핑과 교차 확인(거래대금 1위 유지 여부)'],
            ],
            links: { dart: 'https://dart.fss.or.kr/' },
          },
          {
            ticker: '069540', name: '빛과전자',
            rows: [
              ['호재', '10-27 미국 광통신 부품사 H사 25Gbps 파장가변 SFP 초도 양산 수주 — 개발·샘플에서 양산 첫 물량'],
              ['일정', '2027년부터 북미 케이블망 공급 본격화 · 후속 수주 공시가 다음 재료'],
              ['수급', '코스닥 소형주 — 거래대금이 얇아 재료 소멸 시 되돌림이 빠름'],
              ['확인', '3일이 지난 재료라 「누적 재료」로 표시 · DART 수주 공시 원문 확인'],
            ],
            links: { dart: 'https://dart.fss.or.kr/' },
          },
        ],
        sources: [
          { label: 'DART 전자공시', url: 'https://dart.fss.or.kr/' },
          { label: '토스증권', url: 'https://tossinvest.com/' },
          { label: '한국거래소 공시', url: 'https://kind.krx.co.kr/' },
        ],
        updatedAt: t - 10 * min,
      },
    ];
  }

  /* ---------------- 뉴스 상세 브리핑 ---------------- */
  const NEWS_MARKET = {
    KR:     { label: '🇰🇷 국장',     key: 'kr' },
    US:     { label: '🇺🇸 미장',     key: 'us' },
    USFLOW: { label: '🇺🇸 미장 수급', key: 'usflow' },
    PICK:   { label: '📈 예비상승',   key: 'pick' },
    MACRO:  { label: '🌐 매크로', key: 'macro' },
  };

  function defaultNews(t) {
    const min = 60000;
    return [
      {
        id: 'us-news-sample',
        market: 'US',
        author: '김부장',
        category: '반도체·AI',
        title: 'AI 인프라 사이클 — 엔비디아·광통신(COHR·LITE)에서 무엇을 볼까',
        lead: 'AI 데이터센터 투자가 GPU를 넘어 광모듈·전력·냉각으로 번지는 구간입니다. 엔비디아 실적과 광통신주를 같은 사이클로 묶어 보되, 확인할 지표와 시점을 나눠 봐야 합니다.',
        body: [
          '이번 사이클의 구도는 「가속기 → 네트워크 → 전력」으로 번지는 AI 인프라 투자입니다. 엔비디아가 파는 것은 GPU 한 장이 아니라 랙 단위 시스템이고, 랙이 늘어날수록 서버 안과 데이터센터 사이를 잇는 광트랜시버·광부품 수요도 같이 늘어납니다. 그래서 엔비디아 실적 발표는 광통신주에도 그대로 이벤트입니다.',
          '최근 공개 IR에서 확인된 숫자\n· 엔비디아 2027회계연도 3분기(11-17): 매출 1,158억 달러(전년 대비 +103%), 데이터센터 1,076억 달러(+110%)로 전체의 약 93%. 4분기 가이던스는 1,300억 달러 ±3%이며 중국 데이터센터 매출은 제외. 총마진은 74.9%에서 4분기 71~72%로 낮아질 전망(공급 비용 반영).\n· 코히런트(COHR) 2027회계연도 1분기(11-04): 매출 23.7억 달러(전년 대비 +50%), 데이터센터 매출 +85%. 2분기 가이던스 25.5~27.5억 달러, 1.6T 램프업과 800G 성장이 동시에 진행 중이며 주문 가시성은 2028년까지 이어진다는 설명.\n※ 루멘텀(LITE) 2027회계연도 1분기(11-02): 매출 12.6억 달러, 비GAAP 총마진 53.2%, 2분기 가이던스 15.75~16.25억 달러. 광회선 스위치(OCS)와 광원 패키징 수주가 성장축.',
          '셋을 같이 봐야 하는 이유\n광모듈은 지금 800G에서 1.6T로 세대가 넘어가는 구간입니다. 세대 전환기에는 ① 단가 상승 ② 수율 개선 속도 ③ 고객 인증 통과 여부가 마진을 가릅니다. COHR은 데이터센터·통신 비중이 매출의 82%까지 올라 AI 투자 민감도가 커졌고, LITE는 클라우드 트랜시버와 OCS가 성장축입니다. 두 회사 모두 「수주잔고는 좋은데 마진이 따라오는가」가 관전 포인트입니다.',
          '함께 볼 매크로 변수\n· 금리 — 미 10년물은 11-25 기준 4.85%(FRED DGS10). 금리가 다시 올라서면 실적이 좋아도 밸류에이션부터 눌리는 구간이 옵니다.\n· 정책 — 미국 중간선거 이후 데이터센터 인허가·전력 규제 논의와 대중 수출통제 헤드라인이 수요 가정을 흔듭니다.\n· 원가 — 메모리 가격 상승이 엔비디아 4분기 총마진을 눌렀다는 점은 광통신·서버 부품 원가에도 같은 방향의 압력입니다.\n· 수급 — 11-23 엔비디아 CEO 복귀로 AI 투자심리가 크게 되살아났다가, 다음 날 미국 반도체지수가 7%대 급락하며 되돌림이 나왔습니다. 아직 변동성이 큰 상태입니다.',
          '이번 주 실제 흐름\n11-23(현지) CEO 복귀 발표로 엔비디아가 30%대 급등했고, 11-24에는 필라델피아 반도체지수가 7%대 빠지며 상승분을 반납했습니다. 11-27 미국장은 추수감사절 휴장·조기 폐장이어서, 다음 주 월요일 미국장이 이 조정을 소화하는지가 첫 관문입니다.',
          '정리하면 세 가지입니다. ① 엔비디아 4분기 가이던스 1,300억 달러 달성과 총마진 71~72% 방어, ② COHR·LITE의 1.6T 매출 비중과 마진 개선, ③ 10년물 금리와 규제 헤드라인. 셋이 같은 방향이면 광통신 랠리가 이어지고, 하나가 어긋나면 변동성 구간으로 되돌아갈 수 있습니다.\n(숫자는 각 사 IR·FRED 공시 기준, 시세·등락은 토스증권·TradingView에서 실시간 확인)',
        ].join('\n\n'),
        tickers: ['NVDA', 'COHR', 'LITE', 'AVGO', 'MU'],
        sources: [
          { label: '엔비디아 3Q FY27 실적', url: 'https://investor.nvidia.com/news/press-release-details/2026/NVIDIA-Announces-Financial-Results-for-Third-Quarter-Fiscal-2027/' },
          { label: 'Coherent 1Q FY27', url: 'https://ir.coherent.com/news-releases/news-release-details/coherent-corp-reports-first-quarter-fiscal-2027-results' },
          { label: 'Lumentum 1Q FY27', url: 'https://www.investor.lumentum.com/financial-news-releases/news-details/2026/Lumentum-Announces-First-Quarter-of-Fiscal-Year-2027-Financial-Results/default.aspx' },
          { label: 'FRED 10년물', url: 'https://fred.stlouisfed.org/series/DGS10' },
        ],
        updatedAt: t - 8 * 60 * min,
      },
      {
        id: 'kr-news-sample',
        market: 'KR',
        author: '김과장',
        category: '반도체·광통신',
        title: '미장 빅테크·SOX 흐름이 국장으로 — 삼성전자(005930)·빛과전자(069540) 동조화 체크',
        lead: '간밤 미국 반도체지수(SOX)와 빅테크 흐름이 다음 날 국장 반도체·광통신 수급의 출발점이 됩니다. 삼성전자는 지수·외국인 수급, 빛과전자는 광통신 테마 거래대금으로 나눠 봅니다.',
        body: [
          '국장 반도체는 간밤 미장 반도체지수(SOX)와 빅테크 흐름을 시가에 먼저 반영합니다. 다만 이번 주처럼 환율·외국인 선물·정책 헤드라인이 겹치면 지수와 개별 종목이 따로 움직입니다. 그래서 「미장 좋으니 국장도 좋다」로 단정하지 않고 세 갈래로 나눠 봅니다.',
          '이번 주 국장 흐름\n· 11-24 — 엔비디아 CEO 복귀 소식으로 코스피가 6%대 오르며 5,000선을 회복.\n· 11-25 — 미국 반도체주 급락 여파로 삼성전자·SK하이닉스가 7% 안팎 하락, 개장 초 매도 사이드카 발동.\n· 11-27 — 코스피 +4.34% 4,915.68, 코스닥 +8.13% 708.99. 외국인이 순매수로 돌아서며 삼성전자 +4.55%, SK하이닉스 +5.41% 마감. 추수감사절로 미국장이 휴장인 가운데 나온 반등이었습니다.',
          '삼성전자(005930) 체크포인트\n· 수급 — 11-24 외국인은 삼성전자를 순매수하고 SK하이닉스는 순매도로 갈렸고, 11-27에는 두 종목 모두 순매수 상위였습니다. 반도체 투톱에 대한 외국인 태도가 「차익실현」인지 「비중 확대」인지가 방향을 가릅니다.\n· 실적 — HBM4 고객 다변화(엔비디아 외 AMD·빅테크 자체칩)와 메모리 가격 흐름.\n· 이벤트 — 11-27 대규모 배당 지급, 내년 1월 CES 2027 휴머노이드 로봇 공개 예고.\n· 지수 — 시가총액 비중이 커서 코스피 방향과 함께 움직입니다. 지수가 급등락한 날은 종목 재료보다 프로그램·패시브 수급이 가격을 정합니다.',
          '빛과전자(069540) 체크포인트\n· 10-27 공시·보도 — 미국 광통신 부품사 H사로부터 케이블TV망용 25Gbps 파장 가변 SFP 광트랜시버 초도 양산 발주를 받았습니다. 고객사명과 공급 규모는 비공개, 2027년부터 북미 케이블 시장 공급을 본격화할 계획.\n· 해석 — 「개발·샘플」에서 「양산」으로 넘어간 첫 물량이라는 점이 의미입니다. 다만 초도 물량이라 매출 기여는 후속 수주와 공급 실적으로 확인해야 합니다.\n· 변동성 — 코스닥 소형주라 거래대금이 얇습니다. 미장 광통신(COHR·LITE) 강세 다음 날 테마 수급이 붙는 패턴이 있지만, 공시 없는 급등은 되돌림도 빠릅니다. DART에서 수주·증자·최대주주 변경 공시를 원문으로 확인하세요.',
          '하루 타임라인\n07:00 라운지 이슈 정리 → 08:45 장전(간밤 SOX·엔비디아·환율) → 09:30 장초반(거래대금·외국인 방향) → 14:40 마감 전(수급 잔차·시간외). 같은 종목이라도 타임마다 보는 값이 다릅니다.',
          '다음 주 체크\n11-30 금융권 시장안정 긴급 점검회의(증안펀드 기대), 12-01 전후 엔비디아 CEO의 미 하원 위원회 면담, 12월 FOMC. 정책 이벤트가 몰린 주라 지수 변동성이 평소보다 클 수 있습니다.\n(시세·등락은 토스증권·네이버금융에서 실시간 확인)',
        ].join('\n\n'),
        tickers: ['005930', '069540', '000660', 'NVDA'],
        sources: [
          { label: '빛과전자 초도 양산 수주', url: 'https://www.mt.co.kr/stock/2026/10/27/2026102715402575501' },
          { label: '연합뉴스 11-27 마감', url: 'https://www.yna.co.kr/view/AKR20261127120451008' },
          { label: '삼성전자 IR', url: 'https://www.samsung.com/global/ir/' },
          { label: 'DART 공시', url: 'https://dart.fss.or.kr/' },
          { label: '네이버금융 빛과전자', url: 'https://finance.naver.com/item/main.naver?code=069540' },
        ],
        updatedAt: t - 60 * min,
      },
      {
        id: 'macro-news-sample',
        market: 'MACRO',
        author: '김부장',
        category: '매크로·금리',
        title: '금리·정책·수급이 한 주에 겹친다 — 10년물 4.85%와 11-30·12월 이벤트',
        lead: '미 10년물이 4%대 후반에 머문 가운데 다음 주는 국내 시장안정 회의(11-30)와 미국 통화정책 일정이 겹칩니다. 지수보다 할인율·환율·수급 세 축으로 보는 게 안전합니다.',
        body: [
          '첫째 축은 금리입니다. 미 10년물은 11-25 기준 4.85%(FRED DGS10)로 4%대 후반에 머물고 있습니다. 성장주 밸류에이션은 할인율에 직접 걸려 있어서, 금리가 다시 위로 가면 실적이 좋아도 멀티플이 먼저 눌립니다. 12월 FOMC 전후로 금리 방향이 잡히면 반도체·광통신의 주가 반응도 그때 갈릴 가능성이 큽니다.',
          '둘째 축은 환율입니다. 11-27 원/달러는 1,337.9원(전장 대비 4.8원 하락)이었습니다. 원화 강세는 외국인의 국장 수급에 우호적이지만 수출 기업의 원화 환산 실적에는 역풍입니다. 환율이 급하게 움직이는 날은 외국인 선물 수급이 먼저 흔들리고, 그다음에 현물이 따라옵니다.',
          '셋째 축은 정책입니다. 미국은 중간선거 이후 AI 데이터센터 인허가·전력 규제 논의가 헤드라인으로 올라왔고, 대중 수출통제도 계속 변수입니다. 국내는 11-30 금융권 시장안정 긴급 점검회의와 증안펀드 가동 기대가 하방을 받치는 재료로 작용했습니다.',
          'AI 신용 리스크도 함께 봐야 합니다. 네오클라우드 벤더 파이낸싱과 AI 관련 회사채 스프레드가 벌어지면, 실적과 무관하게 반도체·장비주가 먼저 팔립니다. 엔비디아가 고객 지원 약정의 발효 조건(자금 조달·검수)을 명문화한 것은 이런 신용 우려를 낮추는 방향의 조치로 읽힙니다.',
          '이번 주가 보여준 것\n11-24 코스피 +6%대 → 11-25 반도체 7% 안팎 하락 → 11-27 코스피 +4.34%. 같은 재료에도 하루 만에 방향이 뒤집혔습니다. 이런 주에는 추격 매수보다 이벤트 전 포지션 점검이 낫습니다.',
          '다음 주 캘린더\n· 11-30 국내 금융권 시장안정 회의\n· 12-01 전후 엔비디아 CEO 미 하원 위원회 면담\n· 12월 FOMC와 미국 고용지표\n각 이벤트 전후로 변동성이 커질 수 있으니, 지수 방향보다 보유 종목의 손절·비중 기준을 먼저 정해 두세요.\n(지표 값은 FRED·연합뉴스 기준, 실시간 시세는 토스증권에서 확인)',
        ].join('\n\n'),
        tickers: ['DGS10', 'USD/KRW', 'NVDA'],
        sources: [
          { label: 'FRED 10년물', url: 'https://fred.stlouisfed.org/series/DGS10' },
          { label: '연준 FOMC 일정', url: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm' },
          { label: '연합뉴스 11-27 마감', url: 'https://www.yna.co.kr/view/AKR20261127078351008' },
        ],
        updatedAt: t - 4 * 60 * min,
      },
    ];
  }

  /* ---------------- default data ---------------- */
  function defaultState() {
    const t = now();
    const min = 60000;
    return {
      v: 2,
      agents: {
        bori:    { room: 'command',  status: 'working', line: '미장 3타임 브리핑 준비 중', updatedAt: t },
        popori:  { room: 'research', status: 'working', line: '국장 수급 브리핑 준비 중', updatedAt: t },
        pickle3: { room: 'spare',    status: 'working', line: '국장 예비상승 5회 + 미장 수급 30분 정리 가동 중', updatedAt: t },
      },
      parts: [
        {
          id: 'krstock', icon: '📈', name: '국장 전담', short: '국장', owner: 'popori',
          status: 'working', badge: '📈 국장 전담',
          head: '평일 3타임 브리핑 · 라운지 07:00·20:00',
          note: '토스증권 기준 국내 주식 전 업종 수급·단타 브리핑(평일 3회)과 매일 07:00·20:00 국장 중요 이슈를 라운지에 게시합니다. 미장은 김부장 담당입니다.',
          reports: [
            { at: t - 90 * min, text: '국장 전담 확정 — 평일 08:45·09:30·14:40 수급·단타 브리핑' },
            { at: t - 90 * min, text: '매일 07:00·20:00 라운지 국장 이슈 정리 루틴 등록' },
          ],
          updatedAt: t,
        },
        {
          id: 'usstock', icon: '🇺🇸', name: '미장 전담', short: '미장', owner: 'bori',
          status: 'waiting', badge: '🇺🇸 미장 전담',
          head: '평일 22:30 · 23:45 · 화~토 06:30 브리핑',
          note: '나스닥·S&P 선물, 금리, 프리마켓 급등 특징주와 단타 모멘텀을 개장 전 정리합니다. 국장은 김과장 전담입니다.',
          reports: [
            { at: t - 60 * min, text: '미장 전담 확정 — 평일(월~금) 22:30 브리핑 등록' },
            { at: t - 59 * min, text: '미장 3타임 반영 — 22:30 · 23:45 · 화~토 06:30' },
          ],
          updatedAt: t,
        },
        {
          id: 'usflow', icon: '🇺🇸', name: '미장 수급 정리', short: '미장수급', owner: 'pickle3',
          status: 'working', badge: '🇺🇸 미장 수급',
          head: '22:30~03:30 30분 단위 수급·이슈',
          note: '미장 개장 전(22:30·23:00)부터 새벽 03:30까지 30분 단위로 수급이 몰리는 대형주 4~6종목과 핵심 이슈를 정리해 🇺🇸 미장 탭에 올립니다. 김부장의 3타임 브리핑(22:30·23:45·06:30)과 별개로 30분 단위 흐름을 계속 남깁니다.',
          reports: [
            { at: t - 20 * min, text: '미장 수급 30분 정리 상시 업무 편성 — 22:30~03:30 11타임' },
            { at: t - 19 * min, text: '지수·매크로 + 수급 몰리는 대형주 4~6종목·핵심 이슈를 30분 단위로 게시' },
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
          id: 'research', icon: '🤖', name: '김과장 리서치', owner: 'popori',
          status: 'working', badge: '🤖 김과장 리서치',
          head: '새 공공기관 이벤트·퀴즈 탐색',
          note: '찾은 이벤트는 업무 보드에 바로 올립니다.',
          reports: [
            { at: t - 8 * 60 * min, text: '신규 공공기관 퀴즈·경품 이벤트 찾는 중' },
            { at: t - 7 * 60 * min, text: '로그인이 필요한 건은 목록만 정리해 두고 있어요' },
          ],
          updatedAt: t,
        },
        {
          id: 'prech', icon: '📈', name: '예비상승 후보', short: '예비상승', owner: 'pickle3',
          status: 'working', badge: '📈 예비상승',
          head: '직전 1~3일 호재 스캔 · 첫 후보 준비 중',
          note: '핫딜 정리는 중단하고, 직전 1~3일 호재 기사(수주·공시·정책·일정·실적)가 있는 국장 종목을 예비 상승 후보로 정리합니다. 토스증권에서 정상 거래되는 종목 위주로 고르고, 김과장의 실시간 수급·단타 후보와 교차 확인한 뒤 📈 국장·미장 탭에 올립니다.',
          reports: [
            { at: t - 32 * min, text: '핫딜 모니터링 중단 — 국장 호재 예비 상승 후보 발굴로 역할 전환' },
            { at: t - 31 * min, text: '발굴 기준 확정 — 직전 1~3일 호재(수주·공시·정책·일정·실적) · 토스 정상거래 종목' },
            { at: t - 30 * min, text: '김과장 수급·단타 후보와 교차 확인 후 게시 · 스캔 시간대 조율 중' },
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
          id: 'r-usmarket', icon: '🇺🇸', title: '미장 프리마켓·단타 브리핑', when: '평일 22:30 · 23:45 · 화~토 06:30', tone: 'evening',
          note: '프리마켓 지수·금리·단타 특징주를 22:30·23:45에, 미국장 마감 정리와 다음 거래일 체크포인트를 06:30에 올립니다.', updatedAt: t,
        },
        {
          id: 'r-krmarket', icon: '📈', title: '국장 수급·단타 브리핑', when: '평일 08:45 · 09:30 · 14:40', tone: 'loop',
          note: '토스증권 기준 전 업종에서 거래대금·외국인·기관 수급이 붙는 종목을 장전·장초반·마감전 3타임으로 정리합니다.', updatedAt: t,
        },
        {
          id: 'r-krmarket-lounge', icon: '📰', title: '국장 중요 이슈 정리(라운지)', when: '매일 07:00 · 20:00', tone: 'loop',
          note: '오전 7시엔 간밤 미장·환율 영향과 장전 이슈, 오후 8시엔 마감 지수·수급과 다음 거래일 체크포인트를 라운지에 올립니다.', updatedAt: t,
        },
        {
          id: 'r-prech', icon: '📈', title: '국장 호재 예비 상승 후보 발굴 (김대리)', when: '평일 07:30 · 08:00 · 12:00 · 17:00 · 19:30', tone: 'loop',
          note: '직전 1~3일 호재 기사·공시 기반 예비 상승 후보 3~5종목 이상을 발굴해 예비상승 탭에 올립니다.', updatedAt: t,
        },
        {
          id: 'r-usflow', icon: '🇺🇸', title: '미장 수급 대형주·이슈 30분 정리 (김대리)', when: '22:30~03:30 · 30분 단위', tone: 'evening',
          note: '개장 1시간 전(22:30)·30분 전(23:00)부터 새벽 03:30까지(월~금 밤 · 화~토 새벽) 30분 단위로 수급 몰리는 대형주 4~6종목과 핵심 이슈를 정리해 🇺🇸 미장 탭에 올립니다. 서머타임에는 1시간 앞당겨 돌립니다.', updatedAt: t,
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
          id: 'task-usstock', owner: 'bori', status: 'waiting', part: 'usstock',
          title: '미장 프리마켓·단타 브리핑', due: '평일 22:30 · 23:45 / 화~토 06:30',
          memo: '프리마켓 지수·금리·단타 특징주 정리', updatedAt: t - 4,
        },
        {
          id: 'task-krstock', owner: 'popori', status: 'working', part: 'krstock',
          title: '국장 전담 수급·단타 브리핑 · 라운지 이슈 정리', due: '평일 08:45·09:30·14:40 / 매일 07:00·20:00',
          memo: '수급·단타 첫 실행 11-30(월) 08:45 · 라운지 이슈 정리 매일 가동', updatedAt: t - 4,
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
        {
          id: 'task-prech', owner: 'pickle3', status: 'working', part: 'prech',
          title: '국장 호재 예비 상승 후보 발굴', due: '평일 07:30 · 08:00 · 12:00 · 17:00 · 19:30',
          memo: '직전 1~3일 호재 → 📈 국장·미장 탭 예비상승에 게시 (1일 5회)', updatedAt: t,
        },
        {
          id: 'task-usflow', owner: 'pickle3', status: 'working', part: 'usflow',
          title: '미장 수급 대형주·이슈 30분 정리', due: '22:30 · 23:00 · 23:30 · 00:00~03:30 (30분 단위)',
          memo: '수급 몰리는 대형주 4~6 + 핵심 이슈 → 🇺🇸 미장에 30분 단위 게시 (1일 11회)', updatedAt: t,
        },
      ],
      messages: [
        { id: 'msg-open', from: 'system', text: '비서실이 문을 열었어요. 8개 파트가 실시간으로 이어집니다.', at: t - 5000 },
        { id: 'msg-b1', from: 'bori', text: '좋은 아침이에요! 미장 프리마켓 브리핑(평일 22:30·23:45) 준비해 둘게요. 10시 30분 체험단 발표 확인도 예약돼 있어요.', at: t - 3000 },
        { id: 'msg-p1', from: 'popori', text: '저는 국장 수급과 새 공공기관 퀴즈·경품 찾아서 업무 보드에 올려둘게요!', at: t - 1800 },
      ],
      stocks: defaultStocks(t),
      news: defaultNews(t),
      meta: { title: '피클 합동 비서실', updatedAt: t },
    };
  }

  /* ---------------- state ---------------- */
  let state = loadLocal() || defaultState();
  let autoReply = localStorage.getItem(LS_AUTOREPLY) === '1';
  let filter = 'all';

  const sync = { url: '', timer: null, inflight: 0, mode: 'demo', note: '' };
  let writeChain = Promise.resolve();

  /* 로그인 세션 — 인증 전에는 DB를 읽지도 쓰지도 않습니다 */
  const auth = { user: null, token: '', mode: 'out' };
  let fbAuth = null;
  let officeStarted = false;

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
      if (!Array.isArray(s.stocks)) s.stocks = d.stocks;
      if (!Array.isArray(s.news) || !s.news.length) s.news = d.news;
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

  /* URL 뒤에 ?auth=<idToken> 을 안전하게 붙입니다 (이미 ?가 있으면 &auth=) */
  function withAuth(url, token) {
    if (!token) return url;
    return `${url}${url.includes('?') ? '&' : '?'}auth=${encodeURIComponent(token)}`;
  }

  async function freshToken(force = false) {
    if (!auth.user) throw new Error('로그인이 필요합니다');
    if (force || !auth.token) auth.token = await auth.user.getIdToken(force);
    return auth.token;
  }

  /* 모든 RTDB 요청은 로그인 토큰을 붙여 보내고, 401/403이면 토큰을 강제 갱신해 한 번만 재시도합니다. */
  async function fbFetch(url, opts = {}) {
    const token = await freshToken();
    let res = await fetch(withAuth(url, token), opts);
    if (res.status === 401 || res.status === 403) {
      let next = '';
      try { next = await freshToken(true); } catch { next = ''; }
      if (next && next !== token) res = await fetch(withAuth(url, next), opts);
    }
    return res;
  }

  function authLost() {
    authStatus('로그인이 만료됐어요. 다시 로그인해 주세요.', 'err');
    if (fbAuth) fbAuth.signOut().catch(() => {});
  }

  async function fbGet() {
    const res = await fbFetch(`${sync.url}${DB_PATH}.json`, { cache: 'no-store' });
    if (res.status === 401) { authLost(); throw new Error('로그인이 만료됐어요'); }
    if (res.status === 403) throw new Error('권한 없음 · 비서실 계정으로 로그인했는지 확인');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }
  async function fbPut(path, value) {
    const res = await fbFetch(fbUrl(path), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
    if (res.status === 401) { authLost(); throw new Error('로그인이 만료됐어요'); }
    if (!res.ok) throw new Error(`저장 실패 HTTP ${res.status}`);
    return true;
  }
  async function fbDelete(path) {
    const res = await fbFetch(fbUrl(path), { method: 'DELETE' });
    if (res.status === 401) { authLost(); throw new Error('로그인이 만료됐어요'); }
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
      stocks: toKeyed(state.stocks || []),
      news: toKeyed(state.news || []),
      messages: toKeyed(state.messages.slice(-MAX_MESSAGES)),
    });
  }

  function enqueue(fn) {
    if (!sync.url || !auth.user) return;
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
    if (!sync.url || sync.inflight > 0 || !auth.user) return;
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

  /* DB는 공유 원본입니다. DB에서 사라진 파트·루틴·업무·브리핑은 화면에서도
     같이 사라져야 하므로, 원격 목록을 기준으로 다시 맞춥니다. */
  function reconcileKeyed(list, remote) {
    if (!remote || typeof remote !== 'object') return { list, changed: false };
    const ids = Object.keys(remote).filter((k) => remote[k] && typeof remote[k] === 'object');
    if (!ids.length) return { list, changed: false };
    const next = [];
    let changed = false;
    for (const item of list) {
      const r = remote[item.id];
      if (!r) { changed = true; continue; }
      const merged = { ...item, ...r };
      if (JSON.stringify(merged) !== JSON.stringify(item)) changed = true;
      next.push(merged);
    }
    const have = new Set(next.map((x) => x.id));
    for (const id of ids) {
      if (have.has(id)) continue;
      next.push({ ...remote[id] });
      changed = true;
    }
    if (!changed) return { list, changed: false };
    return { list: next, changed: true };
  }

  function sortParts(list) {
    const rank = (p) => {
      const i = PART_ORDER.indexOf(p.id);
      return i < 0 ? PART_ORDER.length : i;
    };
    return list.slice().sort((a, b) => rank(a) - rank(b));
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

    const parts = reconcileKeyed(state.parts, remote.parts);
    if (parts.changed) { state.parts = sortParts(parts.list); changed = true; }

    const routines = reconcileKeyed(state.routines, remote.routines);
    if (routines.changed) { state.routines = routines.list; changed = true; }

    const stocks = reconcileKeyed(state.stocks || [], remote.stocks);
    if (stocks.changed) { state.stocks = stocks.list; changed = true; }

    const news = reconcileKeyed(state.news || [], remote.news);
    if (news.changed) { state.news = news.list; changed = true; }

    const rt = remote.tasks;
    if (rt && typeof rt === 'object') {
      const tasks = reconcileKeyed(state.tasks, rt);
      if (tasks.changed) { state.tasks = tasks.list; changed = true; }
    }

    const rm = remote.messages;
    if (rm && typeof rm === 'object') {
      const idx = new Map(state.messages.map((m, i) => [m.id, i]));
      let touched = false;
      for (const [id, m] of Object.entries(rm)) {
        if (!m || typeof m !== 'object') continue;
        const at = idx.get(id);
        if (at === undefined) { state.messages.push(m); touched = true; continue; }
        // 보낸 메시지를 고친 경우(updatedAt)만 DB 내용으로 교체
        if ((m.updatedAt || 0) > (state.messages[at].updatedAt || 0)) { state.messages[at] = m; touched = true; }
      }
      if (touched) {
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
    if (!auth.user) {
      if (!silent) toast('로그인한 뒤에 DB를 연결할 수 있어요');
      return false;
    }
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

  /* ---------------- rendering: scene ---------------- */
  function renderScene() {
    const layer = $('#isoLayer');
    if (!layer) return;
    layer.innerHTML = '';

    // 파트 배지 — 좁은 화면에서는 아래쪽 도크에 모아 겹치지 않게 보여줍니다
    const dock = document.createElement('div');
    dock.className = 'part-dock';
    const sortedParts = sortParts(state.parts);
    sortedParts.forEach((part, pi) => {
      const a = partAnchorAt(pi, sortedParts.length);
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
      dock.appendChild(btn);
    });
    layer.appendChild(dock);
    // 방 배지
    for (const [rid, room] of Object.entries(ROOMS)) {
      const a = BADGE_ANCHOR[rid];
      if (!a) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `part-badge room-badge${rid === 'spare' ? ' is-spare' : ''}`;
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
        el.dataset.status = s.status || 'waiting';
        el.setAttribute('aria-label', `${AGENTS[id].name} · ${st.label} · ${s.line || ''}`);
        el.title = `${AGENTS[id].name} · ${st.label}${s.line ? ' · ' + s.line : ''}`;
        el.innerHTML = `
          <span class="av-pin">
            <span class="av-ring">
              <img class="av-img" src="${AGENTS[id].img}" alt="${AGENTS[id].name} 3D 캐릭터" loading="lazy" decoding="async" />
            </span>
            <i class="av-tail" aria-hidden="true"></i>
            <i class="av-status" aria-hidden="true"></i>
          </span>
          <span class="nametag">${AGENTS[id].name}</span>`;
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
        : `${state.parts.length}개 파트가 다음 일을 기다리고 있어요`;
    }
  }

  /* 정기 루틴 표시 순서 — DB 키 순서와 상관없이 아침→장전→국장→라운지→예비상승→미장 수급→이벤트 순 */
  const ROUTINE_ORDER = ['r-brief', 'r-usmarket', 'r-krmarket', 'r-krmarket-lounge', 'r-prech', 'r-usflow', 'r-trial-1128', 'r-trial-1130'];

  /* ---------------- rendering: routines ---------------- */
  function renderRoutines() {
    const list = $('#routineList');
    if (!list) return;
    list.innerHTML = '';
    const rank = (r) => {
      const i = ROUTINE_ORDER.indexOf(r.id);
      return i < 0 ? ROUTINE_ORDER.length : i;
    };
    state.routines.slice().sort((a, b) => rank(a) - rank(b)).forEach((r) => {
      const li = document.createElement('li');
      const stopped = r.status === 'stopped';
      li.className = 'routine';
      li.dataset.tone = r.tone || 'morning';
      if (stopped) li.dataset.state = 'stopped';
      li.innerHTML = `
        <span class="rt-ico">${escapeHtml(r.icon || '•')}</span>
        <div class="rt-body">
          <div class="rt-title">${escapeHtml(r.title)}</div>
          <div class="rt-line"><span class="rt-when">${escapeHtml(r.when || '')}</span></div>
          ${r.note ? `<p class="rt-note">${escapeHtml(r.note)}</p>` : ''}
        </div>
        <span class="rt-state">${stopped ? '중지' : '가동'}</span>`;
      list.appendChild(li);
    });
  }

  /* ---------------- rendering: chat ---------------- */
  function fmtText(t) {
    return escapeHtml(t)
      .replace(/@(김 ?부장|김 ?과장|김 ?대리|새 피클|보리|뽀리|전체)/g, '<span class="men">@$1</span>')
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
        const av = isUser
          ? '<span class="msg-av is-user" aria-hidden="true">대</span>'
          : (a ? `<span class="msg-av is-char" aria-hidden="true"><img src="${a.img}" alt="" loading="lazy" decoding="async" /></span>` : '<span class="msg-av" aria-hidden="true">·</span>');
        div.innerHTML = `
            ${av}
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
    if (filter === 'bori' || filter === 'popori' || filter === 'pickle3') return t.owner === filter;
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
            <span class="pill owner-${t.owner}"><img src="${a.img}" alt="" loading="lazy" decoding="async" />${a.name}</span>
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
    for (const p of sortParts(state.parts)) {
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

  /* ---------------- rendering: 국장·미장 브리핑 ---------------- */
  let stocksFilter = 'all';

  function fmtStockTime(ts) {
    if (!ts) return '';
    return `${fmtDay(ts)} ${fmtTime(ts)}`.trim();
  }

  function stockCardHtml(s) {
    const picks = Array.isArray(s.picks) ? s.picks : [];
    const authorName = String(s.author || '').trim();
    const isDae = isDaeAuthor(authorName);
    const isKwa = ['김과장', '뽀리', 'popori'].includes(authorName);
    const who = isDae ? 'pickle3' : isKwa ? 'popori' : 'bori';
    const whoLabel = authorName || (isDae ? '김대리' : isKwa ? '김과장' : '김부장');
    const marketKey = isDaeFlow(s) ? 'USFLOW' : (STOCK_MARKET_LABEL[s.market] ? s.market : 'KR');
    const market = STOCK_MARKET_LABEL[marketKey];
    const tone = SESSION_TONE[s.session] || 'mid';
    const sources = (Array.isArray(s.sources) ? s.sources : []).filter((x) => x && x.url);
    const pickHtml = picks.map((p) => {
      const links = stockLinks(p).map(([label, href]) =>
        `<a class="pick-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`).join('');
      const rowList = (Array.isArray(p.rows) && p.rows.length
        ? p.rows
        : [['시세', p.priceNote], ['수급', p.flowNote], ['재료', p.catalyst]])
        .filter((r) => r && r[1])
        .map(([k, v]) => `<div class="pick-row"><span>${escapeHtml(k)}</span><p>${escapeHtml(v)}</p></div>`).join('');
      return `<div class="pick">
        <div class="pick-head">
          <b class="pick-name">${escapeHtml(p.name || p.ticker || '')}</b>
          <span class="pick-ticker">${escapeHtml(p.ticker || '')}</span>
        </div>
        <div class="pick-rows">${rowList}</div>
        <div class="pick-links">${links}</div>
      </div>`;
    }).join('');
    return `<article class="stock-card" data-market="${marketKey}" data-tone="${tone}">
      <div class="sc-top">
        <span class="sc-session" data-tone="${tone}">${escapeHtml(s.session || '장중')}</span>
        <span class="sc-author ${who}">${escapeHtml(whoLabel)}</span>
        <span class="sc-market">${escapeHtml(market)}</span>
        <time class="sc-time">${escapeHtml(fmtStockTime(s.updatedAt))}</time>
      </div>
      <h4 class="sc-title">${escapeHtml(s.title || '브리핑')}</h4>
      ${s.summary ? `<p class="sc-summary">${escapeHtml(s.summary)}</p>` : ''}
      <div class="pick-list">${pickHtml || '<p class="muted">정리된 종목이 없습니다.</p>'}</div>
      ${sources.length ? `<div class="sc-sources">${sources.map((x) => `<a class="sc-source" href="${escapeHtml(x.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(x.label || '자료')} ↗</a>`).join('')}</div>` : ''}
    </article>`;
  }

  function stockMatchesFilter(s, f) {
    if (!s) return false;
    if (f === 'all') return true;
    if (f === 'USFLOW') return isDaeFlow(s);
    if (f === 'US') return s.market === 'US' && !isDaeAuthor(s.author);
    if (f === 'PICK') return s.market === 'PICK';
    return s.market === f;
  }

  const STOCK_EMPTY = {
    PICK: '아직 올라온 예비 상승 후보가 없어요.<br>김대리가 호재 스캔해서 올립니다.',
    USFLOW: '아직 김대리의 미장 수급 정리가 없어요.<br>평일 22:30~다음날 03:30 30분마다, 06:30 마감 브리핑까지 올라옵니다.',
    US: '김부장의 미장 3타임 브리핑은 2026-12-02 김대리 전담 이관으로 중지됐어요.<br>기존 브리핑 기록은 이 탭에 남아 있습니다.',
    KR: '아직 김과장의 국장 브리핑이 없어요.<br>평일 장전·장중에 올라옵니다.',
  };

  function renderStocks() {
    const box = $('#stockList');
    if (!box) return;
    const all = Array.isArray(state.stocks) ? state.stocks : [];
    const list = all
      .filter((s) => stockMatchesFilter(s, stocksFilter))
      .slice()
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    box.innerHTML = list.length
      ? list.map(stockCardHtml).join('')
      : `<div class="stock-empty">${STOCK_EMPTY[stocksFilter] || '아직 쌓인 브리핑이 없어요.<br>평일 장전·장중에 자동으로 올라옵니다.'}</div>`;
    const cnt = $('#stockCount');
    if (cnt) cnt.textContent = String(list.length);
  }

  function setupStocks() {
    const row = $('#stockFilter');
    if (!row) return;
    row.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sfilter]');
      if (!b) return;
      stocksFilter = b.dataset.sfilter;
      $$('#stockFilter .fchip').forEach((c) => c.classList.toggle('is-active', c === b));
      renderStocks();
    });
  }

  /* ---------------- rendering: 뉴스 상세 ---------------- */
  let newsFilter = 'all';

  function newsCardHtml(n) {
    const author = String(n.author || '').trim();
    const isDae = isDaeAuthor(author);
    const isKwa = ['김과장', '뽀리', 'popori'].includes(author);
    const who = isDae ? 'pickle3' : isKwa ? 'popori' : 'bori';
    const whoLabel = author || (isDae ? '김대리' : isKwa ? '김과장' : '김부장');
    const meta = n.market === 'USFLOW' || (isDae && n.market === 'US')
      ? NEWS_MARKET.USFLOW
      : (NEWS_MARKET[n.market] || (isDae ? NEWS_MARKET.PICK : NEWS_MARKET.KR));
    const tickers = (Array.isArray(n.tickers) ? n.tickers : []).filter(Boolean);
    const sources = (Array.isArray(n.sources) ? n.sources : []).filter((s) => s && s.url);
    const linkList = sources.length ? sources : (n.url ? [{ label: '원문 기사', url: n.url }] : []);
    const lead = n.lead || n.summary || '';
    return `<article class="news-card" data-market="${meta.key}">
      <div class="nc-top">
        <span class="nc-market" data-market="${meta.key}">${meta.label}</span>
        <span class="nc-author ${who}">${escapeHtml(whoLabel)}</span>
        ${n.category ? `<span class="nc-cat">${escapeHtml(n.category)}</span>` : ''}
        <time class="nc-time">${escapeHtml(fmtStockTime(n.updatedAt))}</time>
      </div>
      <h4 class="nc-title">${escapeHtml(n.title || '뉴스 브리핑')}</h4>
      ${lead ? `<p class="nc-lead">${escapeHtml(lead)}</p>` : ''}
      ${n.body ? `<div class="nc-body">${escapeHtml(n.body)}</div>` : ''}
      ${tickers.length ? `<div class="nc-tickers">${tickers.map((t) => `<span class="nc-ticker">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
      ${linkList.length ? `<div class="nc-sources">${linkList.map((s) => `<a class="nc-source" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label || '참고')} ↗</a>`).join('')}</div>` : ''}
    </article>`;
  }

  function newsMatchesFilter(n, f) {
    if (!n) return false;
    if (f === 'all') return true;
    if (f === 'USFLOW') return n.market === 'USFLOW' || (n.market === 'US' && isDaeAuthor(n.author));
    if (f === 'US') return n.market === 'US' && !isDaeAuthor(n.author);
    return n.market === f;
  }

  function renderNews() {
    const box = $('#newsList');
    if (!box) return;
    const all = Array.isArray(state.news) ? state.news : [];
    const list = all
      .filter((n) => newsMatchesFilter(n, newsFilter))
      .slice()
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    box.innerHTML = list.length
      ? list.map(newsCardHtml).join('')
      : (newsFilter === 'USFLOW'
        ? '<div class="news-empty">아직 김대리의 미장 이슈 정리가 없어요.<br>30분 수급 정리와 06:30 마감 브리핑에 함께 올라옵니다.</div>'
        : newsFilter === 'US'
          ? '<div class="news-empty">김부장의 미장 뉴스는 2026-12-02 김대리 전담 이관으로 중지됐어요.<br>기존 기록은 이 탭에 남아 있습니다.</div>'
          : '<div class="news-empty">아직 이 분류의 뉴스가 없어요.<br>다음 브리핑에서 채워집니다.</div>');
    const cnt = $('#newsCount');
    if (cnt) cnt.textContent = String(list.length);
  }

  function setupNews() {
    const row = $('#newsFilter');
    if (!row) return;
    row.addEventListener('click', (e) => {
      const b = e.target.closest('[data-nfilter]');
      if (!b) return;
      newsFilter = b.dataset.nfilter;
      $$('#newsFilter .fchip').forEach((c) => c.classList.toggle('is-active', c === b));
      renderNews();
    });
  }

  function renderAll() { renderScene(); renderRoutines(); renderChat(); renderBoard(); renderParts(); renderStocks(); renderNews(); }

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
    const toAll = /@전체/.test(text);
    if (toAll || /@(김 ?부장|보리|bori)/i.test(text)) targets.push('bori');
    if (toAll || /@(김 ?과장|뽀리|popori)/i.test(text)) targets.push('popori');
    if (toAll || /@(김 ?대리|새 ?피클|피클 ?3)/.test(text)) targets.push('pickle3');
    if (!targets.length) targets.push('bori');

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
      <h3><img class="sheet-av" src="${a.img}" alt="${a.name} 3D 캐릭터" />${a.name}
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
      ${p.id === 'prech' ? '<button type="button" class="btn primary sm" id="partGotoStocks" style="margin-top:14px">📈 예비상승 후보 바로 보기</button>' : ''}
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

    const gotoStocks = $('#partGotoStocks');
    if (gotoStocks) gotoStocks.addEventListener('click', () => {
      closeSheet();
      stocksFilter = 'PICK';
      $$('#stockFilter .fchip').forEach((c) => c.classList.toggle('is-active', c.dataset.sfilter === 'PICK'));
      setView('stocks');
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
    const gateBtn = $('#authThemeBtn');
    if (gateBtn) gateBtn.textContent = theme === 'dark' ? '🌙' : '☀️';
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
      form.hidden = !open;   // [hidden] 이 display:none 을 덮어쓰지 않도록 같이 맞춘다
      if (open) $('#tfTitle').focus();
    });
    $('#tfCancel').addEventListener('click', () => { form.classList.remove('is-open'); form.hidden = true; form.reset(); });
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
      form.hidden = true;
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
    if (tab === 'stocks') renderStocks();
    if (tab === 'news') renderNews();
  }
  function setView(view) {
    document.body.dataset.view = view;
    $$('.nav-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.view === view));
    if (view === 'chat' || view === 'board' || view === 'parts' || view === 'stocks' || view === 'news') setTab(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setupNav() {
    $('.tabs').addEventListener('click', (e) => {
      const t = e.target.closest('.tab');
      if (t) setTab(t.dataset.tab);
    });
    const expandBtn = $('#expandSideBtn');
    const applyExpand = (on) => {
      document.body.classList.toggle('is-side-expanded', on);
      if (expandBtn) {
        expandBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        expandBtn.textContent = on ? '⤡ 원래대로' : '⤢ 크게 보기';
        expandBtn.title = on ? '오피스 화면 함께 보기' : '우측 패널 크게 보기';
      }
    };
    if (expandBtn) {
      let saved = false;
      try { saved = localStorage.getItem('pickle_side_expanded') === '1'; } catch (_) {}
      applyExpand(saved);
      expandBtn.addEventListener('click', () => {
        const next = !document.body.classList.contains('is-side-expanded');
        applyExpand(next);
        try { localStorage.setItem('pickle_side_expanded', next ? '1' : '0'); } catch (_) {}
      });
    }
    $$('.nav-btn').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
    $('#sheetWrap').addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) closeSheet();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  }

  /* ---------------- 로그인 잠금 (Firebase Authentication) ---------------- */
  const AUTH_ERRORS = {
    'auth/invalid-email': '이메일 형식이 올바르지 않아요.',
    'auth/missing-password': '비밀번호를 입력해 주세요.',
    'auth/user-not-found': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/wrong-password': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/invalid-login-credentials': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/user-disabled': '이 계정은 사용 중지 상태예요.',
    'auth/too-many-requests': '시도가 너무 많아요. 잠시 뒤에 다시 시도해 주세요.',
    'auth/network-request-failed': '네트워크에 연결하지 못했어요. 연결을 확인해 주세요.',
    'auth/operation-not-allowed': 'Firebase 콘솔에서 이메일/비밀번호 로그인이 아직 꺼져 있어요.',
    'auth/configuration-not-found': 'Firebase Authentication이 아직 설정되지 않았어요. 콘솔 → Authentication → 시작하기.',
    'auth/unauthorized-domain': '이 사이트 주소가 승인된 도메인에 없어요. 콘솔 → Authentication → 설정 → 승인된 도메인에 ansankimks-cloud.github.io 추가가 필요해요.',
    'auth/admin-restricted-operation': '이 로그인 방식이 콘솔에서 막혀 있어요.',
    'auth/internal-error': 'Firebase 응답이 없어요. 잠시 뒤 다시 시도해 주세요.',
  };

  function authStatus(text, kind = '') {
    const el = $('#authStatus');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'auth-status' + (kind ? ' ' + kind : '');
  }

  function setGateBusy(busy) {
    const btn = $('#authSubmit');
    if (btn) { btn.disabled = busy; btn.textContent = busy ? '확인 중…' : '로그인'; }
    const email = $('#authEmail');
    const pw = $('#authPassword');
    if (email) email.disabled = busy;
    if (pw) pw.disabled = busy;
  }

  function updateAccountUi() {
    const mail = auth.user ? (auth.user.email || '(이메일 없음)') : '';
    const box = $('#accountEmail');
    if (box) box.textContent = mail || '—';
    const outBtn = $('#logoutBtn');
    if (outBtn) outBtn.hidden = !auth.user;
    const outBtn2 = $('#accountLogout');
    if (outBtn2) outBtn2.disabled = !auth.user;
  }

  async function signInWithEmail(email, password) {
    if (!fbAuth) {
      authStatus('로그인 모듈을 불러오지 못했어요. 새로고침해 주세요.', 'err');
      return;
    }
    setGateBusy(true);
    authStatus('로그인 확인 중…');
    try {
      await fbAuth.signInWithEmailAndPassword(email, password);
      // 성공하면 onAuthStateChanged 가 비서실을 엽니다
    } catch (err) {
      const code = String((err && err.code) || '');
      authStatus(AUTH_ERRORS[code] || `로그인하지 못했어요${code ? ` (${code})` : ''}`, 'err');
      setGateBusy(false);
    }
  }

  async function signOutUser() {
    if (!fbAuth) return;
    try {
      await fbAuth.signOut();
      toast('로그아웃했어요');
    } catch {
      toast('로그아웃하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    }
  }

  function setupAuth() {
    const form = $('#authForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const email = String($('#authEmail').value || '').trim();
        const pw = String($('#authPassword').value || '');
        if (!email || !pw) { authStatus('이메일과 비밀번호를 넣어 주세요.', 'err'); return; }
        signInWithEmail(email, pw);
      });
    }
    const gateTheme = $('#authThemeBtn');
    if (gateTheme) {
      gateTheme.addEventListener('click', () => {
        applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
      });
    }
    const outBtn = $('#logoutBtn');
    if (outBtn) outBtn.addEventListener('click', signOutUser);
    const outBtn2 = $('#accountLogout');
    if (outBtn2) {
      outBtn2.addEventListener('click', () => {
        const dlg = $('#settingsDialog');
        if (dlg && dlg.open) dlg.close();
        signOutUser();
      });
    }
  }

  /* 로그인 성공 후에만 화면을 그리고 DB에 연결합니다 */
  function startOffice() {
    if (officeStarted) return;
    officeStarted = true;
    renderAll();
    saveLocal();

    const param = new URLSearchParams(location.search).get('db');
    const saved = localStorage.getItem(LS_DB);
    const url = normalizeDbUrl(param || saved || DEFAULT_DB_URL);
    if (url && url !== saved) localStorage.setItem(LS_DB, url);
    if (url) connectDb(url, { silent: true });
    else setDbMode('demo');
  }

  function stopOffice() {
    officeStarted = false;
    clearTimeout(sync.timer);
    sync.url = '';
    sync.inflight = 0;
    sync.mode = 'demo';
    ['#isoLayer', '#routineList', '#messages', '#taskList', '#partsList', '#stockList', '#newsList']
      .forEach((sel) => { const el = $(sel); if (el) el.innerHTML = ''; });
    closeSheet();
  }

  function onAuth(user) {
    const prev = auth.mode;
    auth.user = user || null;
    auth.mode = user ? 'in' : 'out';
    updateAccountUi();

    if (user) {
      setGateBusy(false);
      authStatus('');
      document.body.dataset.auth = 'in';
      user.getIdToken().then((t) => { auth.token = t; }).catch(() => {});
      startOffice();
    } else {
      if (prev === 'in') stopOffice();
      auth.token = '';
      document.body.dataset.auth = 'out';
      setGateBusy(false);
      if (prev === 'in') authStatus('로그아웃했어요. 다시 들어오려면 로그인해 주세요.');
    }
  }

  function startAuth() {
    if (typeof firebase === 'undefined' || typeof firebase.initializeApp !== 'function') {
      setGateBusy(false);
      document.body.dataset.auth = 'out';
      authStatus('로그인 모듈을 불러오지 못했어요. 네트워크를 확인하고 새로고침해 주세요.', 'err');
      return;
    }
    try {
      if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
      fbAuth = firebase.auth();
      if (firebase.auth.Auth && firebase.auth.Auth.Persistence) {
        fbAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
      }
      // 토큰은 만료 전에 SDK가 자동 갱신합니다
      fbAuth.onIdTokenChanged((u) => {
        if (!u) { auth.token = ''; return; }
        auth.user = u;
        u.getIdToken().then((t) => { auth.token = t; }).catch(() => {});
      });
      fbAuth.onAuthStateChanged((u) => onAuth(u), (err) => {
        setGateBusy(false);
        document.body.dataset.auth = 'out';
        authStatus('로그인 상태를 확인하지 못했어요: ' + ((err && err.message) || err), 'err');
      });
    } catch (err) {
      setGateBusy(false);
      document.body.dataset.auth = 'out';
      authStatus('로그인을 시작하지 못했어요: ' + ((err && err.message) || err), 'err');
    }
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
    setupStocks();
    setupNews();
    setupAuth();
    tickClock();
    setInterval(tickClock, 20000);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && sync.url && auth.user) pull();
      if (auth.user) schedulePoll();
    });
    window.addEventListener('online', () => { if (sync.url && auth.user) pull(); });
    window.addEventListener('beforeunload', () => clearTimeout(sync.timer));

    // 인증 상태 확인이 끝날 때까지는 로그인 화면만 보여 줍니다
    setGateBusy(true);
    startAuth();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
