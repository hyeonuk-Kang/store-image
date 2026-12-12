import {
  DEMO_ACCOUNTS,
  clearAuthState,
  decodeJwtPayload,
  getAuthState,
  onAuthChange,
  renderGoogleSignInButton,
  restoreAuthState,
  saveAuthState,
  signInDemoAccount,
} from './auth.js';
import { deleteMedia, fetchGallery, fetchWhoAmI, uploadMedia } from './api.js';
import {
  driveDownloadUrl,
  driveHighResUrl,
  driveThumbnailUrl,
  driveVideoPreviewUrl,
  escapeHtml,
  formatDuration,
  formatFileSize,
  formatKstFullDateTime,
  formatKstTime,
  groupMediaByHour,
  validateUploadFile,
} from './utils.js';

const config = {
  eventTitle: '사랑하는 할머니 팔순잔치 앨범',
  eventSubtitle: '소중한 순간의 사진과 영상을 함께 나누어 주세요',
  eventDateLabel: '2026년 12월 12일',
  gasWebAppUrl: '',
  googleClientId: '',
  maxPhotoMB: 20,
  maxVideoMB: 250,
  maxBase64FallbackMB: 15,
  forceDemoMode: false,
  ...(window.ALBUM_CONFIG || {}),
};

const urlParams = new URLSearchParams(window.location.search);
const isDemoMode =
  Boolean(config.forceDemoMode) ||
  urlParams.get('demo') === '1' ||
  !String(config.gasWebAppUrl || '').trim();

let accessKey = urlParams.get('key') || '';
let allItems = [];
let visibleFlatItems = [];
let activeFilter = 'all';
let sortOrder = 'desc';
let lightboxIndex = -1;
let uploadQueue = [];
let isUploading = false;
let pendingPostLoginAction = null;

// DOM Elements
const demoBanner = document.getElementById('demoBanner');
const eventDateBadge = document.getElementById('eventDateBadge');
const eventTitleEl = document.getElementById('eventTitle');
const eventSubtitleEl = document.getElementById('eventSubtitle');
const authArea = document.getElementById('authArea');
const statsRow = document.getElementById('statsRow');
const galleryContainer = document.getElementById('galleryContainer');
const filterTabs = document.getElementById('filterTabs');
const sortSelect = document.getElementById('sortSelect');
const refreshBtn = document.getElementById('refreshBtn');
const heroUploadBtn = document.getElementById('heroUploadBtn');
const fabUploadBtn = document.getElementById('fabUploadBtn');

const authModal = document.getElementById('authModal');
const googleSignInWrap = document.getElementById('googleSignInWrap');
const gisButtonContainer = document.getElementById('gisButtonContainer');
const gisFallbackNotice = document.getElementById('gisFallbackNotice');
const demoSignInWrap = document.getElementById('demoSignInWrap');
const demoAccountsList = document.getElementById('demoAccountsList');

const uploadModal = document.getElementById('uploadModal');
const uploadLimitsDesc = document.getElementById('uploadLimitsDesc');
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const uploadQueueEl = document.getElementById('uploadQueue');
const startUploadBtn = document.getElementById('startUploadBtn');

const lightboxModal = document.getElementById('lightboxModal');
const lightboxUploader = document.getElementById('lightboxUploader');
const lightboxDate = document.getElementById('lightboxDate');
const lightboxMediaWrap = document.getElementById('lightboxMediaWrap');
const lightboxNote = document.getElementById('lightboxNote');
const lightboxDownloadLink = document.getElementById('lightboxDownloadLink');
const lightboxDeleteBtn = document.getElementById('lightboxDeleteBtn');
const lightboxPrevBtn = document.getElementById('lightboxPrevBtn');
const lightboxNextBtn = document.getElementById('lightboxNextBtn');

const keyModal = document.getElementById('keyModal');
const keyForm = document.getElementById('keyForm');
const accessKeyInput = document.getElementById('accessKeyInput');
const toastContainer = document.getElementById('toastContainer');

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3600);
}

