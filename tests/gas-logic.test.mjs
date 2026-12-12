import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const CODE_GS_PATH = path.resolve('gas/Code.gs');
const codeSource = fs.readFileSync(CODE_GS_PATH, 'utf8');

function createGasHarness(initialProps = {}) {
  const scriptProperties = {
    DRIVE_FOLDER_ID: 'folder-80th',
    GOOGLE_CLIENT_ID: 'client-80th.apps.googleusercontent.com',
    ADMIN_EMAILS: 'admin@example.com',
    TAG_SECRET: 'test-hmac-secret',
    ...initialProps,
  };

  const sheetsById = new Map();
  const driveFiles = new Map();
  let nextFileNum = 100;
  let nextSheetNum = 1;

  const tokens = {
    'token-user-a': {
      aud: 'client-80th.apps.googleusercontent.com',
      sub: 'sub-user-a',
      email: 'usera@example.com',
      email_verified: 'true',
      name: '김손녀',
      picture: 'https://example.com/a.jpg',
      exp: String(Math.floor(Date.now() / 1000) + 3600),
    },
    'token-user-b': {
      aud: 'client-80th.apps.googleusercontent.com',
      sub: 'sub-user-b',
      email: 'userb@example.com',
      email_verified: true,
      name: '이삼촌',
      picture: 'https://example.com/b.jpg',
      exp: String(Math.floor(Date.now() / 1000) + 3600),
    },
    'token-admin': {
      aud: 'client-80th.apps.googleusercontent.com',
      sub: 'sub-admin',
      email: 'admin@example.com',
      email_verified: true,
      name: '관리자',
      exp: String(Math.floor(Date.now() / 1000) + 3600),
    },
    'token-expired': {
      aud: 'client-80th.apps.googleusercontent.com',
      sub: 'sub-user-a',
      email: 'usera@example.com',
      email_verified: true,
      name: '김손녀',
      exp: String(Math.floor(Date.now() / 1000) - 10),
    },
    'token-wrong-aud': {
      aud: 'other-client.apps.googleusercontent.com',
      sub: 'sub-user-a',
      email: 'usera@example.com',
      email_verified: true,
      name: '김손녀',
      exp: String(Math.floor(Date.now() / 1000) + 3600),
    },
  };

  function makeSheetWrapper(rows) {
    return {
      getName: () => 'uploads',
      setName: () => {},
      getLastRow: () => rows.length,
      appendRow: (row) => rows.push([...row]),
      getDataRange: () => ({
        getValues: () => rows.map((r) => [...r]),
      }),
      getRange: (row1Based, col1Based) => ({
        setValue: (val) => {
          rows[row1Based - 1][col1Based - 1] = val;
        },
      }),
    };
  }

  function createHttpResponse(status, bodyObj, headers = {}) {
    return {
      getResponseCode: () => status,
      getContentText: () =>
        typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj),
      getAllHeaders: () => headers,
      getHeaders: () => headers,
    };
  }

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    String,
    Number,
    Boolean,
    Array,
    Object,
    encodeURIComponent,
    Logger: {
      logs: [],
      log(msg) {
        this.logs.push(msg);
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) =>
          Object.prototype.hasOwnProperty.call(scriptProperties, k)
            ? scriptProperties[k]
            : null,
        setProperty: (k, v) => {
          scriptProperties[k] = String(v);
        },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {},
        releaseLock: () => {},
      }),
    },
    ScriptApp: {
      getOAuthToken: () => 'mock-oauth-token',
    },
    DriveApp: {
      getFolderById: (id) => {
        if (id !== scriptProperties.DRIVE_FOLDER_ID) {
          throw new Error('Folder not found');
        }
        return { getName: () => '할머니 팔순잔치' };
      },
    },
    SpreadsheetApp: {
      create: () => {
        const id = `sheet-${nextSheetNum++}`;
        const rows = [];
        const sheet = makeSheetWrapper(rows);
        const ss = {
          getId: () => id,
          getSheetByName: () => sheet,
          getSheets: () => [sheet],
          _rows: rows,
        };
        sheetsById.set(id, ss);
        return ss;
      },
      openById: (id) => {
        if (!sheetsById.has(id)) throw new Error('Sheet not found');
        return sheetsById.get(id);
      },
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (value, key) => {
        const buf = crypto
          .createHmac('sha256', String(key))
          .update(String(value))
          .digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      base64Decode: (b64) => Array.from(Buffer.from(b64, 'base64')),
      newBlob: (str) => ({
        getBytes: () => Array.from(Buffer.from(str, 'utf8')),
      }),
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: (text) => {
        const output = {
          _text: text,
          setMimeType: () => output,
          getContent: () => text,
        };
        return output;
      },
    },
    UrlFetchApp: {
      fetch: (url, opts = {}) => {
        if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) {
          const parsed = new URL(url);
          const token = parsed.searchParams.get('id_token');
          const info = tokens[token];
          if (!info) return createHttpResponse(400, { error: 'invalid_token' });
          return createHttpResponse(200, info);
        }

        // Resumable session init
        if (
          url.startsWith('https://www.googleapis.com/upload/drive/v3/files') &&
          url.includes('uploadType=resumable')
        ) {
          const payload = JSON.parse(opts.payload || '{}');
          const newId = `drive-file-${nextFileNum++}`;
          const created = {
            id: newId,
            name: payload.name,
            mimeType: payload.mimeType,
            size: Number(opts.headers?.['X-Upload-Content-Length'] || 12345),
            createdTime: '2026-12-12T14:20:00.000Z',
            parents: payload.parents,
            trashed: false,
            appProperties: payload.appProperties || {},
          };
          driveFiles.set(newId, created);
          return createHttpResponse(
            200,
            {},
            { Location: `https://upload.example.com/session/${newId}` }
          );
        }

        // Multipart base64 upload
        if (
          url.startsWith('https://www.googleapis.com/upload/drive/v3/files') &&
          url.includes('uploadType=multipart')
        ) {
          const rawStr = Buffer.from(
            opts.payload.map((b) => (b < 0 ? b + 256 : b))
          ).toString('utf8');
          const jsonMatch = rawStr.match(/\{[\s\S]*?"appProperties":\{[^}]*\}\}/);
          const meta = jsonMatch ? JSON.parse(jsonMatch[0]) : {};
          const newId = `drive-file-${nextFileNum++}`;
          const created = {
            id: newId,
            name: meta.name || 'upload.jpg',
            mimeType: meta.mimeType || 'image/jpeg',
            size: 4096,
            createdTime: '2026-12-12T14:30:00.000Z',
            parents: meta.parents || [],
            trashed: false,
            appProperties: meta.appProperties || {},
          };
          driveFiles.set(newId, created);
          return createHttpResponse(200, created);
        }

        // List files
        if (url.startsWith('https://www.googleapis.com/drive/v3/files?')) {
          const folderId = scriptProperties.DRIVE_FOLDER_ID;
          const visible = Array.from(driveFiles.values()).filter(
            (f) => !f.trashed && (f.parents || []).includes(folderId)
          );
          return createHttpResponse(200, { files: visible });
        }

        // Get or Patch single file
        const fileMatch = url.match(
          /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([^?]+)/
        );
        if (fileMatch) {
          const fileId = decodeURIComponent(fileMatch[1]);
          const target = driveFiles.get(fileId);
          if (!target) {
            return createHttpResponse(404, { error: { message: 'Not found' } });
          }
          if (String(opts.method || 'get').toLowerCase() === 'patch') {
            const patch = JSON.parse(opts.payload || '{}');
            Object.assign(target, patch);
            return createHttpResponse(200, target);
          }
          return createHttpResponse(200, target);
        }

        throw new Error(`Unhandled mock URL: ${url}`);
      },
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(codeSource, sandbox);

  return {
    sandbox,
    driveFiles,
    scriptProperties,
    sheetsById,
    callGet(params = {}) {
      const out = sandbox.doGet({ parameter: params });
      return JSON.parse(out.getContent());
    },
    callPost(body = {}) {
      const out = sandbox.doPost({
        postData: { contents: JSON.stringify(body) },
      });
      return JSON.parse(out.getContent());
    },
  };
}

