use super::*;
use rstar::RTreeObject;

const MAX_PROBES: usize = 300_000;

#[derive(Clone, Copy)]
struct Size {
    w: f64,
    h: f64,
}

fn sizes(input: &Input, face: &Face) -> [Size; 2] {
    // On a flat face only, the pitched rack shortens its projected length down-slope.
    let cos = if face.tilt == 0. {
        input.rack_tilt.to_radians().cos()
    } else {
        1.
    };
    [
        Size {
            w: input.width,
            h: input.length * cos,
        },
        Size {
            w: input.length,
            h: input.width * cos,
        },
    ]
}

struct Spacing {
    x: f64,
    y: f64,
}
impl Spacing {
    fn conflict(&self, occupied: &RTree<Rect>, p: Rect) -> bool {
        let bbox = inflate(p, self.x - EPS, self.y - EPS);
        occupied
            .locate_in_envelope_intersecting(bbox.envelope())
            .next()
            .is_some()
    }
}

fn lock_rect(plane: &Plane, panel: &Panel, input: &Input) -> Option<Rect> {
    if panel.points.len() != 4 || !valid(&panel.points, false) {
        return None;
    }
    let physical = plane.frame.line(&panel.points);
    let bbox = physical.bounding_rect()?;
    if !sizes(input, plane.face)
        .iter()
        .any(|s| (s.w - bbox.width()).abs() <= EPS && (s.h - bbox.height()).abs() <= EPS)
    {
        return None;
    }
    // Every point must be a corner of the expected rectangle.
    for p in physical.0 {
        if (p.x - bbox.min().x).abs().min((p.x - bbox.max().x).abs()) > EPS
            || (p.y - bbox.min().y).abs().min((p.y - bbox.max().y).abs()) > EPS
        {
            return None;
        }
    }
    Some(bbox)
}

#[derive(Clone, Copy)]
struct Axis {
    start: f64,
    count: usize,
    step: f64,
}
impl Axis {
    fn new(min: f64, span: f64, len: f64, gap: f64) -> Self {
        let step = len + gap;
        let count = ((span + gap + EPS) / step).floor() as usize;
        Self {
            start: min,
            count,
            step,
        }
    }
    fn shifted(self, max: f64, len: f64, anchor: f64) -> Self {
        let margin = (max - self.start - len - (self.count as f64 - 1.) * self.step).max(0.);
        Self {
            start: self.start + margin * anchor,
            ..self
        }
    }
    fn value(self, index: usize) -> f64 {
        self.start + self.step * index as f64
    }
}

#[derive(Clone, Copy)]
struct Grid {
    x: Axis,
    y: Axis,
    size: Size,
}
impl Grid {
    fn new(bounds: Rect, size: Size, gap: &Spacing) -> Self {
        Self {
            x: Axis::new(bounds.min().x, bounds.width(), size.w, gap.x),
            y: Axis::new(bounds.min().y, bounds.height(), size.h, gap.y),
            size,
        }
    }
    fn align(self, b: Rect, x: f64, y: f64) -> Self {
        Self {
            x: self.x.shifted(b.max().x, self.size.w, x),
            y: self.y.shifted(b.max().y, self.size.h, y),
            ..self
        }
    }
    fn compact(self, b: Rect, n: usize) -> Self {
        // Match the block aspect ratio to that of the available face.
        let ideal = (n as f64 * self.x.step / self.y.step * b.height() / b.width())
            .sqrt()
            .round() as usize;
        let rows = ideal.clamp(n.div_ceil(self.x.count), self.y.count.min(n));
        let columns = n.div_ceil(rows);
        Self {
            x: Axis {
                count: columns,
                ..self.x
            },
            y: Axis {
                count: rows,
                ..self.y
            },
            ..self
        }
        .align(b, 0.5, 0.5)
    }
    fn rect(self, column: usize, row: usize) -> Rect {
        let x = self.x.value(column);
        let y = self.y.value(row);
        Rect::new((x, y), (x + self.size.w, y + self.size.h))
    }
}

struct Search<'a, 'b> {
    plane: &'a Plane<'b>,
    gap: &'a Spacing,
    target: usize,
    probes: &'a mut usize,
    rejected: &'a mut Rejected,
}

impl Search<'_, '_> {
    fn sample(
        &mut self,
        grid: Grid,
        occupied: &RTree<Rect>,
        mut candidate: Vec<Rect>,
    ) -> Vec<Rect> {
        // Members of one grid cannot intersect each other by construction.
        // Query locks and any previously filled grid using their spatial index.
        for y in 0..grid.y.count {
            for x in 0..grid.x.count {
                if *self.probes == 0 || candidate.len() >= self.target {
                    return candidate;
                }
                *self.probes -= 1;
                let panel = grid.rect(x, y);
                if self.gap.conflict(occupied, panel) {
                    self.rejected.spacing += 1
                } else if self.plane.fits(panel, self.rejected) {
                    candidate.push(panel)
                }
            }
        }
        candidate
    }

