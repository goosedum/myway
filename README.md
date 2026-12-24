<p align="center"><img src="icons/icon.svg" width="76" alt=""></p>
<h1 align="center">MyWay</h1>
<p align="center">Truck routes across Europe: distance, time, trip cost and profit in one window.</p>
<p align="center"><a href="https://goosedum.github.io/myway/"><b>Open MyWay</b></a></p>

![A Kyiv – Berlin route with its options, times and costs](docs/map.png)

## What it does

- **Truck routing.** Takes height, length, number of axles and the total weight with cargo into account. Works for trips of any length. Type the stops, place them by clicking the map, or drag the route line onto another road.
- **Never through Russia or Belarus.** Such ways are dropped, and the route goes round them.
- **Comparison.** Fast, economical and other options side by side: kilometres, time, cost.
- **Tolls.** Shows toll sections, borders and the approximate charge for each country.
- **Trip calculation.** Diesel, empty run, tolls (with a tick box to leave them out), parking, vignettes and other costs, profit per kilometre.
- **Driver's pay.** A percentage of the payment plus a sum for each day from loading to unloading: from the 16th to the 24th is 8 days, a trip within one day is 1. The profit is shown after it. The terms are set in the Rates section, and a confirmed trip keeps the ones it was counted with.
- **Consumption by load.** Each truck has its capacity and two figures, empty and full. The consumption of a trip lies between them in proportion to the cargo, and the kilometres driven empty, which are a part of the distance, use the empty one.
- **Trucks and drivers.** Separate lists, with a driver assigned to each truck.
- **Truck expenses.** Repairs and other expenses of each truck: date, name, price. The most frequent repairs are picked with one click. The list is narrowed to a period, sorted by date or price, and shows the total. These expenses are not counted in the profit of trips.
- **Journal.** Confirmed trips, each in two lines: dates, route, customer, driver, truck and the money that leads to the profit. A click on a trip turns it into fields that stand in the same columns, so everything can be corrected right where it is read, and a click on a figure goes straight to its field. The table sorts by any value and filters by period, driver and truck, with the totals always on the screen. Trips without a driver are marked in red.
- **Totals of a month and a year.** Opened from the Rates section: the net profit after diesel, roads, drivers' pay and truck expenses, then the same by truck, by driver and by customer, and for a year by month.
- **Customers.** A trip is tied to a customer, chosen or added right in the route form or in the journal. Each customer unfolds into its trips with three ticks: our documents sent, theirs sent, trip paid. A tick for documents asks for the tracking number of the parcel. A trip glows yellow until all three are set, then green, and three days later it moves to the customer's archive. Next to each customer is the number of trips that are not ready yet. The journal shows the same light and whether the trip is paid, and buttons lead from the customer to the trip and back.
- **Along the way.** Customs offices, truck parking, truck fuel stations, height and weight limits. In Italy, Spain and Portugal truck stations are rarely marked on the map, so ordinary ones right by the road are shown too, with a warning.
- **Where the trucks are.** If they have GPS trackers and you watch them in Wialon, MyWay shows them on its map: moving or standing, the speed and the time of the last signal. A trip opened from the journal shows its route with only its own truck.
- **Diesel prices.** The average price of the country where the trip starts is filled in by itself and can be changed. Prices by European country, with the National Bank of Ukraine rates of the euro and the dollar.
- **Two languages, three currencies.** Ukrainian and English, hryvnia, euro and US dollar, switched at the bottom of the side menu.

![Trip journal](docs/journal.png)

![Customers with their trips](docs/customers.png)

<sub>The customers, drivers, trucks and trips in the screenshots are made up.</sub>

## Where your data is kept

Only in your browser, saved automatically after every change. There is no server and no sign-up, and your trips never reach this repository. Clearing the site's data in the browser deletes them, so keep a copy in a file: in Chrome and Edge the program can rewrite the chosen file after every change, in other browsers it reminds you to download one. The copy is set up in the Rates section, and the same file moves the data to another computer. Next to it are copies by day: the data as they were at the end of the last seven days with changes, each restored with one click. They are kept in the browser and in the file of the copy.

GPS is off until you connect it on the Trucks page. You sign in on the site of your own GPS service, and MyWay gets a key for watching only the trackers of that account. The key and the positions stay in this browser, the key is not in the copy either.

To find a route, the coordinates of the stops and the truck's dimensions are sent to the open services listed below.

## Install on Windows

Open the site in Chrome or Edge and click the install icon in the address bar. MyWay will then open in its own window like a regular program.

## Good to know

- Tolls are approximate. You can change the rates in the Rates section.
- Time is calculated for speeds up to 80 km/h and does not include driver's rest, traffic or border queues.
- Closed roads and border crossings may be shown as open.
- When the truck routing service is unavailable, the distance comes from a car routing service and is marked as such. Truck restrictions are not considered then, countries and tolls are approximate.

## Development

There is no build step:

```sh
python3 -m http.server
```

Then open http://localhost:8000.

| File | Purpose |
|---|---|
| `js/app.js` | screens, calculations, journal |
| `js/customers.js` | customers, documents and payment of trips, archive |
| `js/costs.js` | expenses of a truck |
| `js/motion.js` | smooth opening and folding of rows |
| `js/money.js` | currency, sums, highest figures |
| `js/geo.js` | city search, routes, markers |
| `js/map.js` | map |
| `js/tolls.js` | toll rules and rates |
| `js/fuel.js` | diesel prices |
| `js/gps.js` | positions of the trucks from Wialon |
| `js/lang.js` | language switch and English texts |
| `js/store.js` | saving data |
| `js/backup.js` | copy of the data in a file |
| `data/bounds.json` | outlines of Belarus and the nearest Russian regions |
| `scripts/prices.py` | daily update of prices and the exchange rate |
| `scripts/places.py` | monthly update of customs, parking, fuel stations and limits |

The site is published automatically after every change to `main`.

## Sources

Map, roads and truck places: [OpenStreetMap](https://www.openstreetmap.org/copyright), extracts by [Geofabrik](https://download.geofabrik.de), [OpenFreeMap](https://openfreemap.org), [MapLibre](https://maplibre.org). Routing: [Valhalla](https://github.com/valhalla/valhalla) and, as a spare, [OSRM](https://project-osrm.org) on the FOSSGIS servers. Search: [GeoNames](https://www.geonames.org) (CC BY 4.0) and [Photon](https://photon.komoot.io). Diesel: the European Commission's [Weekly Oil Bulletin](https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en). Exchange rate: National Bank of Ukraine. Font: Manrope (OFL).
