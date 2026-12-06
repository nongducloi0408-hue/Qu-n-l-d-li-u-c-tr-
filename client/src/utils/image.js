const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export function isSupportedImageFile(file) {
  if (!file) return false;
  if (ALLOWED_IMAGE_TYPES.has(String(file.type || '').toLowerCase())) return true;
  return /\.(jpe?g|png|webp)$/i.test(file.name || '');
}

export async function compressImageFile(file, maxDimension = 1800, quality = 0.88) {
  if (!file) return file;
  if (file.size <= 1.2 * 1024 * 1024 && file.type === 'image/jpeg') {
    return file;
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width <= maxDimension && height <= maxDimension && file.size <= 2.5 * 1024 * 1024) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        const ratio = Math.min(maxDimension / width, maxDimension / height, 1);
        const targetW = Math.max(1, Math.round(width * ratio));
        const targetH = Math.max(1, Math.round(height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, targetW, targetH);

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) {
              resolve(file);
              return;
            }
            const safeName = (file.name || 'document.jpg').replace(/\.[^.]+$/, '') + '.jpg';
            resolve(new File([blob], safeName, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          quality
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export async function captureVideoFrameAsFile(videoEl, quality = 0.9) {
  const width = videoEl.videoWidth || 1280;
  const height = videoEl.videoHeight || 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(videoEl, 0, 0, width, height);

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        resolve(new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      quality
    );
  });
}
