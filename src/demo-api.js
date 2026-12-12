import { inferMimeType, isVideoMime } from './utils.js';

function createSvgDataUrl(bgStart, bgEnd, accent, title, subtitle) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgStart}"/>
        <stop offset="100%" stop-color="${bgEnd}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="600" fill="url(#g)"/>
    <circle cx="650" cy="120" r="140" fill="${accent}" opacity="0.18"/>
    <circle cx="140" cy="490" r="170" fill="${accent}" opacity="0.14"/>
    <rect x="64" y="64" width="672" height="472" rx="28" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="3"/>
    <text x="400" y="285" text-anchor="middle" font-family="serif" font-size="42" font-weight="700" fill="#2A211B">${title}</text>
    <text x="400" y="345" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#5A4A3F">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

let demoItems = [
  {
    id: 'demo-1',
    name: '식전_가족_단체사진.jpg',
    mimeType: 'image/jpeg',
    isVideo: false,
    size: 2450120,
    createdTime: '2026-12-12T13:18:00+09:00',
    width: 1600,
    height: 1200,
    durationMillis: 0,
    uploaderName: '김손녀 (나)',
    ownerTag: 'demo-tag-granddaughter',
    demoSrc: createSvgDataUrl('#F7E8D0', '#EED3AE', '#B67B34', '할머니와 식전 기념촬영', '오후 1시 18분 · 김손녀'),
  },
  {
    id: 'demo-2',
    name: '한복_입으신_할머니.jpg',
    mimeType: 'image/jpeg',
    isVideo: false,
    size: 3120400,
    createdTime: '2026-12-12T13:45:00+09:00',
    width: 1200,
    height: 1600,
    durationMillis: 0,
    uploaderName: '이삼촌 (다른 가족)',
    ownerTag: 'demo-tag-uncle',
    demoSrc: createSvgDataUrl('#F5DFDB', '#E8B8B0', '#C45546', '고운 한복 차림의 할머니', '오후 1시 45분 · 이삼촌'),
  },
  {
    id: 'demo-3',
    name: '팔순_케이크_점화식.jpg',
    mimeType: 'image/jpeg',
    isVideo: false,
    size: 2890000,
    createdTime: '2026-12-12T14:12:00+09:00',
    width: 1600,
    height: 1200,
    durationMillis: 0,
    uploaderName: '김손녀 (나)',
    ownerTag: 'demo-tag-granddaughter',
    demoSrc: createSvgDataUrl('#FCE9C8', '#F2C98A', '#B67B34', '팔순 축하 케이크 촛불', '오후 2시 12분 · 김손녀'),
  },
  {
    id: 'demo-4',
    name: '축하_건배사_영상.mp4',
    mimeType: 'video/mp4',
    isVideo: true,
    size: 18450000,
    createdTime: '2026-12-12T14:27:00+09:00',
    width: 1920,
    height: 1080,
    durationMillis: 42000,
    uploaderName: '이삼촌 (다른 가족)',
    ownerTag: 'demo-tag-uncle',
    demoSrc: createSvgDataUrl('#EAE4DC', '#D4C7B8', '#5E4B3C', '온 가족 축하 건배사', '동영상 0:42 · 이삼촌'),
  },
  {
    id: 'demo-5',
    name: '손주들_헌화_순간.jpg',
    mimeType: 'image/jpeg',
    isVideo: false,
    size: 2150000,
    createdTime: '2026-12-12T14:49:00+09:00',
    width: 1600,
    height: 1200,
    durationMillis: 0,
    uploaderName: '박고모',
    ownerTag: 'demo-tag-aunt',
    demoSrc: createSvgDataUrl('#E6EDE4', '#C7D9C4', '#4B7250', '손주들의 꽃다발 전달', '오후 2시 49분 · 박고모'),
  },
  {
    id: 'demo-6',
    name: '할머니_건강하세요_인사.jpg',
    mimeType: 'image/jpeg',
    isVideo: false,
    size: 1980000,
    createdTime: '2026-12-12T15:15:00+09:00',
    width: 1600,
    height: 1200,
    durationMillis: 0,
    uploaderName: '김손녀 (나)',
    ownerTag: 'demo-tag-granddaughter',
    demoSrc: createSvgDataUrl('#F8E4D9', '#EAC3AE', '#C45546', '만수무강 감사 인사', '오후 3시 15분 · 김손녀'),
  },
];

function createApiError(code, message, status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

export async function demoFetchGallery() {
  await new Promise((r) => setTimeout(r, 150));
  return {
    ok: true,
    items: demoItems.map((item) => ({ ...item })),
    serverTime: new Date().toISOString(),
  };
}

export async function demoUploadMedia(file, authState, onProgress) {
  if (!authState?.ownerTag) {
    throw createApiError('UNAUTHORIZED', '구글 로그인 후 업로드할 수 있습니다.', 401);
  }

  for (const pct of [15, 45, 78, 100]) {
    onProgress?.(pct);
    await new Promise((r) => setTimeout(r, 90));
  }

  const mimeType = inferMimeType(file.name, file.type);
  const isVideo = isVideoMime(mimeType);
  const objectUrl = URL.createObjectURL(file);

  const newItem = {
    id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    mimeType,
    isVideo,
    size: file.size,
    createdTime: new Date().toISOString(),
    width: 1600,
    height: 1200,
    durationMillis: isVideo ? 15000 : 0,
    uploaderName: authState.name,
    ownerTag: authState.ownerTag,
    demoSrc: objectUrl,
    isDemoLocalFile: true,
  };

  demoItems = [newItem, ...demoItems];
  return { ...newItem };
}

export async function demoDeleteMedia(fileId, authState) {
  if (!authState?.ownerTag) {
    throw createApiError('UNAUTHORIZED', '구글 로그인 후 삭제할 수 있습니다.', 401);
  }

  await new Promise((r) => setTimeout(r, 150));
  const target = demoItems.find((item) => item.id === fileId);
  if (!target) {
    throw createApiError('NOT_FOUND', '이미 삭제되었거나 찾을 수 없는 파일입니다.', 404);
  }

  if (target.ownerTag !== authState.ownerTag && !authState.isAdmin) {
    throw createApiError(
      'FORBIDDEN',
      '본인이 올린 사진·영상만 삭제할 수 있습니다.',
      403
    );
  }

  demoItems = demoItems.filter((item) => item.id !== fileId);
  return { ok: true, fileId };
}
