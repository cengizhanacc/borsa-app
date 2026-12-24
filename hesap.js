'use strict';
/* Bütün hesaplar burada; ekranla ilgili hiçbir şey yok. */
const VADE = { kisa_vade: 'Kısa', orta_vade: 'Orta', uzun_vade: 'Uzun' };
const UFUK = { kisa_vade: '1 hafta', orta_vade: '1 ay', uzun_vade: '3 ay' };
const UFUK_GUN = { kisa_vade: 5, orta_vade: 21, uzun_vade: 63 };   // işlem günü
const BAGIMSIZ = 20;   // karne için gereken, birbirine değmeyen dönem sayısı
const SIRA = ['nasdaq', 'sp500'];

/* ---------- tarih, sayı ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const tarih = s => new Date(s + 'T12:00');
const ekle = (s, n) => { const d = tarih(s); d.setDate(d.getDate() + n); return iso(d); };
const gunFarki = (a, b) => Math.round((tarih(b) - tarih(a)) / 864e5);
const bugun = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const ayEkle = (ay, n) => { const t = +ay.slice(0, 4) * 12 + +ay.slice(5, 7) - 1 + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
const topla = (d, f = x => x) => d.reduce((s, x) => s + f(x), 0);
function aralik(donem, g) {
  if (donem === 'gun') return [g, g];
  const d = tarih(g);
  if (donem === 'hafta') { const b = ekle(g, -((d.getDay() + 6) % 7)); return [b, ekle(b, 6)]; }
  return [iso(new Date(d.getFullYear(), d.getMonth(), 1, 12)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12))];
}
function sayiOku(s) {
  s = s.replace(/−/g, '-').replace(/[^\d.,-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return s ? Number(s) : NaN;
}
/* 2023-05, 2023-05-14, 05.2023, 14.05.2023, Mayıs 2023, 14 Mayıs 2023. Gün yoksa ayın 15'i. Gelecek tarih kabul edilmez. */
function tarihOku(s, son = bugun()) {
  const duz = x => x.toLocaleLowerCase('tr').replace(/[çğıöşü]/g, c => 'cgiosu'['çğıöşü'.indexOf(c)]);
  s = duz(s.trim()); let m, y, a, g;
  if (m = s.match(/^(\d{4})[-./](\d{1,2})(?:[-./](\d{1,2}))?$/)) [, y, a, g] = m;
  else if (m = s.match(/^(?:(\d{1,2})[-./])?(\d{1,2})[-./](\d{4})$/)) [, g, a, y] = m;
  else if (m = s.match(/^(?:(\d{1,2}) )?([a-z]{3,}) (\d{4})$/)) { [, g, a, y] = m; a = ['oca', 'sub', 'mar', 'nis', 'may', 'haz', 'tem', 'agu', 'eyl', 'eki', 'kas', 'ara'].indexOf(a.slice(0, 3)) + 1; }
  else return null;
  const t = `${y}-${String(a).padStart(2, '0')}-${String(g || 15).padStart(2, '0')}`, d = tarih(t);
  if (isNaN(d) || iso(d) !== t || t < '2000') return null;
  return t <= son ? t : !g && t.slice(0, 7) === son.slice(0, 7) ? son : null;
}

/* ---------- Tunç'un görüşleri ---------- */
function sonGorus(videolar, e, vade) {
  for (let i = videolar.length - 1; i >= 0; i--) {
    const y = videolar[i].analiz[e][vade];
    if (y !== 'yok') return { yon: y, gun: videolar[i].gun, video: videolar[i].id };
  }
  return null;
}
function degisim(v, e, bas, bit) {
  const [gun, f] = v.fiyat[v.endeksler[e][1]];
  let once = -1, son = -1;
  gun.forEach((g, i) => { if (g < bas) once = i; else if (g <= bit) son = i; });
  return once < 0 || son < 0 ? null : { yuzde: (f[son] / f[once] - 1) * 100, kapanis: f[son], gun: gun[son] };
}
function rapor(v, donem, g) {
  const [bas, bit] = aralik(donem, g), ic = v.videolar.filter(x => x.gun >= bas && x.gun <= bit), once = v.videolar.filter(x => x.gun < bas), e = {};
  for (const k of SIRA) {
    e[k] = { degisim: degisim(v, k, bas, bit) };
    for (const vd in VADE) e[k][vd] = { simdi: sonGorus(ic, k, vd), once: sonGorus(once, k, vd) };
  }
  return { bas, bit, endeksler: e, videolar: ic.slice().reverse() };
}
/* Şansla da bu kadar tutar mıydı? Görüşlerin sırası bozulmadan takvimde kaydırılır: kaymış halleri de aynı sıklıkta
   tutuyorsa isabet beceri değildir. Peş peşe günlerin birbirine benzemesini kendiliğinden hesaba katar. */
