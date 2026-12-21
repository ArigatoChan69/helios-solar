# Metric geometry and placement

## Frames and units

The input axes are east (+x) and south (+y), metres. Azimuth is measured clockwise from north toward the direction of drainage. For azimuth A the unit vectors across and down are (−cos A, −sin A) and (sin A, −cos A). Each point is translated by the face origin and projected onto these axes. On a horizontal trace, divide the downslope coordinate by cos(tilt) to recover true face distances. The inverse transform multiplies that axis by cos(tilt). A true-scale inclined plan skips both adjustments. The horizontal area is the face area times cos(tilt).

One coordinate frame is expected for all objects sharing a drawing. Combining different plan conventions in the same overlapping footprint is ambiguous. A later overlapping face is excluded with a warning. Adjacent faces sharing just edges are accepted. Draw access clearances on each affected face. Spacing is checked within each face independently.

## Area and placement

- Rust geo validates simple polygons. A face uses an inward buffer for its setback. Exclusions use outward buffers in that same slope-corrected plane. Hole polygons remove area. Paths, ridges and cables use open polylines with the buffer as a radius. Zero-width cables are only annotations. An unbuffered path or ridge splits allowable placement without consuming measurable area.
- Exclusions are oriented consistently, unioned and subtracted from the inset roof. Polygon booleans have finite precision and circular joins are approximated by chords. Displayed regions include their holes. To avoid losing a precisely fitting grid to overlay rounding, extents within 1e−8 of the larger roof span of the analytical inset are snapped back to that inset.
- A separate containment check uses original segments. A module centre must be in the roof and outside all polygonal exclusions, and no edge may enter the footprint interior. All roof edges and exclusion segments must meet their Euclidean clearances from the full footprint, including concave bays or obstructions entirely inside a panel. Contact on a zero-clearance boundary is allowed. Comparison tolerance is 1e−7 m. Dimensions and placement are calculated with 64-bit floating point.
- Portrait places the long side down-slope. Landscape swaps dimensions. On a flat face a raised rack shortens that axis in plan by cos(rack tilt). The transverse gap is the module gap. Along-slope pitch equals projected module length plus the gap plus the extra row gap. These are illustrative engineering inputs without a prescribed minimum.
- Feasible locks are reserved before placing any unlocked panels. A manually translated panel must still match a valid footprint in the face plane. Invalid or duplicate locks are excluded with a warning and remain editable in the source design. An R-tree checks spacing for locks and mixed grids.
- For fixed quantity, first try a centred compact block. Otherwise compare centre, corner, edge and shifted grids. Auto also tries both orientations and greedy cross-orientation infill. Ties keep the first result. Face order is significant. The deterministic search uses no random sampling. Rejection counts refer to candidate probes, so the same location may be tested multiple times. The result is the best found within these candidates, with no proof of global optimality. The Rust budget is 300,000 probes or 20,000 panels. Partial searches return warnings. Layout time in the UI includes WASM marshalling.
- The geometry engine handles fixed quantity and maximum count for a single module type. It makes no assumptions about electrical, financial or energy feasibility. The studio supplies constraints from those disciplines separately.

## Tests and reproducible measurements

Run at the repository root with the wasm32-unknown-unknown target and wasm-bindgen-cli 0.2.130.

```sh
bash engine/build.sh
cargo test --manifest-path engine/Cargo.toml --locked
npx vitest run tests/unit/geometry.test.ts
cargo build --manifest-path engine/Cargo.toml --locked --release --example factory
/usr/bin/time -f 'peak RSS %M KiB' engine/target/release/examples/factory
node engine/benchmark.mjs
```

Synthetic JSON fixtures live in engine/fixtures. The factory has one 86 × 46 m flat face, no obstructions and 1,000 requested portrait modules of 1.134 × 2.382 m. A 4-vCPU InstaBox run with Rust 1.99.0 and Node 22.23.3 gave the following timings in ms. Each row shows its first solve, then 100 timed solves in the same process.

| Run | First | Median | p95 | Memory |
|---|---:|---:|---:|---|
| Native release, calculation only | 0.181 | 0.083 | 0.088 | 3,376 KiB peak process RSS |
| Node worker, WASM with JSON serialization and parsing | 8.96 | 2.01 | 2.85 | 1.6875 MiB linear WASM memory after the run |

The main Node event loop, monitored at 1 ms resolution while the worker ran, recorded a 1.11 ms p95 tick and 2.35 ms maximum tick. Linear memory excludes the JavaScript heap. These timings exclude browser rendering, worker startup, simulation and disk access. Dense obstacles, tilted faces, mixed searches and different hardware may be substantially slower.

## 3D interpretation

The orthographic Three.js view places east on X and south on Z, with Y upward. It assumes a common 3 m eave on each face and a 115 mm module centre standoff at the lower edge. A face drawn at true scale is shortened in horizontal projection about its centre. Building outlines, tank radii and tree crowns are schematic. The first roof containing an obstacle's centre provides its height reference, otherwise the ground is used. Holes appear as dark exclusion footprints. Edges and ridges do not establish a surveyed building envelope. The sun controls move a directional light with shadow maps. Energy estimates use the separate numerical shading model.

Orbit by dragging, zoom with wheel or pinch, and select a panel or roof by clicking. Panel frames and cell surfaces use two instanced meshes. A capped pixel ratio is reduced for large arrays. The renderer redraws in response to edits, lighting, viewport or camera changes. A WebGL failure returns to 2D.
