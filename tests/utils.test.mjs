import test from 'node:test';
import assert from 'node:assert/strict';
import {
  driveDownloadUrl,
  driveHighResUrl,
  driveThumbnailUrl,
  driveVideoPreviewUrl,
  escapeHtml,
  formatDuration,
  formatFileSize,
  formatKstFullDateTime,
  formatKstHourSlot,
  formatKstTime,
  getSelectionState,
  getUndownloadedIds,
  groupMediaByHour,
  inferMimeType,
  loadDownloadedIds,
  markDownloadedIds,
  pruneSelectedIds,
  saveDownloadedIds,
  toggleSelectAll,
  toggleSelectId,
  validateUploadFile,
} from '../src/utils.js';

test('KST 시간대 1시간 슬롯 포맷 - 자정, 정오, 날짜 경계 처리', () => {
  // 2026-12-12 15:30 UTC -> 2026-12-13 00:30 KST (자정~1시)
  const midnightSlot = formatKstHourSlot('2026-12-12T15:30:00Z');
  assert.equal(midnightSlot.key, '2026-12-13-00');
  assert.equal(midnightSlot.label, '12월 13일 · 오전 12시 ~ 1시');

  // 오전 11시 ~ 오후 12시
  const elevenAm = formatKstHourSlot('2026-12-12T11:20:00+09:00');
  assert.equal(elevenAm.key, '2026-12-12-11');
  assert.equal(elevenAm.label, '12월 12일 · 오전 11시 ~ 오후 12시');

  // 오후 12시 ~ 1시
  const noon = formatKstHourSlot('2026-12-12T12:05:00+09:00');
  assert.equal(noon.key, '2026-12-12-12');
  assert.equal(noon.label, '12월 12일 · 오후 12시 ~ 1시');

  // 오후 11시 ~ 자정
  const elevenPm = formatKstHourSlot('2026-12-12T23:59:00+09:00');
  assert.equal(elevenPm.key, '2026-12-12-23');
  assert.equal(elevenPm.label, '12월 12일 · 오후 11시 ~ 자정');
});

test('KST 시:분 및 전체 날짜/시각 포맷', () => {
  assert.equal(formatKstTime('2026-12-12T14:05:00+09:00'), '오후 2:05');
  assert.equal(
    formatKstFullDateTime('2026-12-12T09:30:00+09:00'),
    '2026년 12월 12일 오전 9:30'
  );
});

test('groupMediaByHour - 최신순 및 오래된순 그룹핑/정렬', () => {
  const items = [
    { id: '1', createdTime: '2026-12-12T13:10:00+09:00' },
    { id: '2', createdTime: '2026-12-12T14:50:00+09:00' },
    { id: '3', createdTime: '2026-12-12T14:10:00+09:00' },
  ];

  const descGroups = groupMediaByHour(items, 'desc');
  assert.equal(descGroups.length, 2);
  assert.equal(descGroups[0].key, '2026-12-12-14');
  assert.deepEqual(
    descGroups[0].items.map((i) => i.id),
    ['2', '3']
  );
  assert.equal(descGroups[1].key, '2026-12-12-13');

  const ascGroups = groupMediaByHour(items, 'asc');
  assert.equal(ascGroups[0].key, '2026-12-12-13');
  assert.deepEqual(
    ascGroups[1].items.map((i) => i.id),
    ['3', '2']
  );
});

