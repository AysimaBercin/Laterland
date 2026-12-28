# Laterland

## Proje özeti

Laterland, yarım bıraktığın ya da deneyip sonuç alamadığın işleri "gömdüğün" bir web uygulaması. Mezar taşına seni durduran sebebi ve çıkardığın dersi yazarsın. Başkaları mum yakar, çiçek bırakır ya da "Ben de" der. Hazır olduğunda işi 5 dakikalık bir ilk adım ve haftalık bir hedefle diriltirsin. Analiz sekmesi herkesin kayıtlarından en sık bırakma sebeplerini hesaplar.

- **Canlı adres:** https://laterland.onrender.com (ilk adres https://erteleme-mezarligi.onrender.com da aynı veritabanıyla çalışır)
- **Kaynak kod:** https://github.com/AysimaBercin/Laterland

Ücretsiz sunucu kullanılmadığında uyur. İlk açılış bir dakikaya yakın sürebilir.

## Teknoloji yığını

| Katman | Kullanılan |
|---|---|
| Ön yüz | HTML, CSS ve sade JavaScript (`public/`), çerçeve yok |
| Arka yüz | Node.js `http` sunucusu ve JSON API (`server.js`, `hesap.js`), tek bağımlılık `pg` |
| Veritabanı | PostgreSQL, 9 tablo (`sema.js`) |
| Test | Node.js test aracı, Playwright |
| Yayın | Render (`render.yaml`) |

Harici servisler. Hiçbiri API anahtarı istemez:

- **Open-Meteo:** diriltme planında seçilen şehrin hava durumu
- **Nager.Date:** Türkiye'nin resmî tatilleri
- **Google Takvim bağlantısı ve `.ics` dosyası:** plan için hatırlatma, Google hesabına erişim istenmez

## Gereksinimler

- Node.js 20.6 veya üzeri (22 ile denendi). `.env` dosyasını okuyan `--env-file` seçeneği 20.6 ile geldi.
- PostgreSQL 16 (isteğe bağlı). Olmadan da çalışır, o zaman veriler bellekte tutulur ve sunucu kapanınca silinir.
- Git (depoyu klonlamak için; zip dosyasıyla çalışıyorsan gerekmez)

## Kurulum adımları

```
git clone https://github.com/AysimaBercin/Laterland.git
cd Laterland
npm install
```

Zip dosyasını indirdiysen klasöre çıkar, o klasörde yalnız `npm install` çalıştır. Sonra ayar dosyasını oluştur:

```
cp .env.example .env        # macOS, Linux, PowerShell
copy .env.example .env      # Windows komut istemi
```

## Ortam değişkenleri

| Değişken | Ne işe yarar | Nereden alınır |
|---|---|---|
| `DATABASE_URL` | PostgreSQL bağlantı adresi. Boşsa bellek kullanılır. | Yerelde kendi veritabanın. Render'da `render.yaml` kendisi bağlar. |
| `PORT` | Sunucunun portu, varsayılan 3000 | Sen seçersin. Render kendisi verir. |
| `HOST` | Dinlenecek ağ adresi, varsayılan `0.0.0.0` | Yerelde `127.0.0.1` yeterli |
| `TEST_DATABASE_URL` | PostgreSQL testlerinin veritabanı, isteğe bağlı | Yerelde ayrı bir veritabanı |
| `RENDER` | Canlı ortamı belirtir: güvenli çerez ve gerçek istemci adresi | Render kendisi ekler, yerelde tanımlama |

## Veritabanı kurulumu

1. Boş bir veritabanı oluştur: `createdb laterland`
2. Adresini `.env` içindeki `DATABASE_URL` satırına yaz, örneğin `postgres://postgres:SIFREN@localhost:5432/laterland`

Ayrı bir şema komutu yok. Sunucu her açılışta `sema.js` içindeki tabloları, sütunları ve dizinleri eksikse oluşturur. Var olan kayıtları silmez.