function sansPayi(sinyal, f, h) {
  const bas = sinyal[0][0], T = f.length - h - bas, yon = Array.from({ length: T }, (_, j) => Math.sign(f[bas + j + h] - f[bas + j]));
  const tutan = s => { let n = 0; for (const [i, y] of sinyal) if (yon[(i - bas + s) % T] === y) n++; return n; }, asil = tutan(0);
  let iyi = 0, kotu = 0, n = 0; for (let s = h; s <= T - h; s++) { const x = tutan(s); n++; if (x >= asil) iyi++; if (x <= asil) kotu++; }
  return n ? { iyi: iyi / n, kotu: kotu / n } : { iyi: 1, kotu: 1 };
}
/* Görüş sayısına değil, birbirine değmeyen dönem sayısına bakılır; en az 20 dönem olmadan hüküm yok. */
function hukum(k, vade, gunler, f) {
  const t = k.tablo.filter(x => x.ufuk === UFUK[vade] && x.yon !== 'tut' && x.adet), n = topla(t, x => x.adet);
  if (!n) return { n, karar: 'yok' };
  const top = a => topla(t, x => x[a] * x.adet) / n, h = UFUK_GUN[vade];
  const sinyal = k.sinyaller.filter(s => s[1] !== 'tut').map(s => [gunler.indexOf(s[0]), s[1] === 'al' ? 1 : -1]).filter(s => s[0] >= 0 && s[0] + h < gunler.length).sort((a, b) => a[0] - b[0]);
  let donem = 0, son = -1e9; for (const [i] of sinyal) if (i - son >= h) { donem++; son = i; }
  const p = donem < BAGIMSIZ ? null : sansPayi(sinyal, f, h);
  return { n, isabet: top('isabet'), taban: top('taban_isabet'), donem, kalanAy: Math.ceil(Math.max(0, BAGIMSIZ - donem) * h / 21), karar: !p ? 'erken' : p.iyi <= .025 ? 'iyi' : p.kotu <= .025 ? 'kotu' : 'farksiz' };
}

/* ---------- fon listesi: her alım bir "pay" {k, a: adet, m: maliyet, t: alış tarihi ya da null} ---------- */
const GRUP_AD = ['Teknoloji, yabancı hisse', 'Temalar', 'Para piyasası', 'Altın, gümüş', 'Diğer'];
const DONEM = { '1 yıl': 1, '3 yıl': 3, '5 yıl': 5 };
/* her satır: KOD ADET MALİYET [ALIŞ TARİHİ] */
function fonOku(metin, son) {
  const paylar = [], hatali = [];
  for (const h of metin.split(/[\n;]+/)) {
    if (!h.trim()) continue;
    const p = h.trim().split(/\s+/), k = p[0].toUpperCase(), a = sayiOku(p[1] || ''), m = sayiOku(p[2] || ''), z = p.slice(3).join(' '), t = z ? tarihOku(z, son) : null;
    if (/^[A-Z0-9]{3}$/.test(k) && a > 0 && m >= 0 && (!z || t)) paylar.push({ k, a, m, t }); else hatali.push(h.trim());
  }
  return { paylar, hatali };
}
function payTopla(paylar) { const c = {}; for (const p of paylar) { const x = c[p.k] ??= [0, 0]; x[0] += p.a; x[1] += p.m; } return c; }
/* tarihi yazılmamış paylar en eski sayılır */
const payTarih = t => paylar => paylar.filter(p => p.k === t).sort((a, b) => (a.t || '0').localeCompare(b.t || '0'));
/* ilk giren ilk çıkar: satılan adedi en eski paylardan düşer */
function paySat(paylar, k, adet) {
  let kal = adet; const kalan = new Map();
  for (const p of payTarih(k)(paylar)) { const c = Math.min(p.a, kal); kal -= c; kalan.set(p, p.a - c); }
  return paylar.flatMap(p => !kalan.has(p) ? [p] : kalan.get(p) > p.a * 1e-9 ? [{ ...p, a: kalan.get(p), m: p.m * kalan.get(p) / p.a }] : []);
}

