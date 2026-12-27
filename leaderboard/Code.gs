/** @OnlyCurrentDoc 이 시트 하나만 만질 수 있게 허락 범위를 줄인다 */
// 속지 마 말랑이: 스피드런과 무한모드 모두의 기록, 친구와 달리기 시합
// 구글 시트의 [확장 프로그램 > Apps Script]에 붙여 넣고 웹 앱으로 배포한다.
const LENGTHS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const ENDLESS = 0; // 무한모드는 방 칸에 0, 초 칸에 거리(m)를 적는다. 거리는 클수록 좋다
const TOP = 20;
const MAX_ROWS = 20000;
const NAME_RULE = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ]{1,8}$/;

// 게임이 순위를 읽을 때
function doGet() {
  return reply({ ok: true, boards: boards(readRows(recordSheet())) });
}

// 게임이 기록을 올리거나 없애거나 별명을 바꿀 때
// 한 기기는 길이마다 가장 좋은 기록 하나만 남고, 별명은 늘 마지막에 정한 것으로 나온다
function doPost(e) {
  let record;
  try {
    record = JSON.parse(e.postData.contents);
  } catch (error) {
    return reply({ ok: false, error: '기록을 읽을 수 없어요' });
  }
  if (record && record.race) return reply(race(record));
  const problem = findProblem(record);
  if (problem) return reply({ ok: false, error: problem });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = recordSheet();
    const rows = readRows(sheet);
    if (record.remove) {
      const removed = removeRows(sheet, rows, record);
      return reply({ ok: true, removed, boards: boards(readRows(sheet)) });
    }
    const name = record.name.trim();
    renameRows(sheet, rows, record.id, name);
    if (record.rename) return reply({ ok: true, boards: boards(readRows(sheet)) });
    const old = rows.findIndex(r => r.id === record.id && r.len === record.len);
    const line = [new Date(), name, record.len, record.sec, record.id];
    if (old < 0 && rows.length >= MAX_ROWS) {
      return reply({ ok: false, error: '기록 칸이 가득 찼어요' });
    }
    if (old < 0) sheet.appendRow(line);
    else if (order(record.len)(record, rows[old]) < 0) sheet.getRange(old + 2, 1, 1, 5).setValues([line]);
    SpreadsheetApp.flush();
    return reply({ ok: true, boards: boards(readRows(sheet)) });
  } finally {
    lock.releaseLock();
  }
}

// 친구와 달리기 시합: 방 번호와 두 사람의 진행 상황을 잠깐만 기억한다. 시트에는 아무것도 적지 않는다
const RACE_KEEP = 3600; // 초
const RACE_QUIET = 600; // 이만큼 소식이 없는 방의 번호는 다른 사람이 써도 된다 (초)
const CODE_RULE = /^\d{1,4}$/;
const ID_RULE = /^[a-z0-9]{8,40}$/;
const TRAIL_RULE = /^[0-9a-z]{0,1000}$/; // 친구 화면에 보여 줄, 지난 몇 초 동안 지나간 자리

function race(record) {
  if (typeof record.id !== 'string' || !ID_RULE.test(record.id)) return { ok: false, error: '기기 번호가 이상해요' };
  if (record.race === 'make' || record.race === 'join') {
    if (typeof record.name !== 'string' || !NAME_RULE.test(record.name) || !record.name.trim()) {
      return { ok: false, error: '별명을 먼저 정해 주세요' };
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      return record.race === 'make' ? makeRace(record) : joinRace(record);
    } finally {
      lock.releaseLock();
    }
  }
  if (record.race === 'sync' || record.race === 'leave') return syncRace(record);
  return { ok: false, error: '모르는 부탁이에요' };
}

function makeRace(record) {
  if (![0, 1, 2].includes(record.level)) return { ok: false, error: '없는 난이도예요' };
  const cache = CacheService.getScriptCache();
  if (record.code) {
    if (typeof record.code !== 'string' || !CODE_RULE.test(record.code)) return { ok: false, error: '방 번호는 숫자 1개부터 4개까지예요' };
    if (raceBusy(cache, record.code, record.id)) return { ok: false, error: '다른 사람이 쓰는 번호예요. 다른 번호를 정해 주세요' };
    return openRace(cache, record.code, record);
  }
  for (let i = 0; i < 20; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!cache.get('race' + code)) return openRace(cache, code, record);
  }
  return { ok: false, error: '지금은 방이 꽉 찼어요' };
}

function openRace(cache, code, record) {
  const room = { seed: Math.floor(Math.random() * 90000), level: record.level, made: Date.now(), players: [player(record)] };
  cache.put('race' + code, JSON.stringify(room), RACE_KEEP);
  cache.removeAll(['race' + code + '-0', 'race' + code + '-1']);
  return { ok: true, code, seed: room.seed, level: room.level };
}

// 내가 만들었던 방이거나, 모두 나갔거나, 오래 조용한 방이면 번호를 다시 쓸 수 있다
function raceBusy(cache, code, id) {
  const room = JSON.parse(cache.get('race' + code) || 'null');
  if (!room || room.players[0].id === id) return false;
  return room.players.some((o, i) => {
    const news = JSON.parse(cache.get('race' + code + '-' + i) || 'null') || { left: false, when: room.made || 0 };
    return !news.left && Date.now() - news.when < RACE_QUIET * 1000;
  });
}