function openModal(modalEl) {
  if (modalEl) modalEl.hidden = false;
}

function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.hidden = true;
  if (modalId === 'lightboxModal') {
    lightboxMediaWrap.innerHTML = '';
    lightboxIndex = -1;
  }
}

function canDeleteItem(item, auth) {
  if (!auth || !item) return false;
  if (auth.isAdmin) return true;
  return Boolean(auth.ownerTag && item.ownerTag && auth.ownerTag === item.ownerTag);
}

function renderAuthArea() {
  const auth = getAuthState();
  if (!auth) {
    authArea.innerHTML = `
      <button id="openLoginBtn" type="button" class="btn btn-secondary btn-sm">
        구글 로그인
      </button>
    `;
    document.getElementById('openLoginBtn')?.addEventListener('click', () => {
      openLoginModal();
    });
    return;
  }

  const initial = escapeHtml((auth.name || '나').slice(0, 1));
  const avatarHtml = auth.picture
    ? `<img src="${escapeHtml(auth.picture)}" alt="" referrerpolicy="no-referrer" />`
    : initial;
  const adminBadge = auth.isAdmin ? '<span class="admin-tag">관리자</span>' : '';

  authArea.innerHTML = `
    <div class="user-pill">
      <span class="user-avatar">${avatarHtml}</span>
      <span>${escapeHtml(auth.name)}</span>
      ${adminBadge}
    </div>
    <button id="logoutBtn" type="button" class="btn btn-ghost btn-sm">로그아웃</button>
  `;

  document.getElementById('logoutBtn')?.addEventListener('click', () => {
    clearAuthState();
    showToast('로그아웃되었습니다.');
  });
}

function openLoginModal(afterLogin = null) {
  pendingPostLoginAction = afterLogin;
  openModal(authModal);

  if (isDemoMode) {
    googleSignInWrap.hidden = true;
    demoSignInWrap.hidden = false;
    demoAccountsList.innerHTML = DEMO_ACCOUNTS.map(
      (acc) => `
      <button type="button" class="demo-account-btn" data-demo-account="${escapeHtml(acc.id)}">
        <strong>${escapeHtml(acc.name)}</strong>
        <span>${escapeHtml(acc.description)}</span>
      </button>
    `
    ).join('');

    demoAccountsList.querySelectorAll('[data-demo-account]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const accountId = btn.getAttribute('data-demo-account');
        signInDemoAccount(accountId);
        closeModal('authModal');
        showToast('체험용 구글 계정으로 로그인했습니다.', 'success');
        const next = pendingPostLoginAction;
        pendingPostLoginAction = null;
        next?.();
      });
    });
    return;
  }

  googleSignInWrap.hidden = false;
  demoSignInWrap.hidden = true;
  const rendered = renderGoogleSignInButton(
    gisButtonContainer,
    config.googleClientId,
    handleGoogleCredential
  );
  gisFallbackNotice.hidden = rendered;
}

async function handleGoogleCredential(idToken) {
  const claims = decodeJwtPayload(idToken);
  if (!claims) {
    showToast('구글 로그인 토큰을 확인하지 못했습니다.', 'error');
    return;
  }

  const tempState = saveAuthState({
    mode: 'google',
    idToken,
    name: claims.name || claims.email || '구글 사용자',
    picture: claims.picture || '',
    exp: claims.exp || 0,
    ownerTag: '',
    isAdmin: false,
  });

  try {
    const user = await fetchWhoAmI(config, {
      idToken,
      accessKey,
      isDemo: false,
    });
    if (user) {
      saveAuthState({
        ...tempState,
        name: user.name || tempState.name,
        picture: user.picture || tempState.picture,
        ownerTag: user.ownerTag || '',
        isAdmin: Boolean(user.isAdmin),
      });
    }
    closeModal('authModal');
    showToast(`${user?.name || tempState.name}님으로 로그인했습니다.`, 'success');
    const next = pendingPostLoginAction;
    pendingPostLoginAction = null;
    next?.();
  } catch (err) {
    clearAuthState();
    showToast(err.message || '로그인 확인에 실패했습니다.', 'error');
  }
}

