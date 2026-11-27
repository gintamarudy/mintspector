# Custom Agents (TEMPLATE)

Custom agents Kiro didefinisikan di sini (satu file per agen).
Contoh agen yang direncanakan untuk konsep A (MintSpector):

- `risk-auditor` — baca hasil pemeriksaan mentah (owner, pajak, holder, WHOIS)
  lalu susun vonis + daftar bukti dengan format konsisten.
- `demo-scripter` — susun naskah video demo <3 menit dari fitur yang sudah jadi.

Aturan: agen custom HARUS dipakai lewat Kiro (CLI/IDE/Crew) agar dihitung
sebagai penggunaan Kiro di write-up. Jangan jalankan logika produk lewat
harness agent lain.
