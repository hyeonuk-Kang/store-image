import { inferMimeType } from './utils.js';
import {
  demoDeleteMedia,
  demoFetchGallery,
  demoUploadMedia,
} from './demo-api.js';

function makeApiError(data, fallbackMessage) {
  const err = new Error(data?.message || fallbackMessage || '요청 처리 중 오류가 발생했습니다.');
  err.code = data?.code || 'UNKNOWN_ERROR';
  err.status = data?.status || 500;
  return err;
}

async function parseGasJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw makeApiError(
      { code: 'INVALID_RESPONSE', status: response.status || 500 },
      '서버 응답을 해석할 수 없습니다. GAS 배포 상태를 확인해 주세요.'
    );
  }
}

async function postToGas(config, payload, accessKey = '') {
  const body = {
    ...payload,
    ...(accessKey ? { key: accessKey } : {}),
  };

  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      // GAS는 application/json 요청 시 CORS preflight가 실패하므로 text/plain으로 전송한다.
      const response = await fetch(config.gasWebAppUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(body),
      });

      if (response.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }

      const data = await parseGasJson(response);
      if (!data?.ok) {
        const apiErr = makeApiError(data, '요청을 처리하지 못했습니다.');
        if (Number(apiErr.status) >= 500 && attempt === 0) {
          lastErr = apiErr;
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw apiErr;
      }
      return data;
    } catch (err) {
      lastErr = err;
      const isTransient = !err?.code || Number(err?.status) >= 500;
      if (attempt === 0 && isTransient) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function fetchGallery(config, { accessKey = '', isDemo = false } = {}) {
  if (isDemo) {
    return demoFetchGallery();
  }

  const url = new URL(config.gasWebAppUrl);
  url.searchParams.set('action', 'list');
  if (accessKey) {
    url.searchParams.set('key', accessKey);
  }

  const response = await fetch(url.toString(), { method: 'GET' });
  const data = await parseGasJson(response);
  if (!data?.ok) {
    throw makeApiError(data, '갤러리 목록을 불러오지 못했습니다.');
  }
  return data;
}

export async function fetchWhoAmI(config, { idToken, accessKey = '', isDemo = false }) {
  if (isDemo) {
    return null;
  }
  const data = await postToGas(
    config,
    { action: 'whoami', idToken },
    accessKey
  );
  return data.user;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
}

function uploadDirectPut(uploadUrl, file, mimeType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(96, Math.round((event.loaded / event.total) * 96));
        onProgress?.(percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          resolve(parsed);
        } catch {
          reject(new Error('Drive 업로드 응답을 해석할 수 없습니다.'));
        }
      } else {
        const err = new Error(`Drive 업로드 실패 (${xhr.status})`);
        err.httpStatus = xhr.status;
        reject(err);
      }
    };

    xhr.onerror = () => {
      const err = new Error('직접 업로드 중 네트워크 또는 CORS 오류가 발생했습니다.');
      err.isNetworkOrCors = true;
      reject(err);
    };

    xhr.send(file);
  });
}

/**
 * 1차: Google Drive Resumable Direct Upload (대용량 동영상 최대 250MB 지원)
 * 2차 Fallback: 네트워크/CORS 실패 & 15MB 이하 파일은 GAS Base64 업로드로 자동 전환
 */
export async function uploadMedia(
  config,
  file,
  { authState, accessKey = '', isDemo = false, onProgress } = {}
) {
  if (isDemo) {
    return demoUploadMedia(file, authState, onProgress);
  }

  if (!authState?.idToken) {
    throw makeApiError(
      { code: 'UNAUTHORIZED', status: 401 },
      '구글 로그인 후 업로드할 수 있습니다.'
    );
  }

  const mimeType = inferMimeType(file.name, file.type);
  const maxFallbackBytes = Number(config.maxBase64FallbackMB || 15) * 1024 * 1024;

  try {
    onProgress?.(3);
    const initResult = await postToGas(
      config,
      {
        action: 'initUpload',
        idToken: authState.idToken,
        fileName: file.name,
        mimeType,
        size: file.size,
        origin: window.location.origin,
      },
      accessKey
    );

    const driveFile = await uploadDirectPut(
      initResult.uploadUrl,
      file,
      mimeType,
      onProgress
    );

    if (!driveFile?.id) {
      throw new Error('업로드된 파일 ID를 확인하지 못했습니다.');
    }

    onProgress?.(98);
    const completed = await postToGas(
      config,
      {
        action: 'completeUpload',
        idToken: authState.idToken,
        fileId: driveFile.id,
      },
      accessKey
    );
    onProgress?.(100);
    return completed.item;
  } catch (err) {
    const canFallback =
      err?.isNetworkOrCors && file.size <= maxFallbackBytes;
    if (!canFallback) {
      throw err;
    }

    onProgress?.(20);
    const base64Data = await readFileAsBase64(file);
    onProgress?.(60);
    const uploaded = await postToGas(
      config,
      {
        action: 'uploadBase64',
        idToken: authState.idToken,
        fileName: file.name,
        mimeType,
        base64Data,
      },
      accessKey
    );
    onProgress?.(100);
    return uploaded.item;
  }
}

export async function deleteMedia(
  config,
  fileId,
  { authState, accessKey = '', isDemo = false } = {}
) {
  if (isDemo) {
    return demoDeleteMedia(fileId, authState);
  }

  if (!authState?.idToken) {
    throw makeApiError(
      { code: 'UNAUTHORIZED', status: 401 },
      '구글 로그인 후 삭제할 수 있습니다.'
    );
  }

  return postToGas(
    config,
    {
      action: 'delete',
      idToken: authState.idToken,
      fileId,
    },
    accessKey
  );
}
