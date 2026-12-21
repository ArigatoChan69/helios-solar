# PV production, storage and project economics

The default is an **illustrative synthetic year** at the project's latitude and longitude. All dates and hours in this module are civil time in Asia/Kuala_Lumpur (UTC+08 throughout). The studio never requests weather or customer load records from an external service. The simulation and quotation help compare alternatives. Technical approval and customer commitments require independently verified inputs.

## Run modes

- **Quick** evaluates the central day of each month at hourly resolution and repeats it for every day of that month. Yearly dispatch therefore uses repeated representative days. Use the chronological modes for interval analysis.
- **Hourly** uses the synthetic sky and ambient temperatures in [solar.ts](../src/sim/solar.ts) at each midpoint. The synthetic profile uses a fixed, seasonally varying attenuation and a daily oscillation, with no fitted site measurements. Changing the year selects the calendar including leap days.
- **Imported** uses the selected complete series. Fifteen-minute results require fifteen-minute weather. The built-in template generator can produce a synthetic CSV for testing either cadence. Imported data start unverified. A user can record review of the source, units, intervals and quality flags. The selected weather file sets the active calendar, independently of the year used for synthetic studies. A quality flag counts estimated intervals without discarding their energy.

The annual map has one column per day with time increasing downwards. Select a day by clicking or moving the slider to inspect a power curve and accessible interval table. The dark vertical marker shows the chosen day. Monthly, per-face and loss tables provide the underlying values. Click a conversion stage to see its arithmetic.

## File formats

Use plain UTF-8 CSV with the exact header. A leading UTF-8 BOM and CRLF or LF line breaks are accepted. Fields use a decimal point and no thousands separators, formulas, expressions, quotes or unit suffixes. Provide a concise source and revision before import. The maximum file size is 4,000,000 bytes. Download a complete synthetic template from Simulation or Finance.

Weather example, showing the first two intervals only

```csv
local_time,ghi_Wm2,dni_Wm2,dhi_Wm2,temp_C,estimated
2024-01-01T00:00,0,0,0,24.1,0
2024-01-01T00:15,0,0,0,24.2,1
```

Each row contains the **interval start**, three mean irradiances in W/m², mean ambient temperature in °C and a quality flag. GHI is global horizontal, DNI direct normal and DHI diffuse horizontal. The allowed ranges are 0–1,600, 0–1,800, 0–1,600 and −70 to 70 respectively. Mark estimates with 1 and other intervals with 0. Verify sensor calibration, the clock, GHI closure and the representativeness of the chosen year separately.

Load example

```csv
local_time,load_kW
2024-01-01T00:00,0.8
2024-01-01T00:15,1.3
```

Each load row is site demand in **mean kW before PV**, not an interval kWh meter reading. Divide interval kWh by the duration in hours before import. Use nonnegative values. The import expects 8,760 or 35,040 consecutive rows for a normal year, 8,784 or 35,136 for a leap year, starting on January 1 at midnight. It rejects duplicates, gaps, out-of-order dates, invalid numbers and partial years. Imported series retain source, time zone, year, step, import time and a verification flag. Their first timestamp and cadence fix the timestamp of each stored numeric row. A mismatch between load and active weather year or step displays a warning, disables load review and uses the manual bill assumptions. Exact matches to the repeating example load profile or the flagged synthetic temperature profile remain illustrative even if a project file sets the verification flag. These checks recognize the built-in examples only. They do not authenticate third-party data or establish measurement quality. Keep each input row within 512 characters.

### Monthly consumption and bill OCR

Enter six or twelve calendar months of kWh. For six, January–June repeat in July–December. With monthly totals, the model places an adjustable fraction in 08:00–18:00 and divides the rest across the remaining hours. It shows two alternatives at 25% and 70% daytime usage. These are scenarios, not confidence bounds. A matching load series replaces that assumption.