/* ---------- vergi (gerçek kişi, fon satışında kesilen stopaj; oran payın ALIŞ tarihine göre) ---------- */
const VERGI = {
  A: [['2025-07-09', 17.5], ['2025-02-01', 15], ['0', 10]],                                                              // değişken, karma, eurobond, dış borçlanma, yabancı, serbest, döviz
  B: [['2025-07-09', 17.5], ['2025-02-01', 15], ['2024-11-01', 10], ['2024-05-01', 7.5], ['2020-12-23', 0], ['0', 10]],  // para piyasası, altın, fon sepeti, borçlanma...
  C: [['0', 0]]                                                                                                          // hisse senedi yoğun
};
const vergiSinifi = ad => /HİSSE SENEDİ YOĞUN/.test(ad) ? 'C' : /DEĞİŞKEN|KARMA|EUROBOND|DIŞ BORÇLANMA|YABANCI|SERBEST|DÖVİZ/.test(ad) ? 'A' : 'B';
const vergiOran = (sinif, t) => VERGI[sinif].find(x => t >= x[0])[1];
/* Tarihsiz paylarda en yüksek oran alınır. Aynı satıştaki zararlı paylar kârı azaltır. */
function satisVergi(paylar, k, adet, fiyat, sinif) {
  let kal = adet, kar = 0, vergi = 0, arti = 0, eksik = false; const oranlar = new Set();
  for (const p of payTarih(k)(paylar)) {
    const c = Math.min(p.a, kal); if (c <= 0) break; kal -= c;
    const q = c * fiyat - p.m * c / p.a, o = vergiOran(sinif, p.t || '9'); kar += q;
    if (!p.t && sinif !== 'C') eksik = true;
    if (q > 0) { arti += q; vergi += q * o / 100; oranlar.add(o); }
  }
  return { kar, vergi: kar <= 0 || !arti ? 0 : vergi * kar / arti, tutar: (adet - kal) * fiyat, eksik, oranlar: [...oranlar].sort((a, b) => a - b) };
}

/* ---------- fiyat serileri ---------- */
const sonDeger = d => { for (let i = d.length - 1; i >= 0; i--) if (d[i] != null) return [d[i], i]; return [null, -1]; };
function indeks(gun, g) { let a = 0, z = gun.length; while (a < z) { const o = a + z >> 1; gun[o] <= g ? a = o + 1 : z = o; } return a - 1; }
/* g günündeki ya da ondan önceki son fiyat */
function fiyatAt(gun, d, g) { for (let i = indeks(gun, g); i >= 0; i--) if (d[i] != null) return d[i]; return null; }
function basIndeks(gun, yil) {
  const d = tarih(gun[gun.length - 1]); d.setFullYear(d.getFullYear() - yil); const h = iso(d), i = indeks(gun, h);
  return i < 0 && gunFarki(h, gun[0]) <= 5 ? 0 : i;
}
/* 5 yılın başı kurun birkaç günde üçte bir oynadığı Aralık 2021'e denk geliyor; o yüzden tek gün yerine ilk 3 ayın ortalaması */
function basFiyat(gun, dizi, yil) {
  const i = basIndeks(gun, yil); if (i < 0 || dizi[i] == null) return null;
  if (yil < 5) return dizi[i];
  const p = dizi.slice(i, i + 63).filter(x => x != null); return p.length < 20 ? null : topla(p) / p.length;
}
function getiri(gun, dizi, yil) { const b = basFiyat(gun, dizi, yil); return b == null ? null : (sonDeger(dizi)[0] / b - 1) * 100; }
function aylik(gun, dizi) { const m = {}; gun.forEach((g, i) => { if (dizi[i] != null) m[g.slice(0, 7)] = dizi[i]; }); return m; }
/* aylık değişimler: [ay] -> log getiri. Payını bölen fonlarda görülen sıçramalar atlanır. */
function degisimler(gun, dizi) {
  const m = aylik(gun, dizi), k = Object.keys(m), c = {};
  for (let i = 1; i < k.length; i++) { const x = Math.log(m[k[i]] / m[k[i - 1]]); if (Math.abs(x) < 1) c[k[i]] = x; }
  return c;
}
/* r: birlikte hareket (-1..1), pay: hareketin yüzde kaçı endeksle açıklanıyor (r²), egim: endeks %1 oynayınca fon % kaç oynuyor */
function bag(x, z, ay = 36) {
  const k = Object.keys(x).filter(q => z[q] != null).slice(-ay), n = k.length; if (n < 12) return null;
  const mp = topla(k, q => x[q]) / n, mr = topla(k, q => z[q]) / n; let c = 0, u = 0, w = 0;
  for (const q of k) { c += (x[q] - mp) * (z[q] - mr); u += (x[q] - mp) ** 2; w += (z[q] - mr) ** 2; }
  if (!u || !w) return null;
  const r = c / Math.sqrt(u * w); return { r, pay: r > 0 ? r * r * 100 : 0, egim: c / w, ay: n };
}
const uyum = (gun, a, b) => bag(degisimler(gun, a), degisimler(gun, b))?.r ?? null;
/* Fonu 1 yıl tutan biri kaç kez Nasdaq'ı geçerdi? Tek bir başlangıç gününe bağlı değil. */
function istikrar(gun, dizi, olcut) {
  const x = aylik(gun, dizi), z = aylik(gun, olcut); let n = 0, iyi = 0;
  for (const a in x) { const o = ayEkle(a, -12); if (x[o] != null && z[o] != null && z[a] != null) { n++; if (x[a] / x[o] > z[a] / z[o]) iyi++; } }
  return n < 12 ? null : { oran: iyi / n * 100, n };
}