function renderStats() {
  const total = allItems.length;
  const photos = allItems.filter((i) => !i.isVideo).length;
  const videos = allItems.filter((i) => i.isVideo).length;
  statsRow.innerHTML = `
    <span class="stat-chip">전체 <strong>${total}</strong>개</span>
    <span class="stat-chip">사진 <strong>${photos}</strong>장</span>
    <span class="stat-chip">동영상 <strong>${videos}</strong>개</span>
  `;
}

function getFilteredItems() {
  const auth = getAuthState();
  return allItems.filter((item) => {
    if (activeFilter === 'photo') return !item.isVideo;
    if (activeFilter === 'video') return item.isVideo;
    if (activeFilter === 'mine') {
      return Boolean(auth?.ownerTag && item.ownerTag === auth.ownerTag);
    }
    return true;
  });
}

function renderGallery() {
  renderStats();
  const filtered = getFilteredItems();
  const auth = getAuthState();

  if (activeFilter === 'mine' && !auth) {
    visibleFlatItems = [];
    galleryContainer.innerHTML = `
      <div class="state-box">
        <h3>내가 올린 항목을 보려면 로그인해 주세요</h3>
        <p>구글 아이디로 로그인하면 내가 올린 사진과 영상만 모아보고 삭제할 수 있습니다.</p>
        <button id="emptyLoginBtn" type="button" class="btn btn-primary btn-sm">
          구글 로그인하기
        </button>
      </div>
    `;
    document.getElementById('emptyLoginBtn')?.addEventListener('click', () => {
      openLoginModal();
    });
    return;
  }

  if (filtered.length === 0) {
    visibleFlatItems = [];
    const emptyMsg =
      allItems.length === 0
        ? '아직 올라온 사진이나 영상이 없습니다. 첫 번째 추억을 올려 주세요!'
        : '선택하신 조건에 해당하는 사진·영상이 없습니다.';
    galleryContainer.innerHTML = `
      <div class="state-box">
        <h3>표시할 항목이 없습니다</h3>
        <p>${escapeHtml(emptyMsg)}</p>
        <button id="emptyUploadBtn" type="button" class="btn btn-primary btn-sm">
          + 사진·영상 올리기
        </button>
      </div>
    `;
    document.getElementById('emptyUploadBtn')?.addEventListener('click', () => {
      handleUploadTrigger();
    });
    return;
  }

  const groups = groupMediaByHour(filtered, sortOrder);
  visibleFlatItems = [];
  let html = '';

  for (const group of groups) {
    html += `
      <section class="time-section">
        <div class="time-header">
          <h2 class="time-title">
            <span>${escapeHtml(group.label)}</span>
            <span class="time-count">${group.items.length}</span>
          </h2>
        </div>
        <div class="media-grid">
    `;

    for (const item of group.items) {
      const idx = visibleFlatItems.length;
      visibleFlatItems.push(item);

      const thumbSrc = item.demoSrc
        ? item.demoSrc
        : driveThumbnailUrl(item.id, 600);
      const isMine = Boolean(
        auth?.ownerTag && item.ownerTag && auth.ownerTag === item.ownerTag
      );
      const deletable = canDeleteItem(item, auth);
      const durationText = formatDuration(item.durationMillis);

      html += `
        <article class="media-card" data-item-id="${escapeHtml(item.id)}">
          ${isMine ? '<span class="mine-badge">내가 올림</span>' : ''}
          ${
            deletable
              ? `<button type="button" class="card-delete-btn" data-delete-id="${escapeHtml(
                  item.id
                )}" aria-label="삭제" title="삭제하기">🗑</button>`
              : ''
          }
          <button type="button" class="media-thumb-btn" data-open-index="${idx}" aria-label="${escapeHtml(
        item.name || '미디어 보기'
      )}">
            <img
              class="media-thumb-img"
              src="${escapeHtml(thumbSrc)}"
              alt="${escapeHtml(item.name || '팔순잔치 사진')}"
              loading="lazy"
            />
            ${
              item.isVideo
                ? `<span class="video-badge">▶ 동영상${
                    durationText ? ` ${escapeHtml(durationText)}` : ''
                  }</span>`
                : ''
            }
          </button>
          <div class="media-meta">
            <span class="uploader-name">${escapeHtml(item.uploaderName || '가족')}</span>
            <span class="upload-time">${escapeHtml(formatKstTime(item.createdTime))}</span>
          </div>
        </article>
      `;
    }

    html += '</div></section>';
  }

  galleryContainer.innerHTML = html;

  galleryContainer.querySelectorAll('[data-open-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-open-index'));
      openLightbox(idx);
    });
  });

  galleryContainer.querySelectorAll('[data-delete-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-delete-id');
      confirmAndDelete(id);
    });
  });
}

function openLightbox(index) {
  if (index < 0 || index >= visibleFlatItems.length) return;
  lightboxIndex = index;
  const item = visibleFlatItems[index];
  const auth = getAuthState();

  lightboxUploader.textContent = `${item.uploaderName || '가족'}님이 올린 ${
    item.isVideo ? '동영상' : '사진'
  }`;
  lightboxDate.textContent = `${formatKstFullDateTime(item.createdTime)} · ${formatFileSize(
    item.size
  )}`;

  if (item.isVideo) {
    if (item.isDemoLocalFile && item.demoSrc) {
      lightboxMediaWrap.innerHTML = `<video src="${escapeHtml(
        item.demoSrc
      )}" controls autoplay playsinline></video>`;
    } else if (item.demoSrc) {
      lightboxMediaWrap.innerHTML = `<img src="${escapeHtml(item.demoSrc)}" alt="${escapeHtml(
        item.name
      )}" />`;
    } else {
      lightboxMediaWrap.innerHTML = `<iframe src="${escapeHtml(
        driveVideoPreviewUrl(item.id)
      )}" allow="autoplay; fullscreen" allowfullscreen title="동영상 재생"></iframe>`;
    }
    lightboxNote.textContent = item.demoSrc
      ? '데모 모드 동영상 미리보기입니다.'
      : '방금 올린 동영상은 Google Drive 변환에 1~2분 정도 걸릴 수 있습니다.';
  } else {
    const src = item.demoSrc ? item.demoSrc : driveHighResUrl(item.id);
    lightboxMediaWrap.innerHTML = `<img src="${escapeHtml(src)}" alt="${escapeHtml(
      item.name || '사진 크게 보기'
    )}" />`;
    lightboxNote.textContent = item.name || '';
  }

  if (item.demoSrc) {
    lightboxDownloadLink.href = item.demoSrc;
    lightboxDownloadLink.setAttribute('download', item.name || 'media');
  } else {
    lightboxDownloadLink.href = driveDownloadUrl(item.id);
    lightboxDownloadLink.removeAttribute('download');
  }

  const deletable = canDeleteItem(item, auth);
  lightboxDeleteBtn.hidden = !deletable;
  lightboxDeleteBtn.onclick = () => confirmAndDelete(item.id);

  lightboxPrevBtn.disabled = index <= 0;
  lightboxNextBtn.disabled = index >= visibleFlatItems.length - 1;

  openModal(lightboxModal);
}

