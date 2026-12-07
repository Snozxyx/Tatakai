const { expect, test } = require('bun:test');
const { validateWallpaperImage } = require('../desktop/ipc/ipc-wallpaper.cjs');

test('desktop wallpaper accepts bounded PNG bytes and rejects file paths and oversized dimensions', () => {
    const image = Buffer.alloc(33);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(image);
    image.write('IHDR', 12);
    image.writeUInt32BE(1920, 16);
    image.writeUInt32BE(1080, 20);
    expect(validateWallpaperImage(image)).toEqual(image);
    image.writeUInt32BE(20000, 16);
    expect(() => validateWallpaperImage(image)).toThrow();
    expect(() => validateWallpaperImage('C:/wallpaper.png')).toThrow();
});