| Tablo | İçeriği |
|---|---|
| `graves` | Mezar taşları: iş, kategori, sebep, ders, tepki sayıları |
| `revivals` | Diriltme planları: ilk adım, haftalık hedef, işaretlenen günler |
| `visitors` | Ziyaretçi kimliği ve mum hakkı |
| `reactions` | Kimin hangi taşa çiçek ya da "Ben de" bıraktığı |
| `rewards` | Kimin hangi taşın mum ödülünü aldığı (taş kırılınca, bir kez) |
| `reports` | Uygunsuz içerik bildirimleri |
| `accounts`, `sessions` | İsteğe bağlı üyelik ve açık oturumlar |
| `settings` | Sunucunun ürettiği gizli tuz |

Örnek veri (yalnız boş veritabanına 5 taş ekler, dolu veritabanına dokunmaz):

```
node --env-file=.env scripts/ornek-veri.js
```

## Çalıştırma

```
node --env-file=.env server.js
```

Uygulama http://localhost:3000 adresinde açılır. `.env` oluşturmadan denemek için `npm start` yeterlidir.

## Build / derleme

Derleme adımı yok. Sayfalar ve sunucu kaynak kodundan doğrudan çalışır. Üretimde de `npm install` ve `node server.js` kullanılır.

## Deploy

Site Render'ın ücretsiz planında yayında. `render.yaml` web servisini ve PostgreSQL veritabanını birlikte tanımlar.

1. Render'da **New > Blueprint** seç ve GitHub deposunu bağla.
2. Render `render.yaml` dosyasını okur, veritabanını kurar ve `DATABASE_URL` değerini servise verir.
3. Yeni sürüm için serviste **Manual Deploy > Deploy latest commit** seç. Otomatik yayın ayarı açık ama her zaman tetiklenmedi.

### Yedek ve taşıma

Render'ın ücretsiz PostgreSQL'i 30 gün sonra kapanır ve yedek vermez. Yedek almak için bağlantı adresini (Render > veritabanı > External Database URL) `DATABASE_URL` olarak tanımla:

```
node scripts/yedek.js al yedek.json      # veritabanını dosyaya kopyalar
node scripts/yedek.js yukle yedek.json   # dosyayı DATABASE_URL'deki yeni veritabanına ekler
```

Yükleme var olan kayıtları silmez ya da değiştirmez. Yedek dosyası ziyaretçi kimliklerini ve şifre özetlerini içerir, paylaşma ve depoya ekleme.

## Test

`npm test` form doğrulamasını, mum bakiyesini, plan sahipliğini, üyeliği, kötüye kullanım sınırlarını, analizleri, sayfaları ve bu README ile ortam değişkenlerinin uyumunu sınar. İki grup test ek kurulum ister, yoksa atlanır:

- **Tarayıcı testleri:** `npm i --no-save playwright && npx playwright install chromium`
- **PostgreSQL, yedek ve örnek veri testleri:** `TEST_DATABASE_URL` bir PostgreSQL adresi olmalı. Testler yalnız `laterland_test_` ile başlayan kendi şemalarını silip kurar.

## Bilinen sorunlar ve kısıtlar

| Sorun | Neden çözülmedi |
|---|---|
| İlk açılış bir dakikaya yakın sürebilir | Ücretsiz sunucu kullanılmayınca uyuyor. Çözümü ücretli plan. |
| Ücretsiz veritabanı 30 gün sonra kapanıyor | Render'ın plan sınırı. Taşımak için yedek aracı hazır, kalıcı veritabanına henüz geçilmedi. |
| Unutulan şifre sıfırlanamıyor | Kişisel veri toplamamak için e-posta istenmiyor. |
| Gizli sekme açan yeni bir ziyaretçi sayılıyor | Üyelik zorunlu değil. Tepkiler bu yolla tekrar verilebilir. |
| Üye olmayan, tarayıcı verisini silince planına ulaşamıyor | Kimlik yalnız o tarayıcıda duruyor. Üyelik bunu çözüyor. |
| Küfür filtresi basit | Kelime listesiyle çalışıyor: bazılarını kaçırabilir, masum bir kelimeyi de engelleyebilir. |
| Gizlenen taşlar toplam sayılara giriyor | Bilinen küçük hata, öncelik verilmedi. |
| Analiz kesin sonuç değil | Kayıt sayısı az, yalnız ilk eğilimi gösteriyor. |