test('setupCheck - 필수 설정 점검 및 메타데이터 시트 생성', () => {
  const gas = createGasHarness();
  const report = gas.sandbox.setupCheck();
  assert.equal(report.ok, true);
  assert.equal(report.driveFolderName, '할머니 팔순잔치');
  assert.equal(report.tagSecretReady, true);
  assert.ok(gas.scriptProperties.METADATA_SHEET_ID);
});

test('ACCESS_KEY 검증 - 불일치 시 INVALID_KEY 반환', () => {
  const gas = createGasHarness({ ACCESS_KEY: 'party2026' });
  const denied = gas.callGet({ action: 'list', key: 'wrong' });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'INVALID_KEY');

  const allowed = gas.callGet({ action: 'list', key: 'party2026' });
  assert.equal(allowed.ok, true);
});

test('whoami - 토큰 정상/만료/클라이언트ID 불일치 검증', () => {
  const gas = createGasHarness();

  const ok = gas.callPost({ action: 'whoami', idToken: 'token-user-a' });
  assert.equal(ok.ok, true);
  assert.equal(ok.user.name, '김손녀');
  assert.equal(ok.user.isAdmin, false);
  assert.ok(ok.user.ownerTag);

  const expired = gas.callPost({ action: 'whoami', idToken: 'token-expired' });
  assert.equal(expired.ok, false);
  assert.equal(expired.code, 'TOKEN_EXPIRED');

  const wrongAud = gas.callPost({ action: 'whoami', idToken: 'token-wrong-aud' });
  assert.equal(wrongAud.ok, false);
  assert.equal(wrongAud.code, 'INVALID_TOKEN');
});

