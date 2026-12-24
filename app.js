'use strict';
const DEPO = 'cengizhanacc/borsa-takip', ANAHTAR = 'bt.anahtar', VERI = 'bt.veri', FONV = 'bt.fonveri', FONLARIM = 'bt.fonlarim';
const VADE = { kisa_vade: 'Kısa', orta_vade: 'Orta', uzun_vade: 'Uzun' };
const VADE_SURE = { kisa_vade: '≤ 2 hafta', orta_vade: '2 hafta – 3 ay', uzun_vade: '3 aydan sonrası' };
const GECERLI = { kisa_vade: 14, orta_vade: 90, uzun_vade: 365 };   // bir görüş kaç gün sonra eskimiş sayılır
const UFUK = { kisa_vade: '1 hafta', orta_vade: '1 ay', uzun_vade: '3 ay' };
const AD = { al: 'AL', tut: 'TUT', sat: 'SAT', yok: 'Görüş yok' };
const SIRA = ['nasdaq', 'sp500'];

/* ---------- hesap ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const tarih = s => new Date(s + 'T12:00');
const ekle = (s, n) => { const d = tarih(s); d.setDate(d.getDate() + n); return iso(d); };
const gunFarki = (a, b) => Math.round((tarih(b) - tarih(a)) / 864e5);
const bugun = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
function aralik(donem, g) {
  if (donem === 'gun') return [g, g];
  const d = tarih(g);
  if (donem === 'hafta') { const b = ekle(g, -((d.getDay() + 6) % 7)); return [b, ekle(b, 6)]; }
  return [iso(new Date(d.getFullYear(), d.getMonth(), 1, 12)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12))];
}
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
/* AL ve SAT birlikte: kaç kez tuttu, rastgele günde ne kadar tutardı */
function hukum(k, vade, az) {
  const t = k.tablo.filter(x => x.ufuk === UFUK[vade] && x.yon !== 'tut' && x.adet);
  const n = t.reduce((a, x) => a + x.adet, 0);
  if (!n) return { n };
  const top = a => t.reduce((s, x) => s + x[a] * x.adet, 0) / n;
  const isabet = top('isabet'), taban = top('taban_isabet');
  return { n, isabet, taban, az: n < az };
}

