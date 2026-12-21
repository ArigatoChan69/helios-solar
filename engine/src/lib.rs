//! Local metric roof geometry. X points east, Y south. Panels are placed on
//! individual faces in true roof metres, then returned in input coordinates.
use geo::{
    Area, BooleanOps, BoundingRect, Buffer, Coord, Distance, Euclidean, Intersects, LineString,
    MultiPolygon, Orient, Polygon, Rect, Validation,
    algorithm::{
        bool_ops::unary_union,
        buffer::{BufferStyle, LineCap, LineJoin},
        orient::Direction,
    },
};
use rstar::RTree;
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

mod grid;
const EPS: f64 = 1e-7;
const MAX_PANELS: usize = 20_000;

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Input {
    faces: Vec<Face>,
    obstacles: Vec<Obstacle>,
    width: f64,
    length: f64,
    gap: f64,
    row_gap: f64,
    rack_tilt: f64,
    orientation: Orientation,
    target: usize,
    locked: Vec<Panel>,
}
#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Orientation {
    Portrait,
    Landscape,
    Auto,
}

#[derive(Debug, Clone, Deserialize)]
struct Face {
    id: String,
    name: String,
    points: Vec<Point>,
    tilt: f64,
    azimuth: f64,
    setback: f64,
    plane: bool,
}

