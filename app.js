'use strict';
/* Ekranlar. Hesaplar hesap.js'te. */
const DEPO = 'cengizhanacc/borsa-takip';
const K = { anahtar: 'bt.anahtar', veri: 'bt.veri', fon: 'bt.fonveri', tum: 'bt.tum', etiket: 'bt.etiket', eski: 'bt.fonlarim', pay: 'bt.paylar', akis: 'bt.akis', hedef: 'bt.hedef', ekle: 'bt.ekle', karar: 'bt.kararlar' };
const VADE_SURE = { kisa_vade: '≤ 2 hafta', orta_vade: '2 hafta – 3 ay', uzun_vade: '3 aydan sonrası' };
const GECERLI = { kisa_vade: 14, orta_vade: 90, uzun_vade: 365 };   // bir görüş kaç gün sonra eskimiş sayılır
const AD = { al: 'AL', tut: 'TUT', sat: 'SAT', yok: 'Görüş yok' };
const BEKLE = 7;   // satış kararından önce beklenecek gün
const NEDEN = ['Fiyatı düştü', 'Kârımı almak istiyorum', 'Nasdaq’ın gerisinde kaldı', 'Masrafı yüksek', 'Tunç SAT dedi', 'Paraya ihtiyacım var', 'Başka bir sebep'];

