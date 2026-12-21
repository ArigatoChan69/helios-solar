use geo::{Area, BooleanOps, Distance, Euclidean, Polygon};
use helios_engine::{Input, Layout, Panel, calculate};
use serde_json::{Value, json};

fn rect(x: f64, y: f64, w: f64, h: f64) -> Value {
    json!([{"x":x,"y":y},{"x":x+w,"y":y},{"x":x+w,"y":y+h},{"x":x,"y":y+h}])
}
fn design(w: f64, h: f64) -> Value {
    json!({
        "faces":[{"id":"roof","name":"A","points":rect(0.,0.,w,h),"tilt":0,"azimuth":180,"plane":false,"setback":0}],
        "obstacles":[], "locked":[],"width":1.0,"length":2.0,"gap":0,"rowGap":0,"rackTilt":0,
        "orientation":"portrait","target":8
    })
}
fn exclusion(points: Value) -> Value {
    json!({"kind":"hole","name":"Opening","buffer":0,"points":points})
}
fn run(data: &Value) -> Layout {
    calculate(&serde_json::from_value::<Input>(data.clone()).unwrap()).unwrap()
}
fn close(a: f64, b: f64) {
    assert!((a - b).abs() < 1e-5, "{a} != {b}")
}
fn poly(panel: &Panel) -> Polygon {
    Polygon::new(panel.points.iter().map(|p| (p.x, p.y)).collect(), vec![])
}

#[test]
fn surface_and_plan_areas() {
    let mut data = design(10., 10.);
    let flat = run(&data);
    close(flat.horizontal, 100.);
    close(flat.surface, 100.);
    data["faces"][0]["tilt"] = json!(20);
    data["faces"][0]["azimuth"] = json!(37);
    let slope = run(&data);
    close(slope.horizontal, 100.);
    close(slope.surface, 106.417777);
    data["faces"][0]["plane"] = json!(true);
    let true_scale = run(&data);
    close(true_scale.surface, 100.);
    close(true_scale.horizontal, 93.969262);
}

#[test]
fn slope_only_shortens_downslope() {
    let mut data = design(10., 10.);
    data["faces"][0]["tilt"] = json!(60);
    data["faces"][0]["azimuth"] = json!(90);
    let output = run(&data);
    let p = &output.panels[0].points;
    close((p[0].y - p[1].y).abs(), 1.);
    close((p[1].x - p[2].x).abs(), 1.);
    close(poly(&output.panels[0]).unsigned_area(), 1.);
}

#[test]
fn counts_union_clips_external_parts_and_normalizes_winding() {
    let mut data = design(10., 10.);
    let mut reversed = rect(2., 2., 3., 3.);
    reversed.as_array_mut().unwrap().reverse();
    data["obstacles"] = json!([exclusion(rect(-1., 1., 5., 3.)), exclusion(reversed)]);
    close(run(&data).usable, 100. - 12. - 9. + 4.);
    data["faces"][0]["setback"] = json!(1);
    close(run(&data).usable, 64. - 9. - 9. + 4.);
}

#[test]
fn setbacks_can_remove_entire_roof() {
    let mut data = design(4., 2.);
    data["faces"][0]["setback"] = json!(1.1);
    let result = run(&data);
    close(result.usable, 0.);
    assert!(result.panels.is_empty() && !result.issues.is_empty())
}

#[test]
fn exclusion_inside_footprint_blocks_whole_module() {
    let mut data = design(1., 2.);
    data["obstacles"] = json!([exclusion(rect(0.1, 0.1, 0.1, 0.1))]);
    assert!(run(&data).panels.is_empty());
    data["obstacles"] = json!([exclusion(rect(1.1, 0.1, 0.1, 0.1))]);
    assert_eq!(run(&data).panels.len(), 1);
    data["obstacles"][0]["buffer"] = json!(0.11);
    assert!(run(&data).panels.is_empty());
}

#[test]
fn no_bridging_concave_bays_despite_all_corners_inside() {
    let mut data = design(1., 2.);
    data["faces"][0]["points"] = json!([
      {"x":0,"y":0},{"x":1,"y":0},{"x":1,"y":2},{"x":0.7,"y":2},
      {"x":0.7,"y":1.7},{"x":0.5,"y":1.7},{"x":0.5,"y":2},{"x":0,"y":2}]);
    assert!(run(&data).panels.is_empty());
}

#[test]
fn path_buffer_is_radius_and_cable_is_annotation_until_buffered() {
    let mut data = design(10., 10.);
    data["obstacles"] = json!([{"kind":"path","name":"Walk","buffer":0.5,"points":[{"x":5,"y":-1},{"x":5,"y":11}]}]);
    close(run(&data).usable, 90.);
    data["obstacles"][0]["kind"] = json!("cable");
    data["obstacles"][0]["buffer"] = json!(0);
    data["target"] = json!(0);
    let free = run(&data);
    close(free.usable, 100.);
    assert_eq!(free.panels.len(), 50);
    data["obstacles"][0]["buffer"] = json!(0.5);
    assert!(run(&data).panels.len() < free.panels.len());
}

#[test]
fn rejects_crossing_and_degenerate_faces_and_zones() {
    let mut data = design(2., 2.);
    data["faces"][0]["points"]
        .as_array_mut()
        .unwrap()
        .swap(0, 1);
    assert!(calculate(&serde_json::from_value(data).unwrap()).is_err());
    let mut data = design(2., 2.);
    data["obstacles"] = json!([exclusion(rect(0., 0., 0., 1.))]);
    assert!(calculate(&serde_json::from_value(data).unwrap()).is_err());
}

