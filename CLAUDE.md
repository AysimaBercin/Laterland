# Laterland: YZ kuralları

Ödev şartları, tasarım kuralları ve proje kararları geliştirme sırasında Claude'un proje hafızasında tutuldu, oturumlar onları okuyarak başladı. Bu dosya onları ve uygulanan çalışma biçimini teslim için bir araya getirir.

## Proje

- Yarım kalan işleri sebebi ve dersiyle gömüp küçük bir planla dirilten Türkçe web uygulaması.
- Ödev şartı: canlı, herkese açık ve dinamik olmalı. Statik arayüz kabul edilmez.
- Sitede proje tanıtımı ile ekip üyesinin adı, soyadı ve bölümü her zaman görünür.

## Mimari

- `server.js`: HTTP sunucusu, API ve iki depolama (PostgreSQL, `DATABASE_URL` yoksa bellek). Bir davranış değişirse ikisi birlikte değişir.
- `sema.js`: tek şema tanımı. Yalnız ekleyen, tekrar çalışınca bozulmayan komutlar (`IF NOT EXISTS`) yazılır.
- `hesap.js`: şifre özeti, oturum ve deneme sınırı.
- `public/`: çerçevesiz sayfa. Yazı tipleri depoda, dışarıdan yüklenmez.
- Yeni bağımlılık eklemeden önce sor.

## Veri ve güvenlik

- Canlı veritabanında gerçek kişilerin taşları var. Silme, sıfırlama ya da toplu değiştirme yapma.
- Mum hakkı, ödül ve sahiplik her zaman sunucuda denetlenir. Tarayıcıdan gelen değere güvenme.
- Şifre, veritabanı adresi ya da anahtar isteme, koda ve depoya yazma.
- IP adresini açık hâliyle saklama. Toplanan veri değişirse `public/gizlilik.html` da güncellenir.

## Tasarım

- Büyük başlık ve büyük düğme kullanma, metin ve kontroller ölçülü kalsın.
- Kapsül ya da balon düğme yok, köşeler hafif yuvarlak.
- Sınırlı ve tutarlı palet. Rastgele parlak renk ve renkli yazı yok.
- Bol boşluk, temiz hizalama, açık hiyerarşi.
- Sayfaya kullanıcının işine yaramayan teknik bilgi koyma.
- Kod yazmadan önce tasarım yönünü ve sayfa düzenini kısaca açıkla. Emin değilsen kısa bir soru sor.
- Beğenilen parçaya dokunma, yalnız istenen yeri değiştir.

## Çalışma biçimi

- Her iş ayrı dalda yapılır ve pull request ile gelir. Onay olmadan `main` dalına birleştirme.
- Düzeltilen her hata için bir test ekle, bitirmeden önce `npm test` çalıştır.
- Arayüz değişikliğini masaüstü ve telefon genişliğinde ekran görüntüsüyle kontrol et.
- "Yok", "kullanılmıyor" ya da "çalışıyor" demeden önce kodda veya canlı sitede doğrula.
- Kullanıcıyla Türkçe, kısa ve sade konuş.