The optional scan control accepts one PNG or JPEG of up to 5,000,000 bytes, 16 megapixels and 10,000 pixels per side. For best results crop to a clear line with a number and kWh. Browser decoding flattens the image against white and resizes its longest side to at most 2,400 pixels. [Tesseract.js](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md) runs a worker with a local LSTM core, the packaged English model and its own caching disabled. Only plausible numeric readings next to kWh are offered. Review the month, units, separators and reading, correct the value if needed, then choose Apply. Only the accepted number enters the project and undo history. The scanner retains neither the original document nor the full recognized text. Poor images, complex tables, other languages and decimal commas can produce omissions or incorrect suggestions.

The Vite plugin [ocrAsset.ts](../src/sim/ocrAsset.ts) preserves the trained data filename for development and builds. Vite fingerprints the worker and core scripts. The language file is bundled from @tesseract.js-data/eng 1.0.0 (4.0.0_best_int), with Tesseract.js and Tesseract.js-core 7.0.0. A Chromium check of a production test bundle under /helios-solar/ recovered a generated “Usage 743 kWh” image, showed the prior 650 kWh and applied 743 kWh after confirmation with off-origin network requests blocked. This checks integration, not real bill recognition accuracy.

## Calculation chain

1. Approximate sun position uses [NOAA's fractional-year equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF), with a denominator of 365 or 366 and no refraction correction. Latitude is positive north and longitude positive east. Azimuth runs clockwise from north, tilt from horizontal. At a nonpositive midpoint altitude all PV generation is zero. A single midpoint cannot resolve the fraction of a sunrise interval in daylight.
2. With solar altitude a, surface tilt b and difference in azimuth d, incidence cosine is sin(a) cos(b) + cos(a) sin(b) cos(d). POA is DNI times the positive incidence cosine, plus DHI × (1 + cos b)/2, plus GHI × albedo × (1 − cos b)/2. This is the [isotropic sky transposition](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.irradiance.get_total_irradiance.html). A flat face uses rack tilt. Annual POA weights incident irradiation by each face's DC nameplate share.
3. Direct beam blockage uses a center and four interior points on up to 24 evenly sampled modules per face, fewer in highly detailed scenes. A blocked sample counts once even under overlapping shadows. Height is vertical above the extrapolated roof plane. A ray intersects a vertical extrusion if it reaches its boundary before clearing the height. For more than 60 obstacle vertices, half-degree azimuth bins cache the maximum obstacle slope. Tilted racks also check the high edge of the nearest row ahead across the sample's lateral coordinate. Shadows are approximate. Tree crowns are opaque extrusions, different building levels and distant terrain are unresolved, and diffuse sky obstruction, diode behavior and full electrical shade interactions are omitted.
4. G_eff = (POA − blocked direct) × (1 − soiling). The simplified cell model is T_cell = T_air + (NOCT − 20) × G_eff / 800, ignoring wind and mounting-specific heat transfer. The [PVWatts DC baseline](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.pvsystem.pvwatts_dc.html) is max(0, P_STC × G_eff / 1000 × [1 + γ × (T_cell − 25)]). Power stays in kW, γ in 1/°C. Missing NOCT or γ use explicit simulation-only assumptions of 45 °C or −0.0035/°C. No rear gain is credited.
5. Apply separate mismatch and DC wiring fractions. For a fully allocated design, each string estimates Imp × G_eff / 1000, limiting power proportionally to the lower available bound of per-input current and MPPT operating current divided by parallel strings. Missing current bounds and incomplete allocation generate a caveat. Allocation gaps use pooled inverter capacity without current limiting. Voltage feasibility and startup belong to the Electrical checks and are not an hourly on/off model.
6. Interpolate the selected inverter's efficiency curve linearly against DC input divided by AC nameplate. Clamp to the nearest end point outside the supplied curve. Otherwise use its constant efficiency, with an explicit 96% assumption if missing. Clip each allocated unit at its AC rating, then apply AC cable loss and availability. Wiring inputs are user-set fractions independent of the Electrical design-point voltage-drop review. The energy ledger stores the output after each stage in kWh so adjacent differences reconcile exactly up to floating-point error.
7. Integrate AC kW across each interval using its duration in hours. Specific yield = annual AC kWh / nameplate kWp. PR = specific yield / (weighted POA in kWh/m² divided by 1 kW/m²). Zero capacity or zero reference irradiation yields an undefined ratio displayed as a dash.

## Battery, tariffs and cash flow

Hybrid dispatch requires the exact selected battery name in the selected hybrid inverter's list. Capacity and power limits are **aggregate** for the site. The AC bus model starts each annual projection at reserve. Each step serves the load first, then charges only from remaining PV, or discharges only into unmet demand. The charge and discharge limits are multiplied by the interval in hours. The stored change equals charge input × charge efficiency minus discharge output / discharge efficiency. Charge and discharge cannot overlap. Export is capped after charging and remaining surplus curtailed. At each step PV + grid import = demand + export + curtailment + battery losses + change in stored energy. The model grants no credit for energy left in storage at year end. It omits standby draw, battery aging, dynamic tariffs and DC coupling.

The sample tariff is fictitious. Each project pins the scheme, revision, effective date, source and user review state. Editing any rate clears that state. A single schedule applies to the whole study with a daily peak start inclusive and end exclusive, fixed monthly charges, a demand charge on the highest interval import kW and a fractional tax applied to the gross monthly bill. Export is disabled, credited up to that month's imported energy charge, or sold without a monetary cap. No rollover or bespoke utility tiers are assumed. The effective date identifies the selected schedule and does not trigger mid-year changes. Do not claim actual customer savings from these illustrative rates or from user review alone.

Installed cost combines module and inverter unit prices, per-module mounting, project wiring, labour, logistics, overhead and optional storage. Selling price = cost × (1 + markup) × (1 − discount). Margin = (price − cost) / price where price is positive. Missing prices, empty arrays or incompatible requested storage invalidate the quote. Storage needs positive capacity, positive charge and discharge ratings and reserve below 100%. If those requirements fail, the bill table models only PV, and the app withholds the quote and payback. Finance calculations are private. Report generation must check completeness and omit cost details and margin from customer material.

Cash flow starts with negative selling price. Net savings are the bill reduction less annual O&M and any scheduled replacement. Each future year replays the load, dispatch and tariff with AC output multiplied by (1 − annual degradation) raised to the elapsed years. Simple payback divides selling price by positive first-year net savings. NPV discounts each cash flow to year zero. For IRR the algorithm writes NPV as a polynomial in 1/(1 + rate), partitions it at derivative roots, checks extrema and bisects crossing intervals. It returns a rate only for one distinct solution in −99.9% to 100,000,000%, with a negative initial flow. Multiple roots, zero investment, no supported root and incomplete costs display a dash. The sensitivity view rescales first-year AC by ±10% and recomputes bills. No loan, rate escalation, residual value or tax incentives are included.

## Reproducible checks

From the project root with Python 3.13 and uv installed, run

```sh
uv venv validation/.venv
uv pip install --python validation/.venv/bin/python -r validation/requirements.txt
validation/.venv/bin/python validation/reference.py
npm test -- --reporter=verbose
```

[reference.py](../validation/reference.py) regenerates [pvlib.json](../validation/pvlib.json) using pvlib 0.16.2 at 6.1254° N, 102.2381° E, sea level. The five synthetic 2024 and 2025 instants include morning, near zenith, afternoon, two leap-year dates, a flat face and a surface facing away from the beam. Inputs, reference angles, irradiances and power are stored per case. The DC reference uses 4.96 kWp, γ = −0.0034/°C, albedo 0.2 and the same NOCT 45 °C cell model.

| Maximum absolute deviation in these five cases | Observed |
| --- | ---: |
| Solar altitude versus geometric SPA | 0.2660° |
| Solar azimuth versus SPA | 2.7720° |
| POA with identical angles | 0 W/m² |
| DC with identical angles | 4.45 × 10⁻¹⁶ kW or less |
| POA with HELIOS angles | 1.0619 W/m² |
| DC with HELIOS angles | 0.00461 kW |

[Tests](../src/sim/core.test.ts) also cover nighttime, integration, clipping, overlapping shadow hits, tilted rows, leap-year import at 15 minutes, invalid records, energy closure, load and tariff rules, battery limits, incompatible storage, replacement costs, IRR ambiguity and OCR parsing. Model agreement on matched examples does not establish field accuracy, annual forecast accuracy or regulatory compliance.
