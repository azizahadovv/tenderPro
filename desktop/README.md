# BrokerPro — Windows ilova (exe)

Bu papka web dasturni Windows oynasiga o'raydigan Tauri 2 loyihasi (exe ~5 MB, o'rnatuvchi NSIS/MSI).
Ilova serverdagi saytni (https://tenderpro.nsb.uz) ochadi, kod serverda turadi — yangilanishlar avtomatik.

## Windows kompyuterda bir marta o'rnatish
1. Rust: https://rustup.rs  (rustup-init.exe → default)
2. Microsoft C++ Build Tools (Visual Studio Installer → "Desktop development with C++")
3. Node.js 20+
4. WebView2 (Windows 10/11 da odatda bor)

## Yig'ish
```
cd desktop
npm install
npm run build
```
Natija: `src-tauri\target\release\bundle\nsis\BrokerPro_1.0.0_x64-setup.exe`

Server manzili boshqa bo'lsa `src-tauri/tauri.conf.json` dagi `"url"` ni o'zgartiring.

## Alternativ (yig'ishsiz)
Chrome/Edge'da https://tenderpro.nsb.uz ni oching → manzil satridagi "Ilovani o'rnatish" (Install app) tugmasi —
ish stolida yorliq paydo bo'ladi, alohida oynada ochiladi (PWA).
