# Laterland

Yarım bıraktığın projeleri, alışkanlıkları ve hedefleri komik bir mezar taşı yazısıyla "gömdüğün", başkalarının mum yakıp çiçek bıraktığı dinamik bir web uygulaması.

- Sunucu: Node.js (yalnızca `pg` bağımlılığı), JSON API
- Veritabanı: PostgreSQL (Render ücretsiz plan)
- Yayın: Render Blueprint (`render.yaml`) ile tek tıkla web servisi + veritabanı

## Üyelik (isteğe bağlı)

Site üyeliksiz çalışır: her tarayıcı rastgele bir kimlik alır. İsteyen yalnızca kullanıcı adı ve şifreyle hesap açar, taşlarına başka cihazdan ulaşır (`hesap.js`).

- Şifre saklanmaz, her hesaba ayrı tuzla üretilen scrypt özeti saklanır.
- Oturum anahtarı `HttpOnly`, `SameSite=Lax`, canlıda `Secure` çerezdedir. Veritabanında yalnız SHA-256 özeti durur, 30 günde biter.
- Aynı ağdan bir hesaba 15 dakikada 8 yanlış deneme yapılabilir.
- E-posta alınmadığı için unutulan şifre sıfırlanamaz.

## Test

`npm test` komutu ayrı bir geçici sunucuda form doğrulamasını, mum bakiyesini, plan sahipliğini, kötüye kullanım sınırlarını, analizleri ve sayfaları sınar. İki grup test ek kurulum ister, yoksa atlanır:

- **Tarayıcı testleri:** `npm i --no-save playwright && npx playwright install chromium`
- **PostgreSQL ve yedek testleri:** `TEST_DATABASE_URL` bir PostgreSQL adresi olmalı. Testler yalnız `laterland_test_` ile başlayan kendi şemalarını silip kurar.

## Yedek

Render'ın ücretsiz PostgreSQL'i 30 gün sonra kapanır ve yedek vermez. Yedek almak için bağlantı adresini (Render > veritabanı > External Database URL) `DATABASE_URL` olarak tanımla:

```
node scripts/yedek.js al yedek.json      # veritabanını dosyaya kopyalar
node scripts/yedek.js yukle yedek.json   # dosyayı DATABASE_URL'deki yeni veritabanına ekler
```

Yükleme var olan kayıtları silmez ya da değiştirmez. Yedek dosyası ziyaretçi kimliklerini ve şifre özetlerini içerir, paylaşma ve depoya ekleme.

## Yerelde çalıştırma
```
npm install
node server.js   # DATABASE_URL yoksa bellek içi depolama kullanır
```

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
