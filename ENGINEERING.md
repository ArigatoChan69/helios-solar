# Engineering notes

## Reference design

The synthetic Kota Bharu project uses a local horizontal 10 × 7 m trace at 6.1254° N, 102.2381° E, 15° pitch and 180° azimuth. A fictional cylindrical tank has a 1.25 × 1.25 m rectangular keep-out, 1.6 m height and 0.25 m buffer. Its footprint is deliberately conservative. The editable 0.4 m roof setback, 0.03 m module gap and 0.05 m additional row gap are examples. No value in this fixture is a regulatory prescription.

| Quantity | Check |
|---|---|
| Horizontal / inclined area | 70.00 m² / 72.47 m² |
| Usable surface after edge and tank | 56.23 m² |
| DC capacity | 8 × 620 Wp / 1,000 = 4.96 kWp |
| DC to AC | 4.96 kWp / 5 kW = 0.992 |
| Open circuit at 5 °C | 50 × (1 − 0.0025 × (5 − 25)) = 52.5 V per module |
| Eight in series | 420 V at the sample tolerance and voltage factors |
| Annual estimate | About 7,250 kWh using an illustrative synthetic year |

The electrical example remains unverified. Evidence for the hardware and cable installation, ampacity and protective devices is incomplete. Replacing the absolute inverter limit with 410 V in the regression case fails the eight-in-series check. Check model-specific guidance, the selected series map and the controlling constraint. No demonstration value qualifies as installation approval.

## Geometry and optimization

- The drawing uses east as positive x and south as positive y. Azimuth is clockwise from north. Distances and areas use metres and square metres. Each face is uniformly planar. Horizontal traces use the inverse cosine correction along the downslope axis. For true-scale roof plans, the entered surface lengths are used directly. Dimension tags refer to the drawing frame.
- Buffer exclusions in surface metres and clip their union against the inset face. Overlapping obstructions cannot subtract the same square metre twice. Access path input is a radius about the centreline. Locks are placement requests with physical width, length and orientation. Overlapping faces or invalid locks are flagged. See [geometry](docs/GEOMETRY.md) for precision, search bounds and performance.
- The fixed objective bounds placed count unless the design already has more valid locks. Capacity requests the highest feasible count found for the selected orientation. Auto adds mixed infill. Budget binary-searches total installed price up to 10,000 modules before solving the physical fit. An unsupported cost basis cannot yield a budget recommendation.
- Energy compares maximum-count portrait, landscape and auto grids using annual simulated AC energy. Payback also considers 75%, 50% and 25% counts. It rejects electrical FAIL results and scenarios without a finite payback, retaining a labelled fallback layout if no candidate qualifies. These are bounded comparisons. Energy, cost and capacity objectives still need a separate electrical check. Electrical warnings and missing evidence are shown even for a winning candidate.

## Numerical models

The [electrical note](docs/ELECTRICAL.md) specifies tracker allocation, assumptions for Voc, Vmp and current, limits and preliminary wiring calculations. One active module and inverter variant per scenario and homogeneous trackers are supported. Model a different exposure with a separate face. An unassigned array has no validated string schedule. String starts use a voltage screen. Detailed transient startup, multi-MPPT asymmetric topology, protective selectivity and inverter-specific exceptions require a separate study.

The [yield and finance note](docs/SIMULATION.md) specifies all file schemas, time conventions, thermal and plane-of-array assumptions, shading approximations, loss stages, battery dispatch, tariff limits and cash flows. Each step uses local interval midpoint solar position. Pdc = Pstc × (G_eff / 1000) × [1 + gamma × (Tcell − 25)]. Integration uses kW × interval hours. Reference yield weights unshaded incident irradiation by installed face capacity. Performance ratio is unavailable at zero reference energy. A thermal gain can make a loss stage negative.

Shadows in 3D and the 2D projected silhouettes are explanatory. The numerical beam model uses sampled module points and the solar vector. It does not derive energy from dark screen pixels. It omits individual bypass-diode interactions and detailed scene radiosity. Rack separation is entered explicitly. The rear-side current uplift is an electrical design assumption and is not a bifacial annual yield model.

## Safety and validation

The Malaysian source review is scoped to Peninsular Malaysia and separately identifies Solar ATAP and SELCO. Confirm the current programme, utility, tariff, approvals and site conditions before applying either. Use professional structural, electrical, fire, protection and grid review. An estimated economic return or a passing inequality cannot provide that review.

The Rust fixtures cover flat and inclined 100 m² traces, boolean exclusion overlap, holes, concave fits, angle-dependent transforms, deterministic locks, row tilt and multi-face behavior. The TypeScript tests cover the 6/8 shortfall at 3.72 kWp, incomplete evidence, current and voltage limits, stale requests, battery closure, integration, interval quality and privacy. The pinned [pvlib cases](validation/pvlib.json) are matched mathematical checks. See [deviations](docs/SIMULATION.md#reproducible-checks). They provide no evidence of field accuracy.
