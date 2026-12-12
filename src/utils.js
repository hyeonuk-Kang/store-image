export const KST_TIMEZONE = 'Asia/Seoul';

const EXTENSION_MIME_MAP = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4v: 'video/x-m4v',
  '3gp': 'video/3gpp',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
};

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/bmp',
  'image/avif',
]);

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
  'video/3gpp',
  'video/x-matroska',
  'video/x-msvideo',
]);

/**
 * 파일 이름 확장자와 브라우저가 준 MIME 타입을 결합해 정확한 MIME 타입을 추론한다.
 */
export function inferMimeType(fileName = '', declaredType = '') {
  const normalizedDeclared = String(declaredType || '').trim().toLowerCase();
  if (
    normalizedDeclared &&
    (normalizedDeclared.startsWith('image/') || normalizedDeclared.startsWith('video/'))
  ) {
    return normalizedDeclared;
  }

  const extMatch = String(fileName || '')
    .trim()
    .toLowerCase()
    .match(/\.([a-z0-9]+)$/);
  if (extMatch && EXTENSION_MIME_MAP[extMatch[1]]) {
    return EXTENSION_MIME_MAP[extMatch[1]];
  }

  return normalizedDeclared || 'application/octet-stream';
}

/**
 * MIME 타입이 동영상인지 여부
 */
export function isVideoMime(mimeType = '') {
  return String(mimeType).toLowerCase().startsWith('video/');
}

/**
 * 업로드 파일의 형식과 용량을 검증한다.
 */
export function validateUploadFile(
  file,
  limits = { maxPhotoMB: 20, maxVideoMB: 250 }
) {
  if (!file) {
    return { valid: false, message: '선택된 파일이 없습니다.' };
  }

  const fileName = file.name || '';
  const mimeType = inferMimeType(fileName, file.type);
  const isImage =
    ALLOWED_IMAGE_MIMES.has(mimeType) || mimeType.startsWith('image/');
  const isVideo =
    ALLOWED_VIDEO_MIMES.has(mimeType) || mimeType.startsWith('video/');

  if (!isImage && !isVideo) {
    return {
      valid: false,
      mimeType,
      message: `${fileName || '파일'}: 사진(JPG, PNG, HEIC, WEBP) 또는 동영상(MP4, MOV, WEBM)만 올릴 수 있습니다.`,
    };
  }

  const size = Number(file.size || 0);
  if (size <= 0) {
    return {
      valid: false,
      mimeType,
      message: `${fileName || '파일'}: 빈 파일은 업로드할 수 없습니다.`,
    };
  }

  const maxPhotoMB = Number(limits.maxPhotoMB || 20);
  const maxVideoMB = Number(limits.maxVideoMB || 250);
  const maxBytes = (isVideo ? maxVideoMB : maxPhotoMB) * 1024 * 1024;

  if (size > maxBytes) {
    const maxLabel = isVideo ? `${maxVideoMB}MB` : `${maxPhotoMB}MB`;
    return {
      valid: false,
      mimeType,
      isVideo,
      message: `${fileName}: ${isVideo ? '동영상' : '사진'} 최대 용량(${maxLabel})을 초과했습니다. (${formatFileSize(size)})`,
    };
  }

  return {
    valid: true,
    mimeType,
    isVideo,
    message: '',
  };
}

/**
 * ISO 타임스탬프 문자열에서 KST(Asia/Seoul) 연/월/일/시/분/초 숫자를 추출한다.
 */
export function getKstParts(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: KST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }

  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour,
    minute: map.minute,
    second: map.second,
    timestamp: date.getTime(),
  };
}

function formatKoreanHour(hour24) {
  if (hour24 === 0) return '오전 12시';
  if (hour24 < 12) return `오전 ${hour24}시`;
  if (hour24 === 12) return '오후 12시';
  return `오후 ${hour24 - 12}시`;
}

function formatKoreanEndHour(startHour24) {
  const next = startHour24 + 1;
  if (next === 24) return '자정';
  if (next === 12) return '오후 12시';
  if (startHour24 === 11) return '오후 12시';
  if (startHour24 < 11) return `${next}시`;
  if (startHour24 === 12) return '1시';
  return `${next - 12}시`;
}

/**
 * KST 기준 1시간 단위 슬롯 키와 표시 라벨을 생성한다.
 */
export function formatKstHourSlot(isoString) {
  const parts = getKstParts(isoString);
  if (!parts) {
    return {
      key: 'unknown',
      label: '시간 정보 없음',
      dateLabel: '',
    };
  }

  const pad = (n) => String(n).padStart(2, '0');
  const key = `${parts.year}-${pad(parts.month)}-${pad(parts.day)}-${pad(parts.hour)}`;
  const startLabel = formatKoreanHour(parts.hour);
  const endLabel = formatKoreanEndHour(parts.hour);

  return {
    key,
    label: `${parts.month}월 ${parts.day}일 · ${startLabel} ~ ${endLabel}`,
    dateLabel: `${parts.year}년 ${parts.month}월 ${parts.day}일`,
  };
}

/**
 * KST 기준 시:분 포맷 (예: 오후 2:15)
 */
export function formatKstTime(isoString) {
  const parts = getKstParts(isoString);
  if (!parts) return '';
  const period = parts.hour < 12 ? '오전' : '오후';
  const hour12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  const minute = String(parts.minute).padStart(2, '0');
  return `${period} ${hour12}:${minute}`;
}

/**
 * KST 기준 전체 날짜/시각 포맷 (예: 2026년 12월 12일 오후 2:15)
 */
