/**
 * 할머니 팔순잔치 QR 공유 앨범 Google Apps Script 백엔드
 *
 * Script Properties 설정 항목:
 * - DRIVE_FOLDER_ID (필수): 공유 앨범 Google Drive 폴더 ID
 * - GOOGLE_CLIENT_ID (필수): Google OAuth 2.0 웹 클라이언트 ID
 * - ACCESS_KEY (선택): 설정 시 ?key=... 파라미터와 일치해야 접근 가능
 * - ADMIN_EMAILS (선택): 쉼표로 구분된 관리자 구글 이메일 목록
 * - ALLOWED_ORIGINS (선택): 쉼표로 구분된 허용 프론트엔드 Origin 목록
 * - METADATA_SHEET_ID (자동): 비공개 업로더 메타데이터 스프레드시트 ID
 * - TAG_SECRET (자동): ownerTag HMAC-SHA256 비밀키
 */

var MAX_PHOTO_BYTES = 20 * 1024 * 1024;
var MAX_VIDEO_BYTES = 250 * 1024 * 1024;
var MAX_BASE64_BYTES = 15 * 1024 * 1024;
var METADATA_SHEET_TITLE = '_팔순잔치앨범_메타데이터';
var METADATA_TAB_NAME = 'uploads';
var METADATA_HEADERS = [
  'fileId',
  'ownerSub',
  'ownerEmail',
  'ownerName',
  'ownerTag',
  'fileName',
  'mimeType',
  'size',
  'createdTime',
  'status',
];

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  var adminEmailsRaw = props.getProperty('ADMIN_EMAILS') || '';
  var allowedOriginsRaw = props.getProperty('ALLOWED_ORIGINS') || '';
  return {
    driveFolderId: (props.getProperty('DRIVE_FOLDER_ID') || '').trim(),
    googleClientId: (props.getProperty('GOOGLE_CLIENT_ID') || '').trim(),
    accessKey: (props.getProperty('ACCESS_KEY') || '').trim(),
    adminEmails: adminEmailsRaw
      .split(',')
      .map(function (s) {
        return s.trim().toLowerCase();
      })
      .filter(Boolean),
    allowedOrigins: allowedOriginsRaw
      .split(',')
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean),
    metadataSheetId: (props.getProperty('METADATA_SHEET_ID') || '').trim(),
    tagSecret: (props.getProperty('TAG_SECRET') || '').trim(),
  };
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function errorResponse_(status, code, message) {
  return jsonResponse_({
    ok: false,
    status: status,
    code: code,
    message: message,
  });
}

function validateAccessKey_(config, providedKey) {
  if (!config.accessKey) return true;
  return String(providedKey || '').trim() === config.accessKey;
}

function getOrCreateTagSecret_(config) {
  if (config.tagSecret) return config.tagSecret;
  var props = PropertiesService.getScriptProperties();
  var generated = Utilities.getUuid() + '-' + Utilities.getUuid();
  props.setProperty('TAG_SECRET', generated);
  config.tagSecret = generated;
  return generated;
}

function computeOwnerTag_(sub, config) {
  var secret = getOrCreateTagSecret_(config);
  var signature = Utilities.computeHmacSha256Signature(String(sub), secret);
  return signature
    .slice(0, 12)
    .map(function (b) {
      var v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? '0' + v : v;
    })
    .join('');
}

function getOrCreateMetadataSheet_(config) {
  var sheetId = config.metadataSheetId;
  var ss = null;
  if (sheetId) {
    try {
      ss = SpreadsheetApp.openById(sheetId);
    } catch (err) {
      ss = null;
    }
  }

  if (!ss) {
    ss = SpreadsheetApp.create(METADATA_SHEET_TITLE);
    sheetId = ss.getId();
    PropertiesService.getScriptProperties().setProperty(
      'METADATA_SHEET_ID',
      sheetId
    );
    config.metadataSheetId = sheetId;
  }

  var sheet = ss.getSheetByName(METADATA_TAB_NAME);
  if (!sheet) {
    sheet = ss.getSheets()[0];
    sheet.setName(METADATA_TAB_NAME);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(METADATA_HEADERS);
  }
  return sheet;
}

/**
 * GAS 에디터에서 1회 실행해 필수 설정, 드라이브 폴더 접근, 메타데이터 시트를 점검한다.
 */