(() => {
  const $ = s => document.querySelector(s), ekran = $('#ekran');
  const kac = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sayi = (x, h = 2) => x.toLocaleString('tr-TR', { minimumFractionDigits: h, maximumFractionDigits: h });
  const yuzde = x => (x > 0 ? '+\u2060' : x < 0 ? '−\u2060' : '') + '%' + sayi(Math.abs(x));
  const gunYaz = (s, o = { day: 'numeric', month: 'long' }) => tarih(s).toLocaleDateString('tr-TR', o);
  const once = g => { const n = gunFarki(g, bugun()); return n <= 0 ? 'bugün' : n === 1 ? 'dün' : n < 14 ? `${n} gün önce` : gunYaz(g, { day: 'numeric', month: 'short' }); };
  const depo = { al: k => { try { return localStorage.getItem(k); } catch { return null; } }, yaz: (k, x) => { try { localStorage.setItem(k, x); return true; } catch { return false; } }, sil: k => { try { localStorage.removeItem(k); } catch {} } };
  const oku = (k, yoksa = null) => { try { return JSON.parse(depo.al(K[k])) ?? yoksa; } catch { return yoksa; } };
  const yaz = (k, x) => { if (x == null) { depo.sil(K[k]); return true; } if (depo.yaz(K[k], JSON.stringify(x))) return true; hata = 'Telefon kaydetmeye izin vermedi. Safari’nin gizli sekmesindeysen normal sekmede aç.'; return false; };
  let veri = oku('veri'), fv = oku('fon'), tum = oku('tum'), hata = '', yukleniyor = false, bellek = null;
  let sekme = 'simdi', donem = 'hafta', gun = bugun(), ke = 'nasdaq', kv = 'kisa_vade', fd = '3 yıl', fe = 'nasdaq', secili = [];
  /* kişisel bilgiler: yalnızca bu telefonda */
  let paylar = oku('pay') ?? Object.entries(oku('eski', {})).map(([k, [a, m]]) => ({ k, a, m, t: null })), akis = oku('akis'), hedef = oku('hedef'), ekleTutar = oku('ekle', 0), kararlar = oku('karar', []);
  let bolum = 'kazanc', ed = 1, taslak = null, yil = 10, yeni = null, kapat = null;
  const anahtar = () => depo.al(K.anahtar) || bellek;

  async function indir(dosya, k, eldeki) {
    const e = oku('etiket', {}), r = await fetch(`https://api.github.com/repos/${DEPO}/contents/${dosya}`, { cache: 'no-store', headers: { Authorization: 'Bearer ' + anahtar(), Accept: 'application/vnd.github.raw+json', ...(e[k] && eldeki ? { 'If-None-Match': e[k] } : {}) } });
    if (r.status === 304) return null;
    if (!r.ok) throw Object.assign(Error(r.status), { kod: r.status });
    const m = await r.text(), x = JSON.parse(m), y = r.headers.get('etag');
    if (depo.yaz(K[k], m) && y) yaz('etiket', { ...oku('etiket', {}), [k]: y });
    return x;
  }
  async function yukle() {
    if (yukleniyor || !anahtar()) return;
    yukleniyor = true; $('.yenile')?.classList.add('don');
    try {
      veri = await indir('uygulama.json', 'veri', veri) ?? veri; hata = '';
      for (const [d, k] of [['fonlar.json', 'fon'], ['tumfonlar.json', 'tum']]) try { const x = await indir(d, k, k === 'fon' ? fv : tum); if (x) k === 'fon' ? fv = x : tum = x; } catch (e) { if (e.kod !== 404) throw e; }
    } catch (e) {
      hata = e.kod === 401 ? 'GitHub anahtarının süresi dolmuş ya da anahtar yanlış. Ayarlar’dan yenisini gir.'
        : e.kod === 403 || e.kod === 429 ? 'GitHub şu an izin vermedi. Birkaç dakika sonra yenile; sürerse anahtarın “Contents: Read” iznine bak.'
        : e.kod === 404 ? 'Veri bulunamadı. Anahtarı oluştururken borsa-takip deposunu seçtiğinden emin ol.'
        : e.kod ? `GitHub yanıt vermedi (${e.kod}). Biraz sonra yenile.` : 'İnternet yok gibi görünüyor.' + (veri ? ' Son indirilen veriyi görüyorsun.' : '');
    }
    yukleniyor = false; $('.yenile')?.classList.remove('don');
    if (yaziyor()) sonra = true; else ciz(false);   // yazı yazılırken ekranı yeniden çizip klavyeyi kapatma
  }
  const saatOnce = () => Math.floor((Date.now() - new Date(veri.guncel)) / 36e5);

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
    const pb = fv && paylar.length ? port().bag : {}, v = veri.videolar, son = v.slice(-8).reverse(), s = veri.sayi, bek = s.yeni || 0;
    return ust('Tunç Şatıroğlu ne diyor?', `<small>Son kontrol ${new Date(veri.guncel).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</small>`) + (saatOnce() >= 20 ? `<p class="uyari">Bulut ${saatOnce() < 48 ? saatOnce() + ' saattir' : Math.floor(saatOnce() / 24) + ' gündür'} çalışmamış. Fiyatlar ve görüşler eski olabilir.</p>` : '') + SIRA.map(k => {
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
    const k = veri.karne[`${ke}:${kv}`], [gn, fy] = veri.fiyat[veri.endeksler[ke][1]], h = hukum(k, kv, gn, fy);
    const [b, a] = {
      yok: ['Henüz ölçülemiyor', `Bir görüşü ölçmek için üstünden ${UFUK[kv]} geçmesi gerekiyor.`],
      erken: ['Henüz belli değil', `${h.n} görüş ölçüldü ama çoğu birbirine yakın günlerde, yani aynı piyasa hareketini ölçüyor. Birbirinden bağımsız ${h.donem} dönem var, hüküm için en az ${BAGIMSIZ} lazım.${h.kalanAy > 1 ? ` Yaklaşık ${h.kalanAy} ay daha birikmeli.` : ''}`],
      iyi: ['Şansla açıklanamayacak kadar iyi', 'Görüşleri takvimde kaydırınca bu kadar sık tutmuyor. İleride de tutacağının garantisi değil.'],
      kotu: ['Şansla açıklanamayacak kadar kötü', 'Aynı görüşler başka günlerde söylenseydi daha sık tutardı.'],
      farksiz: ['Şanstan ayırt edilemiyor', 'Aynı görüşleri takvimde kaydırınca da buna yakın sıklıkta tutuyor. Bu görüşlere bakıp alım satım yapmak için bir sebep yok.'] }[h.karar];
    const g = k.egri;
    return ust('Dedikleri tuttu mu?') + `<div class="sec">${SIRA.map(x => `<button data-ke="${x}" aria-pressed="${ke === x}">${kac(veri.endeksler[x][0])}</button>`).join('')}</div>
    <div class="sec">${Object.entries(VADE).map(([x, y]) => `<button data-kv="${x}" aria-pressed="${kv === x}">${y} vade</button>`).join('')}</div>
    <section class="karar"><h2>${b}</h2><p style="margin:0">${a}</p>${h.karar === 'erken' ? `<div class="cubuk" style="margin-top:14px"><i style="width:${h.donem / BAGIMSIZ * 100}%"></i></div><small>${h.donem} / ${BAGIMSIZ} bağımsız dönem</small>` : h.n ? `<div class="olcu"><b>%${sayi(h.isabet, 0)}</b><b>%${sayi(h.taban, 0)}</b><span>dediği tuttu (${UFUK[kv]} sonra)</span><span>rastgele bir günde tutardı</span></div>` : ''}</section>
    ${k.sinyaller.length ? `<h2>Dediği günler</h2><div class="satir">${etiket('al')}${etiket('tut')}${etiket('sat')}</div><div class="grafik" id="g1"></div>` : ''}
    ${g ? `<h2>Dediğini yapsaydın</h2><p>100 lirayla başlasan bugün <b>${sayi(g.takip.at(-1), 1)}</b> olurdu. Endeksi alıp hiç dokunmasan <b id="elde"></b>.</p><div class="lej"><span><i style="background:var(--mavi)"></i>Dediğini yapmak</span><span><i style="background:var(--s2)"></i>Alıp beklemek</span></div><div class="grafik" id="g2"></div><small>AL’da endekste, SAT’ta nakitte. Komisyon, vergi, kur ve faiz yok.${h.karar === 'erken' ? ' Az veri olduğu için şansın payı büyük.' : ''}</small>` : ''}
    <h2>Ayrıntı</h2><div class="kaydir"><table><thead><tr><th>Süre</th><th>Görüş</th><th>Adet</th><th>Tuttu</th><th>Rastgele</th><th>Ort. getiri</th></tr></thead><tbody>${k.tablo.map(t => `<tr><td>${kac(t.ufuk)}</td><td>${etiket(t.yon)}</td><td>${t.adet}</td><td>${t.isabet == null ? '–' : '%' + sayi(t.isabet, 0)}</td><td>${t.taban_isabet == null ? '–' : '%' + sayi(t.taban_isabet, 0)}</td><td>${t.ort_getiri == null ? '–' : yuzde(t.ort_getiri)}</td></tr>`).join('') || '<tr><td colspan="6">Henüz görüş yok</td></tr>'}</tbody></table></div>
    <p class="soluk">Bu tablo ham sayılardır. Peş peşe günler aynı hareketi ölçtüğü için gerçek örnek sayısı göründüğünden azdır, yukarıdaki hüküm bunu hesaba katar.</p>`;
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
  const tl = x => sayi(x, 0) + ' TL', isaretli = x => (Math.round(x) > 0 ? '+' : Math.round(x) < 0 ? '−' : '') + sayi(Math.abs(x), 0) + ' TL', yz = (x, h = 0) => (x < -.5 ? '−\u2060' : '') + '%' + sayi(Math.abs(x), h);
  const GR = ['var(--g0)', 'var(--g1)', 'var(--g2)', 'var(--g3)', 'var(--soluk)'], HAT = ['var(--mavi)', 'var(--s2)', 'var(--h2)', 'var(--h3)'];
  const baslikYap = s => kac(s.replace(/^\S+( \S+)? PORTFÖY /, '').toLocaleLowerCase('tr').replace(/^./, q => q.toLocaleUpperCase('tr')).replace('(tl)', '(TL)'));
  const ayYaz = a => gunYaz(a + '-15', { month: 'long', year: 'numeric' });
  const sec = (l, simdiki, ad) => `<div class="sec">${l.map(([k, a]) => `<button data-${ad}="${k}" aria-pressed="${k === simdiki}">${a}</button>`).join('')}</div>`;
  let sonP = null;
  /* Listedeki her şeyden hesaplanan portföy; veri ya da liste değişmedikçe yeniden hesaplanmaz */
  function port() {
    if (sonP && sonP.a === fv && sonP.b === tum && sonP.c === paylar) return sonP.p;
    const b = payTopla(paylar), x = tamamla(fv, tum, Object.keys(b)), p = portfoy(x, b); p.fv = x;
    for (const q of p.l) { const t = tum?.fon[q.k]; q.ucret = t?.[2] ?? null; q.sinif = vergiSinifi(t?.[0] || q.ad); q.satis = satisVergi(paylar, q.k, q.adet, q.fiyat, q.sinif); }
    p.gr = GRUP_AD.map((_, i) => topla(p.l.filter(q => q.grup === i), q => q.deger));
    sonP = { a: fv, b: tum, c: paylar, p }; return p;
  }
  const fiyatSimdi = k => { const p = port(), x = p.fv.fon[k]; return x ? sonDeger(x.fiyat)[0] : tum?.fon[k]?.[6] ?? null; };
  const fonAdi = k => baslikYap(tum?.fon[k]?.[0] || fv.fon[k]?.ad || k);

  function fonCiz() {
    if (!fv) return ust('Fonlarım') + '<p>Fon fiyatları henüz gelmedi. Bulutun ilk kaydından sonra burada görünecek.</p>';
    if (!paylar.length) return ust('Fonlarım') + `<p>Fonlarını bir kez yaz, değerleri her gün kendiliğinden güncellensin. Bu bilgi yalnızca bu telefonda durur.</p>${fonForm('')}`;
    const p = port(), g = p.fv.gun.at(-1);
    return ust('Fonlarım', `<small>${gunYaz(g)} fiyatlarıyla</small>`) + sec([['kazanc', 'Kazanç'], ['rontgen', 'Röntgen'], ['plan', 'Plan'], ['satis', 'Satış']], bolum, 'b')
      + (p.eksik.length ? `<p class="uyari">${kac(p.eksik.join(', '))} için fiyat bulunamadı, toplama katılmadı. Kodu doğru yazdığından emin ol.</p>` : '')
      + (p.l.length ? { kazanc: kazancCiz, rontgen: rontgenCiz, plan: planCiz, satis: satisCiz }[bolum](p) : '') + `<p class="soluk son">Uygulama “al” ya da “sat” demez, karşılaştırmayı gösterir. Geçmiş getiri geleceği garanti etmez, yatırım tavsiyesi değildir.</p>`;
  }

  /* ---- Kazanç ---- */
  function kazancCiz(p) {
    const mal = p.toplam - p.kar;
    return `<p class="toplam">${tl(p.toplam)}</p><p style="margin:0">Bankadaki kârın <b>${isaretli(p.kar)}</b>${mal > 0 ? ` (${yuzde(p.kar / mal * 100)})` : ''}, son gün <b>${isaretli(p.gunlukTl)}</b></p>
    <div class="dagilim" aria-hidden="true">${p.gr.map((x, i) => x ? `<i style="flex:${x};background:${GR[i]}"></i>` : '').join('')}</div><div class="anahtar">${p.gr.map((x, i) => x ? `<i style="background:${GR[i]}"></i><span>${GRUP_AD[i]}</span><span>${tl(x)}</span><span>%${sayi(x / p.toplam * 100, 0)}</span>` : '').join('')}</div>
    <h2>Gerçekte kazandın mı?</h2>${gercekCiz(p)}${enflasyonCiz(p)}
    <details class="karar" data-v="duzen"><summary style="padding:0"><h3>Fonlarımı düzenle</h3></summary>${fonForm(paylar.map(x => `${x.k} ${+x.a.toFixed(6)} ${String(+x.m.toFixed(2)).replace('.', ',')}${x.t ? ' ' + x.t : ''}`).join('\n'))}</details>`;
  }
  function gercekCiz(p) {
    if (!fv.tufe) return '<p class="soluk">Enflasyon verisi bulutun sonraki turunda gelecek.</p>';
    const l = akisListe(akis), s = l.length ? paraKiyas(p.fv, l, p.toplam) : null, ilk = fv.gun[0].slice(0, 7);
    if (!s) return `<p>Bankadaki kâr, parayı ne zaman koyduğunu ve enflasyonu hesaba katmaz. İki bilgiyle gerçek sonucu göstereyim.</p>
      <label for="at">Bugüne kadar koyduğun toplam para (TL)</label><input id="at" inputmode="decimal" autocomplete="off" placeholder="300.000"><label for="ab">İlk ne zaman koydun?</label><input id="ab" type="month" min="${ilk}" max="${bugun().slice(0, 7)}" placeholder="2023-01">
      <button class="dugme" id="ahesap">Hesapla</button><p id="am" role="alert"></p><p class="soluk">Parayı o aydan bugüne her ay eşit koymuşsun gibi hesaplar, sonra ay ay düzeltebilirsin. Çektiğin para varsa toplamdan düş.</p>`;
    const f = s.ben - s.enf, basabas = Math.abs(f) < s.enf * .02, z = Math.max(s.ben, s.enf, s.para, s.nasdaq), hizli = !!akis.toplam;
    return `<section class="karar"><h2>${basabas ? 'Enflasyonla başa başsın' : f > 0 ? 'Enflasyonu geçmişsin' : 'Enflasyonun gerisindesin'}</h2><p style="margin:0">Koyduğun ${tl(s.koyulan)}, alım gücünü korusaydı bugün ${tl(s.enf)} olurdu. Sende ${tl(s.ben)} var.</p></section>
    <div class="kiyas">${[['Sende olan', 'ben'], ['Enflasyon kadar artsaydı', 'enf'], ['Para piyasasında dursaydı', 'para'], ['Nasdaq 100’de dursaydı', 'nasdaq']].map(([a, k]) => `<div class="${k}"><span>${a}</span><b>${tl(s[k])}</b><span class="cubuk"><i style="width:${Math.max(1, s[k] / z * 100)}%"></i></span><small>${s.yillik[k] == null ? '' : `yılda ${yz(s.yillik[k])}`}</small></div>`).join('')}</div>
    <p class="soluk">${hizli ? `Paranı ${ayYaz(akis.bas)} ile ${ayYaz(akis.son.slice(0, 7))} arasında her ay eşit koymuşsun gibi hesaplandı. Çoğunu son aylarda koyduysan aradaki fark gerçekte daha küçüktür, aşağıdan ay ay düzelt. ` : ''}Kıyaslarda vergi yok. Resmî enflasyon ${ayYaz(fv.tufe.ay.at(-1))} sonuna kadar.</p>
    <details class="karar" data-v="akis"><summary style="padding:0"><h3>Para giriş çıkışlarımı düzelt</h3></summary><label for="al">Her satıra: tarih ve tutar. Çektiğin paranın başına eksi koy.</label><textarea id="al" rows="8" autocomplete="off" spellcheck="false" placeholder="2023-03 10.000">${l.map(([t, x]) => `${t} ${String(Math.round(x * 100) / 100).replace('.', ',')}`).join('\n')}</textarea><button class="dugme" id="akaydet">Para girişlerini kaydet</button><p id="am" role="alert"></p><button class="dugme ikincil" id="asil">Baştan gir</button></details>`;
  }
  function enflasyonCiz(p) {
    if (!fv.tufe) return '';
    const s = [...p.l.map(x => [x.k, reelGetiri(p.fv, p.fv.fon[x.k].fiyat, ed)]), ['Nasdaq', reelGetiri(p.fv, fv.olcut.nasdaq, ed)]], v = s.filter(x => x[1]).sort((a, b) => b[1].reel - a[1].reel), y = s.filter(x => !x[1]).map(x => x[0]); if (!v.length) return '';
    const o = v[0][1], z = Math.max(...v.map(x => Math.abs(x[1].reel))), kf = v.filter(x => x[0] !== 'Nasdaq'), ustte = kf.filter(x => x[1].reel > 0).length;
    return `<h2>Fonların enflasyonu geçti mi?</h2>${sec([[1, 'Son 1 yıl'], [3, 'Son 3 yıl']], ed, 'ed')}<p>${ayYaz(o.bas)} sonundan ${ayYaz(o.son)} sonuna enflasyon <b>%${sayi(o.enflasyon, 1)}</b>. ${kf.length} fondan <b>${ustte}</b> tanesi bunu geçmiş.</p>
    <div class="terazi">${v.map(([k, x]) => `<b${k === 'Nasdaq' ? ' class="olcut"' : ''}>${k}</b><span class="yol"><i class="${x.reel >= 0 ? 'arti' : 'eksi'}" style="width:${Math.max(.8, Math.abs(x.reel) / z * 50)}%"></i></span><b>${x.reel >= 0 ? '+' : '−'}%${sayi(Math.abs(x.reel), 0)}</b>`).join('')}</div><small>Enflasyon çıkarıldıktan sonra kalan getiri. Sağa uzayan fon alım gücünü artırmış, sola uzayan azaltmış.${y.length ? ` ${y.join(', ')} bu kadar eski değil.` : ''}</small>`;
  }

  /* ---- Röntgen ---- */
  function rontgenCiz(p) {
    const u = p.l.filter(x => x.ucret != null), yil_ = topla(u, x => x.deger * x.ucret / 100);
    return `<h2>Yılda ne kadar masraf ödüyorsun?</h2>${u.length ? `<p class="toplam">${tl(yil_)}</p><p style="margin:0">Paranın yılda %${sayi(yil_ / topla(u, x => x.deger) * 100, 1)} kadarı. Yönetim ücreti fonun fiyatından her gün azar azar kesiliyor, ekstrende ayrıca görünmüyor.</p>` : '<p class="soluk">Ücret bilgisi iniyor ya da bulutun sonraki turunda gelecek.</p>'}
    ${riskCiz(p)}<h2>Fon fon bak</h2><div class="liste">${p.l.map(x => fonDetay(x, p)).join('')}</div>${kiyasCiz(p)}${ilgiCiz(p)}`;
  }
  function riskCiz(p) {
    if (!p.risk) return '';
    const T = topla(p.l.filter(x => p.risk.pay[x.k] != null), x => x.deger), s = p.l.filter(x => p.risk.pay[x.k] != null).map(x => ({ k: x.k, para: x.deger / T * 100, risk: p.risk.pay[x.k] })).sort((a, b) => b.risk - a.risk), z = Math.max(...s.flatMap(x => [x.para, x.risk])), e = s.slice().sort((a, b) => (b.risk - b.para) - (a.risk - a.para))[0], g = p.grup;
    return `<h2>Riskin nereden geliyor?</h2>${e.risk - e.para >= 3 ? `<p>Seni en çok oynatan fon <b>${e.k}</b>: paranın %${sayi(e.para, 0)} kadarı orada, iniş çıkışın %${sayi(e.risk, 0)} kadarı ondan geliyor.</p>` : ''}
    <div class="lej"><span><i class="kalinc" style="background:var(--g1)"></i>Paranın payı</span><span><i class="kalinc" style="background:var(--mavi)"></i>İniş çıkıştaki payı</span></div>
    <div class="cift">${s.map(x => `<b>${x.k}</b><span class="yol"><i style="width:${Math.max(.8, x.para / z * 100)}%"></i><i style="width:${Math.max(.8, x.risk / z * 100)}%"></i></span><span>%${sayi(x.para, 0)}</span><b>${yz(x.risk)}</b>`).join('')}</div>
    ${g.length > 2 ? `<p>Paranın <b>%${sayi(topla(g, x => x.deger) / p.toplam * 100, 0)}</b> kadarı çoğu zaman birlikte inip çıkan ${g.length} fonda: ${g.map(x => x.k).join(', ')}. ${p.l.length} fonun var ama ${p.l.length} ayrı fikrin yok.</p>` : ''}<small>Son ${p.risk.ay} ayın aylık TL getirilerinden.${p.risk.disarida.length ? ` ${p.risk.disarida.join(', ')} ölçmek için fazla yeni.` : ''}</small>`;
  }
  function fonDetay(x, p) {
    const t = tum?.fon[x.k], s1 = t && sira(tum, x.k, 3), s3 = t && sira(tum, x.k, 4), ucuz = t ? ucuzIkiz(tum, x.k) : [], r = p.risk?.pay[x.k];
    const b = [x.ucret != null && ['Yıllık ücreti', `%${sayi(x.ucret, 2)} (${tl(x.deger * x.ucret / 100)})`], s1 && ['Türünde 1 yıllık sırası', `${s1[1]} fonda ${s1[0]}.`], s3 && ['Türünde 3 yıllık sırası', `${s3[1]} fonda ${s3[0]}.`],
      x.istikrar && x.grup < 2 && ['Nasdaq’ı geçme sıklığı', `%${sayi(x.istikrar.oran, 0)}`], ['Paranın payı', `%${sayi(x.deger / p.toplam * 100, 0)}`], r != null && ['İniş çıkıştaki payı', yz(r)], ['Maliyeti', `${tl(x.maliyet)}`],
      ['Bugün satsan vergi', x.satis.vergi >= 1 ? `yaklaşık ${tl(x.satis.vergi)}` : 'yok']].filter(Boolean);
    return `<details data-v="fon-${x.k}"><summary><div class="fonbas"><h3 style="margin:0">${x.k}</h3><b>${tl(x.deger)}</b><small>${baslikYap(x.ad)}</small><small>${isaretli(x.kar)}</small></div></summary><div class="icerik"><dl class="bilgi">${b.map(([a, c]) => `<dt>${a}</dt><dd>${c}</dd>`).join('')}</dl>
    ${s3 || s1 ? `<small>Türü: ${aile(t[0], t[1])}. ${x.istikrar && x.grup < 2 ? 'Sıklık: fonu herhangi bir ay alıp 1 yıl tutan kişi yüzde kaç ihtimalle Nasdaq’ı geçerdi.' : ''}</small>` : ''}
    <ul class="notlar">${notlar(x, p).map(q => `<li>${q}</li>`).join('')}</ul>
    ${ucuz.length ? `<h3>Aynı işi daha ucuza yapanlar</h3><p>Son 3 yılda ${x.k} ile neredeyse aynı hareket eden, ücreti daha düşük ${ucuz.length} fon var.${ucuz.length > 3 ? ' 3 yılda en çok getiren üçü:' : ''}</p><div class="kaydir ic"><table><thead><tr><th>Fon</th><th>Ücret</th><th>1 yıl</th><th>3 yıl</th></tr></thead><tbody>${[{ k: x.k, ucret: x.ucret, g1: t[3], g3: t[4], ben: 1 }, ...ucuz.slice(0, 3)].map(q => `<tr><td title="${kac(q.ad || x.ad)}">${q.ben ? `<b>${q.k}</b> (sende)` : q.k}</td><td>%${sayi(q.ucret, 2)}</td><td>${q.g1 == null ? '–' : yz(q.g1)}</td><td>${q.g3 == null ? '–' : yz(q.g3)}</td></tr>`).join('')}</tbody></table></div><small>Geçmişte benzemeleri ileride de benzeyeceklerini garanti etmez. Bazı fonlar her bankada satılmayabilir. Değiştirirken vergiyi de hesaba kat.</small>` : ''}</div></details>`;
  }
  function notlar(x, p) {
    const n = [], hisse = x.grup < 2, d = Object.keys(DONEM).filter(a => x.getiri[a] != null && p.olcut[a].nasdaq != null);
    const geri = d.filter(a => x.getiri[a] < p.olcut[a].nasdaq), on = d.filter(a => x.getiri[a] >= p.olcut[a].nasdaq);
    if (hisse && d.length) n.push(geri.length === d.length ? `Ölçülebilen her dönemde (${d.join(', ')}) düz Nasdaq’ın <b>gerisinde</b>.` : on.length === d.length ? `Ölçülebilen her dönemde (${d.join(', ')}) düz Nasdaq’ın <b>önünde</b>.` : `Nasdaq’ı ${on.join(' ve ')} için geçmiş, ${geri.join(' ve ')} için geçememiş.`);
    if (x.grup === 3) n.push('Altın ve gümüşün işi farklı: Nasdaq’ı geçmek için değil, onunla aynı anda düşmesin diye tutulur.');
    if (x.grup === 2) n.push('Para piyasası fonu faiz getirir, borsa düşünce düşmez. Büyüme değil, bekleme yeri.');
    if (x.bag.nasdaq && x.bag.sp500) n.push(`Nasdaq yorumu bu fonu <b>%${sayi(x.bag.nasdaq.pay, 0)}</b>, S&P 500 yorumu <b>%${sayi(x.bag.sp500.pay, 0)}</b> ilgilendiriyor. ${hisse && x.bag.nasdaq.pay >= 30 ? `Geçmişe göre ${oynar(x.bag.nasdaq, 'Nasdaq')}.` : 'Tunç’un endeks yorumuna bakıp bu fon için karar verme.'}`);
    if (x.ikiz.length) n.push(`Elindeki ${x.ikiz.map(o => o[0]).join(', ')} ile neredeyse birlikte inip çıkıyor. ${x.ikiz.length > 1 ? 'Hepsini' : 'İkisini de'} tutmak riski pek dağıtmaz.`);
    if (x.zirveden < -10) n.push(`Son 5 yıldaki zirvesinden %${sayi(-x.zirveden, 0)} aşağıda.`);
    if (hisse && x.bag.nasdaq?.r >= .75 && veri) { const g = sonGorus(veri.videolar, 'nasdaq', 'uzun_vade'); n.push(g ? `Tunç uzun vadede Nasdaq için ${etiket(g.yon)} diyor (${once(g.gun)}). Bu fon için değil, endeks için.` : 'Tunç’un Nasdaq için kayıtlı uzun vade görüşü henüz yok.'); }
    return n;
  }
  const ilgi = p => p >= 60 ? 'çok' : p >= 30 ? 'orta' : 'az';
  const oynar = (b, ad) => `${ad} %10 düşse ${b.egim >= 0 ? `yaklaşık %${sayi(b.egim * 10, 0)} düşer` : `yaklaşık %${sayi(-b.egim * 10, 0)} yükselir`}`;
  function ilgiCiz(p) {
    if (!veri) return '';
    const ad = kac(veri.endeksler[fe][0]), b = p.bag[fe], l = p.l.filter(x => x.bag[fe]).sort((a, z) => z.bag[fe].pay - a.bag[fe].pay), yok = p.l.filter(x => !x.bag[fe]);
    return `<h2 id="ilgi">Tunç’un yorumu seni ne kadar ilgilendiriyor?</h2>${sec(SIRA.map(e => [e, kac(veri.endeksler[e][0])]), fe, 'fe')}
    <div class="satir" style="margin:14px 0 6px">${Object.entries(VADE).map(([v, y]) => { const g = sonGorus(veri.videolar, fe, v); return `<span><small>${y}</small> ${g ? etiket(g.yon) : '<small>görüş yok</small>'}</span>`; }).join('')}</div>
    ${b ? `<p>Yorumu portföyünü <b>%${sayi(b.pay, 0)}</b> ilgilendiriyor. Geçmişe göre ${ad} %10 düşse portföyün ${b.egim >= 0 ? `yaklaşık <b>%${sayi(b.egim * 10, 0)}</b> düşer` : 'düşmez'}.</p>` : ''}
    <div class="ilgi">${l.map(x => `<b>${x.k}</b><span class="cubuk"><i style="width:${Math.max(1, x.bag[fe].pay)}%"></i></span><b>%${sayi(x.bag[fe].pay, 0)}</b><small>${ilgi(x.bag[fe].pay)}</small>`).join('')}</div>${yok.length ? `<p class="soluk">${yok.map(x => x.k).join(', ')}: ölçmek için yeterli geçmiş yok.</p>` : ''}
    <small>Yüzde, fonun iniş çıkışının ne kadarının endeksle birlikte olduğunu gösterir. %100’e yakınsa yorum doğrudan o fonu ilgilendirir, %0’a yakınsa ilgisi yok. Son 3 yılın aylık TL değişimlerinden hesaplanır, zamanla değişebilir. Nasdaq ve S&P 500 birbirine benzediği için iki yüzde toplanmaz.</small>`;
  }
  function kiyasCiz(p) {
    if (!secili.length) secili = p.l.filter(x => x.grup < 2).slice(0, 2).map(x => x.k);
    secili = secili.filter(k => p.fv.fon[k]);
    const D = Object.keys(DONEM), ok = (g, n) => g == null ? '–' : `${yz(g)} ${n == null ? '' : g >= n ? '<span aria-label="Nasdaq’ın önünde">▲</span>' : '<span class="soluk" aria-label="Nasdaq’ın gerisinde">▽</span>'}`;
    return `<h2>Karşılaştır</h2>${sec(D.map(a => [a, a]), fd, 'fd')}
    <div class="cip" role="group" aria-label="Grafikteki fonlar, en fazla 3">${p.l.map(x => `<button data-fs="${x.k}" aria-pressed="${secili.includes(x.k)}">${x.k}</button>`).join('')}</div>
    <div class="lej" id="flej"></div><div class="grafik" id="g3"></div><small>Dönem başında 100 TL koysan. En fazla 3 fon seç. Nasdaq, temettü dahil ve TL olarak; fon masrafı ve vergi içermez.</small>
    <div class="kaydir" style="margin-top:16px"><table><thead><tr><th>Fon</th>${D.map(a => `<th>${a}${a === '5 yıl' ? '*' : ''}</th>`).join('')}</tr></thead><tbody>${[['Nasdaq 100', 'nasdaq'], ['Para piyasası', 'para']].map(([a, k]) => `<tr><td><b>${a}</b></td>${D.map(d => `<td><b>${p.olcut[d][k] == null ? '–' : yz(p.olcut[d][k])}</b></td>`).join('')}</tr>`).join('')}${p.l.filter(x => x.k !== fv.para).map(x => `<tr><td>${x.k}</td>${D.map(d => `<td>${ok(x.getiri[d], p.olcut[d].nasdaq)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><small>▲ o dönemde Nasdaq’ın önünde, ▽ gerisinde. * Kur Aralık 2021’de birkaç günde çok oynadığı için 5 yılın başı tek gün değil, ilk 3 ayın ortalaması.</small>`;
  }
  function fonGrafik() {
    if (!$('#g3')) return; const F = port().fv, y = DONEM[fd], b = basIndeks(F.gun, y); if (b < 0) return;
    const g = F.gun.slice(b), dizi = [['Nasdaq 100', F.olcut.nasdaq], ...secili.map(k => [k, F.fon[k].fiyat])].map(([ad, v], i) => ({ ad, r: HAT[i], bas: basFiyat(F.gun, v, y), v: v.slice(b) })), tam = dizi.filter(s => s.bas != null && s.v[0] != null), yok = dizi.filter(s => !tam.includes(s));
    tam.forEach(s => { let son = s.v[0]; s.v = s.v.map(x => 100 * (son = x ?? son) / s.bas); });
    $('#flej').innerHTML = tam.map(s => `<span><i style="background:${s.r}"></i>${s.ad} <b>${sayi(s.v.at(-1), 0)}</b></span>`).join('') + yok.map(s => `<span class="soluk">${s.ad}: bu kadar eski değil</span>`).join('');
    grafik($('#g3'), g, tam, [], 0);
  }

  /* ---- Plan ---- */
  const yuvarla5 = y => { const h = y.map(x => Math.floor(x / 5) * 5); y.map((x, i) => [x - h[i], i]).sort((a, b) => b[0] - a[0]).slice(0, (100 - topla(h)) / 5).forEach(([, i]) => h[i] += 5); return h; };
  const grupAgirlik = (p, h) => { const w = {}; h.forEach((x, i) => { if (!x) return; const l = p.l.filter(q => q.grup === i), T = topla(l, q => q.deger); if (l.length) l.forEach(q => w[q.k] = x * q.deger / T); else { const y = Object.keys(fv.fon).filter(k => fv.fon[k].grup === i); y.forEach(k => w[k] = x / y.length); } }); return w; };
  const planHedef = p => taslak ?? hedef ?? yuvarla5(p.gr.map(x => x / p.toplam * 100));
  function planCiz(p) {
    const h = planHedef(p), T = topla(h), kayitli = !!hedef && String(hedef) === String(h), dh = T === 100 ? enSertDusus(p.fv, grupAgirlik(p, h)) : null, ds = enSertDusus(p.fv, Object.fromEntries(p.l.map(x => [x.k, x.deger])));
    return `<h2>Hedef dağılımın</h2><p>${hedef || taslak ? '' : 'Henüz hedef seçmedin, aşağıdaki şimdiki dağılımın. '}Doğru dağılımı uygulama bilemez; paraya kaç yıl dokunmayacağına ve ne kadar düşüşe dayanabileceğine göre sen seçersin.</p>
    <div class="hedef">${GRUP_AD.map((a, i) => i === 4 && !p.gr[4] && !h[4] ? '' : `<i style="background:${GR[i]}"></i><span>${a}<br><small>şimdi %${sayi(p.gr[i] / p.toplam * 100, 0)}</small></span><button data-hd="${i}" data-hy="-5" aria-label="${a} azalt" ${h[i] <= 0 ? 'disabled' : ''}>−</button><b>%${h[i]}</b><button data-hd="${i}" data-hy="5" aria-label="${a} artır" ${h[i] >= 100 ? 'disabled' : ''}>+</button>`).join('')}</div>
    ${T !== 100 ? `<p class="uyari" role="status">Toplam %${T}. ${T < 100 ? `%${100 - T} daha dağıt.` : `%${T - 100} fazla, birinden düş.`}</p>` : `<p>Bu dağılım son 5 yılda en kötü <b>${yz(-dh)}</b> düşerdi${Math.abs(dh - ds) >= 1 ? ` (şimdiki dağılımın ${yz(-ds)})` : ''}. Bugünkü paranla yaklaşık ${tl(-dh / 100 * p.toplam)} eder. Bunu görünce satmadan durabilir misin? İleride daha sert düşüş de olabilir.</p>${kayitli ? '<p class="soluk">Hedefin kayıtlı.</p>' : '<button class="dugme" id="hkaydet">Hedefim bu</button>'}`}
    <h2>Yeni para nereye gitsin?</h2><label for="pt" style="margin-top:0">Bu ay kaç TL ekleyeceksin?</label><input id="pt" inputmode="decimal" autocomplete="off" placeholder="5.000" value="${ekleTutar ? ekleTutar.toLocaleString('tr-TR') : ''}"><div id="pson">${planSonuc(p)}</div>${alimForm()}`;
  }
  function planSonuc(p) {
    const h = planHedef(p); if (topla(h) !== 100) return '<p class="soluk">Önce hedefin toplamını %100 yap.</p>';
    const s = p.gr.map((x, i) => x / p.toplam * 100 - h[i]), e = s.indexOf(Math.max(...s.map(Math.abs)) === Math.max(...s) ? Math.max(...s) : Math.min(...s)), fazla = s[e];
    const sapma = Math.abs(fazla) < 5 ? '<p>Dağılımın hedefine yakın. 5 puandan küçük sapmalar için satış yapmaya değmez.</p>' : `<p>Hedefinden en çok sapan grup: <b>${GRUP_AD[e].toLocaleLowerCase('tr')}</b>, ${sayi(Math.abs(fazla), 0)} puan ${fazla > 0 ? 'fazla' : 'eksik'}.</p>`;
    if (!(ekleTutar > 0)) return sapma + '<p class="soluk">Tutarı yazınca hangi gruba ne kadar gideceği burada çıkar.</p>';
    const d = dagit(p.gr, h, ekleTutar), ay = kapanma(p.gr, h, ekleTutar), T10 = (r, a = ekleTutar) => gelecek(p.toplam, a, r, yil), koy = p.toplam + ekleTutar * yil * 12, z = T10(8);
    return `<div class="anahtar" style="margin:14px 0">${d.map((x, i) => x >= 1 ? `<i style="background:${GR[i]}"></i><span>${GRUP_AD[i]}</span><b>${tl(x)}</b><span></span>` : '').join('')}</div>${sapma}
    ${ay && Math.abs(fazla) >= 5 ? `<p>${ay === Infinity ? 'Hedefini %0 yaptığın grup, satmadan sıfıra inmez.' : ay > 120 ? 'Bu tutarla, satmadan hedefe varmak 10 yıldan uzun sürer.' : `Hiç satmadan, her ay bu kadar ekleyerek yaklaşık <b>${ay} ayda</b> hedefine gelirsin.`}</p>` : ''}
    <h2>Böyle gidersen</h2>${sec([[5, '5 yıl'], [10, '10 yıl'], [20, '20 yıl']], yil, 'py')}
    <div class="kiyas">${[2, 5, 8].map(r => { const v = T10(r); return `<div><span>Enflasyondan %${r} fazla kazanırsan</span><b>${tl(v)}</b><span class="cubuk iki"><i style="width:${koy / z * 100}%"></i><i style="width:${(v - koy) / z * 100}%"></i></span></div>`; }).join('')}</div>
    <div class="lej"><span><i class="kalinc" style="background:var(--g1)"></i>Senin koyduğun</span><span><i class="kalinc" style="background:var(--mavi)"></i>Kazanç</span></div>
    <p>Ayda 1.000 TL fazla eklemek sonucu ${tl(T10(5, ekleTutar + 1000) - T10(5))}, yılda 1 puan fazla kazanmak ${tl(T10(6) - T10(5))} büyütür.</p><small>Hepsi bugünün parasıyla. Eklediğin tutarı her yıl enflasyon kadar artırdığını varsayar. Oranlar örnek, tahmin değil.</small>`;
  }
  const alimForm = () => `<details class="karar" data-v="alim"><summary style="padding:0"><h3>Aldığım fonu ekle</h3></summary><p class="soluk">Fon listen, para girişlerin ve vergi hesabın birlikte güncellenir.</p><label for="ek">Fon kodu</label><input id="ek" maxlength="3" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="XYZ"><label for="ea">Kaç adet aldın?</label><input id="ea" inputmode="decimal" autocomplete="off"><label for="em">Toplam kaç TL ödedin?</label><input id="em" inputmode="decimal" autocomplete="off"><label for="et">Ne zaman?</label><input id="et" type="date" max="${bugun()}" value="${bugun()}"><label class="onay"><input type="checkbox" id="ey" checked> Bu para dışarıdan geldi (başka fon satıp almadım)</label><button class="dugme" id="ekaydet">Alımı kaydet</button><p id="em2" role="alert"></p></details>`;

  /* ---- Satış ---- */
  const oranAd = o => ({ 100: 'hepsi', 50: 'yarısı', 25: 'dörtte biri' })[o], yerineAd = y => y === 'cek' ? 'parayı çekmek' : y;
  function satisCiz(p) {
    const bek = kararlar.filter(x => x.durum === 'bekliyor'), bit = kararlar.filter(x => x.durum !== 'bekliyor').reverse(), T = topla(p.l, x => x.satis.vergi), eksik = p.l.some(x => x.satis.eksik && x.satis.kar > 0);
    return bek.map(bekleyenCiz).join('') + (yeni ? yeniCiz(p) : `${bek.length ? '' : '<h2>Satmadan önce bir dur</h2><p>Profesyonel yöneticilerin bile satış kararları, rastgele bir satıştan kötü çıkmış. Burada sebebini yazar, bir hafta beklersin. Sonra “satmasaydım ne olurdu” diye geri dönüp bakarsın.</p>'}<button class="dugme" id="kyeni">Bir fonu satmayı düşünüyorum</button>`)
    + `<h2>Karar günlüğün</h2>${bit.length ? `<div class="liste">${bit.map(gunlukCiz).join('')}</div>` : '<p class="soluk">Henüz karar yok. Sattığın ya da vazgeçtiğin her karar burada durur ve sonradan ne olduğunu gösterir.</p>'}
    <h2>Bugün satsan ne kadar vergi?</h2><p>Hepsini satsan yaklaşık <b>${tl(T)}</b>. ${eksik ? 'Alış tarihini yazmadığın paylar en yüksek orandan (%17,5) hesaplandı, gerçeği daha az olabilir.' : 'Oran, her payı aldığın tarihe göre hesaplandı.'}</p>
    <div class="kaydir"><table><thead><tr><th>Fon</th><th>Kâr</th><th>Oran</th><th>Vergi</th></tr></thead><tbody>${p.l.map(x => `<tr><td>${x.k}</td><td>${isaretli(x.satis.kar)}</td><td>${x.satis.vergi >= 1 ? '%' + x.satis.oranlar.map(o => String(o).replace('.', ',')).join(', ') : '–'}</td><td>${x.satis.vergi >= 1 ? tl(x.satis.vergi) : '–'}</td></tr>`).join('')}</tbody></table></div>
    <details class="karar" data-v="oran"><summary style="padding:0"><h3>Oranlar ve alış tarihi</h3></summary><div class="kaydir ic"><table class="sar"><thead><tr><th>Aldığın tarih</th><th>Karma, değişken, yabancı</th><th>Para piyasası, altın, fon sepeti</th></tr></thead><tbody>${[['9 Tem 2025 ve sonrası', '17,5', '17,5'], ['1 Şub – 8 Tem 2025', '15', '15'], ['1 Kas 2024 – 31 Oca 2025', '10', '10'], ['1 May – 31 Eki 2024', '10', '7,5'], ['30 Nis 2024 ve öncesi', '10', '0']].map(r => `<tr><td>${r[0]}</td><td>%${r[1]}</td><td>%${r[2]}</td></tr>`).join('')}</tbody></table></div>
    <p>Satarken önce en eski payların satılmış sayılır. Hisse senedi yoğun fonlarda oran %0. Aynı yıl zararla sattığın fon, kârlı satışın vergisini azaltabilir; kesin hesabı bankan yapar.</p><p>Alış tarihini Kazanç bölümündeki <b>Fonlarımı düzenle</b>’de satırın sonuna yaz: <b>XYZ 100 1250,50 2023-06</b>. Aynı fonu birkaç kez aldıysan her alımı ayrı satıra yaz.</p></details>`;
  }
  const kararSatir = x => `${x.k}, ${oranAd(x.oran)}`, nedenYaz = x => x.neden.map(i => NEDEN[i].toLocaleLowerCase('tr')).join(', ') + (x.not ? `. “${kac(x.not)}”` : '');
  function bekleyenCiz(x) {
    const kalan = gunFarki(bugun(), x.bit), f = fiyatSimdi(x.k), y = x.yerine === 'cek' ? null : fiyatSimdi(x.yerine), acik = kapat?.id === x.id;
    return `<section class="karar"><h2>${kararSatir(x)}</h2><p>Sebebin: ${nedenYaz(x)}. Yerine: ${yerineAd(x.yerine)}.</p><p><b>${kalan > 0 ? `${gunYaz(x.bit)} gününe kadar bekle, ${kalan} gün kaldı.` : 'Bekleme bitti. Hâlâ aynı fikirde misin?'}</b></p>
    ${f && x.t !== bugun() ? `<p class="soluk">Yazdığın günden beri ${x.k} ${yuzde((f / x.f - 1) * 100)}${y && x.yf ? `, ${x.yerine} ${yuzde((y / x.yf - 1) * 100)}` : ''}.</p>` : ''}
    ${acik ? `<label for="ka">Kaç adet sattın?</label><input id="ka" inputmode="decimal" autocomplete="off" value="${String(+x.adet.toFixed(6)).replace('.', ',')}"><label class="onay"><input type="checkbox" id="kc" ${x.yerine === 'cek' ? 'checked' : ''}> Parayı portföyden çektim</label><button class="dugme" data-kz="kaydet" data-id="${x.id}">Satışı kaydet</button><p id="km" role="alert"></p><button class="dugme ikincil notr" data-kz="geri" data-id="${x.id}">Geri</button>`
      : `<div class="yan"><button class="dugme notr" data-kz="vaz" data-id="${x.id}">Vazgeçtim</button><button class="dugme notr" data-kz="sat" data-id="${x.id}">Sattım</button></div><button class="kucuk" data-kz="sil" data-id="${x.id}">Yanlış girdim, sil</button>`}</section>`;
  }
  function gercekler(p) {
    const x = p.l.find(q => q.k === yeni.k); if (!x) return '';
    const n = [], a = x.adet * yeni.oran / 100, s = satisVergi(paylar, x.k, a, x.fiyat, x.sinif), F = p.fv, uc = i => { const g = fiyatAt(F.gun, i, ayEkle(F.gun.at(-1).slice(0, 7), -3) + F.gun.at(-1).slice(7)); return g ? (sonDeger(i)[0] / g - 1) * 100 : null; };
    n.push(`Eline yaklaşık <b>${tl(s.tutar - s.vergi)}</b> geçer${s.vergi >= 1 ? `, ${tl(s.vergi)} vergi kesilir${s.eksik ? ' (en fazla)' : ''}` : ', vergi çıkmaz'}.`);
    if (yeni.neden.includes(0)) { const b = uc(F.fon[x.k].fiyat), c = uc(F.olcut.nasdaq); if (b != null && c != null) n.push(`Son 3 ayda ${x.k} ${yuzde(b)}, Nasdaq ${yuzde(c)}. ${x.grup < 2 ? (Math.abs(b - c) < 5 ? 'İkisi benzer hareket etmiş, yani düşüş fondan değil piyasadan.' : b < c ? 'Fon piyasadan belirgin kötü gitmiş, sebebini araştırmaya değer.' : 'Fon piyasadan iyi dayanmış.') : 'Bu fon zaten Nasdaq’tan ayrı hareket eder.'}`); }
    if (yeni.neden.includes(1) && s.kar <= 0) n.push('Bu fonda şu an kârın yok.');
    if (yeni.neden.includes(2) && x.istikrar && x.grup < 2) n.push(`Fonu herhangi bir ay alıp 1 yıl tutan, %${sayi(x.istikrar.oran, 0)} ihtimalle Nasdaq’ı geçerdi. ${x.istikrar.oran >= 45 ? 'Yani ara sıra geride kalması olağan.' : 'Yani geride kalması yeni değil.'}`);
    if (yeni.neden.includes(3) && x.ucret != null) n.push(`Ücreti yılda %${sayi(x.ucret, 2)}, bu tutar için ${tl(s.tutar * x.ucret / 100)}.`);
    if (yeni.neden.includes(4) && x.bag.nasdaq) n.push(`Tunç endeksi yorumluyor. Bu fonun iniş çıkışının %${sayi(x.bag.nasdaq.pay, 0)} kadarı Nasdaq’la ilgili. Görüşlerinin ne kadar tuttuğuna da Karne’den bak.`);
    if (yeni.neden.includes(5)) n.push(`Para lazımsa beklemen gerekmez.${x.grup !== 2 && p.gr[2] > 0 ? ` Elinde ${tl(p.gr[2])} para piyasası fonu da var, o dalgalanmaz.` : ''}`);
    if (yeni.yerine === x.k) n.push('Sattığın fonu geri alacaksan sadece vergi ödersin.');
    else if (yeni.yerine && yeni.yerine !== 'cek') {
      const y = yeni.yerine, t = tum?.fon[y], u = tum && tumUyum(tum, x.k, y) || bagla(x.k, y);
      if (!t && !F.fon[y]) n.push(`<b>${kac(y)}</b> kodlu bir fon bulamadım.`);
      else {
        if (u != null) n.push(u >= .85 ? `${x.k} ile ${y} neredeyse aynı hareket ediyor. Riskin değişmez${s.vergi >= 1 ? ', sadece vergi ödemiş olursun' : ''}.` : u >= .5 ? `${x.k} ile ${y} kısmen benzer hareket ediyor.` : `${y}, ${x.k} fonundan ayrı hareket ediyor. Dağılımın değişir, Plan’daki hedefine uyuyor mu bak.`);
        if (t && x.ucret != null && Math.abs(t[2] - x.ucret) >= .1) n.push(`${y} yılda %${sayi(t[2], 2)} kesiyor, ${x.k} %${sayi(x.ucret, 2)}. Yılda ${tl(Math.abs(t[2] - x.ucret) / 100 * s.tutar)} ${t[2] < x.ucret ? 'az' : 'fazla'} ödersin.${t[2] < x.ucret && s.vergi >= 1 ? ` Satışta ödeyeceğin vergiyi bu fark yaklaşık ${Math.max(1, Math.ceil(s.vergi / ((x.ucret - t[2]) / 1200 * s.tutar)))} ayda çıkarır.` : ''}`);
      }
    }
    return `<h3>Bilmen gerekenler</h3><ul class="notlar">${n.map(q => `<li>${q}</li>`).join('')}</ul>`;
  }
  const bagla = (a, b) => { const F = port().fv; return F.fon[a] && F.fon[b] ? uyum(F.gun, F.fon[a].fiyat, F.fon[b].fiyat) : null; };
  function yeniCiz(p) {
    const acil = yeni.neden.includes(5), hazir = yeni.k && yeni.neden.length && yeni.yerine, cip = (ad, v, a, b) => `<button data-${ad}="${v}" aria-pressed="${a}">${b}</button>`, kod = yeni.yerine && yeni.yerine !== 'cek' && yeni.yerine !== fv.para;
    return `<section class="karar"><h2>Satmayı düşünüyorum</h2><h3 class="soru">Hangi fon?</h3><div class="cip">${p.l.map(x => cip('nk', x.k, yeni.k === x.k, x.k)).join('')}</div>
    <h3 class="soru">Ne kadarını?</h3>${sec([[100, 'Hepsi'], [50, 'Yarısı'], [25, 'Dörtte biri']], yeni.oran, 'no')}
    <h3 class="soru">Neden?</h3><div class="cip">${NEDEN.map((a, i) => cip('nn', i, yeni.neden.includes(i), a)).join('')}</div>
    <h3 class="soru">Yerine ne koyacaksın?</h3><div class="cip">${yeni.k === fv.para ? '' : cip('ny', fv.para, yeni.yerine === fv.para, `Para piyasası (${fv.para})`)}${cip('ny', 'cek', yeni.yerine === 'cek', 'Parayı çekeceğim')}</div><label for="nyk" style="margin-top:6px">Başka fonsa kodu</label><input id="nyk" maxlength="3" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="XYZ" value="${kod ? kac(yeni.yerine) : ''}">
    <label for="nnt">İstersen not düş</label><input id="nnt" maxlength="200" autocomplete="off" value="${kac(yeni.not)}"><div id="nger">${gercekler(p)}</div>
    <button class="dugme" id="kbekle" ${hazir ? '' : 'disabled'}>${acil ? 'Kaydet' : `${BEKLE} gün beklemeye al`}</button>${hazir ? '' : '<p class="soluk">Fonu, sebebini ve yerine ne koyacağını seç.</p>'}<button class="dugme ikincil notr" id="kiptal">Vazgeç</button></section>`;
  }
  /* Karar gününden bugüne: o fonda kalan para ile yerine konan paranın bugünkü hali */
  function gunlukCiz(x) {
    const f = fiyatSimdi(x.k), y = x.yerine === 'cek' ? null : fiyatSimdi(x.yerine), tutar = x.kadet * x.kf, dur = f ? x.kadet * f : null, diger = (tutar - x.kv) * (x.yerine === 'cek' ? 1 : y && x.kyf ? y / x.kyf : NaN), gun_ = gunFarki(x.kt, bugun()), satti = x.durum === 'satildi', fark = dur != null && !isNaN(diger) ? (satti ? diger - dur : dur - diger) : null;
    return `<details data-v="karar-${x.id}"><summary><div class="fonbas"><h3 style="margin:0">${kararSatir(x)}</h3><b>${fark == null || !gun_ ? '' : isaretli(fark)}</b><small>${satti ? 'Sattın' : 'Vazgeçtin'}, ${once(x.kt)}</small><small>${gun_ < 180 ? 'henüz erken' : fark >= 0 ? 'iyi karar olmuş' : 'tersi daha iyiymiş'}</small></div></summary><div class="icerik"><p>Sebebin: ${nedenYaz(x)}. Yerine: ${yerineAd(x.yerine)}.</p>
    ${dur == null ? '<p class="soluk">Bu fonun güncel fiyatı yok.</p>' : `<dl class="bilgi"><dt>${satti ? 'Satmasaydın' : 'Fonda kalan paran'}</dt><dd>${tl(dur)}</dd><dt>${x.yerine === 'cek' ? (satti ? 'Çektiğin para' : 'Çekseydin') : `${x.yerine} ${satti ? 'olarak duran paran' : 'alsaydın'}`}</dt><dd>${isNaN(diger) ? 'fiyat yok' : tl(diger)}</dd></dl>`}<small>${x.kv >= 1 ? `Satışta kesilen yaklaşık ${tl(x.kv)} vergi düşüldü. ` : ''}${gun_ < 180 ? 'Birkaç haftalık fark çoğunlukla şanstır, en az 6 ay geçince anlam kazanır.' : ''}</small><button class="kucuk" data-kz="sil" data-id="${x.id}">Kaydı sil</button></div></details>`;
  }
  const fonForm = d => `<label for="ft">Her satıra: fon kodu, adet, toplam maliyet. İstersen sonuna alış tarihi.</label><textarea id="ft" rows="${Math.max(6, d.split('\n').length + 1)}" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="XYZ 100 1250,50 2023-06">${kac(d)}</textarea><button class="dugme" id="fkaydet">Fonları kaydet</button><p id="ftm" role="alert"></p>`;

  /* ---------- ayarlar, yedek ---------- */
  const iPhone = /iPhone|iPad/.test(navigator.userAgent), kurulu = navigator.standalone || matchMedia('(display-mode:standalone)').matches;
  const adimlar = `<ol><li>GitHub’da <a target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new">yeni anahtar sayfasını</a> aç.</li><li>Ad: <b>telefon</b>. Süre (Expiration): en fazla 1 yıl seç.</li><li><b>Only select repositories</b>’i işaretle, yalnızca <b>borsa-takip</b>’i seç.</li><li>Permissions’ta <b>Contents</b> iznini ekle, <b>Read-only</b> kalsın.</li><li><b>Generate token</b>’a bas, çıkan anahtarı kopyalayıp aşağıya yapıştır.</li></ol>`;
  const form = d => `<label for="k">GitHub okuma anahtarı</label><input id="k" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"><button class="dugme" id="kaydet">${d}</button><p id="fm" role="alert"></p><p class="soluk">Anahtar yalnızca bu telefonda durur ve sadece o depoyu okuyabilir. Kimseyle paylaşma.</p>`;
  const kurulum = () => `<h1>Borsa Takip’i bağla</h1>${iPhone && !kurulu ? '<p class="uyari"><b>Önce ana ekrana ekle.</b> Safari’de Paylaş düğmesine, sonra “Ana Ekrana Ekle”ye bas ve uygulamayı oradan aç. Anahtarı buraya girersen uygulamada tekrar girmen gerekir.</p>' : ''}<p>Verilerin gizli GitHub deponda duruyor. Uygulamanın okuyabilmesi için bir kez okuma anahtarı gir.</p>${adimlar}${form('Bağlan')}`;
  const ayar = () => ust('Ayarlar') + `<h2>Durum</h2><p>${veri ? `${veri.sayi.tamam || 0} video analiz edildi, ${veri.sayi.yeni || 0} video sırada.` : 'Henüz veri inmedi.'}${tum ? ` ${Object.keys(tum.fon).length.toLocaleString('tr-TR')} TEFAS fonunun bilgisi var.` : ''}</p><p class="soluk">Bulut 08:00 ile 01:00 arasında birkaç saatte bir çalışır. Yeni analizler Telegram’a da gelir.</p>
    <h2>Yedek</h2><p>Fonların, para girişlerin, hedefin ve karar günlüğün yalnızca bu telefonda. Uygulamayı silersen hepsi gider, ara sıra yedek al.</p><button class="dugme notr" id="ykopya">Yedeği kopyala</button><p class="soluk">Kopyalanan yazıyı Notlar’a yapıştır. İçinde GitHub anahtarın yok ama fonların var.</p>
    <details class="karar" data-v="yedek"><summary style="padding:0"><h3>Yedekten geri yükle</h3></summary><label for="ym">Yedek yazısını buraya yapıştır</label><textarea id="ym" rows="4" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea><button class="dugme" id="yyukle">Geri yükle</button><p id="yh" role="alert"></p></details>
    <h2>Anahtarı değiştir</h2>${adimlar}${form('Yeni anahtarı kaydet')}<button class="dugme ikincil" id="cik">Bu telefondan her şeyi sil</button>`;
  const yedekYaz = () => JSON.stringify({ borsaTakip: 1, tarih: bugun(), pay: paylar, akis, hedef, ekle: ekleTutar, karar: kararlar });
  /* Dışarıdan gelen yazı: her alan tek tek denetlenir, beklenmeyen bir şey varsa hiçbiri yüklenmez */
  function yedekOku(m) {
    const y = JSON.parse(m), olsun = q => { if (!q) throw Error('bozuk'); }; olsun(y?.borsaTakip === 1 && Array.isArray(y.pay));
    const S = x => { olsun(x != null && isFinite(+x)); return +x; }, SB = x => x == null ? null : S(x), T = t => { olsun(/^\d{4}-\d\d-\d\d$/.test(t)); return t; }, KOD = k => { olsun(/^[A-Z0-9]{3}$/.test(k)); return k; }, A = l => (l || []).map(q => [T(q[0]), S(q[1])]);
    return {
      pay: y.pay.map(q => ({ k: KOD(q.k), a: S(q.a), m: S(q.m), t: q.t == null ? null : T(q.t) })), ekle: S(y.ekle || 0),
      akis: y.akis ? { ...(y.akis.toplam ? { toplam: S(y.akis.toplam), bas: T(y.akis.bas + '-15').slice(0, 7), son: T(y.akis.son) } : { l: A(y.akis.l) }), ek: A(y.akis.ek) } : null,
      hedef: y.hedef ? (olsun(y.hedef.length === GRUP_AD.length), y.hedef.map(S)) : null,
      karar: (y.karar || []).map(q => (olsun(['bekliyor', 'satildi', 'vazgecildi'].includes(q.durum) && [100, 50, 25].includes(q.oran)), { id: S(q.id), k: KOD(q.k), oran: q.oran, adet: S(q.adet), neden: q.neden.map(S).filter(i => NEDEN[i]), not: String(q.not || '').slice(0, 200), yerine: q.yerine === 'cek' ? 'cek' : KOD(q.yerine), t: T(q.t), bit: T(q.bit), f: SB(q.f), yf: SB(q.yf), durum: q.durum, ...(q.durum === 'bekliyor' ? {} : { kt: T(q.kt), kf: S(q.kf), kyf: SB(q.kyf), kadet: S(q.kadet), kv: S(q.kv) }) }))
    };
  }

  /* ---------- çizim ---------- */
  let tostSaat; const bildir = m => { $('#tost').textContent = m; clearTimeout(tostSaat); tostSaat = setTimeout(() => $('#tost').textContent = '', 6000); };
  const yaziyor = () => { const a = document.activeElement; return ekran.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox'; };
  let sonra = false;
  function ciz(basa = true) {
    const bagli = !!anahtar(), acik = basa ? [] : [...ekran.querySelectorAll('details[open]')].map(d => d.dataset.v);
    const girdi = basa ? [] : [...ekran.querySelectorAll('input[id],textarea[id]')].filter(e => e.type === 'checkbox' ? e.checked !== e.defaultChecked : e.value !== e.defaultValue).map(e => [e.id, e.type === 'checkbox', e.type === 'checkbox' ? e.checked : e.value]);
    $('#alt').hidden = !bagli; sonra = false;
    document.querySelectorAll('#alt button').forEach(b => { b.dataset.s === sekme ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); b.classList.toggle('nokta', b.dataset.s === 'fon' && kararlar.some(x => x.durum === 'bekliyor' && x.bit <= bugun())); });
    ekran.innerHTML = !bagli ? kurulum() : sekme === 'ayar' ? ayar() : !veri ? ust(yukleniyor ? 'Yükleniyor' : 'Veri yok') + (hata ? '' : '<p>Veriler GitHub’dan alınıyor.</p>') : { simdi, donem: donemCiz, fon: fonCiz, karne: karneCiz }[sekme]();
    acik.forEach(id => { const d = ekran.querySelector(`details[data-v="${CSS.escape(id)}"]`); if (d) d.open = true; });
    girdi.forEach(([id, kutu, x]) => { const e = document.getElementById(id); if (e) kutu ? e.checked = x : e.value = x; });
    if (bagli && veri && sekme === 'karne') karneGrafik();
    if (bagli && veri && fv && sekme === 'fon' && bolum === 'rontgen') fonGrafik();
    if (basa) scrollTo(0, 0);
  }

  const kisiselKaydet = () => yaz('pay', paylar) && yaz('akis', akis) && yaz('hedef', hedef) && yaz('ekle', ekleTutar) && yaz('karar', kararlar);
  const emin = (b, m) => b.dataset.emin ? true : (b.dataset.emin = 1, b.textContent = m, false);
  const yeniYenile = () => { $('#nger').innerHTML = gercekler(port()); $('#kbekle').disabled = !(yeni.k && yeni.neden.length && yeni.yerine); };
  function karariKapat(x, durum, adet, cek) {
    const p = port(), q = p.l.find(o => o.k === x.k), yerine = cek ? 'cek' : x.yerine, s = q ? satisVergi(paylar, x.k, adet, q.fiyat, q.sinif) : { vergi: 0, tutar: 0 };
    kararlar = kararlar.map(o => o.id === x.id ? { ...o, yerine, durum, kt: bugun(), kf: fiyatSimdi(x.k), kyf: yerine === 'cek' ? null : fiyatSimdi(yerine), kadet: adet, kv: s.vergi } : o); return s;
  }

  document.addEventListener('input', e => {
    const x = e.target.value;
    if (e.target.id === 'pt') { ekleTutar = Math.max(0, sayiOku(x) || 0); yaz('ekle', ekleTutar); $('#pson').innerHTML = planSonuc(port()); }
    else if (e.target.id === 'nnt') yeni.not = x;
    else if (e.target.id === 'nyk') { const k = x.trim().toUpperCase(); yeni.yerine = /^[A-Z0-9]{3}$/.test(k) ? k : ''; ekran.querySelectorAll('[data-ny]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ny === yeni.yerine)); yeniYenile(); }
  });
  document.addEventListener('focusout', () => { if (sonra) setTimeout(() => { if (sonra && !yaziyor()) ciz(false); }, 150); });

  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, de = (id, m) => { $('#' + id).textContent = m; };
    if (d.s || d.b) $('#tost').textContent = '';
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
    else if (d.b) { bolum = d.b; ciz(); }
    else if (d.ed) { ed = +d.ed; ciz(false); }
    else if (d.fd) { fd = d.fd; ciz(false); }
    else if (d.fe) { fe = d.fe; if (d.ilgi) { sekme = 'fon'; bolum = 'rontgen'; ciz(); $('#ilgi')?.scrollIntoView(); } else ciz(false); }
    else if (d.fs) { secili = secili.includes(d.fs) ? secili.filter(x => x !== d.fs) : [...secili, d.fs].slice(-3); if (!secili.length) secili = [d.fs]; ciz(false); }
    else if (d.hd) { taslak = planHedef(port()).slice(); taslak[+d.hd] = Math.min(100, Math.max(0, taslak[+d.hd] + +d.hy)); ciz(false); }
    else if (d.py) { yil = +d.py; $('#pson').innerHTML = planSonuc(port()); }
    else if (d.nk) { yeni.k = yeni.k === d.nk ? null : d.nk; if (yeni.yerine === yeni.k) yeni.yerine = ''; ciz(false); }
    else if (d.no) { yeni.oran = +d.no; ciz(false); }
    else if (d.nn) { const i = +d.nn; yeni.neden = yeni.neden.includes(i) ? yeni.neden.filter(x => x !== i) : [...yeni.neden, i]; ciz(false); }
    else if (d.ny) { yeni.yerine = yeni.yerine === d.ny ? '' : d.ny; $('#nyk').value = $('#nyk').defaultValue; ciz(false); }
    else if (d.kz) {
      const x = kararlar.find(q => q.id === +d.id); if (!x) return;
      if (d.kz === 'sat') { kapat = { id: x.id }; ciz(false); }
      else if (d.kz === 'geri') { kapat = null; ciz(false); }
      else if (d.kz === 'vaz') { karariKapat(x, 'vazgecildi', x.adet, false); kisiselKaydet(); ciz(false); bildir('Vazgeçtiğin kaydedildi. Doğru mu yapmışsın, günlükte zamanla göreceksin.'); }
      else if (d.kz === 'sil') { if (emin(b, 'Emin misin? Silmek için bir daha bas')) { kararlar = kararlar.filter(q => q !== x); kisiselKaydet(); ciz(false); } }
      else {
        const adet = sayiOku($('#ka').value), var_ = payTopla(paylar)[x.k]?.[0] || 0, cek = $('#kc').checked;
        if (!(adet > 0)) return de('km', 'Kaç adet sattığını yaz.');
        if (adet > var_ * 1.000001) return de('km', `Listende ${x.k} fonundan ${sayi(var_, 0)} adet var, daha fazlasını satamazsın.`);
        const s = karariKapat(x, 'satildi', adet, cek); paylar = paySat(paylar, x.k, adet); if (cek && akis) akis = { ...akis, ek: [...(akis.ek || []), [bugun(), -Math.round((s.tutar - s.vergi) * 100) / 100]] };
        kapat = null; kisiselKaydet(); ciz(); bildir(cek ? 'Satış kaydedildi, fon listen güncellendi.' : 'Satış kaydedildi. Yerine aldığın fonu Plan’daki “Aldığım fonu ekle”ye yaz ve “dışarıdan geldi” işaretini kaldır.');
      }
    }
    else switch (b.id) {
      case 'fkaydet': {
        const { paylar: y, hatali } = fonOku($('#ft').value);
        if (hatali.length || !y.length) return de('ftm', hatali.length ? `Şu satır anlaşılmadı: “${hatali[0]}”. Örnek: XYZ 100 1250,50 ya da XYZ 100 1250,50 2023-06` : 'En az bir fon yaz.');
        paylar = y; secili = []; const oldu = kisiselKaydet(); ciz(); if (oldu) bildir('Fonların kaydedildi.'); break;
      }
      case 'ahesap': {
        const x = sayiOku($('#at').value), t = tarihOku($('#ab').value);
        if (!(x > 0)) return de('am', 'Toplam parayı rakamla yaz, örneğin 300.000.');
        if (!t) return de('am', 'Başladığın ayı seç.');
        if (t < fv.gun[0]) return de('am', `${ayYaz(fv.gun[0].slice(0, 7))} öncesini ölçemiyorum. Daha eskiyse bu ayı seç.`);
        akis = { toplam: x, bas: t.slice(0, 7), son: bugun(), ek: [] }; kisiselKaydet(); ciz(false); break;
      }
      case 'akaydet': {
        const { l, hatali } = akisOku($('#al').value);
        if (hatali.length || !l.length) return de('am', hatali.length ? `Şu satır anlaşılmadı: “${hatali[0]}”. Örnek: 2023-03 10.000` : 'En az bir satır yaz.');
        if (l[0][0] < fv.gun[0]) return de('am', `${ayYaz(fv.gun[0].slice(0, 7))} öncesini ölçemiyorum, o satırların tarihini bu aya çek.`);
        akis = { l, ek: [] }; kisiselKaydet(); ciz(); bildir('Para girişlerin kaydedildi.'); break;
      }
      case 'asil': if (emin(b, 'Girdiklerin silinecek, bir daha bas')) { akis = null; kisiselKaydet(); ciz(false); } break;
      case 'hkaydet': hedef = planHedef(port()).slice(); taslak = null; kisiselKaydet(); ciz(false); bildir('Hedefin kaydedildi.'); break;
      case 'ekaydet': {
        const k = $('#ek').value.trim().toUpperCase(), a = sayiOku($('#ea').value), m = sayiOku($('#em').value), t = tarihOku($('#et').value), yeniPara = $('#ey').checked;
        if (!fv.fon[k] && !tum?.fon[k]) return de('em2', k ? `${k} kodlu bir fon bulamadım.` : 'Fon kodunu yaz.');
        if (!(a > 0) || !(m > 0)) return de('em2', 'Adedi ve ödediğin tutarı yaz.');
        if (!t) return de('em2', 'Geçerli bir tarih seç.');
        const f = fiyatSimdi(k), o = m / a / f; if (f && (o > 5 || o < .2)) return de('em2', `Bu tutar ve adetle bir payın fiyatı ${sayi(m / a, 4)} TL çıkıyor, ${k} ise ${sayi(f, 4)} TL. Adet ile tutarı karıştırmış olabilirsin.`);
        paylar = [...paylar, { k, a, m, t }]; if (yeniPara && akis) akis = { ...akis, ek: [...(akis.ek || []), [t, m]] };
        kisiselKaydet(); ciz(); bildir(`${k} alımı kaydedildi.`); break;
      }
      case 'kyeni': yeni = { k: null, oran: 100, neden: [], not: '', yerine: '' }; ciz(false); break;
      case 'kiptal': yeni = null; ciz(false); break;
      case 'kbekle': {
        const x = port().l.find(q => q.k === yeni.k), y = yeni.yerine, yf = y === 'cek' ? null : fiyatSimdi(y); if (!x) return;
        if (y !== 'cek' && !yf) return bildir(`${y} kodlu bir fon bulamadım. Kodunu kontrol et.`);
        if (y === x.k) return bildir('Sattığın fonun yerine aynı fonu yazdın.');
        const acil = yeni.neden.includes(5);
        kararlar = [...kararlar, { id: Date.now(), k: x.k, oran: yeni.oran, adet: x.adet * yeni.oran / 100, neden: yeni.neden, not: yeni.not.trim(), yerine: y, t: bugun(), bit: ekle(bugun(), acil ? 0 : BEKLE), f: x.fiyat, yf, durum: 'bekliyor' }];
        yeni = null; kisiselKaydet(); ciz(); if (!acil) bildir(`Kaydedildi. ${BEKLE} gün sonra Fonlar simgesinde bir nokta göreceksin.`); break;
      }
      case 'ykopya': { const m = yedekYaz(); (navigator.clipboard?.writeText(m) ?? Promise.reject()).then(() => bildir('Yedek kopyalandı, Notlar’a yapıştır.')).catch(() => { const a = $('#ym'); a.closest('details').open = true; a.value = m; a.select(); bildir('Kopyalanamadı. Yazıyı aşağıdan kendin kopyala.'); }); break; }
      case 'yyukle': {
        let y; try { y = yedekOku($('#ym').value.trim()); } catch { return de('yh', 'Bu yazı bir yedek değil ya da eksik kopyalanmış.'); }
        if (paylar.length && !emin(b, 'Şimdiki bilgilerin yerine geçecek, bir daha bas')) return;
        paylar = y.pay; akis = y.akis; hedef = y.hedef; ekleTutar = y.ekle; kararlar = y.karar; taslak = yeni = kapat = null; secili = []; const oldu = kisiselKaydet(); ciz(); if (oldu) bildir('Yedek geri yüklendi.'); break;
      }
      case 'kaydet': {
        const k = $('#k').value.trim();
        if (!/^(github_pat_|ghp_)\w{20,}$/.test(k)) return de('fm', 'Anahtar github_pat_ ile başlamalı. Tamamını kopyaladığından emin ol.');
        if (!depo.yaz(K.anahtar, k)) bellek = k;
        $('#k').value = ''; hata = ''; sekme = 'simdi'; ciz(); yukle(); break;
      }
      case 'cik': if (emin(b, 'Fonların ve günlüğün de silinir, bir daha bas')) { Object.values(K).forEach(depo.sil); veri = fv = tum = bellek = akis = hedef = taslak = yeni = kapat = null; paylar = []; kararlar = []; ekleTutar = 0; hata = ''; sekme = 'simdi'; ciz(); }
    }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (!veri || Date.now() - new Date(veri.guncel) > 36e5 || hata)) yukle(); });
  let en = innerWidth; addEventListener('resize', () => { if (innerWidth !== en) { en = innerWidth; ciz(false); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.storage?.persist?.().catch(() => {});
  ciz(); yukle();
})();
