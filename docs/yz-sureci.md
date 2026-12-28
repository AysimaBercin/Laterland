# YZ destekli geliştirme süreci

## Araçlar ve görevleri

| Araç | Görev |
|---|---|
| Claude Code (Claude Opus 5.5 ve 5.6) | Sunucu, veritabanı, arayüz kodu, testler, denetim, rakip araştırması ve belgeler |
| ChatGPT (Astra modeli) | 17 Aralık'taki görsel yenileme ve hayaletlerin buluşma yeri tasarımı |

Görsel tasarımda ChatGPT'yi de kullandım, çünkü görsel konusunda Astra modelini daha iyi buluyorum. Bu benim kişisel görüşüm, ölçülmüş bir karşılaştırma değil. Hayaletlerin buluşma yerini ChatGPT kod olarak tasarladı, Claude bu tasarımı siteye uyarladı.

## Bağlam yönetimi

- Ödev şartları, tasarım kuralları ve alınan kararlar kısa dosyalar hâlinde proje hafızasında tutuldu. Her yeni oturum bunları okuyarak başladı. Kuralların toplu hâli [CLAUDE.md](../CLAUDE.md) dosyasında.
- Kod, araştırma ve sunum ayrı oturumlarda yürüdü. Böylece her oturum yalnız kendi işinin bilgisini taşıdı.
- İstekler referans görsel ve ekran görüntüsüyle verildi, sonuç yine ekran görüntüsüyle denetlendi.

## Benim verdiğim kararlar

- "Denedim, sonuç alamadım" türünün eklenmesi
- Üyeliğin zorunlu değil, isteğe bağlı olması
- Takvim için Google girişi yerine girişsiz bağlantı
- Hayaletlerin buluşma yeri, mezarların sayısı ve yerleşimi
- Sayfadan gereksiz teknik bilgilerin çıkarılması

## YZ'nin hataları ve nasıl yakalandı

| Hata | Nasıl fark edildi | Ne yapıldı |
|---|---|---|
| Sunum hazırlanırken "dış API kullanılmıyor" dedi | Kod okununca Open-Meteo ve Nager.Date çıktı | Metin düzeltildi, "önce doğrula" kuralı eklendi |
| Aynı taşı tekrar diriltip sınırsız mum kazanılabiliyordu, testler geçiyordu | Ayrı bir denetim turunda | Ödül taş başına bir kez verildi, test eklendi |
| İşi diriltip planı hemen bırakınca 3 mum hesapta kalıyordu | Ben siteyi kullanıcı gibi denerken | Ödül diriltince değil, taş kırılınca veriliyor, test eklendi |
| İlk önerilen yayın yeri ziyaretçilerin veri yazmasına izin vermiyordu | Yayından önceki kontrolde | Render ve PostgreSQL'e geçildi |
| Doğrudan bağlantıyla açılan başlık menünün altında kalıyordu | Tarayıcıda | Boşluk eklendi |

## Doğrulama

- Otomatik testler sunucuyu, gerçek PostgreSQL'i ve sayfayı tarayıcıda sınar.
- Denetimde bulunan yüksek ve orta öncelikli 8 hatanın her birine test yazıldı.
- Değişiklikler pull request olarak geldi, önce tıklanabilir önizlemede denendi, onaydan sonra birleştirildi.

## Token ve maliyet

Sitenin içinde YZ çağrısı yok, bu yüzden çalışırken token harcamaz. İlk adım önerileri sebebe göre hazır yazılmış metinlerdir. Geliştirmede mevcut abonelikler kullanıldı, ayrı bir API ücreti ödenmedi.
