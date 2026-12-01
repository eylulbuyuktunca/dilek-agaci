# Doğruluk Payı Yeni Yıl Ağacı

Doğruluk Payı ekibi için hazırlanan, Supabase'e bağlı ortak yılbaşı ağacı.

## Çalıştırma

Bu klasörde bir yerel web sunucusu başlatın. Örneğin:

```sh
python3 -m http.server 4173
```

Ardından `http://localhost:4173` adresini açın.

## Akış

- İlk kullanıcı hesap açıp bir ağaç oluşturur.
- Ağaç sahibi sınırsız kullanımlı özel davet linki üretir.
- Davet linkinden giriş yapan kullanıcı otomatik olarak ağaca katılır.
- Yetkili üyeler aynı ağaca süs, dilek ve hediye ekleyebilir.
- Tüm içerik Supabase'de saklanır ve RLS kurallarıyla ekip üyeleriyle sınırlandırılır.

Canlı site: https://eylulbuyuktunca.github.io/dilek-agaci/