/* ---------- fonlar ---------- */
const GRUP_AD = ['Teknoloji, yabancı hisse', 'Temalar', 'Para piyasası', 'Altın, gümüş', 'Diğer'];
const DONEM = { '1 yıl': 1, '3 yıl': 3, '5 yıl': 5 };
function sayiOku(s) {
  s = s.replace(/[^\d.,-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return s ? Number(s) : NaN;
}
/* her satır: KOD ADET MALİYET */
function fonOku(metin) {
  const c = {}, hatali = [];
  for (const h of metin.split(/[\n;]+/)) {
    if (!h.trim()) continue;
    const p = h.trim().split(/\s+/), k = p[0].toUpperCase(), a = sayiOku(p[1] || ''), m = sayiOku(p[2] || '');
    if (/^[A-Z0-9]{3}$/.test(k) && a > 0 && m >= 0) c[k] = [a, m]; else hatali.push(h.trim());
  }
  return { fonlar: c, hatali };
}
const sonDeger = d => { for (let i = d.length - 1; i >= 0; i--) if (d[i] != null) return [d[i], i]; return [null, -1]; };
function basIndeks(gun, yil) {
  const d = tarih(gun[gun.length - 1]); d.setFullYear(d.getFullYear() - yil); const h = iso(d); let i = -1;
  while (i + 1 < gun.length && gun[i + 1] <= h) i++;
  return i < 0 && gunFarki(h, gun[0]) <= 5 ? 0 : i;
}
function getiri(gun, dizi, yil) { const i = basIndeks(gun, yil); return i < 0 || dizi[i] == null ? null : (sonDeger(dizi)[0] / dizi[i] - 1) * 100; }
function aylik(gun, dizi) { const m = {}; gun.forEach((g, i) => { if (dizi[i] != null) m[g.slice(0, 7)] = dizi[i]; }); return m; }
/* aylık değişimler: [ay] -> log getiri */
function degisimler(gun, dizi) {
  const m = aylik(gun, dizi), k = Object.keys(m), c = {};
  for (let i = 1; i < k.length; i++) c[k[i]] = Math.log(m[k[i]] / m[k[i - 1]]);
  return c;
}
/* r: birlikte hareket (-1..1), pay: hareketin yüzde kaçı endeksle açıklanıyor (r²), egim: endeks %1 oynayınca fon % kaç oynuyor */
function bag(x, z, ay = 36) {
  const k = Object.keys(x).filter(q => z[q] != null).slice(-ay), n = k.length; if (n < 12) return null;
  const mp = k.reduce((s, q) => s + x[q], 0) / n, mr = k.reduce((s, q) => s + z[q], 0) / n; let c = 0, u = 0, w = 0;
  for (const q of k) { c += (x[q] - mp) * (z[q] - mr); u += (x[q] - mp) ** 2; w += (z[q] - mr) ** 2; }
  if (!u || !w) return null;
  const r = c / Math.sqrt(u * w); return { r, pay: r > 0 ? r * r * 100 : 0, egim: c / w, ay: n };
}
const uyum = (gun, a, b) => bag(degisimler(gun, a), degisimler(gun, b))?.r ?? null;
/* bugünkü dağılım geçmişte de aynı olsaydı; o ay verisi olmayan fon hesaba katılmaz */
function portfoyBag(fv, l) {
  const f = l.map(x => [x.deger, degisimler(fv.gun, fv.fon[x.k].fiyat)]), p = {};
  for (const q of Object.keys(degisimler(fv.gun, fv.olcut.nasdaq))) {
    let a = 0, t = 0; for (const [w, c] of f) if (c[q] != null) { a += w; t += w * (Math.exp(c[q]) - 1); }
    if (a) p[q] = Math.log(1 + t / a);
  }
  return Object.fromEntries(['nasdaq', 'sp500'].map(e => [e, bag(p, degisimler(fv.gun, fv.olcut[e]))]));
}
function portfoy(fv, benim) {
  const { gun } = fv, l = [], eksik = [];
  for (const [k, [adet, maliyet]] of Object.entries(benim)) {
    const f = fv.fon[k]; if (!f) { eksik.push(k); continue; }
    const [son, i] = sonDeger(f.fiyat); let j = i - 1; while (j >= 0 && f.fiyat[j] == null) j--;
    const zirve = Math.max(...f.fiyat.filter(x => x != null)), deger = adet * son;
    l.push({ k, ad: f.ad, adet, maliyet, deger, kar: deger - maliyet, gunluk: j >= 0 ? (son / f.fiyat[j] - 1) * 100 : null, gunlukTl: j >= 0 ? adet * (son - f.fiyat[j]) : 0, zirveden: (son / zirve - 1) * 100, grup: f.grup ?? 4,
      getiri: Object.fromEntries(Object.entries(DONEM).map(([a, n]) => [a, getiri(gun, f.fiyat, n)])), uyum: uyum(gun, f.fiyat, fv.olcut.nasdaq) });
  }
  l.sort((a, b) => b.deger - a.deger);
  const toplam = l.reduce((s, x) => s + x.deger, 0), olcut = Object.fromEntries(Object.entries(DONEM).map(([a, n]) => [a, { nasdaq: getiri(gun, fv.olcut.nasdaq, n), para: fv.fon[fv.para] ? getiri(gun, fv.fon[fv.para].fiyat, n) : null }]));
  for (const x of l) x.ikiz = l.filter(o => o.k !== x.k).map(o => [o.k, uyum(gun, fv.fon[x.k].fiyat, fv.fon[o.k].fiyat)]).filter(o => o[1] >= .85).sort((a, b) => b[1] - a[1]).slice(0, 3);
  for (const x of l) x.bag = Object.fromEntries(['nasdaq', 'sp500'].map(e => [e, bag(degisimler(gun, fv.fon[x.k].fiyat), degisimler(gun, fv.olcut[e]))]));
  return { l, eksik, bag: l.length ? portfoyBag(fv, l) : {}, toplam, olcut, kar: l.reduce((s, x) => s + x.kar, 0), gunlukTl: l.reduce((s, x) => s + x.gunlukTl, 0) };
}
if (typeof module !== 'undefined') module.exports = { aralik, rapor, hukum, degisim, sonGorus, fonOku, portfoy, getiri, uyum, bag, degisimler, basIndeks };

/* ---------- ekran ---------- */
if (typeof document !== 'undefined') (() => {
  const $ = s => document.querySelector(s), ekran = $('#ekran');
  const kac = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sayi = (x, h = 2) => x.toLocaleString('tr-TR', { minimumFractionDigits: h, maximumFractionDigits: h });
  const yuzde = x => (x > 0 ? '+' : x < 0 ? '−' : '') + '%' + sayi(Math.abs(x));
  const gunYaz = (s, o = { day: 'numeric', month: 'long' }) => tarih(s).toLocaleDateString('tr-TR', o);
  const once = g => { const n = gunFarki(g, bugun()); return n <= 0 ? 'bugün' : n === 1 ? 'dün' : n < 14 ? `${n} gün önce` : gunYaz(g, { day: 'numeric', month: 'short' }); };
  const depo = { al: k => { try { return localStorage.getItem(k); } catch { return null; } }, yaz: (k, x) => { try { localStorage.setItem(k, x); return true; } catch { return false; } }, sil: k => { try { localStorage.removeItem(k); } catch {} } };
  let veri = null, hata = '', yukleniyor = false, sekme = 'simdi', donem = 'hafta', gun = bugun(), ke = 'nasdaq', kv = 'kisa_vade', bellek = null, fv = null, fd = '3 yıl', fe = 'nasdaq', secili = [];
  try { veri = JSON.parse(depo.al(VERI)); } catch {}
  try { fv = JSON.parse(depo.al(FONV)); } catch {}
  const benim = () => { try { return JSON.parse(depo.al(FONLARIM)) || {}; } catch { return {}; } };
  const anahtar = () => depo.al(ANAHTAR) || bellek;

  async function yukle() {
    if (yukleniyor || !anahtar()) return;
    yukleniyor = true; $('.yenile')?.classList.add('don');
    try {
      const r = await fetch(`https://api.github.com/repos/${DEPO}/contents/uygulama.json`, { cache: 'no-store', headers: { Authorization: 'Bearer ' + anahtar(), Accept: 'application/vnd.github.raw+json' } });
      if (r.status === 401) throw Error('GitHub anahtarının süresi dolmuş ya da anahtar yanlış. Ayarlar’dan yenisini gir.');
      if (r.status === 403 || r.status === 429) throw Error('GitHub şu an izin vermedi. Birkaç dakika sonra yenile; sürerse anahtarın “Contents: Read” iznine bak.');
      if (r.status === 404) throw Error('Veri bulunamadı. Anahtarı oluştururken borsa-takip deposunu seçtiğinden emin ol.');
      if (!r.ok) throw Error(`GitHub yanıt vermedi (${r.status}). Biraz sonra yenile.`);
      const m = await r.text(); veri = JSON.parse(m); depo.yaz(VERI, m); hata = '';
      const q = await fetch(`https://api.github.com/repos/${DEPO}/contents/fonlar.json`, { cache: 'no-store', headers: { Authorization: 'Bearer ' + anahtar(), Accept: 'application/vnd.github.raw+json' } });
      if (q.ok) { const n = await q.text(); fv = JSON.parse(n); depo.yaz(FONV, n); }
    } catch (e) {
      hata = e instanceof TypeError ? 'İnternet yok gibi görünüyor.' + (veri ? ' Son indirilen veriyi görüyorsun.' : '') : e.message;
    }
    yukleniyor = false; ciz(false);
  }

  const etiket = y => `<span class="etiket ${y}">${AD[y]}</span>`;
  const ust = (b, alt = '') => `<div class="bas"><div><h1>${b}</h1>${alt}</div><button class="yenile ${yukleniyor ? 'don' : ''}" aria-label="Yenile"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.500-5.800M20 3v5h-5"/></svg></button></div>${hata ? `<p class="uyari" role="alert">${kac(hata)}</p>` : ''}`;
  const dakika = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  function video(v, acik) {
    const govde = SIRA.map(k => {
      const x = v.analiz[k];
      if (Object.keys(VADE).every(a => x[a] === 'yok') && !x.seviyeler.length) return '';
      const sn = Math.max(0, Math.trunc(+x.alinti_saniye || 0));
      return `<section class="gorus"><h3>${kac(veri.endeksler[k][0])}</h3><p class="satir">${Object.entries(VADE).map(([a, b]) => `<span>${b} ${etiket(x[a] in AD ? x[a] : 'yok')}</span>`).join('')}</p>
      ${x.gerekce ? `<p>${kac(x.gerekce)}</p>` : ''}${x.sartli && x.sart ? `<p><b>Şartı:</b> ${kac(x.sart)}</p>` : ''}
      ${x.alinti ? `<blockquote>“${kac(x.alinti)}”<br><a target="_blank" rel="noopener" href="https://youtu.be/${encodeURIComponent(v.id)}?t=${sn}">${dakika(sn)} dakikasını aç</a></blockquote>` : ''}
      ${x.seviyeler.length ? `<ul class="sev">${x.seviyeler.map(s => `<li>${kac(s.tur)} <b>${(+s.deger).toLocaleString('tr-TR')}</b>${s.supheli ? ' (rakam şüpheli)' : ''}</li>`).join('')}</ul>` : ''}</section>`;
    }).join('');
    return `<details data-v="${kac(v.id)}" ${acik ? 'open' : ''}><summary><h3>${kac(v.baslik)}</h3><small>${once(v.gun)}</small> <small>Nasdaq kısa vade</small> ${etiket(v.analiz.nasdaq.kisa_vade)}</summary>
    <div class="icerik"><p>${kac(v.analiz.ozet)}</p>${govde || '<p class="soluk">Bu videoda iki endeks için de görüş yok.</p>'}<p><a target="_blank" rel="noopener" href="https://youtu.be/${encodeURIComponent(v.id)}">Videoyu aç</a></p></div></details>`;
  }
  const liste = v => `<div class="liste">${v.map(x => video(x)).join('')}</div>`;

  function serit(k, gorusler, alt) {
    return `<div class="serit">${Object.keys(VADE).map(a => {
      const g = gorusler[a], y = g ? g.yon : 'yok', eski = g && gunFarki(g.gun, bugun()) > GECERLI[a];
      return `<button class="dilim ${y} ${eski && alt ? 'eskidi' : ''}" ${g ? `data-git="${kac(g.video)}"` : 'disabled'}><b>${AD[y]}</b><span>${VADE[a]}${g ? `<br>${alt ? (eski ? 'eski, ' : '') + once(g.gun) : gorusler.not[a]}` : ''}</span></button>`;
    }).join('')}</div>`;
  }
  const olcek = `<div class="olcek" aria-hidden="true">${Object.values(VADE_SURE).map(x => `<span>${x}</span>`).join('')}</div>`;

  function simdi() {
    const b = benim(), pb = fv && Object.keys(b).length ? portfoy(fv, b).bag : {}, v = veri.videolar, son = v.slice(-8).reverse(), s = veri.sayi, bek = s.yeni || 0;
    return ust('Tunç Şatıroğlu ne diyor?', `<small>Son kontrol ${new Date(veri.guncel).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</small>`) + SIRA.map(k => {
      const [g, f] = veri.fiyat[veri.endeksler[k][1]], n = f.length;
      return `<section class="endeks"><div class="bas"><h2 style="margin:0">${kac(veri.endeksler[k][0])}</h2>${n > 1 ? `<span class="fiyat">${sayi(f[n - 1], 0)} <b>${yuzde((f[n - 1] / f[n - 2] - 1) * 100)}</b><br><small>${gunYaz(g[n - 1], { day: 'numeric', month: 'short' })} kapanışı</small></span>` : ''}</div>
      ${serit(k, Object.fromEntries(Object.keys(VADE).map(a => [a, sonGorus(v, k, a)])), true)}${olcek}${pb[k] ? `<button class="ilgim" data-fe="${k}" data-ilgi="1"><span>Portföyünü <b>%${sayi(pb[k].pay, 0)}</b> ilgilendiriyor</span><span>Fon fon gör ›</span></button>` : ''}</section>`;
    }).join('') + `<h2>Son videolar</h2>${son.length ? liste(son) : '<p>Henüz analiz edilmiş video yok. Bulut gün içinde bakmaya devam ediyor.</p>'}
    ${bek ? `<p class="soluk">${bek} eski video sırada, her turda birkaçı ekleniyor.</p>` : ''}<p class="soluk">Videoların yapay zekâ özeti. Yatırım tavsiyesi değildir; önemli bir karardan önce ilgili dakikayı kendin dinle.</p>`;
  }

  function donemCiz() {
    const r = rapor(veri, donem, gun), b = donem === 'gun' ? gunYaz(r.bas, { weekday: 'long', day: 'numeric', month: 'long' }) : donem === 'ay' ? gunYaz(r.bas, { month: 'long', year: 'numeric' }) : `${gunYaz(r.bas, { day: 'numeric', month: 'short' })} – ${gunYaz(r.bit, { day: 'numeric', month: 'short' })}`;
    return ust('Dönem özeti') + `<div class="sec">${[['gun', 'Gün'], ['hafta', 'Hafta'], ['ay', 'Ay']].map(([k, a]) => `<button data-d="${k}" aria-pressed="${donem === k}">${a}</button>`).join('')}</div>
    <div class="gez"><button data-g="-1" aria-label="Önceki">‹</button><span class="kalin">${b}</span><button data-g="1" aria-label="Sonraki" ${r.bit >= bugun() ? 'disabled' : ''}>›</button></div>` + SIRA.map(k => {
      const e = r.endeksler[k], g = { not: {} };
      for (const a in VADE) { const s = e[a].simdi, o = e[a].once; g[a] = s; g.not[a] = !o ? 'ilk görüş' : s && o.yon !== s.yon ? `önce ${AD[o.yon]}` : 'aynı kaldı'; }
      return `<section class="endeks"><div class="bas"><h2 style="margin:0">${kac(veri.endeksler[k][0])}</h2><span class="fiyat">${e.degisim ? `<b>${yuzde(e.degisim.yuzde)}</b>` : '<small>Kapanış yok</small>'}</span></div>${serit(k, g, false)}</section>`;
    }).join('') + `<h2>${r.videolar.length ? `${r.videolar.length} video` : 'Bu dönemde analiz edilmiş video yok'}</h2>${r.videolar.length ? liste(r.videolar) : '<p class="soluk">Oklarla başka bir döneme geç.</p>'}`;
  }

  function karneCiz() {
    const k = veri.karne[`${ke}:${kv}`], h = hukum(k, kv, veri.az_ornek), fark = h.isabet - h.taban;
    const [b, a] = !h.n ? ['Henüz ölçülemiyor', `Bir görüşü ölçmek için üstünden ${UFUK[kv]} geçmesi gerekiyor.`]
      : h.az ? ['Söylemek için erken', `Ölçülebilen ${h.n} görüş var. Bir şey demek için en az ${veri.az_ornek} tane lazım, aşağıdaki oranlara güvenme.`]
      : fark > 10 ? ['Rastgeleden iyi görünüyor', 'Görüşler, rastgele bir günde aynı şeyi söylemekten daha sık tutmuş. Bu, ileride de tutacağı anlamına gelmez.']
      : fark < -10 ? ['Rastgeleden kötü', 'Rastgele bir günde aynı şeyi söylemek daha sık tutardı.'] : ['Rastgeleden farkı yok', 'Görüşler, rastgele bir günde aynı şeyi söylemekle hemen hemen aynı oranda tutmuş.'];
    const g = k.egri;
    return ust('Dedikleri tuttu mu?') + `<div class="sec">${SIRA.map(x => `<button data-ke="${x}" aria-pressed="${ke === x}">${kac(veri.endeksler[x][0])}</button>`).join('')}</div>
    <div class="sec">${Object.entries(VADE).map(([x, y]) => `<button data-kv="${x}" aria-pressed="${kv === x}">${y} vade</button>`).join('')}</div>
    <section class="karar"><h2>${b}</h2><p style="margin:0">${a}</p>${h.n ? `<div class="olcu"><b>%${sayi(h.isabet, 0)}</b><b>%${sayi(h.taban, 0)}</b><span>dediği tuttu (${UFUK[kv]} sonra)</span><span>rastgele bir günde tutardı</span></div>` : ''}</section>
    ${k.sinyaller.length ? `<h2>Dediği günler</h2><div class="satir">${etiket('al')}${etiket('tut')}${etiket('sat')}</div><div class="grafik" id="g1"></div>` : ''}
    ${g ? `<h2>Dediğini yapsaydın</h2><p>100 lirayla başlasan bugün <b>${sayi(g.takip.at(-1), 1)}</b> olurdu. Endeksi alıp hiç dokunmasan <b id="elde"></b>.</p><div class="lej"><span><i style="background:var(--mavi)"></i>Dediğini yapmak</span><span><i style="background:var(--s2)"></i>Alıp beklemek</span></div><div class="grafik" id="g2"></div><small>AL’da endekste, SAT’ta nakitte. Komisyon, vergi, kur ve faiz yok.</small>` : ''}
    <h2>Ayrıntı</h2><div class="kaydir"><table><thead><tr><th>Süre</th><th>Görüş</th><th>Adet</th><th>Tuttu</th><th>Rastgele</th><th>Ort. getiri</th></tr></thead><tbody>${k.tablo.map(t => `<tr><td>${kac(t.ufuk)}</td><td>${etiket(t.yon)}</td><td>${t.adet}</td><td>${t.isabet == null ? '–' : '%' + sayi(t.isabet, 0)}</td><td>${t.taban_isabet == null ? '–' : '%' + sayi(t.taban_isabet, 0)}</td><td>${t.ort_getiri == null ? '–' : yuzde(t.ort_getiri)}</td></tr>`).join('') || '<tr><td colspan="6">Henüz görüş yok</td></tr>'}</tbody></table></div>
    <p class="soluk">Peş peşe günler aynı piyasa hareketini ölçer, yani gerçek örnek sayısı göründüğünden azdır.</p>`;
  }

  function grafik(el, gunler, seriler, isaret = [], h = 2) {
    if (!el || gunler.length < 2) return;
    const W = el.clientWidth || 340, H = 210, L = 48, kucuk = isaret.length > 30 ? .7 : 1, R = 6, T = 14, B = 24, hep = seriler.flatMap(s => s.v), p = (Math.max(...hep) - Math.min(...hep)) * .08 || 1, a = Math.min(...hep) - p, z = Math.max(...hep) + p;
    const x = i => L + (W - L - R) * i / (gunler.length - 1), y = v => T + (H - T - B) * (1 - (v - a) / (z - a)), sek = { al: 'M0-7L7 5H-7Z', sat: 'M0 7L7-5H-7Z', tut: 'M-5-5H5V5H-5Z' };
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${kac(seriler.map(s => s.ad).join(' ve '))} grafiği">${[.15, .5, .85].map(q => { const v = a + (z - a) * q; return `<line x1="0" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--cizgi)"/><text x="0" y="${y(v) - 4}" font-size="12" fill="var(--soluk)">${sayi(v, 0)}</text>`; }).join('')}
    ${[0, gunler.length - 1].map((i, j) => `<text x="${x(i)}" y="${H - 5}" text-anchor="${j ? 'end' : 'start'}" font-size="12" fill="var(--soluk)">${gunYaz(gunler[i], { day: 'numeric', month: 'short' })}</text>`).join('')}
    ${seriler.map(s => `<polyline fill="none" stroke="${s.r}" stroke-width="2.2" stroke-linejoin="round" points="${s.v.map((v, i) => x(i) + ',' + y(v)).join(' ')}"/>`).join('')}
    ${isaret.map(m => `<path transform="translate(${x(m.i)},${y(m.v)}) scale(${kucuk})" d="${sek[m.yon]}" fill="var(--${m.yon})" stroke="var(--zemin)" stroke-width="2.5" paint-order="stroke"/>`).join('')}<line class="im" y1="${T}" y2="${H - B}" stroke="var(--soluk)" visibility="hidden"/></svg><div class="ipucu"></div>`;
    const svg = el.firstChild, im = el.querySelector('.im'), ip = el.lastChild;
    svg.onpointerdown = svg.onpointermove = e => {
      const k = svg.getBoundingClientRect(), i = Math.max(0, Math.min(gunler.length - 1, Math.round((e.clientX - k.left - L) / (W - L - R) * (gunler.length - 1)))), m = isaret.find(q => q.i === i);
      im.setAttribute('x1', x(i)); im.setAttribute('x2', x(i)); im.setAttribute('visibility', 'visible');
      ip.innerHTML = `<b>${gunYaz(gunler[i])}</b><br>${seriler.map(s => `${kac(s.ad)}: ${sayi(s.v[i], h)}`).join('<br>')}${m ? `<br>${AD[m.yon]} dedi` : ''}`; ip.style.display = 'block';
      ip.style.left = (x(i) > W / 2 ? Math.max(0, x(i) - ip.offsetWidth - 10) : x(i) + 10) + 'px';
    };
    svg.onpointerleave = svg.onpointercancel = () => { im.setAttribute('visibility', 'hidden'); ip.style.display = 'none'; };
  }
  function karneGrafik() {
    const k = veri.karne[`${ke}:${kv}`], [gn, f] = veri.fiyat[veri.endeksler[ke][1]];
    if (k.sinyaller.length) { const b = gn.indexOf(k.sinyaller[0][0]), g = gn.slice(b), v = f.slice(b); grafik($('#g1'), g, [{ ad: veri.endeksler[ke][0], v, r: 'var(--mavi)' }], k.sinyaller.map(s => ({ i: g.indexOf(s[0]), yon: s[1] })).filter(s => s.i >= 0).map(s => ({ ...s, v: v[s.i] })), 0); }
    if (k.egri) { const b = gn.indexOf(k.egri.bas), g = gn.slice(b, b + k.egri.takip.length), e = f.slice(b, b + k.egri.takip.length).map(x => 100 * x / f[b]); $('#elde').textContent = sayi(e.at(-1), 1); grafik($('#g2'), g, [{ ad: 'Dediğini yapmak', v: k.egri.takip, r: 'var(--mavi)' }, { ad: 'Alıp beklemek', v: e, r: 'var(--s2)' }], [], 1); }
  }

  /* ---------- fon ekranı ---------- */
  const tl = x => sayi(x, 0) + ' TL', isaretli = x => (x > 0 ? '+' : x < 0 ? '−' : '') + sayi(Math.abs(x), 0) + ' TL';
  const GR = ['var(--g0)', 'var(--g1)', 'var(--g2)', 'var(--g3)', 'var(--soluk)'], HAT = ['var(--mavi)', 'var(--s2)', 'var(--h2)', 'var(--h3)'];
  function notlar(x, p) {
    const n = [], hisse = x.grup < 2, d = Object.keys(DONEM).filter(a => x.getiri[a] != null && p.olcut[a].nasdaq != null);
    const geri = d.filter(a => x.getiri[a] < p.olcut[a].nasdaq), on = d.filter(a => x.getiri[a] >= p.olcut[a].nasdaq);
    if (hisse && d.length) n.push(geri.length === d.length ? `Ölçülebilen her dönemde (${d.join(', ')}) düz Nasdaq’ın <b>gerisinde</b>.` : on.length === d.length ? `Ölçülebilen her dönemde (${d.join(', ')}) düz Nasdaq’ın <b>önünde</b>.` : `Nasdaq’ı ${on.join(' ve ')} için geçmiş, ${geri.join(' ve ')} için geçememiş.`);
    if (x.grup === 3) n.push('Altın ve gümüşün işi farklı: Nasdaq’ı geçmek için değil, onunla aynı anda düşmesin diye tutulur.');
    if (x.grup === 2) n.push('Para piyasası fonu faiz getirir, borsa düşünce düşmez. Büyüme değil, bekleme yeri.');
    if (x.bag.nasdaq && x.bag.sp500) n.push(`Nasdaq yorumu bu fonu <b>%${sayi(x.bag.nasdaq.pay, 0)}</b>, S&P 500 yorumu <b>%${sayi(x.bag.sp500.pay, 0)}</b> ilgilendiriyor. ${hisse && x.bag.nasdaq.pay >= 30 ? `Geçmişe göre ${oynar(x.bag.nasdaq, 'Nasdaq')}.` : 'Tunç’un endeks yorumuna bakıp bu fon için karar verme.'}`);
    if (x.ikiz.length) n.push(`${x.ikiz.map(o => o[0]).join(', ')} ile neredeyse birlikte inip çıkıyor. İkisini de tutmak riski pek dağıtmaz.`);
    if (x.zirveden < -10) n.push(`Son 5 yıldaki zirvesinden %${sayi(-x.zirveden, 0)} aşağıda.`);
    if (hisse && x.uyum >= .75 && veri) { const g = sonGorus(veri.videolar, 'nasdaq', 'uzun_vade'); n.push(g ? `Tunç uzun vadede Nasdaq için ${etiket(g.yon)} diyor (${once(g.gun)}). Bu fon için değil, endeks için.` : 'Tunç’un Nasdaq için kayıtlı uzun vade görüşü henüz yok.'); }
    return n;
  }
  const ilgi = p => p >= 60 ? 'çok' : p >= 30 ? 'orta' : 'az';
  const oynar = (b, ad) => `${ad} %10 düşse ${b.egim >= 0 ? `yaklaşık %${sayi(b.egim * 10, 0)} düşer` : `yaklaşık %${sayi(-b.egim * 10, 0)} yükselir`}`;
  function ilgiCiz(p) {
    const ad = kac(veri.endeksler[fe][0]), b = p.bag[fe], l = p.l.filter(x => x.bag[fe]).sort((a, z) => z.bag[fe].pay - a.bag[fe].pay), yok = p.l.filter(x => !x.bag[fe]);
    return `<h2 id="ilgi">Tunç’un yorumu seni ne kadar ilgilendiriyor?</h2><div class="sec">${SIRA.map(e => `<button data-fe="${e}" aria-pressed="${fe === e}">${kac(veri.endeksler[e][0])}</button>`).join('')}</div>
    <div class="satir" style="margin:14px 0 6px">${Object.entries(VADE).map(([v, y]) => { const g = sonGorus(veri.videolar, fe, v); return `<span><small>${y}</small> ${g ? etiket(g.yon) : '<small>görüş yok</small>'}</span>`; }).join('')}</div>
    ${b ? `<p>Yorumu portföyünü <b>%${sayi(b.pay, 0)}</b> ilgilendiriyor. Geçmişe göre ${ad} %10 düşse portföyün ${b.egim >= 0 ? `yaklaşık <b>%${sayi(b.egim * 10, 0)}</b> düşer` : 'düşmez'}.</p>` : ''}
    <div class="ilgi">${l.map(x => `<b>${x.k}</b><span class="cubuk"><i style="width:${Math.max(1, x.bag[fe].pay)}%"></i></span><b>%${sayi(x.bag[fe].pay, 0)}</b><small>${ilgi(x.bag[fe].pay)}</small>`).join('')}</div>${yok.length ? `<p class="soluk">${yok.map(x => x.k).join(', ')}: ölçmek için yeterli geçmiş yok.</p>` : ''}
    <small>Yüzde, fonun iniş çıkışının ne kadarının endeksle birlikte olduğunu gösterir. %100’e yakınsa yorum doğrudan o fonu ilgilendirir, %0’a yakınsa ilgisi yok. Son 3 yılın aylık TL değişimlerinden hesaplanır, zamanla değişebilir. Nasdaq ve S&P 500 birbirine benzediği için iki yüzde toplanmaz.</small>`;
  }
  function fonCiz() {
    if (!fv) return ust('Fonlarım') + '<p>Fon fiyatları henüz gelmedi. Bulutun ilk kaydından sonra burada görünecek.</p>';
    const b = benim();
    if (!Object.keys(b).length) return ust('Fonlarım') + `<p>Fonlarını bir kez yaz, değerleri her gün kendiliğinden güncellensin. Bu bilgi yalnızca bu telefonda durur.</p>${fonForm('')}`;
    const p = portfoy(fv, b), gr = [0, 0, 0, 0, 0]; p.l.forEach(x => gr[x.grup] += x.deger);
    if (!secili.length) secili = p.l.filter(x => x.grup < 2).slice(0, 2).map(x => x.k);
    secili = secili.filter(k => fv.fon[k]);
    const mal = p.toplam - p.kar;
    return ust('Fonlarım', `<small>${gunYaz(fv.gun.at(-1))} fiyatlarıyla</small>`) + `<p class="toplam">${tl(p.toplam)}</p><p style="margin:0">Toplam <b>${isaretli(p.kar)}</b>${mal > 0 ? ` (${yuzde(p.kar / mal * 100)})` : ''}, son gün <b>${isaretli(p.gunlukTl)}</b></p>
    ${p.eksik.length ? `<p class="uyari">${kac(p.eksik.join(', '))} için fiyat yok, toplama katılmadı.</p>` : ''}
    <div class="dagilim" aria-hidden="true">${gr.map((x, i) => x ? `<i style="flex:${x};background:${GR[i]}"></i>` : '').join('')}</div><div class="anahtar">${gr.map((x, i) => x ? `<i style="background:${GR[i]}"></i><span>${GRUP_AD[i]}</span><span>${tl(x)}</span><span>%${sayi(x / p.toplam * 100, 0)}</span>` : '').join('')}</div>
    ${ilgiCiz(p)}
    <h2>Karşılaştır</h2><div class="sec">${Object.keys(DONEM).map(a => `<button data-fd="${a}" aria-pressed="${fd === a}">${a}</button>`).join('')}</div>
    <div class="cip" role="group" aria-label="Grafikteki fonlar, en fazla 3">${p.l.map(x => `<button data-fs="${x.k}" aria-pressed="${secili.includes(x.k)}">${x.k}</button>`).join('')}</div>
    <div class="lej" id="flej"></div><div class="grafik" id="g3"></div><small>Dönem başında 100 TL koysan. En fazla 3 fon seç. Nasdaq, temettü dahil ve TL olarak; fon masrafı ve vergi içermez.</small>
    <div class="kaydir" style="margin-top:16px"><table><thead><tr><th>Fon</th>${Object.keys(DONEM).map(a => `<th>${a}</th>`).join('')}<th>Payın</th></tr></thead><tbody>${[['Nasdaq 100', 'nasdaq'], ['Para piyasası', 'para']].map(([a, k]) => `<tr><td><b>${a}</b></td>${Object.keys(DONEM).map(d => `<td><b>${p.olcut[d][k] == null ? '–' : '%' + sayi(p.olcut[d][k], 0)}</b></td>`).join('')}<td></td></tr>`).join('')}${p.l.filter(x => x.k !== fv.para).map(x => `<tr><td>${x.k}</td>${Object.keys(DONEM).map(d => { const g = x.getiri[d], n = p.olcut[d].nasdaq; return `<td>${g == null ? '–' : `%${sayi(g, 0)} ${n == null ? '' : g >= n ? '<span aria-label="Nasdaq’ın önünde">▲</span>' : '<span class="soluk" aria-label="Nasdaq’ın gerisinde">▽</span>'}`}</td>`; }).join('')}<td>%${sayi(x.deger / p.toplam * 100, 0)}</td></tr>`).join('')}</tbody></table></div><small>▲ o dönemde Nasdaq’ın önünde, ▽ gerisinde.</small>
    <h2>Fon fon bak</h2><div class="liste">${p.l.map(x => `<details data-v="fon-${x.k}"><summary><div class="fonbas"><h3 style="margin:0">${x.k}</h3><b>${tl(x.deger)}</b><small>${kac(x.ad.replace(/^(İŞ|AK) PORTFÖY /, '').toLocaleLowerCase('tr').replace(/^./, q => q.toLocaleUpperCase('tr')))}</small><small>${isaretli(x.kar)}</small></div></summary>
      <div class="icerik"><ul class="notlar">${notlar(x, p).map(q => `<li>${q}</li>`).join('')}</ul><p class="soluk">${sayi(x.adet, 0)} adet, maliyeti ${tl(x.maliyet)}${x.maliyet > 0 ? `, getirisi ${yuzde(x.kar / x.maliyet * 100)}` : ''}.${x.kar > 0 ? ` Bugün satsan kârdan yaklaşık ${tl(x.kar * .175)} vergi kesilir (9 Temmuz 2025’ten sonra aldıysan, 2026 oranı %17,5).` : ''}</p></div></details>`).join('')}</div>
    <h2>Satmadan önce</h2><ol><li>Bu fonu alma sebebin değişti mi, yoksa sadece fiyatı mı düştü?</li><li>Birkaç yıldır Nasdaq’ın gerisindeyse, onu neden ondan daha iyi yapacağını düşünüyorsun?</li><li>Parayı nereye koyacaksın? Yenisi eskisinin ikiziyse sadece vergi ödersin.</li></ol><p class="soluk">Uygulama sana “sat” ya da “satma” demez, karşılaştırmayı gösterir. Geçmiş getiri geleceği garanti etmez. Yatırım tavsiyesi değildir.</p>
    <details class="karar"><summary style="padding:0"><h3>Fonlarımı düzenle</h3></summary>${fonForm(Object.entries(b).map(([k, [a, m]]) => `${k} ${a} ${String(m).replace('.', ',')}`).join('\n'))}</details>`;
  }
  const fonForm = d => `<label for="ft">Her satıra: fon kodu, adet, toplam maliyet</label><textarea id="ft" rows="${Math.max(6, d.split('\n').length + 1)}" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="XYZ 100 1250,50">${kac(d)}</textarea><button class="dugme" id="fkaydet">Fonları kaydet</button><p id="ftm" role="alert"></p>`;
  function fonGrafik() {
    const b = basIndeks(fv.gun, DONEM[fd]); if (b < 0 || !$('#g3')) return;
    const g = fv.gun.slice(b), dizi = [['Nasdaq 100', fv.olcut.nasdaq], ...secili.map(k => [k, fv.fon[k].fiyat])].map(([ad, v], i) => { const s = v.slice(b); return { ad, r: HAT[i], v: s }; }), tam = dizi.filter(s => s.v[0] != null), yok = dizi.filter(s => s.v[0] == null);
    tam.forEach(s => { let son = s.v[0]; const ilk = son; s.v = s.v.map(x => 100 * (son = x ?? son) / ilk); });
    $('#flej').innerHTML = tam.map(s => `<span><i style="background:${s.r}"></i>${s.ad} <b>${sayi(s.v.at(-1), 0)}</b></span>`).join('') + yok.map(s => `<span class="soluk">${s.ad}: bu kadar eski değil</span>`).join('');
    grafik($('#g3'), g, tam, [], 0);
  }

  const iPhone = /iPhone|iPad/.test(navigator.userAgent), kurulu = navigator.standalone || matchMedia('(display-mode:standalone)').matches;
  const adimlar = `<ol><li>GitHub’da <a target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new">yeni anahtar sayfasını</a> aç.</li><li>Ad: <b>telefon</b>. Süre (Expiration): en fazla 1 yıl seç.</li><li><b>Only select repositories</b>’i işaretle, yalnızca <b>borsa-takip</b>’i seç.</li><li>Permissions’ta <b>Contents</b> iznini ekle, <b>Read-only</b> kalsın.</li><li><b>Generate token</b>’a bas, çıkan anahtarı kopyalayıp aşağıya yapıştır.</li></ol>`;
  const form = d => `<label for="k">GitHub okuma anahtarı</label><input id="k" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"><button class="dugme" id="kaydet">${d}</button><p id="fm" role="alert"></p><p class="soluk">Anahtar yalnızca bu telefonda durur ve sadece o depoyu okuyabilir. Kimseyle paylaşma.</p>`;
  const kurulum = () => `<h1>Borsa Takip’i bağla</h1>${iPhone && !kurulu ? '<p class="uyari"><b>Önce ana ekrana ekle.</b> Safari’de Paylaş düğmesine, sonra “Ana Ekrana Ekle”ye bas ve uygulamayı oradan aç. Anahtarı buraya girersen uygulamada tekrar girmen gerekir.</p>' : ''}<p>Verilerin gizli GitHub deponda duruyor. Uygulamanın okuyabilmesi için bir kez okuma anahtarı gir.</p>${adimlar}${form('Bağlan')}`;
  const ayar = () => ust('Ayarlar') + `<h2>Durum</h2><p>${veri ? `${veri.sayi.tamam || 0} video analiz edildi, ${veri.sayi.yeni || 0} video sırada.` : 'Henüz veri inmedi.'}</p><p class="soluk">Bulut 10:00 ile 01:00 arasında yeni videoya bakar; GitHub’ın yoğunluğuna göre birkaç saat gecikebilir. Yeni analizler Telegram’a da gelir.</p><h2>Anahtarı değiştir</h2>${adimlar}${form('Yeni anahtarı kaydet')}<button class="dugme ikincil" id="cik">Bu telefondan anahtarı, fonları ve verileri sil</button>`;

  function ciz(basa = true) {
    const bagli = !!anahtar(), acik = basa ? [] : [...ekran.querySelectorAll('details[open]')].map(d => d.dataset.v), yazi = !basa && $('#k')?.value, yazi2 = !basa && $('#ft')?.value;
    $('#alt').hidden = !bagli;
    document.querySelectorAll('#alt button').forEach(b => b.dataset.s === sekme ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    ekran.innerHTML = !bagli ? kurulum() : sekme === 'ayar' ? ayar() : !veri ? ust(yukleniyor ? 'Yükleniyor' : 'Veri yok') + (hata ? '' : '<p>Veriler GitHub’dan alınıyor.</p>') : sekme === 'simdi' ? simdi() : sekme === 'donem' ? donemCiz() : sekme === 'fon' ? fonCiz() : karneCiz();
    acik.forEach(id => { const d = ekran.querySelector(`details[data-v="${CSS.escape(id)}"]`); if (d) d.open = true; });
    if (yazi && $('#k')) $('#k').value = yazi;
    if (yazi2 && $('#ft')) $('#ft').value = yazi2;
    if (bagli && veri && sekme === 'karne') karneGrafik();
    if (bagli && veri && fv && sekme === 'fon') fonGrafik();
    if (basa) scrollTo(0, 0);
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.s) { sekme = d.s; if (sekme === 'donem') gun = bugun(); ciz(); }
    else if (b.classList.contains('yenile')) yukle();
    else if (d.d) { donem = d.d; ciz(); }
    else if (d.g) { const [x, y] = aralik(donem, gun); gun = ekle(+d.g > 0 ? y : x, +d.g); ciz(); }
    else if (d.ke) { ke = d.ke; ciz(false); } else if (d.kv) { kv = d.kv; ciz(false); }
    else if (d.git) {
      let v = ekran.querySelector(`details[data-v="${CSS.escape(d.git)}"]`);
      if (!v) { const x = veri.videolar.find(q => q.id === d.git); if (!x) return; ekran.querySelector('.liste').insertAdjacentHTML('afterbegin', video(x)); v = ekran.querySelector('.liste details'); }
      v.open = true; v.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    }
    else if (d.fd) { fd = d.fd; ciz(false); }
    else if (d.fe) { fe = d.fe; if (d.ilgi) { sekme = 'fon'; ciz(); $('#ilgi')?.scrollIntoView(); } else ciz(false); }
    else if (d.fs) { secili = secili.includes(d.fs) ? secili.filter(x => x !== d.fs) : [...secili, d.fs].slice(-3); if (!secili.length) secili = [d.fs]; ciz(false); }
    else if (b.id === 'fkaydet') {
      const { fonlar, hatali } = fonOku($('#ft').value);
      if (hatali.length || !Object.keys(fonlar).length) { $('#ftm').textContent = hatali.length ? `Şu satır anlaşılmadı: “${hatali[0]}”. Örnek: XYZ 100 1250,50` : 'En az bir fon yaz.'; return; }
      if (!depo.yaz(FONLARIM, JSON.stringify(fonlar))) { $('#ftm').textContent = 'Telefon kaydetmeye izin vermedi. Safari’nin gizli sekmesindeysen normal sekmede aç.'; return; }
      secili = []; ciz();
    }
    else if (b.id === 'kaydet') {
      const k = $('#k').value.trim();
      if (!/^(github_pat_|ghp_)\w{20,}$/.test(k)) { $('#fm').textContent = 'Anahtar github_pat_ ile başlamalı. Tamamını kopyaladığından emin ol.'; return; }
      if (!depo.yaz(ANAHTAR, k)) bellek = k;
      $('#k').value = ''; hata = ''; sekme = 'simdi'; ciz(); yukle();
    }
    else if (b.id === 'cik') { depo.sil(ANAHTAR); depo.sil(VERI); depo.sil(FONV); depo.sil(FONLARIM); veri = fv = bellek = null; hata = ''; sekme = 'simdi'; ciz(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (!veri || Date.now() - new Date(veri.guncel) > 36e5 || hata)) yukle(); });
  let en = innerWidth; addEventListener('resize', () => { if (innerWidth !== en) { en = innerWidth; ciz(false); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  ciz(); yukle();
})();