function joinRace(record) {
  const cache = CacheService.getScriptCache();
  const text = findRace(cache, record.code);
  if (!text) return { ok: false, error: '없는 방 번호예요' };
  const room = JSON.parse(text);
  if (room.players.some(o => o.id === record.id)) return { ok: false, error: '내가 만든 방이에요. 친구에게 번호를 알려 주세요' };
  if (room.players.length > 1) return { ok: false, error: '벌써 두 명이 있는 방이에요' };
  const host = JSON.parse(cache.get('race' + record.code + '-0') || 'null');
  if (host && host.left) return { ok: false, error: '친구가 방에서 나갔어요' };
  room.players.push(player(record));
  cache.put('race' + record.code, JSON.stringify(room), RACE_KEEP);
  return { ok: true, code: record.code, seed: room.seed, level: room.level };
}

// 내 소식을 적고 친구 소식을 돌려준다. 두 사람이 서로 다른 칸에 적어서 잠그지 않아도 된다
function syncRace(record) {
  const cache = CacheService.getScriptCache();
  const text = findRace(cache, record.code);
  if (!text) return { ok: false, error: '시합 방이 닫혔어요' };
  const { players } = JSON.parse(text);
  const me = players.findIndex(o => o.id === record.id);
  if (me < 0) return { ok: false, error: '이 방에 없는 사람이에요' };
  const key = 'race' + record.code + '-';
  const news = {
    round: Number(record.round) || 0, at: Number(record.at) || 0, t: Number(record.t) || 0,
    sec: typeof record.sec === 'number' ? record.sec : null, left: record.race === 'leave', when: Date.now(),
    trail: typeof record.trail === 'string' && TRAIL_RULE.test(record.trail) ? record.trail : '',
  };
  cache.put(key + me, JSON.stringify(news), RACE_KEEP);
  const friend = players[1 - me];
  const seen = JSON.parse(cache.get(key + (1 - me)) || 'null');
  if (!friend || !seen) return { ok: true, friend: null };
  const { when, ...rest } = seen;
  return { ok: true, friend: { name: friend.name, ...rest, age: (Date.now() - when) / 1000 } };
}

function findRace(cache, code) {
  return typeof code === 'string' && CODE_RULE.test(code) ? cache.get('race' + code) : null;
}

function player(record) {
  return { id: record.id, name: record.name.trim() };
}

function findProblem(record) {
  if (!record || typeof record.id !== 'string' || !ID_RULE.test(record.id)) return '기기 번호가 이상해요';
  if (!record.rename && record.len !== ENDLESS && !LENGTHS.includes(record.len)) return '없는 스피드런이에요';
  if (record.remove) return '';
  if (typeof record.name !== 'string' || !NAME_RULE.test(record.name) || !record.name.trim()) {
    return '별명은 한글, 영어, 숫자로 8글자까지예요';
  }
  if (record.rename) return '';
  if (record.len === ENDLESS) {
    return Number.isInteger(record.sec) && record.sec > 0 && record.sec <= 20000 ? '' : '올릴 수 없는 거리예요';
  }
  // 방 하나에 1초도 안 걸리는 기록은 받지 않는다
  if (typeof record.sec !== 'number' || !(record.sec >= record.len && record.sec < 36000)) {
    return '올릴 수 없는 시간이에요';
  }
  return '';
}

// 같은 기기가 같은 길이로 올린 기록만 지운다. 줄 번호가 밀리지 않게 아래부터 지운다
function removeRows(sheet, rows, record) {
  let removed = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i].id === record.id && rows[i].len === record.len) {
      sheet.deleteRow(i + 2);
      removed++;
    }
  }
  SpreadsheetApp.flush();
  return removed;
}

function renameRows(sheet, rows, id, name) {
  rows.forEach((r, i) => {
    if (r.id === id && r.name !== name) sheet.getRange(i + 2, 2).setValue(name);
  });
  SpreadsheetApp.flush();
}

function recordSheet() {
  const book = SpreadsheetApp.getActive();
  const found = book.getSheetByName('기록');
  if (found) return found;
  const sheet = book.insertSheet('기록');
  sheet.getRange('B:B').setNumberFormat('@');
  sheet.getRange('E:E').setNumberFormat('@');
  sheet.appendRow(['날짜', '별명', '방', '초', '기기']);
  return sheet;
}

function readRows(sheet) {
  return sheet.getDataRange().getValues().slice(1).map(r => ({
    name: String(r[1]), len: Number(r[2]), sec: Number(r[3]), id: String(r[4]),
  }));
}

// 좋은 기록이 앞에 오게 하는 순서
function order(len) {
  return len === ENDLESS ? (a, b) => b.sec - a.sec : (a, b) => a.sec - b.sec;
}

// 별명이 같으면 가장 좋은 기록 하나만 보여 준다
function boards(rows) {
  const result = {};
  for (const len of [ENDLESS, ...LENGTHS]) {
    result[len] = rows.filter(r => r.len === len && r.sec > 0)
      .sort(order(len))
      .filter((r, i, all) => all.findIndex(o => o.name === r.name) === i)
      .slice(0, TOP)
      .map(r => ({ name: r.name, sec: r.sec }));
  }
  return result;
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