/* ---------- bütün TEFAS fonları: tum.fon[KOD] = [ad, tür, ücret, 1y, 3y, 5y, son fiyat, ay sonu fiyatları] ---------- */
function aile(ad, tur) {
  if (/\bALTIN (KATILIM )?FON/.test(ad) && !/SERBEST/.test(ad)) return 'altın fonu';
  if (/GÜMÜŞ/.test(ad) && !/ALTIN/.test(ad)) return 'gümüş fonu';
  if (/PARA PİYASASI/.test(ad) && !/SERBEST|KATILIM/.test(ad)) return 'para piyasası fonu';
  if (/YABANCI HİSSE|YABANCI BYF|TEKNOLOJİ|İLETKEN|YAPAY ZEKA|ROBOT|ELEKTRİKLİ|(TEMİZ|ALTERNATİF|YENİLENEBİLİR) ENERJİ|BLOCKCHAİN|BLOK ?ZİNCİR|OYUN|METAVERSE|SİBER|TARIM|SÜRDÜRÜLEBİLİR/.test(ad)
    && !/HİSSE SENEDİ YOĞUN|BIST|\(TL\)|ENDEKS|TEKNOLOJİ ŞİRKETLERİ HİSSE|SAVUNMA|EMTİA|PETROL|ALTIN|GÜMÜŞ|EUROBOND|BORÇLANMA|KATILIM/.test(ad)) return 'yabancı hisse, teknoloji ve tema fonu';
  return /HİSSE SENEDİ YOĞUN/.test(ad) ? 'BIST hisse fonu' : `${tur.toLocaleLowerCase('tr')} türünde fon`;
}
const grupBul = ad => ({ 'altın fonu': 3, 'gümüş fonu': 3, 'para piyasası fonu': 2, 'yabancı hisse, teknoloji ve tema fonu': /YABANCI HİSSE|TEKNOLOJİ (KARMA|DEĞİŞKEN|FON|YABANCI)|YENİ TEKNOLOJİ|İLETKEN|YAPAY ZEKA/.test(ad) ? 0 : 1 })[aile(ad, '')] ?? 4;
/* i: 3 = 1 yıl, 4 = 3 yıl. [sıra, kaç fon, ortadaki fonun getirisi] */
function sira(tum, k, i) {
  const f = tum.fon[k]; if (!f || f[i] == null) return null;
  const a = aile(f[0], f[1]), l = Object.values(tum.fon).filter(x => x[i] != null && aile(x[0], x[1]) === a).map(x => x[i]).sort((x, y) => y - x);
  return l.length < 5 ? null : [l.indexOf(f[i]) + 1, l.length, l[l.length >> 1]];
}
function tumDegisim(tum, k) {
  const f = tum.fon[k], p = [...f[7], f[6]], c = {};
  for (let i = 1; i < p.length; i++) if (p[i] != null && p[i - 1] != null) { const x = Math.log(p[i] / p[i - 1]); if (Math.abs(x) < 1) c[i] = x; }
  return c;
}
/* Son 3 yılda neredeyse aynı hareket eden ama yıllık ücreti en az çeyrek puan düşük fonlar */
function ucuzIkiz(tum, k) {
  const f = tum.fon[k]; if (!f || f[2] == null) return [];
  const x = tumDegisim(tum, k), c = [];
  for (const [q, y] of Object.entries(tum.fon)) {
    if (q === k || y[2] == null || y[2] > f[2] - .25) continue;
    const b = bag(x, tumDegisim(tum, q)); if (b && b.ay >= 24 && b.r >= .93) c.push({ k: q, ad: y[0], ucret: y[2], g1: y[3], g3: y[4], r: b.r });
  }
  return c.sort((a, b) => (b.g3 ?? -1e9) - (a.g3 ?? -1e9));
}
const tumUyum = (tum, a, b) => tum.fon[a] && tum.fon[b] ? bag(tumDegisim(tum, a), tumDegisim(tum, b))?.r ?? null : null;
/* Günlük takip listesinde olmayan ama elinde olan fon: ay sonu fiyatlarının arasını doldurup aynı hesaplara sokar */
function tamamla(fv, tum, kodlar) {
  const yeni = kodlar.filter(k => !fv.fon[k] && tum?.fon[k]); if (!yeni.length) return fv;
  const fon = { ...fv.fon }, n = fv.gun.length, yer = tum.ay.map(a => indeks(fv.gun, a + '-31'));
  for (const k of yeni) {
    const f = tum.fon[k], fiyat = Array(n).fill(null), nokta = [...f[7].map((p, i) => [yer[i], p]), [n - 1, f[6]]].filter(q => q[0] >= 0 && q[1] != null);
    nokta.forEach(([i, p], j) => { fiyat[i] = p; if (j) { const [a, o] = nokta[j - 1]; for (let q = a + 1; q < i; q++) fiyat[q] = o + (p - o) * (q - a) / (i - a); } });
    fon[k] = { ad: f[0], grup: grupBul(f[0]), fiyat, dis: true, g: { '1 yıl': f[3], '3 yıl': f[4], '5 yıl': f[5] } };
  }
  return { ...fv, fon };
}