function setupCheck() {
  var config = getConfig_();
  var issues = [];

  if (!config.driveFolderId) {
    issues.push('DRIVE_FOLDER_ID가 설정되지 않았습니다.');
  }
  if (!config.googleClientId) {
    issues.push('GOOGLE_CLIENT_ID가 설정되지 않았습니다.');
  }

  var folderName = '';
  if (config.driveFolderId) {
    try {
      var folder = DriveApp.getFolderById(config.driveFolderId);
      folderName = folder.getName();
    } catch (err) {
      issues.push('DRIVE_FOLDER_ID 폴더에 접근할 수 없습니다: ' + err.message);
    }
  }

  var tagSecret = getOrCreateTagSecret_(config);
  var sheet = getOrCreateMetadataSheet_(config);

  var report = {
    ok: issues.length === 0,
    driveFolderId: config.driveFolderId,
    driveFolderName: folderName,
    googleClientIdConfigured: Boolean(config.googleClientId),
    accessKeyConfigured: Boolean(config.accessKey),
    adminEmailsCount: config.adminEmails.length,
    metadataSheetId: config.metadataSheetId,
    metadataSheetRows: sheet.getLastRow(),
    tagSecretReady: Boolean(tagSecret),
    issues: issues,
  };

  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

function isAllowedMediaMime_(mimeType) {
  var mime = String(mimeType || '').trim().toLowerCase();
  return mime.indexOf('image/') === 0 || mime.indexOf('video/') === 0;
}

function isAllowedOrigin_(origin, config) {
  if (!origin) return true;
  var normalized = String(origin).trim();
  if (config.allowedOrigins.length > 0) {
    return config.allowedOrigins.indexOf(normalized) !== -1;
  }
  return (
    normalized.indexOf('https://') === 0 ||
    normalized.indexOf('http://localhost') === 0 ||
    normalized.indexOf('http://127.0.0.1') === 0
  );
}

function sanitizeFileName_(name) {
  var raw = String(name || 'media_file').trim();
  var cleaned = raw.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
  if (!cleaned) cleaned = 'media_file';
  return cleaned.slice(0, 180);
}

function verifyGoogleIdToken_(idToken, config) {
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: '구글 로그인이 필요합니다.',
    };
  }
  if (!config.googleClientId) {
    return {
      ok: false,
      status: 500,
      code: 'SERVER_MISCONFIGURED',
      message: '서버에 GOOGLE_CLIENT_ID가 설정되지 않았습니다.',
    };
  }

  var url =
    'https://oauth2.googleapis.com/tokeninfo?id_token=' +
    encodeURIComponent(String(idToken));
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  var code = resp.getResponseCode();
  var bodyText = resp.getContentText();
  var info = null;
  try {
    info = JSON.parse(bodyText);
  } catch (err) {
    info = null;
  }

  if (code !== 200 || !info || !info.sub) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_TOKEN',
      message: '구글 로그인 정보가 유효하지 않거나 만료되었습니다. 다시 로그인해 주세요.',
    };
  }

  if (String(info.aud || '') !== config.googleClientId) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_TOKEN',
      message: '클라이언트 ID가 일치하지 않는 구글 토큰입니다.',
    };
  }

  var expSec = Number(info.exp || 0);
  if (expSec && Date.now() >= expSec * 1000) {
    return {
      ok: false,
      status: 401,
      code: 'TOKEN_EXPIRED',
      message: '구글 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.',
    };
  }

  var verified =
    info.email_verified === true || String(info.email_verified) === 'true';
  if (!verified || !info.email) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_TOKEN',
      message: '이메일 인증이 완료된 구글 계정으로 로그인해 주세요.',
    };
  }

  var emailLower = String(info.email).trim().toLowerCase();
  var displayName = String(info.name || '').trim() || emailLower.split('@')[0];
  var isAdmin = config.adminEmails.indexOf(emailLower) !== -1;

  return {
    ok: true,
    user: {
      sub: String(info.sub),
      email: emailLower,
      name: displayName,
      picture: String(info.picture || ''),
      ownerTag: computeOwnerTag_(info.sub, config),
      isAdmin: isAdmin,
    },
  };
}