    fn best(&mut self, input: &Input) -> Vec<Rect> {
        let dims = sizes(input, self.plane.face);
        let bounds = self.plane.bounds;
        let locks = RTree::bulk_load(self.plane.locks.clone());
        let mut best = vec![];
        let mut mixed = vec![];
        for (i, size) in dims.into_iter().enumerate() {
            if (i == 0 && input.orientation == Orientation::Landscape)
                || (i == 1 && input.orientation == Orientation::Portrait)
            {
                continue;
            }
            let full = Grid::new(bounds, size, self.gap);
            if full.x.count == 0 || full.y.count == 0 {
                continue;
            }
            let mut choices = Vec::new();
            if input.target > 0 && full.x.count.saturating_mul(full.y.count) >= self.target {
                choices.push(full.compact(bounds, self.target))
            }
            for (x, y) in [
                (0.5, 0.5),
                (0., 0.),
                (1., 1.),
                (0., 1.),
                (1., 0.),
                (0.5, 0.),
                (0.5, 1.),
                (0., 0.5),
                (1., 0.5),
            ] {
                choices.push(full.align(bounds, x, y));
            }
            // Additional lattices with one fewer row/column shift by about half a pitch.
            if full.x.count > 1 {
                choices.push(
                    Grid {
                        x: Axis {
                            count: full.x.count - 1,
                            ..full.x
                        },
                        ..full
                    }
                    .align(bounds, 0.5, 0.5),
                )
            }
            if full.y.count > 1 {
                choices.push(
                    Grid {
                        y: Axis {
                            count: full.y.count - 1,
                            ..full.y
                        },
                        ..full
                    }
                    .align(bounds, 0.5, 0.5),
                )
            }
            for (index, grid) in choices.iter().enumerate() {
                let sample = self.sample(*grid, &locks, vec![]);
                if sample.len() == self.target {
                    return sample;
                }
                if sample.len() > best.len() {
                    best = sample.clone()
                }
                // Both orientations get a pure-grid pass before greedy mixed infill.
                if input.orientation == Orientation::Auto
                    && (1..=2).contains(&index)
                    && !sample.is_empty()
                {
                    mixed.push((sample, dims[1 - i]));
                }
                if *self.probes == 0 {
                    return best;
                }
            }
        }
        for (base, size) in mixed {
            let occupied =
                RTree::bulk_load(self.plane.locks.iter().chain(&base).copied().collect());
            let grid = Grid::new(bounds, size, self.gap);
            if grid.x.count == 0 || grid.y.count == 0 {
                continue;
            }
            for (x, y) in [(0., 0.), (1., 1.), (1., 0.), (0., 1.)] {
                let sample = self.sample(grid.align(bounds, x, y), &occupied, base.clone());
                if sample.len() > best.len() {
                    best = sample
                }
                if best.len() == self.target || *self.probes == 0 {
                    return best;
                }
            }
        }
        best
    }
}

pub(super) fn place(input: &Input, planes: &mut [Plane], result: &mut Layout) {
    let gap = Spacing {
        x: input.gap,
        y: input.gap + input.row_gap,
    };
    // Reserve *all* feasible locks before allocating the first free row of any face.
    for plane in planes.iter_mut() {
        let mut occupied = RTree::new();
        for panel in input.locked.iter().filter(|p| p.face_id == plane.face.id) {
            if let Some(r) = lock_rect(plane, panel, input)
                && !gap.conflict(&occupied, r)
                && plane.fits(r, &mut result.rejected)
            {
                result.panels.push(Panel {
                    locked: true,
                    ..panel.clone()
                });
                plane.locks.push(r);
                occupied.insert(r);
            }
        }
    }
    let invalid = input.locked.len() - result.panels.len();
    if invalid > 0 {
        result.issues.push(format!("{invalid} conflicting lock(s) excluded. Check dimensions, clearance and face alignment."));
    }
    let limit = if input.target == 0 {
        MAX_PANELS
    } else {
        input.target
    };
    let mut probes = MAX_PROBES;
    for plane in planes {
        if result.panels.len() >= limit || probes == 0 {
            break;
        }
        let mut search = Search {
            plane,
            gap: &gap,
            target: limit - result.panels.len(),
            probes: &mut probes,
            rejected: &mut result.rejected,
        };
        let best = search.best(input);
        result.panels.extend(best.into_iter().map(|r| Panel {
            face_id: plane.face.id.clone(),
            points: plane.frame.corners(r),
            locked: false,
        }));
    }
    if probes == 0 || (input.target == 0 && result.panels.len() == MAX_PANELS) {
        result
            .issues
            .push("Search limit reached. Split the site into smaller designs.".into())
    }
    if input.target > 0 && result.panels.len() < input.target {
        result.issues.push("Requested quantity not reached. Review face dimensions, orientation, setbacks, exclusions and spacing.".into())
    }
    if input.target > 0 && result.panels.len() > input.target {
        result
            .issues
            .push("Locked count exceeds target. Unlock modules or raise the quantity.".into())
    }
}
