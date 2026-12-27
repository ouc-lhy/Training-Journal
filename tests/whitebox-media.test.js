const assert = require('node:assert/strict');
const { LIMITS } = require('../utils/constants');

let env;

function reset() {
  env = {
    dirExists: false,
    files: {},
    infos: {},
    compressResults: {},
    compressCalls: [],
    copies: [],
    deletions: [],
    mkdirCalls: [],
    failStat: new Set(),
    failCopy: new Set(),
    throwUnlink: new Set()
  };
}

function file(filePath, size) {
  env.files[filePath] = { size };
}

function info(filePath, value) {
  env.infos[filePath] = value;
}

global.wx = {
  env: { USER_DATA_PATH: '/user' },
  getFileSystemManager() {
    return {
      accessSync() {
        if (!env.dirExists) throw new Error('not found');
      },
      mkdirSync(dir, recursive) {
        env.mkdirCalls.push({ dir, recursive });
        env.dirExists = true;
      },
      statSync(filePath) {
        if (env.failStat.has(filePath)) throw new Error('stat failed');
        if (!Object.prototype.hasOwnProperty.call(env.files, filePath)) throw new Error('not found');
        return { size: env.files[filePath].size };
      },
      copyFile(options) {
        if (env.failCopy.has(options.srcPath)) {
          options.fail();
          return;
        }
        env.copies.push({ srcPath: options.srcPath, destPath: options.destPath });
        env.files[options.destPath] = { size: env.files[options.srcPath] ? env.files[options.srcPath].size : 0 };
        options.success();
      },
      unlinkSync(filePath) {
        env.deletions.push(filePath);
        if (env.throwUnlink.has(filePath)) throw new Error('unlink failed');
        delete env.files[filePath];
      }
    };
  },
  getImageInfo(options) {
    const value = env.infos[options.src];
    if (!value || value.fail) {
      options.fail();
      return;
    }
    options.success({ ...value });
  },
  compressImage(options) {
    env.compressCalls.push({
      src: options.src,
      quality: options.quality,
      compressedWidth: options.compressedWidth,
      compressedHeight: options.compressedHeight
    });
    const value = env.compressResults[options.src];
    if (!value || value.fail) {
      options.fail();
      return;
    }
    options.success({ tempFilePath: value.tempFilePath });
  }
};

reset();
const media = require('../utils/media');

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    console.error(error.message);
    failures.push(error);
  }
}