function driveFetchJson_(url, options) {
  var opts = options || {};
  var headers = opts.headers || {};
  headers.Authorization = 'Bearer ' + ScriptApp.getOAuthToken();
  opts.headers = headers;
  opts.muteHttpExceptions = true;

  var resp = UrlFetchApp.fetch(url, opts);
  var status = resp.getResponseCode();
  var text = resp.getContentText();
  var data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    data = { raw: text };
  }
  return {
    status: status,
    headers: resp.getAllHeaders ? resp.getAllHeaders() : resp.getHeaders(),
    data: data,
  };
}

function listDriveFolderMedia_(folderId) {
  var files = [];
  var pageToken = '';
  var query =
    "'" + folderId.replace(/'/g, "\\'") + "' in parents and trashed = false";
  var fields =
    'nextPageToken,files(id,name,mimeType,size,createdTime,imageMediaMetadata,videoMediaMetadata)';

  do {
    var url =
      'https://www.googleapis.com/drive/v3/files?q=' +
      encodeURIComponent(query) +
      '&fields=' +
      encodeURIComponent(fields) +
      '&pageSize=1000' +
      '&supportsAllDrives=true&includeItemsFromAllDrives=true' +
      (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');

    var res = driveFetchJson_(url, { method: 'get' });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(
        (res.data && res.data.error && res.data.error.message) ||
          'Google Drive 파일 목록 조회 실패 (' + res.status + ')'
      );
    }

    var batch = (res.data && res.data.files) || [];
    for (var i = 0; i < batch.length; i++) {
      var f = batch[i];
      if (isAllowedMediaMime_(f.mimeType)) {
        files.push(f);
      }
    }
    pageToken = (res.data && res.data.nextPageToken) || '';
  } while (pageToken);

  return files;
}

function readMetadataMap_(config) {
  var sheet = getOrCreateMetadataSheet_(config);
  var values = sheet.getDataRange().getValues();
  var map = {};
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var fileId = String(row[0] || '').trim();
    if (!fileId) continue;
    map[fileId] = {
      rowIndex: i + 1,
      fileId: fileId,
      ownerSub: String(row[1] || '').trim(),
      ownerEmail: String(row[2] || '').trim(),
      ownerName: String(row[3] || '').trim(),
      ownerTag: String(row[4] || '').trim(),
      status: String(row[9] || 'active').trim(),
    };
  }
  return { sheet: sheet, map: map };
}

function appendMetadataRecord_(config, file, user) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var meta = readMetadataMap_(config);
    if (meta.map[file.id]) {
      return meta.map[file.id];
    }
    meta.sheet.appendRow([
      file.id,
      user.sub,
      user.email,
      user.name,
      user.ownerTag,
      file.name || '',
      file.mimeType || '',
      Number(file.size || 0),
      file.createdTime || new Date().toISOString(),
      'active',
    ]);
    return {
      fileId: file.id,
      ownerName: user.name,
      ownerTag: user.ownerTag,
      status: 'active',
    };
  } finally {
    lock.releaseLock();
  }
}

function formatPublicMediaItem_(file, metaRecord) {
  var mime = String(file.mimeType || '').toLowerCase();
  var isVideo = mime.indexOf('video/') === 0;
  var width = 0;
  var height = 0;
  var durationMillis = 0;

  if (file.imageMediaMetadata) {
    width = Number(file.imageMediaMetadata.width || 0);
    height = Number(file.imageMediaMetadata.height || 0);
  }
  if (file.videoMediaMetadata) {
    width = Number(file.videoMediaMetadata.width || width || 0);
    height = Number(file.videoMediaMetadata.height || height || 0);
    durationMillis = Number(file.videoMediaMetadata.durationMillis || 0);
  }

  return {
    id: file.id,
    name: file.name || '',
    mimeType: file.mimeType || '',
    isVideo: isVideo,
    size: Number(file.size || 0),
    createdTime: file.createdTime || '',
    width: width,
    height: height,
    durationMillis: durationMillis,
    uploaderName: (metaRecord && metaRecord.ownerName) || '가족',
    ownerTag: (metaRecord && metaRecord.ownerTag) || '',
  };
}

function handleHealth_(config) {
  return jsonResponse_({
    ok: true,
    status: 200,
    configured: Boolean(config.driveFolderId && config.googleClientId),
    requiresAccessKey: Boolean(config.accessKey),
    serverTime: new Date().toISOString(),
  });
}