export function formatKstFullDateTime(isoString) {
  const parts = getKstParts(isoString);
  if (!parts) return '';
  return `${parts.year}년 ${parts.month}월 ${parts.day}일 ${formatKstTime(isoString)}`;
}

/**
 * 미디어 목록을 KST 1시간 슬롯별로 그룹핑하고 지정된 순서로 정렬한다.
 */
export function groupMediaByHour(items = [], sortOrder = 'desc') {
  const direction = sortOrder === 'asc' ? 1 : -1;
  const sorted = [...items].sort((a, b) => {
    const timeA = new Date(a.createdTime || 0).getTime() || 0;
    const timeB = new Date(b.createdTime || 0).getTime() || 0;
    if (timeA !== timeB) {
      return (timeA - timeB) * direction;
    }
    return String(a.id || '').localeCompare(String(b.id || '')) * direction;
  });

  const groupsMap = new Map();
  for (const item of sorted) {
    const slot = formatKstHourSlot(item.createdTime);
    if (!groupsMap.has(slot.key)) {
      groupsMap.set(slot.key, {
        key: slot.key,
        label: slot.label,
        dateLabel: slot.dateLabel,
        items: [],
      });
    }
    groupsMap.get(slot.key).items.push(item);
  }

  return Array.from(groupsMap.values());
}

/**
 * 바이트 크기를 읽기 쉬운 문자열로 변환한다.
 */
export function formatFileSize(bytes = 0) {
  const value = Number(bytes || 0);
  if (value <= 0) return '0 B';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * 동영상 길이(ms)를 m:ss 또는 h:mm:ss로 변환한다.
 */
export function formatDuration(durationMillis) {
  const ms = Number(durationMillis || 0);
  if (!ms || ms <= 0) return '';
  const totalSeconds = Math.max(1, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

/**
 * HTML 특수 문자를 이스케이프해 XSS를 방지한다.
 */
export function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function driveThumbnailUrl(fileId, width = 600) {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${width}`;
}

export function driveHighResUrl(fileId) {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`;
}

export function driveVideoPreviewUrl(fileId) {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

export function driveDownloadUrl(fileId) {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}&confirm=t`;
}

/**
 * 단일 항목 ID의 선택 상태를 토글한 새 Set을 반환한다.
 */
export function toggleSelectId(selectedSet, id) {
  const next = new Set(selectedSet);
  if (next.has(id)) {
    next.delete(id);
  } else if (id) {
    next.add(id);
  }
  return next;
}

/**
 * 표시된 ID 목록 전체가 선택되어 있으면 모두 해제하고, 아니면 모두 추가한 새 Set을 반환한다.
 */
export function toggleSelectAll(selectedSet, visibleIds = []) {
  const next = new Set(selectedSet);
  const validIds = visibleIds.filter(Boolean);
  if (validIds.length === 0) return next;

  const allSelected = validIds.every((id) => next.has(id));
  if (allSelected) {
    for (const id of validIds) {
      next.delete(id);
    }
  } else {
    for (const id of validIds) {
      next.add(id);
    }
  }
  return next;
}

/**
 * 현재 표시된 항목 기준 선택 상태 요약을 계산한다.
 */
export function getSelectionState(selectedSet, visibleIds = []) {
  const validIds = visibleIds.filter(Boolean);
  const totalVisibleCount = validIds.length;
  let selectedVisibleCount = 0;
  for (const id of validIds) {
    if (selectedSet.has(id)) {
      selectedVisibleCount += 1;
    }
  }
  return {
    selectedVisibleCount,
    totalVisibleCount,
    allSelected: totalVisibleCount > 0 && selectedVisibleCount === totalVisibleCount,
    someSelected: selectedVisibleCount > 0,
  };
}

/**
 * 더 이상 목록에 존재하지 않는 ID를 선택 집합에서 정리한다.
 */
export function pruneSelectedIds(selectedSet, items = []) {
  const existingIds = new Set(items.map((item) => item?.id).filter(Boolean));
  const next = new Set();
  for (const id of selectedSet) {
    if (existingIds.has(id)) {
      next.add(id);
    }
  }
  return next;
}

export const DOWNLOADED_STORAGE_KEY = 'grandma_80th_album_downloaded_v1';

/**
 * localStorage 등 Storage에서 다운로드 완료한 파일 ID 집합을 복원한다.
 */
export function loadDownloadedIds(storage, key = DOWNLOADED_STORAGE_KEY) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return new Set();
    const raw = storage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v) => typeof v === 'string' && v.length > 0));
  } catch {
    return new Set();
  }
}

/**
 * 다운로드 완료한 파일 ID 집합을 Storage에 저장한다.
 */
export function saveDownloadedIds(
  storage,
  idSet,
  key = DOWNLOADED_STORAGE_KEY
) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(key, JSON.stringify(Array.from(idSet || [])));
    return true;
  } catch {
    return false;
  }
}

/**
 * 하나 이상의 ID를 다운로드 완료 집합에 추가한 새 Set을 반환한다.
 */
export function markDownloadedIds(downloadedSet, ids) {
  const next = new Set(downloadedSet);
  const list = Array.isArray(ids) ? ids : [ids];
  for (const id of list) {
    if (typeof id === 'string' && id.length > 0) {
      next.add(id);
    }
  }
  return next;
}

/**
 * 표시 목록 중 아직 다운로드 완료되지 않은 항목의 ID 배열을 반환한다.
 */
export function getUndownloadedIds(items = [], downloadedSet = new Set()) {
  const result = [];
  for (const item of items) {
    if (item?.id && !downloadedSet.has(item.id)) {
      result.push(item.id);
    }
  }
  return result;
}