#[derive(Debug, Clone, Deserialize)]
struct Obstacle {
    name: String,
    kind: String,
    points: Vec<Point>,
    buffer: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Panel {
    pub face_id: String,
    pub points: Vec<Point>,
    pub locked: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Region {
    face_id: String,
    rings: Vec<Vec<Point>>,
}
#[derive(Debug, Default, Serialize)]
struct Rejected {
    boundary: u32,
    obstruction: u32,
    spacing: u32,
}

#[derive(Debug, Default, Serialize)]
pub struct Layout {
    pub panels: Vec<Panel>,
    pub issues: Vec<String>,
    pub usable: f64,
    pub horizontal: f64,
    pub surface: f64,
    rejected: Rejected,
    regions: Vec<Region>,
}

/// Orthonormal basis (across, downslope) and shortening along downslope only.
struct Frame {
    origin: Point,
    across: f64,
    down: f64,
    shortening: f64,
}
impl Frame {
    fn new(face: &Face) -> Self {
        let (s, c) = face.azimuth.to_radians().sin_cos();
        Self {
            origin: face.points[0],
            across: -c,
            down: -s,
            shortening: if face.plane {
                1.0
            } else {
                face.tilt.to_radians().cos()
            },
        }
    }
    fn project(&self, p: Point) -> Coord {
        let x = p.x - self.origin.x;
        let y = p.y - self.origin.y;
        Coord {
            x: x * self.across + y * self.down,
            y: (-x * self.down + y * self.across) / self.shortening,
        }
    }
    fn unproject(&self, p: Coord) -> Point {
        Point {
            x: self.origin.x + p.x * self.across - p.y * self.down * self.shortening,
            y: self.origin.y + p.x * self.down + p.y * self.across * self.shortening,
        }
    }
    fn line(&self, points: &[Point]) -> LineString {
        points.iter().map(|&p| self.project(p)).collect()
    }
    fn corners(&self, r: Rect) -> Vec<Point> {
        let (a, b) = (r.min(), r.max());
        [a, Coord { x: b.x, y: a.y }, b, Coord { x: a.x, y: b.y }]
            .map(|c| self.unproject(c))
            .to_vec()
    }
}

fn shape(points: &[Point]) -> Polygon {
    Polygon::new(points.iter().map(|p| (p.x, p.y)).collect(), vec![])
}

fn valid(points: &[Point], open: bool) -> bool {
    if points.len() < if open { 2 } else { 3 }
        || points.len() > 1024
        || points
            .iter()
            .any(|p| !(p.x.abs() <= 1e6 && p.y.abs() <= 1e6))
    {
        return false;
    }
    let count = if open { points.len() - 1 } else { points.len() };
    for i in 0..count {
        let (a, b) = (points[i], points[(i + 1) % points.len()]);
        if (a.x - b.x).hypot(a.y - b.y) < 1e-4 {
            return false;
        }
    }
    if open {
        return true;
    }
    let poly = shape(points);
    poly.unsigned_area() >= 1e-4 && poly.is_valid()
}

impl Obstacle {
    fn linear(&self) -> bool {
        matches!(self.kind.as_str(), "path" | "ridge" | "cable")
    }
}

/// Use polygons for area and display, then check placements against the
/// unapproximated segment distances (including circular clearances).
fn offset(d: f64) -> BufferStyle<f64> {
    let arc = std::f64::consts::PI / 48.;
    BufferStyle::new(d)
        .line_join(LineJoin::Round(arc))
        .line_cap(LineCap::Round(arc))
}
fn inflate(rect: Rect, a: f64, b: f64) -> Rect {
    Rect::new(
        (rect.min().x - a, rect.min().y - b),
        (rect.max().x + a, rect.max().y + b),
    )
}
struct Block {
    border: LineString,
    area: Option<Polygon>,
    bbox: Rect,
    clearance: f64,
}
impl Block {
    fn new(o: &Obstacle, frame: &Frame) -> Self {
        let mut border = frame.line(&o.points);
        let area = if o.linear() {
            None
        } else {
            border.close();
            Some(Polygon::new(border.clone(), vec![]))
        };
        let bbox = inflate(border.bounding_rect().unwrap(), o.buffer, o.buffer);
        Self {
            border,
            area,
            bbox,
            clearance: o.buffer,
        }
    }
    fn buffered(&self) -> MultiPolygon {
        match &self.area {
            Some(p) if self.clearance == 0.0 => MultiPolygon(vec![p.clone()]),
            Some(p) => p.buffer_with_style(offset(self.clearance)),
            None if self.clearance == 0.0 => MultiPolygon(vec![]),
            None => self.border.buffer_with_style(offset(self.clearance)),
        }
    }
    fn blocks(&self, panel: Rect) -> bool {
        self.bbox.intersects(&panel)
            && (self
                .area
                .as_ref()
                .is_some_and(|poly| poly.intersects(&panel.center()))
                || too_close(panel, &self.border, self.clearance))
    }
}

fn too_close(panel: Rect, border: &LineString, clearance: f64) -> bool {
    let expanded = inflate(panel, clearance, clearance);
    let inner = inflate(panel, -EPS, -EPS);
    border.lines().any(|segment| {
        expanded.intersects(&segment.bounding_rect())
            && (inner.intersects(&segment)
                || (clearance > EPS && Euclidean.distance(&panel, &segment) < clearance - EPS))
    })
}

struct Plane<'a> {
    frame: Frame,
    face: &'a Face,
    roof: Polygon,
    blocks: Vec<Block>,
    locks: Vec<Rect>,
    bounds: Rect,
}
impl<'a> Plane<'a> {
    fn new(face: &'a Face, obstacles: &[Obstacle], result: &mut Layout) -> Option<Self> {
        let frame = Frame::new(face);
        let roof = Polygon::new(frame.line(&face.points), vec![]);
        let surface = roof.unsigned_area();
        result.surface += surface;
        result.horizontal += surface * face.tilt.to_radians().cos();
        let bbox = roof.bounding_rect().unwrap();
        let blocks: Vec<Block> = obstacles
            .iter()
            .filter(|o| o.kind != "cable" || o.buffer > 0.0)
            .map(|o| Block::new(o, &frame))
            .filter(|b| bbox.intersects(&b.bbox))
            .collect();
        let mut usable = if face.setback > 0.0 {
            roof.buffer_with_style(offset(-face.setback))
        } else {
            MultiPolygon(vec![roof.clone()])
        };
        if !blocks.is_empty() {
            // unary_union uses winding-sensitive fill: orient every input alike.
            let exclusions: Vec<_> = blocks
                .iter()
                .flat_map(|b| b.buffered().0)
                .map(|p| p.orient(Direction::Default))
                .collect();
            if !exclusions.is_empty() {
                usable = usable.difference(&unary_union(&exclusions));
            }
        }
        let Some(clipped) = usable.bounding_rect() else {
            result.issues.push(format!(
                "{}: setbacks and exclusions leave no usable area.",
                face.name
            ));
            return None;
        };
        // Boolean operators quantize coordinates internally. Snap nearly
        // unchanged extents back to their analytic positions so a row that
        // fits exactly is not lost on a large rectangular factory.
        let nominal = inflate(bbox, -face.setback, -face.setback);
        let scale = bbox.width().max(bbox.height());
        let edge = |a: f64, b: f64| if (a - b).abs() <= scale * 1e-8 { a } else { b };
        let bounds = Rect::new(
            (
                edge(nominal.min().x, clipped.min().x),
                edge(nominal.min().y, clipped.min().y),
            ),
            (
                edge(nominal.max().x, clipped.max().x),
                edge(nominal.max().y, clipped.max().y),
            ),
        );
        result.usable += usable.unsigned_area();
        for p in usable.0 {
            let rings = std::iter::once(p.exterior())
                .chain(p.interiors())
                .map(|r| {
                    r.0.iter()
                        .take(r.0.len() - 1)
                        .map(|&c| frame.unproject(c))
                        .collect()
                })
                .collect();
            result.regions.push(Region {
                face_id: face.id.clone(),
                rings,
            });
        }
        Some(Self {
            frame,
            face,
            roof,
            blocks,
            bounds,
            locks: vec![],
        })
    }
    fn fits(&self, panel: Rect, rejected: &mut Rejected) -> bool {
        if !self.roof.intersects(&panel.center())
            || too_close(panel, self.roof.exterior(), self.face.setback)
        {
            rejected.boundary += 1;
            return false;
        }
        if self.blocks.iter().any(|b| b.blocks(panel)) {
            rejected.obstruction += 1;
            return false;
        }
        true
    }
}

impl Input {
    fn validate(&self) -> Result<(), String> {
        if !(0.05..=30.).contains(&self.width)
            || !(0.05..=30.).contains(&self.length)
            || !(0.0..=100.).contains(&self.gap)
            || !(0.0..=100.).contains(&self.row_gap)
            || !(0.0..=85.).contains(&self.rack_tilt)
            || self.target > MAX_PANELS
            || self.locked.len() > MAX_PANELS
            || self.faces.len() > 128
            || self.obstacles.len() > 512
        {
            return Err("Check dimensions, spacing, tilt or design size.".into());
        }
        let mut ids = std::collections::HashSet::new();
        for f in &self.faces {
            if !ids.insert(&f.id)
                || !(0.0..=85.).contains(&f.tilt)
                || !f.azimuth.is_finite()
                || !(0.0..=100.).contains(&f.setback)
                || !valid(&f.points, false)
            {
                return Err(format!(
                    "{}: fix crossing edges, duplicate vertices or invalid face settings.",
                    f.name
                ));
            }
        }
        for o in &self.obstacles {
            if !(0.0..=100.).contains(&o.buffer) || !valid(&o.points, o.linear()) {
                return Err(format!(
                    "{}: fix exclusion geometry or buffer before placing modules.",
                    o.name
                ));
            }
        }
        Ok(())
    }
}

/// Native and Wasm use the same search, with no random choices or time-dependent cut-offs.
pub fn calculate(input: &Input) -> Result<Layout, String> {
    input.validate()?;
    let mut result = Layout::default();
    let mut accepted: Vec<Polygon> = vec![];
    let mut planes = vec![];
    for face in &input.faces {
        let shape = shape(&face.points);
        if accepted
            .iter()
            .any(|a| a.intersects(&shape) && a.intersection(&shape).unsigned_area() > 1e-6)
        {
            result.issues.push(format!(
                "{}: overlaps a previous face. Remove the overlap to include this face.",
                face.name
            ));
            continue;
        }
        accepted.push(shape);
        if let Some(plane) = Plane::new(face, &input.obstacles, &mut result) {
            planes.push(plane);
        }
    }
    grid::place(input, &mut planes, &mut result);
    Ok(result)
}

#[wasm_bindgen]
pub fn solve(json: &str) -> Result<String, JsError> {
    let input = serde_json::from_str(json)?;
    let layout = calculate(&input).map_err(|s| JsError::new(&s))?;
    Ok(serde_json::to_string(&layout)?)
}