function handleList_(config, params) {
  if (!config.driveFolderId) {
    return errorResponse_(
      500,
      'SERVER_MISCONFIGURED',
      'DRIVE_FOLDER_ID가 설정되지 않았습니다.'
    );
  }
  if (!validateAccessKey_(config, params.key)) {
    return errorResponse_(
      401,
      'INVALID_KEY',
      '초대 링크 키가 올바르지 않습니다.'
    );
  }

  var driveFiles = listDriveFolderMedia_(config.driveFolderId);
  var meta = readMetadataMap_(config);

  var items = driveFiles.map(function (file) {
    return formatPublicMediaItem_(file, meta.map[file.id]);
  });

  return jsonResponse_({
    ok: true,
    status: 200,
    items: items,
    serverTime: new Date().toISOString(),
  });
}

function handleWhoAmI_(config, body) {
  var auth = verifyGoogleIdToken_(body.idToken, config);
  if (!auth.ok) {
    return errorResponse_(auth.status, auth.code, auth.message);
  }
  return jsonResponse_({
    ok: true,
    status: 200,
    user: {
      name: auth.user.name,
      picture: auth.user.picture,
      ownerTag: auth.user.ownerTag,
      isAdmin: auth.user.isAdmin,
    },
  });
}

function validateUploadRequest_(mimeType, sizeBytes) {
  if (!isAllowedMediaMime_(mimeType)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_MIME',
      message: '사진(image/*) 또는 동영상(video/*) 파일만 업로드할 수 있습니다.',
    };
  }
  var isVideo = String(mimeType).toLowerCase().indexOf('video/') === 0;
  var limit = isVideo ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES;
  var size = Number(sizeBytes || 0);
  if (size <= 0) {
    return {
      ok: false,
      status: 400,
      code: 'EMPTY_FILE',
      message: '빈 파일은 업로드할 수 없습니다.',
    };
  }
  if (size > limit) {
    return {
      ok: false,
      status: 400,
      code: 'LIMIT_EXCEEDED',
      message: isVideo
        ? '동영상은 최대 250MB까지 업로드할 수 있습니다.'
        : '사진은 최대 20MB까지 업로드할 수 있습니다.',
    };
  }
  return { ok: true };
}

function handleInitUpload_(config, body) {
  if (!config.driveFolderId) {
    return errorResponse_(
      500,
      'SERVER_MISCONFIGURED',
      'DRIVE_FOLDER_ID가 설정되지 않았습니다.'
    );
  }
  var auth = verifyGoogleIdToken_(body.idToken, config);
  if (!auth.ok) {
    return errorResponse_(auth.status, auth.code, auth.message);
  }

  var origin = String(body.origin || '').trim();
  if (!isAllowedOrigin_(origin, config)) {
    return errorResponse_(
      403,
      'FORBIDDEN_ORIGIN',
      '허용되지 않은 웹 주소(Origin)에서의 업로드 요청입니다.'
    );
  }

  var mimeType = String(body.mimeType || '').trim().toLowerCase();
  var validation = validateUploadRequest_(mimeType, body.size);
  if (!validation.ok) {
    return errorResponse_(
      validation.status,
      validation.code,
      validation.message
    );
  }

  var metadata = {
    name: sanitizeFileName_(body.fileName),
    parents: [config.driveFolderId],
    mimeType: mimeType,
    appProperties: {
      uploaderTag: auth.user.ownerTag,
    },
  };

  var headers = {
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mimeType,
    'X-Upload-Content-Length': String(Number(body.size)),
  };
  if (origin) {
    headers.Origin = origin;
  }

  var res = driveFetchJson_(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,size,createdTime,imageMediaMetadata,videoMediaMetadata',
    {
      method: 'post',
      headers: headers,
      payload: JSON.stringify(metadata),
    }
  );

  var location =
    (res.headers && (res.headers.Location || res.headers.location)) || '';
  if (res.status < 200 || res.status >= 300 || !location) {
    return errorResponse_(
      502,
      'DRIVE_INIT_FAILED',
      'Google Drive 업로드 세션을 생성하지 못했습니다.'
    );
  }

  return jsonResponse_({
    ok: true,
    status: 200,
    uploadUrl: location,
  });
}

