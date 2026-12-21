# MyWay

Маршрути, витрати й журнал рейсів вантажівок. Сайт без сервера: усі дані користувача зберігаються лише в його браузері.

- `js/app.js` екран і розрахунки, `js/geo.js` пошук міст і маршрутів, `js/tolls.js` плата за дороги, `js/fuel.js` ціни на дизель, `js/store.js` збереження, `js/map.js` карта
- `data/live.json` щодня оновлює `.github/workflows/prices.yml` (Weekly Oil Bulletin Єврокомісії, курс НБУ)
- Локально: `python3 -m http.server`, далі відкрити http://localhost:8000

Дані: OpenStreetMap (ODbL), OpenFreeMap, Valhalla (FOSSGIS), Photon, GeoNames (CC BY 4.0). Бібліотека карти: MapLibre GL JS. Шрифт: Manrope (OFL).