/* ---------- portföy ---------- */
/* Bugünkü dağılım geçmişte de aynı olsaydı; o ay verisi olmayan fon hesaba katılmaz */
function portfoyDegisim(fv, l) {
  const f = l.map(x => [x.deger, degisimler(fv.gun, fv.fon[x.k].fiyat)]), p = {};
  for (const q of Object.keys(degisimler(fv.gun, fv.olcut.nasdaq))) {
    let a = 0, t = 0; for (const [w, c] of f) if (c[q] != null) { a += w; t += w * (Math.exp(c[q]) - 1); }
    if (a) p[q] = Math.log(1 + t / a);
  }
  return p;
}
function portfoy(fv, benim) {
  const { gun } = fv, l = [], eksik = [];
  for (const [k, [adet, maliyet]] of Object.entries(benim)) {
    const f = fv.fon[k]; if (!f) { eksik.push(k); continue; }
    const [son, i] = sonDeger(f.fiyat); let j = i - 1; while (j >= 0 && f.fiyat[j] == null) j--;
    const zirve = Math.max(...f.fiyat.filter(x => x != null)), deger = adet * son, gunlu = j >= 0 && !f.dis;
    l.push({ k, ad: f.ad, adet, maliyet, fiyat: son, deger, kar: deger - maliyet, gunlukTl: gunlu ? adet * (son - f.fiyat[j]) : 0, zirveden: (son / zirve - 1) * 100, grup: f.grup ?? 4,
      getiri: f.g || Object.fromEntries(Object.entries(DONEM).map(([a, n]) => [a, getiri(gun, f.fiyat, n)])), istikrar: istikrar(gun, f.fiyat, fv.olcut.nasdaq) });
  }
  l.sort((a, b) => b.deger - a.deger);
  const toplam = topla(l, x => x.deger), olcut = Object.fromEntries(Object.entries(DONEM).map(([a, n]) => [a, { nasdaq: getiri(gun, fv.olcut.nasdaq, n), para: fv.fon[fv.para] ? getiri(gun, fv.fon[fv.para].fiyat, n) : null }]));
  const d = Object.fromEntries(l.map(x => [x.k, degisimler(gun, fv.fon[x.k].fiyat)])), e = Object.fromEntries(SIRA.map(a => [a, degisimler(gun, fv.olcut[a])])), pd = l.length ? portfoyDegisim(fv, l) : {};
  for (const x of l) {
    x.ikiz = l.filter(o => o.k !== x.k).map(o => [o.k, bag(d[x.k], d[o.k])?.r ?? 0]).filter(o => o[1] >= .85).sort((a, b) => b[1] - a[1]).slice(0, 3);
    x.bag = Object.fromEntries(SIRA.map(a => [a, bag(d[x.k], e[a])]));
  }
  return { l, eksik, bag: Object.fromEntries(SIRA.map(a => [a, bag(pd, e[a])])), toplam, olcut, risk: riskPayi(l, d), grup: birlikteGrup(l, d), kar: topla(l, x => x.kar), gunlukTl: topla(l, x => x.gunlukTl) };
}
/* Birbiriyle birlikte inip çıkan en geniş grup: herkesin gruptaki diğerleriyle ortalama uyumu en az .65 olana kadar en uyumsuzu çıkar */
function birlikteGrup(l, d) {
  const r = (a, b) => bag(d[a], d[b])?.r ?? 0; let g = l.map(x => x.k);
  while (g.length > 1) { const o = g.map(a => topla(g.filter(b => b !== a), b => r(a, b)) / (g.length - 1)), e = Math.min(...o); if (e >= .65) break; g.splice(o.indexOf(e), 1); }
  return g.length > 1 ? l.filter(x => g.includes(x.k)) : [];
}
/* Portföyün iniş çıkışının yüzde kaçı hangi fondan geliyor (ortak ayların aylık getirileri). Eksi: iniş çıkışı azaltıyor. */
function riskPayi(l, d) {
  const uzun = l.filter(x => Object.keys(d[x.k]).length >= 12); if (uzun.length < 2) return null;
  const ay = Object.keys(d[uzun[0].k]).filter(q => uzun.every(x => d[x.k][q] != null)).slice(-36), n = ay.length; if (n < 12) return null;
  const T = topla(uzun, x => x.deger), w = uzun.map(x => x.deger / T), g = uzun.map(x => ay.map(q => Math.exp(d[x.k][q]) - 1));
  const p = ay.map((_, j) => topla(uzun.map((_, i) => w[i] * g[i][j]))), mp = topla(p) / n, v = topla(p, x => (x - mp) ** 2);
  const pay = {}; uzun.forEach((x, i) => { const m = topla(g[i]) / n; pay[x.k] = 100 * w[i] * topla(g[i].map((q, j) => (q - m) * (p[j] - mp))) / v; });
  return { pay, ay: n, disarida: l.filter(x => !uzun.includes(x)).map(x => x.k) };
}
/* Fon ağırlıkları {KOD: pay} hep sabit tutulsaydı eldeki geçmişte zirveden en sert düşüş, yüzde */
function enSertDusus(fv, w) {
  const k = Object.keys(w).filter(x => w[x] > 0 && fv.fon[x]); let v = 1, z = 1, e = 0; const son = {};
  for (let i = 0; i < fv.gun.length; i++) {
    let a = 0, t = 0;
    for (const x of k) { const f = fv.fon[x].fiyat[i]; if (son[x] != null) { a += w[x]; if (f != null) t += w[x] * (f / son[x] - 1); } if (f != null) son[x] = f; }
    if (a) { v *= 1 + t / a; z = Math.max(z, v); e = Math.min(e, v / z - 1); }
  }
  return e * 100;
}