async function confirmAndDelete(fileId) {
  const target = allItems.find((i) => i.id === fileId);
  if (!target) return;

  const confirmed = window.confirm(
    `"${target.name || '선택한 항목'}"을(를) 앨범에서 삭제할까요?\n(Google Drive 휴지통으로 이동됩니다.)`
  );
  if (!confirmed) return;

  try {
    const auth = getAuthState();
    await deleteMedia(config, fileId, {
      authState: auth,
      accessKey,
      isDemo: isDemoMode,
    });
    allItems = allItems.filter((item) => item.id !== fileId);
    if (!lightboxModal.hidden) {
      closeModal('lightboxModal');
    }
    renderGallery();
    showToast('사진·영상을 삭제했습니다.', 'success');
  } catch (err) {
    if (err.code === 'TOKEN_EXPIRED' || err.code === 'UNAUTHORIZED') {
      clearAuthState();
      openLoginModal();
    }
    showToast(err.message || '삭제하지 못했습니다.', 'error');
  }
}

function handleUploadTrigger() {
  const auth = getAuthState();
  if (!auth) {
    openLoginModal(() => openUploadModal());
    return;
  }
  openUploadModal();
}

function openUploadModal() {
  uploadLimitsDesc.textContent = `사진 최대 ${config.maxPhotoMB}MB · 동영상 최대 ${config.maxVideoMB}MB까지 여러 파일을 한 번에 올릴 수 있습니다.`;
  renderUploadQueue();
  openModal(uploadModal);
}

