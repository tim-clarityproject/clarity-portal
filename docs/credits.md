# Credits

What The Clarity Portal uses from other people, where their licence asks for a credit. This list is also the source for the help page's footer, when the help page is built (decisions part 5, 11 Nov 2026, 08:25).

## Public holiday dates

The booking helpers flag a call that falls on a public holiday in the client's country ("That’s Thanksgiving in the US."). The dates come from the **date-holidays** package by commenthol and its contributors, version 3.39.1 (pinned in `package.json`).

- Source: https://github.com/commenthol/date-holidays
- The package's code is under the ISC licence.
- Its holiday data is under the Creative Commons Attribution-ShareAlike 4.0 licence (CC BY-SA 4.0): https://creativecommons.org/licenses/by-sa/4.0/ (the package's `package.json` and `LICENSE` file; its README still says 3.0). Most of the data comes from Wikipedia articles, and the package's `LICENSE` file lists each one.
- The portal uses the data as it is, loaded only when a booking is checked. One change is made to the words shown: a holiday moved because it falls on a weekend reads "(observed)" where the package says "(substitute day)" (`holidayName` in `src/lib/time/holidays.js`).

**The line for the help page's footer** (`HOLIDAY_DATA_CREDIT` in `src/lib/time/holidays.js`, so the page and this file never differ):

> Public holiday dates come from date-holidays by commenthol and its contributors, used under the Creative Commons Attribution-ShareAlike 4.0 licence.

with "date-holidays" linked to its source and the licence's name linked to the licence.

**Share-alike, in plain words (not legal advice):** if the holiday data itself is ever changed and passed on, the changed data must carry the same licence. The portal doesn't change or pass on the data, so the credit above is what the licence asks for. Decided as fine for this use on 11 Nov 2026.

## Places for the time zone search

The time zone search (follow-up 16) finds any city or town of 15,000 people or more, every US state, Canadian province and Australian state, and every country. The places come from **GeoNames** (https://www.geonames.org), its `cities15000`, `admin1CodesASCII` and `countryInfo` files, under the Creative Commons Attribution 4.0 licence (CC BY 4.0): https://creativecommons.org/licenses/by/4.0/.

- Trimmed by `scripts/make-place-data.mjs` to each place's name, its region, its country and its time zone (no populations, co-ordinates or other names kept), into `src/lib/time/placeData.js`, loaded only when a time zone search opens.
- Made from the files downloaded on 7 Dec 2026. To bring it up to date, download the three files again and run the script.

**The line for the help page's footer:** Places for the time zone search come from GeoNames, used under the Creative Commons Attribution 4.0 licence. Airports come from OurAirports, in the public domain.

## Airports for the place search

The place search (the travel plan's From and To, a peak moment's "Where is it?", every time zone box) also finds every commercial airport by name, city and code (7 Dec 2026, 18:50). The airports come from **OurAirports** (https://ourairports.com/data/), its `airports.csv`, which is in the public domain: no credit is required, and this one is given anyway.

- Every large or medium airport with a scheduled service or an IATA code (4,591 on 7 Dec 2026), trimmed by `scripts/make-place-data.mjs` to its IATA and ICAO codes, its name, the city it serves, its region and its time zone, into `src/lib/time/airportData.js`, a chunk of its own loaded with the places.
- Each airport's time zone and region come from the nearest GeoNames place of 500 people or more in its country (`cities500`, CC BY 4.0 as above), with the few remote airports whose nearest town keeps another clock put right by hand in the script (`ZONE_BY_CODE`). Each place's nearest one or two airports with a scheduled service, and their distance, are worked out by the script from both files; no co-ordinates are kept.
- Made from the files downloaded on 7 Dec 2026. To bring it up to date, download `airports.csv` and `cities500.zip` again with the GeoNames files above, and run the script on the folder.

When it gets dark where a flight lands (the travel plan's light steps; B236, 9 Dec 2026) is worked out from each time zone's own place in the **tz database**'s `zone.tab` (https://www.iana.org/time-zones), which is in the public domain. `scripts/make-zone-coords.mjs` keeps each zone's latitude and longitude, to a hundredth of a degree, in `src/lib/travel/zoneCoords.js`; run it again on a newer `zone.tab` to bring it up to date.