/* ---------- gerçek kazanç ---------- */
/* her satır: TARİH TUTAR (çekilen para eksi) */
function akisOku(metin, son) {
  const l = [], hatali = [];
  for (const h of metin.split(/[\n;]+/)) {
    if (!h.trim()) continue;
    const p = h.trim().replace(/\s*(tl|₺)\s*$/i, '').split(/\s+/), x = sayiOku(p.pop()), t = tarihOku(p.join(' '), son);
    if (t && x) l.push([t, x]); else hatali.push(h.trim());
  }
  return { l: l.sort((a, b) => a[0].localeCompare(b[0])), hatali };
}
/* {toplam, bas:'2023-01', son:'2026-12-24'} eşit aylara bölünür; ek: sonradan girilen paralar */
function akisListe(a) {
  if (!a) return []; const l = [...(a.l || [])];
  if (a.toplam) { const ay = []; for (let q = a.bas; q <= a.son.slice(0, 7); q = ayEkle(q, 1)) ay.push(q); for (const q of ay) l.push([q + '-15' < a.son ? q + '-15' : a.son, a.toplam / ay.length]); }
  return [...l, ...(a.ek || [])].sort((x, y) => x[0].localeCompare(y[0]));
}
/* Paranın giriş çıkış günlerini hesaba katan yıllık getiri */
function yillikGetiri(akis, son, deger) {
  const y = akis.map(([t, x]) => [gunFarki(t, son) / 365, x]); if (!y.length || Math.max(...y.map(q => q[0])) < .25) return null;
  const f = r => topla(y, ([t, x]) => x * (1 + r) ** t) - deger; let a = -.99, z = 20; if (f(a) > 0 || f(z) < 0) return null;
  for (let i = 0; i < 100; i++) { const o = (a + z) / 2; f(o) < 0 ? a = o : z = o; }
  return (a + z) / 2 * 100;
}
const tufeKat = (T, ay) => ay > T.ay.at(-1) ? 1 : ay < T.ay[0] ? null : T.e.at(-1) / T.e[T.ay.indexOf(ay)];
function paraKiyas(fv, akis, deger) {
  if (!akis.length || !fv.tufe || akis[0][0] < fv.gun[0].slice(0, 7)) return null;
  const son = fv.gun.at(-1), kat = d => ([t, x]) => x * sonDeger(d)[0] / (fiyatAt(fv.gun, d, t) ?? d.find(q => q != null));
  const s = { koyulan: topla(akis, x => x[1]), ben: deger, enf: topla(akis, ([t, x]) => x * tufeKat(fv.tufe, t.slice(0, 7))), para: topla(akis, kat(fv.fon[fv.para].fiyat)), nasdaq: topla(akis, kat(fv.olcut.nasdaq)) };
  s.yillik = Object.fromEntries(['ben', 'enf', 'para', 'nasdaq'].map(k => [k, yillikGetiri(akis, son, s[k])])); return s;
}
/* Son açıklanan enflasyon ayının sonundan geriye n yıl: {ad getiri, reel} */
function reelGetiri(fv, dizi, yil) {
  const z = fv.tufe.ay.at(-1), a = ayEkle(z, -12 * yil), i = fv.tufe.ay.indexOf(a), m = aylik(fv.gun, dizi);
  if (i < 0 || m[a] == null || m[z] == null) return null;
  const n = m[z] / m[a], e = fv.tufe.e.at(-1) / fv.tufe.e[i]; return { bas: a, son: z, getiri: (n - 1) * 100, enflasyon: (e - 1) * 100, reel: (n / e - 1) * 100 };
}