function handleCompleteUpload_(config, body) {
  var auth = verifyGoogleIdToken_(body.idToken, config);
  if (!auth.ok) {
    return errorResponse_(auth.status, auth.code, auth.message);
  }

  var fileId = String(body.fileId || '').trim();
  if (!fileId) {
    return errorResponse_(400, 'INVALID_FILE_ID', 'fileId가 필요합니다.');
  }

  var url =
    'https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(fileId) +
    '?supportsAllDrives=true&fields=id,name,mimeType,size,createdTime,parents,trashed,appProperties,imageMediaMetadata,videoMediaMetadata';
  var res = driveFetchJson_(url, { method: 'get' });
  if (res.status < 200 || res.status >= 300 || !res.data || !res.data.id) {
    return errorResponse_(
      404,
      'FILE_NOT_FOUND',
      '업로드된 파일을 Google Drive에서 찾을 수 없습니다.'
    );
  }

  var file = res.data;
  var parents = file.parents || [];
  if (file.trashed || parents.indexOf(config.driveFolderId) === -1) {
    return errorResponse_(
      403,
      'FORBIDDEN',
      '지정된 앨범 폴더에 속한 파일이 아닙니다.'
    );
  }

  if (!isAllowedMediaMime_(file.mimeType)) {
    return errorResponse_(
      400,
      'INVALID_MIME',
      '허용되지 않는 파일 형식입니다.'
    );
  }

  var fileUploaderTag =
    (file.appProperties && file.appProperties.uploaderTag) || '';
  if (fileUploaderTag !== auth.user.ownerTag) {
    return errorResponse_(
      403,
      'FORBIDDEN',
      '업로드 소유자 확인에 실패했습니다.'
    );
  }

  var record = appendMetadataRecord_(config, file, auth.user);
  return jsonResponse_({
    ok: true,
    status: 200,
    item: formatPublicMediaItem_(file, record),
  });
}

function handleUploadBase64_(config, body) {
  if (!config.driveFolderId) {
    return errorResponse_(
      500,
      'SERVER_MISCONFIGURED',
      'DRIVE_FOLDER_ID가 설정되지 않았습니다.'
    );
  }
  var auth = verifyGoogleIdToken_(body.idToken, config);
  if (!auth.ok) {
    return errorResponse_(auth.status, auth.code, auth.message);
  }

  var mimeType = String(body.mimeType || '').trim().toLowerCase();
  if (!isAllowedMediaMime_(mimeType)) {
    return errorResponse_(
      400,
      'INVALID_MIME',
      '사진(image/*) 또는 동영상(video/*) 파일만 업로드할 수 있습니다.'
    );
  }

  var base64Data = String(body.base64Data || '').trim();
  if (!base64Data) {
    return errorResponse_(400, 'EMPTY_FILE', '파일 데이터가 비어 있습니다.');
  }

  var bytes = Utilities.base64Decode(base64Data);
  if (!bytes || bytes.length === 0) {
    return errorResponse_(400, 'EMPTY_FILE', '빈 파일은 업로드할 수 없습니다.');
  }
  if (bytes.length > MAX_BASE64_BYTES) {
    return errorResponse_(
      400,
      'LIMIT_EXCEEDED',
      '직접 전송 실패 시 대체 업로드는 최대 15MB까지만 지원됩니다.'
    );
  }

  var metadata = {
    name: sanitizeFileName_(body.fileName),
    parents: [config.driveFolderId],
    mimeType: mimeType,
    appProperties: {
      uploaderTag: auth.user.ownerTag,
    },
  };

  var boundary = 'album_boundary_' + Utilities.getUuid().replace(/-/g, '');
  var part1 = Utilities.newBlob(
    '--' +
      boundary +
      '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      '\r\n--' +
      boundary +
      '\r\nContent-Type: ' +
      mimeType +
      '\r\n\r\n'
  ).getBytes();
  var part3 = Utilities.newBlob('\r\n--' + boundary + '--').getBytes();
  var payloadBytes = part1.concat(bytes).concat(part3);

  var res = driveFetchJson_(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size,createdTime,imageMediaMetadata,videoMediaMetadata',
    {
      method: 'post',
      contentType: 'multipart/related; boundary=' + boundary,
      payload: payloadBytes,
    }
  );

  if (res.status < 200 || res.status >= 300 || !res.data || !res.data.id) {
    return errorResponse_(
      502,
      'DRIVE_UPLOAD_FAILED',
      'Google Drive에 파일을 저장하지 못했습니다.'
    );
  }

  var record = appendMetadataRecord_(config, res.data, auth.user);
  return jsonResponse_({
    ok: true,
    status: 200,
    item: formatPublicMediaItem_(res.data, record),
  });
}