## Ekip ve iş bölümü

Proje tek kişiliktir.

| Üye | Bölüm | Görevler |
|---|---|---|
| Aysima Berçin | Büyük Veri Analistliği | Fikir, gereksinimler, tasarım kararları, YZ araçlarını yönlendirme, kullanıcı gözüyle test, yayın ve sunum |

Kod YZ araçlarıyla yazıldı. Hangi aracın ne yaptığı ve çıktının nasıl denetlendiği [docs/yz-sureci.md](docs/yz-sureci.md) dosyasında, araçlara verilen kurallar [CLAUDE.md](CLAUDE.md) dosyasında.

## Üyelik (isteğe bağlı)

Site üyeliksiz çalışır: her tarayıcı rastgele bir kimlik alır. İsteyen yalnızca kullanıcı adı ve şifreyle hesap açar, taşlarına başka cihazdan ulaşır (`hesap.js`).

- Şifre saklanmaz, her hesaba ayrı tuzla üretilen scrypt özeti saklanır.
- Oturum anahtarı `HttpOnly`, `SameSite=Lax`, canlıda `Secure` çerezdedir. Veritabanında yalnız SHA-256 özeti durur, 30 günde biter.
- Aynı ağdan bir hesaba 15 dakikada 8 yanlış deneme yapılabilir.
- E-posta alınmadığı için unutulan şifre sıfırlanamaz.

## API
- `GET /api/graves?sort=new|mourned&cat=...`
- `POST /api/graves` `{title, cat, cause, epitaph, born, died, by}`
- `POST /api/graves/:id/candle|flower|metoo` (mum hakkı harcar; çiçek ve "ben de" ücretsizdir, her kişiden bir kez sayılır)
- `POST /api/graves/:id/sil` ve `/duzenle` `{title, epitaph, lesson}`: yalnızca taşı gömen tarayıcı yapabilir. Silinen taşı dirilten başkalarının planları kalır
- `POST /api/graves/:id/bildir`: uygunsuz içerik bildirimi; 3 farklı bağlantıdan (IP) bildirilince taş listeden gizlenir (silinmez)
- `POST /api/hesap/ac` ve `/gir` `{ad, sifre, aktar}`: `aktar: true` misafirken gömülenleri hesaba taşır. `/cik`, `/sifre` `{sifre, yeni}`, `/sil` `{sifre}`
- `GET /api/stats` toplam iş, en az bir kez diriltilen farklı iş, mum ve çiçek sayılarını döndürür.
- `GET /api/analytics?days=7` seçili dönemde gömülen işleri ve bu işlerin diriltme planlarını inceler. 0 tüm kayıtları, 7 ve 30 bugünü de içeren son günleri seçer. Haftalık grafik her zaman son 7 günü Türkiye saatine göre gösterir.
- `POST /api/revivals/:id/day` için `{ "day": "YYYY-MM-DD", "mark": true }` bir günü ikinci kez kaydedince önceki işareti kaldırmaz. Odak sayacı yalnızca açık sayfada çalışır. Takvime kayıt kullanıcı onayıyla yapılır.
- `GET /api/revivals/:id/google?saat=20:00` → hazır Google Takvim etkinliğine yönlendirir (hedefe göre günler, 3 hafta)
- `GET /api/revivals/:id/takvim.ics?saat=20:00` → iPhone / Outlook için hatırlatmalı takvim dosyası
