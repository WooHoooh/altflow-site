// Draws with the real game art, taken over from afterflow.org: sprites and letters are cut from the
// images in public/gd and coloured the way the game does it, by multiplying a grey sprite with a colour.
import { SPRITES, FONTS } from './gd.js'

export const Art = (() => {
  const images = {}, tinted = new Map();
  const load = (name) => new Promise((done) => {
    const image = new Image();
    image.onload = image.onerror = done;
    image.src = `/gd/${name}.webp`;
    images[name] = image;
  });
  const ready = Promise.all(["sprites", "bg", "ground", "big", "button", "alert"].map(load));
  const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const css = (rgb) => `rgb(${rgb.map(Math.round).join(" ")})`;
  const sheet = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

  // the level colour of a theme: more saturated than the accent, and dark enough for white text
  function levelColor(hex) {
    let rgb = channels(hex);
    const low = Math.min(...rgb) * 0.6;
    rgb = rgb.map((v) => v - low);
    // dark yellow turns olive, so it moves towards orange on the way down
    if (rgb[0] > rgb[1] && rgb[1] > rgb[2] && rgb[1] > rgb[0] * 0.5) rgb[1] *= 0.76;
    const linear = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    const light = () => 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
    while (light() > 0.15) rgb = rgb.map((v) => v * 0.97);
    return rgb;
  }
  function multiply(image, x, y, w, h, color) {
    const out = sheet(w, h), c = out.getContext("2d");
    c.drawImage(image, x, y, w, h, 0, 0, w, h);
    if (color) {
      c.globalCompositeOperation = "multiply"; c.fillStyle = color; c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = "destination-in"; c.drawImage(image, x, y, w, h, 0, 0, w, h);
    }
    return out;
  }
  function keep(key, make) {
    if (!tinted.has(key)) { if (tinted.size > 160) tinted.clear(); tinted.set(key, make()); }
    return tinted.get(key);
  }
  const sprite = (name, color = "") => keep(name + color, () => multiply(images.sprites, ...SPRITES[name], color));
  const texture = (name, color) => keep(name + color, () => multiply(images[name], 0, 0, images[name].naturalWidth, images[name].naturalHeight, color));
  // a player icon: second colour behind, main colour on top, then the uncoloured details
  const player = (mode, one, two) => keep(mode + one + two, () => {
    const [, , w, h] = SPRITES[`${mode}1`], out = sheet(w, h), c = out.getContext("2d");
    // the glass of the UFO is cut off in the sheet, so it is drawn here
    if (mode === "ufo") { c.fillStyle = "rgb(255 255 255 / .28)"; c.strokeStyle = "#fff"; c.lineWidth = 4; c.beginPath(); c.ellipse(75, 62, 38, 48, 0, Math.PI, 0); c.fill(); c.stroke(); }
    c.drawImage(sprite(`${mode}2`, two), 0, 0);
    c.drawImage(sprite(`${mode}1`, one), 0, 0);
    if (SPRITES[`${mode}x`]) c.drawImage(sprite(`${mode}x`), 0, 0);
    return out;
  });

  // ---- the game's font, for the text inside the level
  function measure(text, font) {
    let x = 0;
    [...text].forEach((char, i) => { x += (font.chars[char] || font.chars["-"])[6] + (font.kern[char + text[i + 1]] || 0); });
    return x;
  }
  function write(c, text, x, y, size, name = "big") {
    const font = FONTS[name], k = size / font.size;
    [...text].forEach((char, i) => {
      const g = font.chars[char] || font.chars["-"];
      if (g[2]) c.drawImage(images[name], g[0], g[1], g[2], g[3], x + g[4] * k, y + g[5] * k, g[2] * k, g[3] * k);
      x += (g[6] + (font.kern[char + text[i + 1]] || 0)) * k;
    });
  }
  const width = (text, size, name = "big") => measure(text, FONTS[name]) * size / FONTS[name].size;
  // swaps the text of an element for the same words in the game's font. it stays readable for
  // screen readers, and it still wraps, because every word is its own picture
  function letter(node, text = node.dataset.text ?? node.textContent) {
    text = text.trim().replace(/\s+/g, " ").replace(/’/g, "'");
    const name = node.dataset.gd || "big", size = parseFloat(getComputedStyle(node).fontSize), ratio = Math.min(devicePixelRatio || 1, 2.5);
    const key = `${text}|${size}|${ratio}`;
    if (node.dataset.drawn === key) return;
    node.dataset.text = text; node.dataset.drawn = key;
    const label = Object.assign(document.createElement("span"), { className: "sr", textContent: text });
    const pad = size * 0.08;
    node.replaceChildren(label, ...text.split(" ").map((word) => {
      const w = width(word, size, name) + pad * 2, h = size * 1.08;
      const canvas = sheet(Math.ceil(w * ratio), Math.ceil(h * ratio)), c = canvas.getContext("2d");
      canvas.className = "word"; canvas.setAttribute("aria-hidden", "true");
      canvas.style.width = `${w / size}em`; canvas.style.height = "1.08em";
      c.imageSmoothingQuality = "high"; c.scale(ratio, ratio);
      write(c, word, pad, 0, size, name);
      if (node.dataset.tint) {
        // colours the white of the letters and leaves their black outline
        const mask = sheet(canvas.width, canvas.height); mask.getContext("2d").drawImage(canvas, 0, 0);
        c.globalCompositeOperation = "multiply"; c.fillStyle = node.dataset.tint; c.fillRect(0, 0, w, h);
        c.globalCompositeOperation = "destination-in"; c.drawImage(mask, 0, 0, canvas.width / ratio, canvas.height / ratio);
      }
      return canvas;
    }));
  }
  // the green button of the game in another colour. its black and white frame stays as it is
  const button = (hex) => keep(`button${hex}`, () => {
    const image = images.button, out = sheet(image.naturalWidth, image.naturalHeight), c = out.getContext("2d"), to = channels(hex);
    c.drawImage(image, 0, 0);
    const data = c.getImageData(0, 0, out.width, out.height), px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const high = Math.max(px[i], px[i + 1], px[i + 2]), low = Math.min(px[i], px[i + 1], px[i + 2]);
      const part = high ? Math.min(1, (high - low) / high / 0.75) : 0;
      for (let k = 0; k < 3; k++) px[i + k] = high * (1 - part) + Math.min(255, to[k] * high / 223) * part;
    }
    c.putImageData(data, 0, 0);
    return out;
  }).toDataURL();

  // the brown alert box of the game in another colour, dark enough for the white text in it
  const signColor = (hex) => {
    let rgb = channels(hex).map((v) => v * 0.68);
    const light = () => rgb.map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    while (light() > 0.15) rgb = rgb.map((v) => v * 0.95);
    return rgb;
  };
  const sign = (hex) => keep(`sign${hex}`, () => {
    const image = images.alert, out = sheet(image.naturalWidth, image.naturalHeight), c = out.getContext("2d"), to = signColor(hex);
    c.drawImage(image, 0, 0);
    const data = c.getImageData(0, 0, out.width, out.height), px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const high = Math.max(px[i], px[i + 1], px[i + 2]), low = Math.min(px[i], px[i + 1], px[i + 2]);
      // 153 is the brown of the box itself, its bright and dark edges stay brighter and darker
      const part = high ? Math.min(1, (high - low) / high / 0.66) : 0, shade = high / 153;
      for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - part) + Math.min(255, (to[k] + (shade > 1 ? 14 : 0)) * shade) * part;
    }
    c.putImageData(data, 0, 0);
    return out;
  }).toDataURL();

  // the one green portal of the sheet in the colour of its game mode. its black grid stays black
  const portal = (name, hex) => keep(`${name}${hex}`, () => {
    const out = multiply(images.sprites, ...SPRITES[name]), c = out.getContext("2d"), data = c.getImageData(0, 0, out.width, out.height), px = data.data, to = channels(hex);
    for (let i = 0; i < px.length; i += 4) {
      const high = Math.max(px[i], px[i + 1], px[i + 2]), low = Math.min(px[i], px[i + 1], px[i + 2]), part = high ? (high - low) / high : 0;
      for (let k = 0; k < 3; k++) px[i + k] = high * (1 - part) + to[k] * high / 255 * part;
    }
    c.putImageData(data, 0, 0);
    return out;
  });

  // ---- snow: big flakes with six arms between small round ones. x and y never jump, a flake
  // only comes back in at the other side once it is out of sight
  const FLAKE = "M0-10V10M-8.7-5 8.7 5M8.7-5-8.7 5M-3-8 0-5.4 3-8M-3 8 0 5.4 3 8M-8.4-1.4-4.7-2.7-5.4-6.6M8.4 1.4 4.7 2.7 5.4 6.6M8.4-1.4 4.7-2.7 5.4-6.6M-8.4 1.4-4.7 2.7-5.4 6.6";
  function snow(c, w, h, count, seconds, drift = 0, { size: scale = 1, opacity = 1, wind = 1, crystals = 2 } = {}) {
    const shape = snow.shape ||= new Path2D(FLAKE), edge = 16;
    const random = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
    const wrap = (value, size) => ((value % size) + size) % size;
    c.save(); c.strokeStyle = c.fillStyle = "#fff"; c.lineCap = c.lineJoin = "round";
    for (let i = 1; i <= count; i++) {
      const near = random(i, 1), seed = random(i, 2), isFlake = i % 5 < crystals;
      const sway = Math.sin(seconds * (0.35 + seed * 0.4) + i) * (8 + near * 12) * wind;
      const x = wrap(seed * (w + edge * 2) + sway - drift * (0.05 + near * 0.13) + seconds * 5 * near * wind, w + edge * 2) - edge;
      const y = wrap(random(i, 3) * (h + edge * 2) + seconds * (16 + near * 30), h + edge * 2) - edge;
      const alpha = (0.28 + near * 0.42) * Math.min(1, Math.max(0, (h - y) / 60));
      if (alpha <= 0) continue;
      c.globalAlpha = Math.min(1, alpha * opacity);
      if (isFlake) {
        const size = (4.5 + near * 4.5) / 10 * scale;
        c.save(); c.translate(x, y); c.rotate(i + seconds * (seed - 0.5) * 0.7); c.scale(size, size); c.lineWidth = 1.7; c.stroke(shape); c.restore();
      } else { c.beginPath(); c.arc(x, y, (0.9 + near * 1.5) * scale, 0, 7); c.fill(); }
    }
    c.restore();
  }

  // ---- a level
  function sky(c, w, floor, unit, camera, color) {
    const image = texture("bg", color), size = Math.max(floor * 1.12, unit * 11);
    const shift = ((camera * unit * 0.1) % size + size) % size;
    for (let x = -shift; x < w; x += size) c.drawImage(image, x, floor - size, size + 1, size);
  }
  function ground(c, w, h, floor, unit, camera, color, end) {
    const size = unit * 128 / 30, image = texture("ground", color), shift = ((camera * unit) % size + size) % size;
    c.fillStyle = end; c.fillRect(0, floor, w, h - floor);
    for (let x = -shift; x < w; x += size) c.drawImage(image, x, floor, size + 1, size);
    let fade = c.createLinearGradient(0, 0, w, 0);
    fade.addColorStop(0, "rgb(0 0 0 / .45)"); fade.addColorStop(0.22, "rgb(0 0 0 / 0)"); fade.addColorStop(0.78, "rgb(0 0 0 / 0)"); fade.addColorStop(1, "rgb(0 0 0 / .45)");
    c.fillStyle = fade; c.fillRect(0, floor, w, h - floor);
    fade = c.createLinearGradient(0, floor, 0, h);
    fade.addColorStop(0.25, "rgb(0 0 0 / 0)"); fade.addColorStop(1, end);
    c.fillStyle = fade; c.fillRect(0, floor, w, h - floor);
    fade = c.createLinearGradient(0, 0, w, 0);
    fade.addColorStop(0, "rgb(255 255 255 / 0)"); fade.addColorStop(0.3, "#fff"); fade.addColorStop(0.7, "#fff"); fade.addColorStop(1, "rgb(255 255 255 / 0)");
    c.fillStyle = fade; c.fillRect(0, floor - 1, w, 2);
  }
  function piece(c, image, x, y, u, { turn = 0, flip = false } = {}) {
    c.save(); c.translate(x + u / 2, y + u / 2); if (flip) c.scale(-1, 1); c.rotate(turn);
    c.drawImage(image, -u / 2 - 0.3, -u / 2 - 0.3, u + 0.6, u + 0.6); c.restore();
  }
  // blocks stand on their underside, the ones that hang are the same picture upside down
  function things(c, list, u, X, Y) {
    // the canvas counts screen pixels, which are bigger than the page's when somebody zooms out
    const wide = c.canvas.width / c.getTransform().a;
    for (const o of list) {
      const x = X(o.x), base = o.y || 0, over = o.hang ? Math.PI : 0;
      if (!o.w) { piece(c, sprite("spike"), x, Y(base) - u, u, { turn: over }); continue; }
      // a slab shows only the lower part of its blocks
      const isSlab = o.h < 1;
      if (isSlab) { c.save(); c.beginPath(); c.rect(x - 2, Y(base + o.h), o.w * u + 4, o.h * u + 2); c.clip(); }
      for (let col = 0; col < o.w; col++) for (let row = 0; row < o.h; row++) {
        const isEdge = o.hang ? row === 0 : row === o.h - 1, isLeft = col === 0 && !/left|both/.test(o.open), isRight = col === o.w - 1 && !/right|both/.test(o.open), at = [x + col * u, Y(base + row + 1), u];
        if (at[0] < -u || at[0] > wide) continue;
        if (isEdge && (isLeft || isRight)) piece(c, sprite("sq3"), ...at, o.hang ? { turn: Math.PI, flip: isLeft } : { flip: isRight });
        else if (isEdge) piece(c, sprite("sq2"), ...at, { turn: over });
        else piece(c, sprite("sq5"), ...at);
      }
      if (isSlab) c.restore();
    }
  }
  // a player icon with its middle at x, y. the picture is 150 wide, a block 120. `up` is -1 on a turned swing
  function icon(c, mode, x, y, u, turned, one, two, alpha = 1, up = 1) {
    const image = player(mode, one, two), w = u * image.width / 120, h = u * image.height / 120;
    c.save(); c.globalAlpha = alpha; c.translate(x, y); c.rotate(turned); c.scale(1, up); c.drawImage(image, -w / 2, -h / 2, w, h); c.restore();
  }
  return { ready, player, portal, levelColor, css, write, letter, button, sign, signColor, snow, sky, ground, things, icon };
})();