test('MIME 추론 및 업로드 파일 유효성 검사', () => {
  assert.equal(inferMimeType('IMG_001.HEIC', ''), 'image/heic');
  assert.equal(inferMimeType('movie.MOV', ''), 'video/quicktime');

  const validPhoto = validateUploadFile({
    name: 'family.jpg',
    type: 'image/jpeg',
    size: 2 * 1024 * 1024,
  });
  assert.equal(validPhoto.valid, true);
  assert.equal(validPhoto.isVideo, false);

  const oversizedPhoto = validateUploadFile(
    { name: 'huge.jpg', type: 'image/jpeg', size: 25 * 1024 * 1024 },
    { maxPhotoMB: 20, maxVideoMB: 250 }
  );
  assert.equal(oversizedPhoto.valid, false);
  assert.match(oversizedPhoto.message, /20MB/);

  const validVideo = validateUploadFile(
    { name: 'toast.mp4', type: '', size: 120 * 1024 * 1024 },
    { maxPhotoMB: 20, maxVideoMB: 250 }
  );
  assert.equal(validVideo.valid, true);
  assert.equal(validVideo.isVideo, true);
  assert.equal(validVideo.mimeType, 'video/mp4');

  const invalidScript = validateUploadFile({
    name: 'evil.js',
    type: 'application/javascript',
    size: 500,
  });
  assert.equal(invalidScript.valid, false);
});

test('HTML 이스케이프, 크기/길이 포맷, Google Drive URL 생성', () => {
  assert.equal(
    escapeHtml('<script>alert("xss")</script>'),
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
  );
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatDuration(65000), '1:05');
  assert.equal(
    driveThumbnailUrl('abc123', 600),
    'https://drive.google.com/thumbnail?id=abc123&sz=w600'
  );
  assert.equal(
    driveHighResUrl('abc123'),
    'https://drive.google.com/thumbnail?id=abc123&sz=w1600'
  );
  assert.equal(
    driveVideoPreviewUrl('abc123'),
    'https://drive.google.com/file/d/abc123/preview'
  );
  assert.equal(
    driveDownloadUrl('abc123'),
    'https://drive.google.com/uc?export=download&id=abc123&confirm=t'
  );
});

test('체크박스 선택, 전체 선택 토글, 선택 상태 요약 및 정리', () => {
  let selected = new Set();
  selected = toggleSelectId(selected, 'a');
  selected = toggleSelectId(selected, 'b');
  assert.deepEqual(Array.from(selected), ['a', 'b']);

  selected = toggleSelectId(selected, 'a');
  assert.deepEqual(Array.from(selected), ['b']);

  const partial = getSelectionState(selected, ['a', 'b', 'c']);
  assert.equal(partial.selectedVisibleCount, 1);
  assert.equal(partial.totalVisibleCount, 3);
  assert.equal(partial.allSelected, false);
  assert.equal(partial.someSelected, true);

  // 일부 선택 상태에서 전체 선택 호출 -> 모두 선택
  selected = toggleSelectAll(selected, ['a', 'b', 'c']);
  assert.deepEqual(Array.from(selected).sort(), ['a', 'b', 'c']);
  const full = getSelectionState(selected, ['a', 'b', 'c']);
  assert.equal(full.allSelected, true);

  // 모두 선택 상태에서 전체 선택 호출 -> 표시된 항목 모두 해제
  selected = toggleSelectAll(selected, ['a', 'b', 'c']);
  assert.equal(selected.size, 0);

  // 삭제된 항목 ID 정리
  const pruned = pruneSelectedIds(new Set(['a', 'deleted-id']), [{ id: 'a' }]);
  assert.deepEqual(Array.from(pruned), ['a']);
});

test('다운로드 완료 ID 저장, 복원, 손상 JSON 복구 및 미다운로드 필터링', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };

  let downloaded = markDownloadedIds(new Set(), ['id-1', 'id-2']);
  assert.equal(saveDownloadedIds(mockStorage, downloaded), true);

  const restored = loadDownloadedIds(mockStorage);
  assert.deepEqual(Array.from(restored).sort(), ['id-1', 'id-2']);

  const undownloaded = getUndownloadedIds(
    [{ id: 'id-1' }, { id: 'id-2' }, { id: 'id-3' }],
    restored
  );
  assert.deepEqual(undownloaded, ['id-3']);

  // 손상된 JSON 방어
  mockStorage.setItem('grandma_80th_album_downloaded_v1', '{invalid-json');
  assert.equal(loadDownloadedIds(mockStorage).size, 0);
});