/* ---------- plan ---------- */
/* Yeni parayı hedefin en gerisindeki gruplara verir; satış yok */
function dagit(mevcut, hedef, para) {
  const T = topla(mevcut) + para, eksik = mevcut.map((x, i) => Math.max(0, hedef[i] / 100 * T - x)), E = topla(eksik); return eksik.map(x => E ? x / E * para : 0);
}
/* Fazla olan grup, satmadan yalnızca ekleyerek kaç ayda hedefe iner */
function kapanma(mevcut, hedef, aylikPara, pay = 1) {
  const T = topla(mevcut), g = mevcut.map((x, i) => x / T * 100 <= hedef[i] + pay ? 0 : hedef[i] ? (x / (hedef[i] / 100) - T) / aylikPara : Infinity); return Math.ceil(Math.max(0, ...g));
}
/* Bugünün parasıyla: enflasyon üstü yıllık getiri r (%), her ay sonunda ekleme */
function gelecek(P, aylikPara, r, yil) { const i = (1 + r / 100) ** (1 / 12) - 1, n = yil * 12; return P * (1 + i) ** n + aylikPara * (i ? ((1 + i) ** n - 1) / i : n); }

if (typeof module !== 'undefined') module.exports = { aralik, rapor, hukum, degisim, sonGorus, sayiOku, tarihOku, ayEkle, fonOku, payTopla, paySat, vergiSinifi, vergiOran, satisVergi, indeks, fiyatAt, basIndeks, getiri, aylik, degisimler, bag, uyum, istikrar, aile, grupBul, sira, ucuzIkiz, tumUyum, tamamla, portfoy, riskPayi, birlikteGrup, enSertDusus, akisOku, akisListe, yillikGetiri, paraKiyas, reelGetiri, tufeKat, dagit, kapanma, gelecek, UFUK_GUN, BAGIMSIZ };
