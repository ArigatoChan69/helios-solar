# Data sources and permitted uses

Reviewed 21 December 2026. All sample records in this repository are synthetic and contain no customer material.

## Site and imagery

- The aerial in public/sample.webp is an original generated illustration of an imaginary tropical house. The UI aligns this illustration to the fixture's metric dimensions. It is neither a survey nor imagery of the specified coordinate. No roof photo was acquired from a map provider. The demo hardware, tariff, weather, demand, bill images in tests and factory are fictional.
- The optional locator uses [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) and OpenStreetMap standard tiles. The studio shows [OpenStreetMap attribution](https://www.openstreetmap.org/copyright), keeps the locator separate from the drawing and excludes tiles from offline caches and reports. The [tile policy](https://operations.osmfoundation.org/policies/tiles/) allows ordinary interactive navigation subject to its terms. No bulk downloads, prefetch service or availability guarantee. Deployments with wider usage need their own suitable provider arrangements.
- [Photon by komoot](https://github.com/komoot/photon) supplies optional public-place geocoding from OpenStreetMap. One submitted query requests at most five results with an eight-second timeout and a minimum 1.1-second cooldown. No autocomplete traffic. The public demo service has a reasonable-use limit and no committed capacity. Do not submit confidential addresses. The user opts in before the locator is opened. Coordinates and local drawing remain usable if remote lookup fails.
- No live satellite provider is enabled. Navigation rights do not establish permission to trace imagery, retain derived outlines or reproduce it commercially. Use a locally owned or properly licensed orthographic plan. Confirm tracing, storage, attribution and derived drawing rights first. The image stays in local storage and private backup and is omitted from drawings. Site north, projection, measured distances and residual error require field checks.

## Design references

Reviewed public descriptions of [HelioScope field segments and keepouts](https://help-center.helioscope.com/hc/en-us/articles/7900233064211-Intersecting-Field-Segments-and-Keepouts), [PVsyst module and string assignment](https://www.pvsyst.com/help-pvsyst7/modulelayout_procedure.htm), [Aurora obstruction modelling](https://help.aurorasolar.com/hc/en-us/articles/44272536242067-Obstructions) and [OpenSolar access structures](https://support.opensolar.com/hc/en-us/articles/17343133204367-Rooftop-Obstructions-How-to-Add-Realistic-Objects-and-Access-Structures-to-Your-Design). These informed the workflow from geometry to placement, then strings and shading. HELIOS uses its own data, drawing, search and user interface.

## Calculations and regional review

- [NOAA solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF) underpin the approximate solar position. The validation harness uses [pvlib transposition](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.irradiance.get_total_irradiance.html) and [PVWatts DC](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.pvsystem.pvwatts_dc.html). Weather and load templates originate locally. Only a user-imported data series can represent a specific site.
- See [electrical sources and scope](docs/ELECTRICAL.md#scope-in-peninsular-malaysia), [Energy Commission Solar ATAP guidance](https://www.st.gov.my/sites/default/files/2026-03/GUIDELINES-FOR-SOLAR-ACCELERATED_0.pdf), [SEDA programme information](https://www.seda.gov.my/reportal/atap/solar-atap-guidelines/) and [Energy Commission SELCO guidance](https://www.st.gov.my/sites/default/files/2026-07/Guidelines-for-Solar-Photovoltaic-for-Self-Consumption-In-Peninsular-Malaysia.pdf). No utility tariff, product data or official approval is preloaded.
- Catalogue records retain model, revision, region, source and review fields. The local PDF extractor handles text tables and requires manual review. User-entered and imported content is the user's responsibility. Input evidence remains separate from a computed result.

## Third-party software

The interface uses packaged [Inter](https://github.com/rsms/inter) under the SIL Open Font License, [Lucide](https://lucide.dev/license) icons and a custom solar mark. The fonts, JavaScript workers and Tesseract English language data load from local assets. Redistribute the included acknowledgments and applicable dependency licenses with any future authorized release. npm and Cargo versions are locked. The Python validation dependencies are listed in validation/requirements.txt.