function handleDelete_(config, body) {
  if (!config.driveFolderId) {
    return errorResponse_(
      500,
      'SERVER_MISCONFIGURED',
      'DRIVE_FOLDER_ID가 설정되지 않았습니다.'
    );
  }

  var auth = verifyGoogleIdToken_(body.idToken, config);
  if (!auth.ok) {
    return errorResponse_(auth.status, auth.code, auth.message);
  }

  var fileId = String(body.fileId || '').trim();
  if (!fileId) {
    return errorResponse_(400, 'INVALID_FILE_ID', '삭제할 fileId가 필요합니다.');
  }

  var getUrl =
    'https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(fileId) +
    '?supportsAllDrives=true&fields=id,parents,trashed';
  var fileRes = driveFetchJson_(getUrl, { method: 'get' });
  if (
    fileRes.status < 200 ||
    fileRes.status >= 300 ||
    !fileRes.data ||
    fileRes.data.trashed
  ) {
    return errorResponse_(
      404,
      'NOT_FOUND',
      '이미 삭제되었거나 찾을 수 없는 파일입니다.'
    );
  }

  var parents = fileRes.data.parents || [];
  if (parents.indexOf(config.driveFolderId) === -1) {
    return errorResponse_(
      403,
      'FORBIDDEN',
      '이 앨범 폴더에 속하지 않은 파일은 삭제할 수 없습니다.'
    );
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var meta = readMetadataMap_(config);
    var record = meta.map[fileId];

    if (!auth.user.isAdmin) {
      if (!record || record.ownerSub !== auth.user.sub) {
        return errorResponse_(
          403,
          'FORBIDDEN',
          '본인이 올린 사진·영상만 삭제할 수 있습니다.'
        );
      }
    }

    var trashRes = driveFetchJson_(
      'https://www.googleapis.com/drive/v3/files/' +
        encodeURIComponent(fileId) +
        '?supportsAllDrives=true',
      {
        method: 'patch',
        contentType: 'application/json; charset=UTF-8',
        payload: JSON.stringify({ trashed: true }),
      }
    );

    if (trashRes.status < 200 || trashRes.status >= 300) {
      return errorResponse_(
        502,
        'DRIVE_DELETE_FAILED',
        'Google Drive에서 파일을 삭제하지 못했습니다.'
      );
    }

    if (record && record.rowIndex) {
      meta.sheet.getRange(record.rowIndex, 10).setValue('deleted');
    }

    return jsonResponse_({
      ok: true,
      status: 200,
      fileId: fileId,
    });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  try {
    var config = getConfig_();
    var params = (e && e.parameter) || {};
    var action = String(params.action || 'list').trim();

    if (action === 'health') {
      return handleHealth_(config);
    }
    if (action === 'list') {
      return handleList_(config, params);
    }
    return errorResponse_(400, 'UNKNOWN_ACTION', '지원하지 않는 GET action입니다.');
  } catch (err) {
    return errorResponse_(
      500,
      'INTERNAL_ERROR',
      err && err.message ? err.message : '서버 내부 오류가 발생했습니다.'
    );
  }
}

function doPost(e) {
  try {
    var config = getConfig_();
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var body = null;
    try {
      body = JSON.parse(raw);
    } catch (parseErr) {
      return errorResponse_(
        400,
        'INVALID_JSON',
        '요청 JSON 형식이 올바르지 않습니다.'
      );
    }

    if (!validateAccessKey_(config, body.key)) {
      return errorResponse_(
        401,
        'INVALID_KEY',
        '초대 링크 키가 올바르지 않습니다.'
      );
    }

    var action = String(body.action || '').trim();
    if (action === 'whoami') {
      return handleWhoAmI_(config, body);
    }
    if (action === 'initUpload') {
      return handleInitUpload_(config, body);
    }
    if (action === 'completeUpload') {
      return handleCompleteUpload_(config, body);
    }
    if (action === 'uploadBase64') {
      return handleUploadBase64_(config, body);
    }
    if (action === 'delete') {
      return handleDelete_(config, body);
    }
    return errorResponse_(400, 'UNKNOWN_ACTION', '지원하지 않는 POST action입니다.');
  } catch (err) {
    return errorResponse_(
      500,
      'INTERNAL_ERROR',
      err && err.message ? err.message : '서버 내부 오류가 발생했습니다.'
    );
  }
}