#[test]
fn no_phantom_panels_if_target_unreachable() {
    let result = run(&design(3., 4.));
    assert_eq!(result.panels.len(), 6);
    close(result.panels.len() as f64 * 620. / 1000., 3.72);
    assert!(!result.issues.is_empty())
}

#[test]
fn fixed_request_is_repeatable_and_centred() {
    let house: Value = serde_json::from_str(include_str!("../fixtures/house.json")).unwrap();
    let result = run(&house);
    assert_eq!(result.panels.len(), 8);
    assert_eq!(result.panels, run(&house).panels);
    let centre = result
        .panels
        .iter()
        .flat_map(|panel| &panel.points)
        .fold((0., 0.), |(x, y), p| (x + p.x, y + p.y));
    close(centre.0 / 32., 5.);
    close(centre.1 / 32., 3.5);
    close(result.panels.len() as f64 * 620. / 1000., 4.96)
}

#[test]
fn locks_checked_before_filling_all_faces() {
    let mut data = design(4., 4.);
    let mut second = data["faces"][0].clone();
    second["id"] = json!("B");
    second["points"] = rect(4., 0., 4., 4.);
    data["faces"].as_array_mut().unwrap().push(second);
    let lock = json!({"faceId":"B","points":rect(4.1,0.6,1.,2.),"locked":true});
    data["locked"] = json!([lock]);
    let out = run(&data);
    assert_eq!(out.panels.len(), 8);
    assert_eq!(out.panels[0].face_id, "B");
    assert!(out.panels[0].locked);
    data["locked"] = json!([lock, lock]);
    let out = run(&data);
    assert_eq!(out.panels.iter().filter(|p| p.locked).count(), 1);
    assert!(out.issues[0].contains("conflicting"));
    data["width"] = json!(1.1);
    assert!(!run(&data).panels.iter().any(|p| p.locked));
}

#[test]
fn fixed_locks_never_overwritten_by_smaller_target() {
    let mut data = design(3., 4.);
    data["target"] = json!(1);
    data["locked"] = json!([
        {"faceId":"roof","points":rect(0.,0.,1.,2.),"locked":true},
        {"faceId":"roof","points":rect(1.,0.,1.,2.),"locked":true}
    ]);
    let out = run(&data);
    assert!(out.issues[0].contains("exceeds target"));
    assert_eq!(out.panels.len(), 2);
    assert!(out.panels.iter().all(|p| p.locked));
}

#[test]
fn combinations_never_overlap() {
    for azimuth in [0, 90, 135, 180, 220, 300] {
        let mut data = design(8., 9.);
        data["target"] = json!(0);
        data["gap"] = json!(0.1);
        data["faces"][0]["azimuth"] = json!(azimuth);
        data["orientation"] = json!("auto");
        data["locked"] = json!([{"faceId":"roof","points":rect(3.,2.,1.,2.),"locked":true}]);
        let result = run(&data);
        assert!(result.panels.len() > 8);
        for (i, a) in result.panels.iter().enumerate() {
            for b in &result.panels[..i] {
                let (pa, pb) = (poly(a), poly(b));
                close(pa.intersection(&pb).unsigned_area(), 0.);
                assert!(Euclidean.distance(&pa, &pb) >= 0.099999);
            }
        }
    }
}

#[test]
fn auto_finds_mixed_infill() {
    let mut data = design(3., 3.);
    data["orientation"] = json!("auto");
    data["target"] = json!(0);
    let output = run(&data);
    assert_eq!(output.panels.len(), 4);
}

#[test]
fn avoids_duplicate_placements_on_overlapping_faces() {
    let mut data = design(2., 4.);
    let mut second = data["faces"][0].clone();
    second["id"] = json!("B");
    data["faces"].as_array_mut().unwrap().push(second);
    let out = run(&data);
    assert_eq!(out.panels.len(), 4);
    close(out.surface, 8.);
    assert!(out.issues.iter().any(|s| s.contains("overlap")));
}

#[test]
fn row_clearance_and_rack_projection() {
    let mut data = design(1., 4.);
    assert_eq!(run(&data).panels.len(), 2);
    data["rowGap"] = json!(0.01);
    assert_eq!(run(&data).panels.len(), 1);
    data["rackTilt"] = json!(60);
    assert_eq!(run(&data).panels.len(), 3);
    data["faces"][0]["tilt"] = json!(1);
    assert_eq!(run(&data).panels.len(), 1);
}

#[test]
fn factory_places_thousand() {
    let fixture = serde_json::from_str(include_str!("../fixtures/factory.json")).unwrap();
    assert_eq!(run(&fixture).panels.len(), 1000);
}

#[test]
fn exactly_fitting_factory_survives_buffer_rounding() {
    let mut fixture: Value =
        serde_json::from_str(include_str!("../fixtures/factory.json")).unwrap();
    let width = 108. * 1.134 + 107. * 0.03 + 0.8;
    let height = 10. * 2.382 + 9. * 0.08 + 0.8;
    fixture["target"] = json!(1080);
    fixture["faces"][0]["points"] = rect(0., 0., width, height);
    assert_eq!(run(&fixture).panels.len(), 1080);
}