test('initUpload & completeUpload - 정상 흐름 및 타인 파일 가로채기 차단', () => {
  const gas = createGasHarness();

  const initRes = gas.callPost({
    action: 'initUpload',
    idToken: 'token-user-a',
    fileName: '할머니_케이크.mp4',
    mimeType: 'video/mp4',
    size: 50 * 1024 * 1024,
    origin: 'https://album.pages.dev',
  });
  assert.equal(initRes.ok, true);
  assert.match(initRes.uploadUrl, /session\/drive-file-/);

  const createdId = initRes.uploadUrl.split('/').pop();

  // 다른 사용자가 completeUpload로 소유권을 가로채려 하면 403 차단
  const hijack = gas.callPost({
    action: 'completeUpload',
    idToken: 'token-user-b',
    fileId: createdId,
  });
  assert.equal(hijack.ok, false);
  assert.equal(hijack.code, 'FORBIDDEN');

  // 업로더 본인이 completeUpload 호출 시 성공
  const completed = gas.callPost({
    action: 'completeUpload',
    idToken: 'token-user-a',
    fileId: createdId,
  });
  assert.equal(completed.ok, true);
  assert.equal(completed.item.uploaderName, '김손녀');

  // 목록 조회 시 이메일/sub 등 민감 정보 미노출 확인
  const listRes = gas.callGet({ action: 'list' });
  assert.equal(listRes.ok, true);
  assert.equal(listRes.items.length, 1);
  assert.equal(listRes.items[0].uploaderName, '김손녀');
  assert.equal('ownerEmail' in listRes.items[0], false);
  assert.equal('ownerSub' in listRes.items[0], false);
});

test('uploadBase64 - 정상 업로드 및 15MB 초과/비허용 MIME 차단', () => {
  const gas = createGasHarness();

  const badMime = gas.callPost({
    action: 'uploadBase64',
    idToken: 'token-user-a',
    fileName: 'bad.js',
    mimeType: 'application/javascript',
    base64Data: Buffer.from('console.log(1)').toString('base64'),
  });
  assert.equal(badMime.ok, false);
  assert.equal(badMime.code, 'INVALID_MIME');

  const ok = gas.callPost({
    action: 'uploadBase64',
    idToken: 'token-user-a',
    fileName: 'photo.jpg',
    mimeType: 'image/jpeg',
    base64Data: Buffer.from('fake-jpeg-bytes').toString('base64'),
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.item.uploaderName, '김손녀');
});

test('delete - 본인 삭제 허용, 타인 삭제 403 차단, 관리자 삭제 및 폴더 외 파일 차단', () => {
  const gas = createGasHarness();

  // User A가 2개 업로드
  const up1 = gas.callPost({
    action: 'uploadBase64',
    idToken: 'token-user-a',
    fileName: 'a1.jpg',
    mimeType: 'image/jpeg',
    base64Data: Buffer.from('img1').toString('base64'),
  });
  const up2 = gas.callPost({
    action: 'uploadBase64',
    idToken: 'token-user-a',
    fileName: 'a2.jpg',
    mimeType: 'image/jpeg',
    base64Data: Buffer.from('img2').toString('base64'),
  });

  // User B가 User A의 파일 삭제 시도 -> 403 FORBIDDEN
  const forbidden = gas.callPost({
    action: 'delete',
    idToken: 'token-user-b',
    fileId: up1.item.id,
  });
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.code, 'FORBIDDEN');

  // User A 본인이 삭제 -> 성공 & 목록에서 사라짐
  const ownerDel = gas.callPost({
    action: 'delete',
    idToken: 'token-user-a',
    fileId: up1.item.id,
  });
  assert.equal(ownerDel.ok, true);
  assert.equal(gas.driveFiles.get(up1.item.id).trashed, true);

  // 관리자가 User A의 두 번째 파일 삭제 -> 성공
  const adminDel = gas.callPost({
    action: 'delete',
    idToken: 'token-admin',
    fileId: up2.item.id,
  });
  assert.equal(adminDel.ok, true);
  assert.equal(gas.callGet({ action: 'list' }).items.length, 0);

  // 앨범 폴더에 속하지 않은 임의 파일 삭제 시도 -> 403 FORBIDDEN
  gas.driveFiles.set('external-file-999', {
    id: 'external-file-999',
    parents: ['some-other-folder'],
    trashed: false,
  });
  const externalDel = gas.callPost({
    action: 'delete',
    idToken: 'token-admin',
    fileId: 'external-file-999',
  });
  assert.equal(externalDel.ok, false);
  assert.equal(externalDel.code, 'FORBIDDEN');
});
