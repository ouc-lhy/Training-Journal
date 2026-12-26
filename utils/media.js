const { LIMITS } = require('./constants');

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getFs() {
  return wx.getFileSystemManager();
}

function getMediaDir() {
  return `${wx.env.USER_DATA_PATH}/fitness_media`;
}

function ensureMediaDir() {
  const fs = getFs();
  const dir = getMediaDir();
  try {
    fs.accessSync(dir);
  } catch (error) {
    fs.mkdirSync(dir, true);
  }
  return dir;
}

function getFileSize(filePath) {
  try {
    const stat = getFs().statSync(filePath);
    return typeof stat.size === 'number' ? stat.size : null;
  } catch (error) {
    return null;
  }
}

function getImageInfoAsync(src) {
  return new Promise((resolve, reject) => {
    wx.getImageInfo({
      src,
      success: resolve,
      fail: () => reject(new Error('无法读取图片信息'))
    });
  });
}

function compressImageAsync(src, compressedWidth, compressedHeight) {
  return new Promise((resolve, reject) => {
    wx.compressImage({
      src,
      quality: 85,
      compressedWidth,
      compressedHeight,
      success: resolve,
      fail: () => reject(new Error('图片压缩失败'))
    });
  });
}

function copyFileAsync(src, dest) {
  return new Promise((resolve, reject) => {
    getFs().copyFile({
      srcPath: src,
      destPath: dest,
      success: resolve,
      fail: () => reject(new Error('图片保存失败'))
    });
  });
}

function removePersistedFiles(paths) {
  if (!paths || !paths.length) return;
  const fs = getFs();
  (paths || []).forEach((path) => {
    if (!path) return;
    try {
      fs.unlinkSync(path);
    } catch (error) {
      // 已经不存在或清理失败都不影响已保存的数据。
    }
  });
}

function imageTypeToExtension(type) {
  const normalized = String(type || '').toLowerCase();
  if (normalized === 'jpeg' || normalized === 'jpg') return 'jpg';
  if (normalized === 'png') return 'png';
  return null;
}

async function validateImageFile(file) {
  if (!file || !file.tempFilePath) throw new Error('图片文件无效');
  if (typeof file.size === 'number' && file.size > LIMITS.maxImageBytes) {
    throw new Error('单张原图不能超过 5 MB');
  }
  const size = typeof file.size === 'number' ? file.size : getFileSize(file.tempFilePath);
  if (size !== null && size > LIMITS.maxImageBytes) throw new Error('单张原图不能超过 5 MB');
  const info = await getImageInfoAsync(file.tempFilePath);
  if (!imageTypeToExtension(info.type)) throw new Error('仅支持 JPG 或 PNG 图片');
  return { ...file, imageInfo: info };
}

async function persistSelectedImage(fileOrPath) {
  const src = typeof fileOrPath === 'string' ? fileOrPath : fileOrPath.tempFilePath;
  const beforeInfo = await getImageInfoAsync(src);
  const extension = imageTypeToExtension(beforeInfo.type);
  if (!extension) throw new Error('仅支持 JPG 或 PNG 图片');
  const size = typeof fileOrPath === 'object' && typeof fileOrPath.size === 'number'
    ? fileOrPath.size
    : getFileSize(src);
  if (size !== null && size > LIMITS.maxImageBytes) throw new Error('单张原图不能超过 5 MB');

  let finalSource = src;
  const longEdge = Math.max(beforeInfo.width, beforeInfo.height);
  if (longEdge > LIMITS.maxImageEdge) {
    const scale = LIMITS.maxImageEdge / longEdge;
    const targetWidth = Math.max(1, Math.round(beforeInfo.width * scale));
    const targetHeight = Math.max(1, Math.round(beforeInfo.height * scale));
    const compressed = await compressImageAsync(src, targetWidth, targetHeight);
    finalSource = compressed.tempFilePath;
  }

  const afterInfo = await getImageInfoAsync(finalSource);
  const finalExtension = imageTypeToExtension(afterInfo.type) || extension;
  if (!finalExtension) throw new Error('仅支持 JPG 或 PNG 图片');
  if (Math.max(afterInfo.width, afterInfo.height) > LIMITS.maxImageEdge) {
    throw new Error('图片压缩失败：长边仍超过 1280 像素');
  }

  const dir = ensureMediaDir();
  const destination = `${dir}/img_${uid('m')}.${finalExtension}`;
  await copyFileAsync(finalSource, destination);
  return destination;
}

async function persistSelectedImages(filesOrPaths) {
  const created = [];
  try {
    for (let i = 0; i < filesOrPaths.length; i += 1) {
      const path = await persistSelectedImage(filesOrPaths[i]);
      created.push(path);
    }
    return created;
  } catch (error) {
    removePersistedFiles(created);
    throw error;
  }
}

module.exports = {
  ensureMediaDir,
  getFileSize,
  removePersistedFiles,
  validateImageFile,
  persistSelectedImage,
  persistSelectedImages
};