async function main() {
  console.log('media white-box tests');

  await test('directory creation and file size helpers tolerate missing files', async () => {
    reset();
    assert.equal(media.ensureMediaDir(), '/user/fitness_media');
    assert.equal(env.mkdirCalls.length, 1);
    assert.equal(env.mkdirCalls[0].recursive, true);
    assert.equal(media.ensureMediaDir(), '/user/fitness_media');
    assert.equal(env.mkdirCalls.length, 1);
    assert.equal(media.getFileSize('/missing'), null);
    file('/sized', 1234);
    assert.equal(media.getFileSize('/sized'), 1234);
    file('/unknown', undefined);
    assert.equal(media.getFileSize('/unknown'), null);
    env.failStat.add('/broken');
    assert.equal(media.getFileSize('/broken'), null);
  });

  await test('validateImageFile rejects invalid files, sizes, types and read failures', async () => {
    reset();
    await assert.rejects(media.validateImageFile(null), /图片文件无效/);
    await assert.rejects(media.validateImageFile({}), /图片文件无效/);
    await assert.rejects(
      media.validateImageFile({ tempFilePath: '/big', size: LIMITS.maxImageBytes + 1 }),
      /不能超过 5 MB/
    );
    file('/big-by-stat', LIMITS.maxImageBytes + 1);
    await assert.rejects(media.validateImageFile({ tempFilePath: '/big-by-stat' }), /不能超过 5 MB/);
    info('/no-info', { fail: true });
    await assert.rejects(media.validateImageFile({ tempFilePath: '/no-info' }), /无法读取图片信息/);
    info('/gif', { type: 'gif', width: 100, height: 100 });
    await assert.rejects(media.validateImageFile({ tempFilePath: '/gif' }), /仅支持 JPG 或 PNG/);
    info('/jpg', { type: 'JPEG', width: 100, height: 100 });
    const accepted = await media.validateImageFile({ tempFilePath: '/jpg', size: 10 });
    assert.equal(accepted.imageInfo.type, 'JPEG');
    info('/png', { type: 'png', width: 100, height: 100 });
    assert.equal((await media.validateImageFile({ tempFilePath: '/png' })).imageInfo.type, 'png');
  });

  await test('persistSelectedImage copies supported images into the persistent directory', async () => {
    reset();
    file('/src.jpg', 100);
    info('/src.jpg', { type: 'jpeg', width: 1200, height: 800 });
    const result = await media.persistSelectedImage('/src.jpg');
    assert.match(result, /^\/user\/fitness_media\/img_.*\.jpg$/);
    assert.equal(env.compressCalls.length, 0);
    assert.equal(env.copies.length, 1);
    assert.equal(env.copies[0].srcPath, '/src.jpg');
    assert.equal(env.copies[0].destPath, result);
    assert.equal(env.files[result].size, 100);
  });

  await test('persistSelectedImage compresses large images to the 1280px long edge', async () => {
    reset();
    env.dirExists = true;
    file('/wide.png', 500);
    info('/wide.png', { type: 'png', width: 2400, height: 1200 });
    info('/compressed.png', { type: 'png', width: 1280, height: 640 });
    env.compressResults['/wide.png'] = { tempFilePath: '/compressed.png' };
    const result = await media.persistSelectedImage('/wide.png');
    assert.deepEqual(env.compressCalls[0], {
      src: '/wide.png',
      quality: 85,
      compressedWidth: 1280,
      compressedHeight: 640
    });
    assert.match(result, /\.png$/);
    assert.equal(env.copies[0].srcPath, '/compressed.png');

    reset();
    env.dirExists = true;
    file('/tall.jpg', 500);
    info('/tall.jpg', { type: 'jpeg', width: 1000, height: 2500 });
    info('/tall-compressed.jpg', { type: 'jpeg', width: 512, height: 1280 });
    env.compressResults['/tall.jpg'] = { tempFilePath: '/tall-compressed.jpg' };
    await media.persistSelectedImage({ tempFilePath: '/tall.jpg', size: 500 });
    assert.equal(env.compressCalls[0].compressedWidth, 512);
    assert.equal(env.compressCalls[0].compressedHeight, 1280);
  });

  await test('persistSelectedImage rejects bad types, oversized inputs, failed reads and failed compression', async () => {
    reset();
    info('/gif', { type: 'gif', width: 3000, height: 3000 });
    await assert.rejects(media.persistSelectedImage('/gif'), /仅支持 JPG 或 PNG/);
    assert.equal(env.compressCalls.length, 0);

    info('/big.jpg', { type: 'jpeg', width: 100, height: 100 });
    await assert.rejects(media.persistSelectedImage({ tempFilePath: '/big.jpg', size: LIMITS.maxImageBytes + 1 }), /不能超过 5 MB/);
    info('/no-info', { fail: true });
    await assert.rejects(media.persistSelectedImage('/no-info'), /无法读取图片信息/);

    reset();
    env.dirExists = true;
    file('/compress-fail.jpg', 100);
    info('/compress-fail.jpg', { type: 'jpeg', width: 2000, height: 1000 });
    env.compressResults['/compress-fail.jpg'] = { fail: true };
    await assert.rejects(media.persistSelectedImage('/compress-fail.jpg'), /图片压缩失败/);
  });

  await test('persistSelectedImage checks compressed dimensions and image type fallbacks', async () => {
    reset();
    env.dirExists = true;
    file('/still-big.jpg', 100);
    info('/still-big.jpg', { type: 'jpeg', width: 2000, height: 1000 });
    info('/still-big-out.jpg', { type: 'jpeg', width: 1300, height: 650 });
    env.compressResults['/still-big.jpg'] = { tempFilePath: '/still-big-out.jpg' };
    await assert.rejects(media.persistSelectedImage('/still-big.jpg'), /长边仍超过 1280/);
    assert.equal(env.copies.length, 0);

    reset();
    env.dirExists = true;
    file('/webp-after.jpg', 100);
    info('/webp-after.jpg', { type: 'jpeg', width: 2000, height: 1000 });
    info('/webp-after-out', { type: 'webp', width: 1280, height: 640 });
    env.compressResults['/webp-after.jpg'] = { tempFilePath: '/webp-after-out' };
    const result = await media.persistSelectedImage('/webp-after.jpg');
    assert.match(result, /\.jpg$/);
  });

  await test('persistSelectedImage surfaces copy failures and accepts null size from stat', async () => {
    reset();
    env.dirExists = true;
    file('/copy-fail.jpg', 100);
    info('/copy-fail.jpg', { type: 'jpeg', width: 100, height: 100 });
    env.failCopy.add('/copy-fail.jpg');
    await assert.rejects(media.persistSelectedImage('/copy-fail.jpg'), /图片保存失败/);

    reset();
    env.dirExists = true;
    info('/unknown-size.jpg', { type: 'jpeg', width: 100, height: 100 });
    const result = await media.persistSelectedImage('/unknown-size.jpg');
    assert.match(result, /\.jpg$/);
    assert.equal(env.files[result].size, 0);
  });

  await test('persistSelectedImages persists in order and cleans up after partial failure', async () => {
    reset();
    env.dirExists = true;
    info('/a.jpg', { type: 'jpeg', width: 100, height: 100 });
    info('/b.png', { type: 'png', width: 100, height: 100 });
    const results = await media.persistSelectedImages(['/a.jpg', '/b.png']);
    assert.equal(results.length, 2);
    assert.match(results[0], /\.jpg$/);
    assert.match(results[1], /\.png$/);
    assert.equal(env.copies.length, 2);
    assert.deepEqual(await media.persistSelectedImages([]), []);

    reset();
    env.dirExists = true;
    info('/first.jpg', { type: 'jpeg', width: 100, height: 100 });
    info('/second.jpg', { fail: true });
    await assert.rejects(media.persistSelectedImages(['/first.jpg', '/second.jpg']), /无法读取图片信息/);
    assert.equal(env.copies.length, 1);
    assert.deepEqual(env.deletions, [env.copies[0].destPath]);
    assert.equal(Object.prototype.hasOwnProperty.call(env.files, env.copies[0].destPath), false);
  });

  await test('removePersistedFiles skips empty values and ignores unlink failures', async () => {
    reset();
    file('/a.jpg', 1);
    file('/b.jpg', 1);
    env.throwUnlink.add('/b.jpg');
    media.removePersistedFiles(null);
    media.removePersistedFiles([]);
    media.removePersistedFiles(['/a.jpg', '', null, '/b.jpg']);
    assert.deepEqual(env.deletions, ['/a.jpg', '/b.jpg']);
    assert.equal(Object.prototype.hasOwnProperty.call(env.files, '/a.jpg'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(env.files, '/b.jpg'), true);
  });

  if (failures.length) {
    console.error(`\n${passed} passed, ${failures.length} failed.`);
    process.exitCode = 1;
  } else {
    console.log(`\n${passed} tests passed.`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
