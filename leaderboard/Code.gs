/** @OnlyCurrentDoc 이 시트 하나만 만질 수 있게 허락 범위를 줄인다 */
// 속지 마 말랑이: 스피드런 모두의 기록
// 구글 시트의 [확장 프로그램 > Apps Script]에 붙여 넣고 웹 앱으로 배포한다.
const LENGTHS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const TOP = 20;
const MAX_ROWS = 20000;
const NAME_RULE = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ]{1,8}$/;

// 게임이 순위를 읽을 때
function doGet() {
  return reply({ ok: true, boards: boards(readRows(recordSheet())) });
}

// 게임이 기록을 올리거나 없애거나 별명을 바꿀 때
// 한 기기는 길이마다 가장 빠른 기록 하나만 남고, 별명은 늘 마지막에 정한 것으로 나온다
function doPost(e) {
  let record;
  try {
    record = JSON.parse(e.postData.contents);
  } catch (error) {
    return reply({ ok: false, error: '기록을 읽을 수 없어요' });
  }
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
    else if (record.sec < rows[old].sec) sheet.getRange(old + 2, 1, 1, 5).setValues([line]);
    SpreadsheetApp.flush();
    return reply({ ok: true, boards: boards(readRows(sheet)) });
  } finally {
    lock.releaseLock();
  }
}

function findProblem(record) {
  if (!record || typeof record.id !== 'string' || !/^[a-z0-9]{8,40}$/.test(record.id)) return '기기 번호가 이상해요';
  if (!record.rename && !LENGTHS.includes(record.len)) return '없는 스피드런이에요';
  if (record.remove) return '';
  if (typeof record.name !== 'string' || !NAME_RULE.test(record.name) || !record.name.trim()) {
    return '별명은 한글, 영어, 숫자로 8글자까지예요';
  }
  if (record.rename) return '';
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

// 별명이 같으면 가장 빠른 기록 하나만 보여 준다
function boards(rows) {
  const result = {};
  for (const len of LENGTHS) {
    result[len] = rows.filter(r => r.len === len && r.sec > 0)
      .sort((a, b) => a.sec - b.sec)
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