function addFilesToQueue(fileList) {
  const files = Array.from(fileList || []);
  for (const file of files) {
    const check = validateUploadFile(file, {
      maxPhotoMB: config.maxPhotoMB,
      maxVideoMB: config.maxVideoMB,
    });
    uploadQueue.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      status: check.valid ? 'pending' : 'error',
      progress: 0,
      error: check.valid ? '' : check.message,
    });
  }
  renderUploadQueue();
}

function renderUploadQueue() {
  const hasPending = uploadQueue.some(
    (q) => q.status === 'pending' || q.status === 'error'
  );
  startUploadBtn.disabled = isUploading || !hasPending;

  if (uploadQueue.length === 0) {
    uploadQueueEl.innerHTML = '';
    return;
  }

  uploadQueueEl.innerHTML = uploadQueue
    .map((entry) => {
      let statusLabel = `${formatFileSize(entry.file.size)} · 대기 중`;
      let statusClass = '';
      if (entry.status === 'uploading') {
        statusLabel = `업로드 중 ${entry.progress}%`;
      } else if (entry.status === 'done') {
        statusLabel = '완료';
        statusClass = 'done';
      } else if (entry.status === 'error') {
        statusLabel = entry.error || '오류';
        statusClass = 'error';
      }

      return `
        <div class="queue-item">
          <div class="queue-item-top">
            <span class="queue-name">${escapeHtml(entry.file.name)}</span>
            <span class="queue-status ${statusClass}">${escapeHtml(statusLabel)}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width: ${entry.progress}%"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

async function processUploadQueue() {
  if (isUploading) return;
  const auth = getAuthState();
  if (!auth) {
    openLoginModal(() => processUploadQueue());
    return;
  }

  isUploading = true;
  renderUploadQueue();
  let successCount = 0;

  for (const entry of uploadQueue) {
    if (entry.status === 'done') continue;
    const validation = validateUploadFile(entry.file, {
      maxPhotoMB: config.maxPhotoMB,
      maxVideoMB: config.maxVideoMB,
    });
    if (!validation.valid) {
      entry.status = 'error';
      entry.error = validation.message;
      renderUploadQueue();
      continue;
    }

    entry.status = 'uploading';
    entry.error = '';
    entry.progress = 1;
    renderUploadQueue();

    try {
      const uploadedItem = await uploadMedia(config, entry.file, {
        authState: getAuthState(),
        accessKey,
        isDemo: isDemoMode,
        onProgress: (pct) => {
          entry.progress = pct;
          renderUploadQueue();
        },
      });
      entry.status = 'done';
      entry.progress = 100;
      successCount += 1;
      if (uploadedItem) {
        allItems = [uploadedItem, ...allItems];
        renderGallery();
      }
    } catch (err) {
      entry.status = 'error';
      entry.error = err.message || '업로드 실패';
      if (err.code === 'TOKEN_EXPIRED' || err.code === 'UNAUTHORIZED') {
        clearAuthState();
        showToast('구글 로그인이 만료되었습니다. 다시 로그인해 주세요.', 'error');
        break;
      }
    }
    renderUploadQueue();
  }

  isUploading = false;
  renderUploadQueue();

  if (successCount > 0) {
    showToast(`${successCount}개의 사진·영상을 올렸습니다!`, 'success');
    const allDone = uploadQueue.every((q) => q.status === 'done');
    if (allDone) {
      uploadQueue = [];
      closeModal('uploadModal');
    }
  }
}

async function loadGallery() {
  try {
    const res = await fetchGallery(config, {
      accessKey,
      isDemo: isDemoMode,
    });
    allItems = res.items || [];
    renderGallery();
  } catch (err) {
    if (err.code === 'INVALID_KEY') {
      openModal(keyModal);
    }
    galleryContainer.innerHTML = `
      <div class="state-box">
        <h3>앨범을 불러오지 못했습니다</h3>
        <p>${escapeHtml(err.message || '네트워크 상태를 확인해 주세요.')}</p>
        <button id="retryLoadBtn" type="button" class="btn btn-secondary btn-sm">다시 불러오기</button>
      </div>
    `;
    document.getElementById('retryLoadBtn')?.addEventListener('click', loadGallery);
  }
}

function setupEventListeners() {
  heroUploadBtn.addEventListener('click', handleUploadTrigger);
  fabUploadBtn.addEventListener('click', handleUploadTrigger);
  refreshBtn.addEventListener('click', () => {
    loadGallery();
    showToast('새로고침했습니다.');
  });

  filterTabs.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.getAttribute('data-filter') || 'all';
      filterTabs.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderGallery();
    });
  });

  sortSelect.addEventListener('change', () => {
    sortOrder = sortSelect.value === 'asc' ? 'asc' : 'desc';
    renderGallery();
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeModal(btn.getAttribute('data-close-modal'));
    });
  });

  [authModal, uploadModal, lightboxModal, keyModal].forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeModal(backdrop.id);
      }
    });
  });

  // Upload dropzone
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', () => {
    addFilesToQueue(fileInput.files);
    fileInput.value = '';
  });
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
  });
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    addFilesToQueue(e.dataTransfer?.files);
  });
  startUploadBtn.addEventListener('click', processUploadQueue);

  // Lightbox navigation & swipe
  lightboxPrevBtn.addEventListener('click', () => openLightbox(lightboxIndex - 1));
  lightboxNextBtn.addEventListener('click', () => openLightbox(lightboxIndex + 1));

  let touchStartX = 0;
  lightboxMediaWrap.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0]?.clientX || 0;
  });
  lightboxMediaWrap.addEventListener('touchend', (e) => {
    const endX = e.changedTouches[0]?.clientX || 0;
    const diff = endX - touchStartX;
    if (Math.abs(diff) > 48) {
      if (diff > 0) openLightbox(lightboxIndex - 1);
      else openLightbox(lightboxIndex + 1);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (lightboxModal.hidden) return;
    if (e.key === 'Escape') closeModal('lightboxModal');
    if (e.key === 'ArrowLeft') openLightbox(lightboxIndex - 1);
    if (e.key === 'ArrowRight') openLightbox(lightboxIndex + 1);
  });

  keyForm.addEventListener('submit', (e) => {
    e.preventDefault();
    accessKey = accessKeyInput.value.trim();
    closeModal('keyModal');
    loadGallery();
  });
}

function init() {
  eventDateBadge.textContent = config.eventDateLabel;
  eventTitleEl.textContent = config.eventTitle;
  eventSubtitleEl.textContent = config.eventSubtitle;
  document.title = config.eventTitle;
  demoBanner.hidden = !isDemoMode;

  restoreAuthState(isDemoMode);
  onAuthChange(() => {
    renderAuthArea();
    renderGallery();
  });

  renderAuthArea();
  setupEventListeners();
  loadGallery();
}

init();
